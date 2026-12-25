import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ActivityDirection,
  ActivityType,
  AiFeedbackTarget,
  Prisma,
  User,
} from '@prisma/client';
import { LeadAccessService } from '../leads/leads.access.service';
import { PrismaService } from '../prisma/prisma.service';
import { AiFeedbackResponseDto, CreateAiFeedbackDto } from './dto';

const EXCLUDED_PAYLOAD_KEYS = new Set(['target', 'leadId', 'activityId']);

@Injectable()
export class AiFeedbackService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly leadAccessService: LeadAccessService,
  ) {}

  /**
   * Validates access and stores broker/team-leader feedback on an AI result without
   * mutating the lead or its message analyses.
   */
  async create(
    dto: CreateAiFeedbackDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<AiFeedbackResponseDto> {
    const { leadId, activityId } = await this.resolveFeedbackScope(dto, user);
    const payload = this.extractPayload(dto);

    const created = await this.prisma.tenant.aiFeedback.create({
      data: {
        brokerageId: user.brokerageId,
        userId: user.id,
        target: dto.target,
        leadId,
        activityId,
        payload,
      },
      select: { id: true },
    });

    return { id: created.id };
  }

  private async resolveFeedbackScope(
    dto: CreateAiFeedbackDto,
    user: Pick<User, 'id' | 'role' | 'brokerageId'>,
  ): Promise<{ leadId: string; activityId: string | null }> {
    if (
      dto.target === AiFeedbackTarget.INTENT ||
      dto.target === AiFeedbackTarget.PROFILE_UPDATE
    ) {
      const activity = await this.prisma.tenant.activity.findUnique({
        where: { id: dto.activityId },
        select: {
          id: true,
          leadId: true,
          type: true,
          direction: true,
        },
      });

      if (!activity) {
        throw new NotFoundException('Activity not found');
      }

      await this.leadAccessService.findReadable(activity.leadId, user);

      if (
        activity.type !== ActivityType.WHATSAPP ||
        activity.direction !== ActivityDirection.INBOUND
      ) {
        throw new BadRequestException(
          'Activity must be an INBOUND WHATSAPP activity',
        );
      }

      return { leadId: activity.leadId, activityId: activity.id };
    }

    await this.leadAccessService.findReadable(dto.leadId, user);

    if (dto.target === AiFeedbackTarget.REACTION) {
      const property = await this.prisma.tenant.property.findUnique({
        where: { id: dto.propertyId },
        select: { id: true },
      });

      if (!property) {
        throw new NotFoundException('Property not found');
      }
    }

    return { leadId: dto.leadId, activityId: null };
  }

  private extractPayload(dto: CreateAiFeedbackDto): Prisma.InputJsonObject {
    const payload: Record<string, Prisma.InputJsonValue | null> = {};

    for (const [key, value] of Object.entries(dto)) {
      if (EXCLUDED_PAYLOAD_KEYS.has(key) || value === undefined) {
        continue;
      }
      payload[key] = value as Prisma.InputJsonValue | null;
    }

    return payload;
  }
}
