import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { NotificationType, Prisma, User } from '@prisma/client';
import { NotificationsService } from '../../notifications/notifications.service';
import { formatCairoTime } from '../../notifications/utils/dedupe-key.util';
import { PrismaService } from '../../prisma/prisma.service';
import { TeamAccessService } from '../../team/team-access.service';
import { AddAgendaItemDto } from './dto/add-agenda-item.dto';
import { OneOnOneAgendaItemDto, OneOnOneDto } from './dto/one-on-one.dto';
import { PlanOneOnOneDto } from './dto/plan-one-on-one.dto';
import { ToggleAgendaItemDto } from './dto/toggle-agenda-item.dto';
import {
  DEFAULT_ONE_ON_ONE_DURATION_MIN,
  MAX_AGENDA_ITEMS,
  MAX_ONE_ON_ONE_PLAN_DAYS,
} from './one-on-ones.constants';

type OneOnOneActor = Pick<User, 'id' | 'role' | 'brokerageId'>;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const ONE_ON_ONE_INCLUDE = {
  agendaItems: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, text: true, done: true },
  },
} satisfies Prisma.OneOnOneInclude;

function toOneOnOneDto(
  entity: Prisma.OneOnOneGetPayload<{ include: typeof ONE_ON_ONE_INCLUDE }>,
): OneOnOneDto {
  return {
    id: entity.id,
    scheduledAt: entity.scheduledAt,
    durationMin: entity.durationMin,
    agenda: entity.agendaItems,
  };
}

/**
 * Appends an agenda item to an existing 1:1 while holding a row lock on the 1:1
 * so concurrent requests cannot exceed MAX_AGENDA_ITEMS.
 */
export async function appendAgendaItem(
  tx: Prisma.TransactionClient,
  oneOnOneId: string,
  text: string,
): Promise<OneOnOneAgendaItemDto> {
  const locked = await tx.$queryRaw<Array<{ id: string; brokerageId: string }>>`
    SELECT id, "brokerageId" FROM one_on_ones WHERE id = ${oneOnOneId} FOR UPDATE
  `;

  if (locked.length === 0) {
    throw new NotFoundException('One-on-one not found');
  }

  const count = await tx.oneOnOneAgendaItem.count({
    where: { oneOnOneId },
  });
  if (count >= MAX_AGENDA_ITEMS) {
    throw new BadRequestException(
      `A 1:1 can have at most ${MAX_AGENDA_ITEMS} agenda items`,
    );
  }

  return tx.oneOnOneAgendaItem.create({
    data: {
      brokerageId: locked[0].brokerageId,
      oneOnOneId,
      text,
      done: false,
    },
    select: { id: true, text: true, done: true },
  });
}

@Injectable()
export class OneOnOnesService {
  private readonly logger = new Logger(OneOnOnesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly teamAccessService: TeamAccessService,
    private readonly notificationsService: NotificationsService,
  ) {}

  /**
   * GET /team/members/:userId/one-on-one
   * Returns the newest 1:1 planned by caller for userId, or null if none exists.
   */
  async getOneOnOne(
    tlUser: OneOnOneActor,
    brokerId: string,
  ): Promise<OneOnOneDto | null> {
    if (brokerId === tlUser.id) {
      throw new NotFoundException('Team member not found');
    }

    const memberIds = await this.teamAccessService.getLedTeamMemberIds(
      tlUser.id,
    );
    if (!memberIds.includes(brokerId)) {
      throw new NotFoundException('Team member not found');
    }

    const latest = await this.prisma.tenant.oneOnOne.findFirst({
      where: {
        teamLeaderId: tlUser.id,
        brokerId,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: ONE_ON_ONE_INCLUDE,
    });

    return latest ? toOneOnOneDto(latest) : null;
  }

  /**
   * PUT /team/members/:userId/one-on-one
   * Reschedules the newest 1:1 if it is still in the future; otherwise creates a new 1:1
   * copying any not-done agenda items from the previous 1:1, and notifies the broker after commit.
   */
  async planOneOnOne(
    tlUser: OneOnOneActor,
    brokerId: string,
    dto: PlanOneOnOneDto,
    now: Date = new Date(),
  ): Promise<OneOnOneDto> {
    if (brokerId === tlUser.id) {
      throw new NotFoundException('Team member not found');
    }

    const scheduledAt = new Date(dto.scheduledAt);
    if (
      Number.isNaN(scheduledAt.getTime()) ||
      scheduledAt.getTime() <= now.getTime() ||
      scheduledAt.getTime() >
        now.getTime() + MAX_ONE_ON_ONE_PLAN_DAYS * MS_PER_DAY
    ) {
      throw new BadRequestException(
        `scheduledAt must be in the future and within ${MAX_ONE_ON_ONE_PLAN_DAYS} days`,
      );
    }

    const result = await this.prisma.tenantTransaction(async (tx) => {
      // Serialize concurrent plan requests for the same broker
      await tx.$executeRaw`SELECT id FROM users WHERE id = ${brokerId} FOR NO KEY UPDATE`;
      await this.teamAccessService.assertActiveMember(tlUser.id, brokerId, tx);

      const latest = await tx.oneOnOne.findFirst({
        where: {
          teamLeaderId: tlUser.id,
          brokerId,
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: ONE_ON_ONE_INCLUDE,
      });

      if (latest && latest.scheduledAt.getTime() > now.getTime()) {
        const updated = await tx.oneOnOne.update({
          where: { id: latest.id },
          data: {
            scheduledAt,
            ...(dto.durationMin !== undefined
              ? { durationMin: dto.durationMin }
              : {}),
          },
          include: ONE_ON_ONE_INCLUDE,
        });
        return toOneOnOneDto(updated);
      }

      const carryOverItems = latest
        ? latest.agendaItems
            .filter((item) => !item.done)
            .slice(0, MAX_AGENDA_ITEMS)
            .map((item) => ({
              brokerageId: tlUser.brokerageId,
              text: item.text,
              done: false,
            }))
        : [];

      const created = await tx.oneOnOne.create({
        data: {
          brokerageId: tlUser.brokerageId,
          teamLeaderId: tlUser.id,
          brokerId,
          scheduledAt,
          durationMin: dto.durationMin ?? DEFAULT_ONE_ON_ONE_DURATION_MIN,
          agendaItems:
            carryOverItems.length > 0 ? { create: carryOverItems } : undefined,
        },
        include: ONE_ON_ONE_INCLUDE,
      });

      return toOneOnOneDto(created);
    });

    const cairoDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(result.scheduledAt);

    try {
      await this.notificationsService.notify({
        brokerageId: tlUser.brokerageId,
        userId: brokerId,
        type: NotificationType.ONE_ON_ONE_PLANNED,
        title: '1:1 meeting planned',
        body: `Your team leader scheduled a 1:1 for ${cairoDate} at ${formatCairoTime(result.scheduledAt)}`,
        entityId: result.id,
        dedupeKey: `one-on-one:${result.id}:${result.scheduledAt.toISOString()}`,
      });
    } catch (error) {
      this.logger.error(
        `Failed to send ONE_ON_ONE_PLANNED notification for 1:1 ${result.id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    return result;
  }

  /**
   * POST /team/members/:userId/one-on-one/agenda
   * Appends a single-line agenda item (max 30) to the broker's newest 1:1.
   */
  async addAgendaItem(
    tlUser: OneOnOneActor,
    brokerId: string,
    dto: AddAgendaItemDto,
  ): Promise<OneOnOneAgendaItemDto> {
    if (brokerId === tlUser.id) {
      throw new NotFoundException('Team member not found');
    }

    return this.prisma.tenantTransaction(async (tx) => {
      // Same lock as planOneOnOne, so an item never lands on a 1:1 that is being replaced
      await tx.$executeRaw`SELECT id FROM users WHERE id = ${brokerId} FOR NO KEY UPDATE`;
      await this.teamAccessService.assertActiveMember(tlUser.id, brokerId, tx);

      const latest = await tx.oneOnOne.findFirst({
        where: {
          teamLeaderId: tlUser.id,
          brokerId,
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true },
      });

      if (!latest) {
        throw new NotFoundException('One-on-one not found');
      }

      return appendAgendaItem(tx, latest.id, dto.text);
    });
  }

  /**
   * PATCH /team/one-on-one/agenda/:itemId
   * Marks an agenda item done or undone if it belongs to a 1:1 authored by caller.
   */
  async toggleAgendaItem(
    tlUser: OneOnOneActor,
    itemId: string,
    dto: ToggleAgendaItemDto,
  ): Promise<OneOnOneAgendaItemDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      const existing = await tx.oneOnOneAgendaItem.findUnique({
        where: { id: itemId },
        include: {
          oneOnOne: { select: { teamLeaderId: true } },
        },
      });

      if (!existing || existing.oneOnOne.teamLeaderId !== tlUser.id) {
        throw new NotFoundException('Agenda item not found');
      }

      return tx.oneOnOneAgendaItem.update({
        where: { id: itemId },
        data: { done: dto.done },
        select: { id: true, text: true, done: true },
      });
    });
  }
}
