import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  NoteTagStatus,
  NotificationType,
  Prisma,
  Role,
  User,
} from '@prisma/client';
import { M1Client } from '../m1/m1.client';
import { M1TagMatch } from '../m1/m1.types';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateNoteTagDto,
  DescribeTagDto,
  NoteTagDto,
  NoteTagsDto,
  ReviewNoteTagDto,
  TagMatchDto,
} from './dto/note-tag.dto';
import {
  findSimilar,
  isPointsIntent,
  pointsOfIntent,
  pointsOfTag,
  READY_TAG_CODES,
  READY_TAGS,
} from './note-tags';
import { NOTES_LIMIT } from './score-lead';
import { ScoringPoints, THESIS_POINTS } from './scoring-points';
import { ScoringRulesService } from './scoring-rules.service';

type Actor = Pick<User, 'id' | 'role' | 'brokerageId'>;

const TAG_INCLUDE = {
  createdBy: { select: { id: true, fullName: true } },
} satisfies Prisma.NoteTagInclude;

type TagWithAuthor = Prisma.NoteTagGetPayload<{ include: typeof TAG_INCLUDE }>;

// Waiting tags first: they need the leader
const ORDER: NoteTagStatus[] = [
  NoteTagStatus.WAITING,
  NoteTagStatus.ACTIVE,
  NoteTagStatus.REJECTED,
];

@Injectable()
export class NoteTagsService {
  private readonly logger = new Logger(NoteTagsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly m1Client: M1Client,
    private readonly scoringRulesService: ScoringRulesService,
  ) {}

  /** GET /note-tags: the ready-made tags and the team's own, with the points each adds. */
  async list(user: Actor): Promise<NoteTagsDto> {
    return this.prisma.tenantTransaction(async (tx) => {
      const { teamId, isLeader } = await this.findTeam(tx, user);
      const points = await this.pointsOf(tx, teamId);
      const tags = teamId ? await this.liveTags(tx, teamId) : [];
      return {
        ready: READY_TAG_CODES.map((code) => ({
          code,
          intent: READY_TAGS[code],
          points: pointsOfIntent(READY_TAGS[code], points),
        })),
        custom: tags
          .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status))
          .map((tag) => toDto(tag, points)),
        canManage: isLeader,
        canCreate: teamId !== null,
        limit: NOTES_LIMIT,
      };
    });
  }

  /** POST /note-tags/match: what a new tag would count as, and the tags that already say it. */
  async match(user: Actor, dto: DescribeTagDto): Promise<TagMatchDto> {
    // Outside the transaction: a model can take seconds
    const found = await this.askM1(user, dto);
    return this.prisma.tenantTransaction(async (tx) => {
      const { teamId } = await this.findTeam(tx, user);
      const points = await this.pointsOf(tx, teamId);
      const intent = isPointsIntent(found?.intent ?? null)
        ? (found!.intent as TagMatchDto['intent'])
        : null;
      const sure = intent !== null && found!.sure;
      const tags = teamId ? await this.liveTags(tx, teamId) : [];
      return {
        intent,
        sure,
        points: pointsOfIntent(intent, points),
        available: found !== null,
        similar: findSimilar(
          dto.name,
          tags.filter((tag) => tag.status !== NoteTagStatus.REJECTED),
        ).map((tag) => toDto(tag, points)),
        similarReady: sure
          ? (READY_TAG_CODES.find((code) => READY_TAGS[code] === intent) ??
            null)
          : null,
      };
    });
  }

  /** POST /note-tags. Own points wait for the team leader, unless the team leader adds them. */
  async create(user: Actor, dto: CreateNoteTagDto): Promise<NoteTagDto> {
    const hasOwnPoints = dto.points !== undefined;
    if (hasOwnPoints && dto.intent !== undefined) {
      throw new BadRequestException('Send an intent or points, not both');
    }
    if (hasOwnPoints && !dto.reason) {
      throw new BadRequestException('reason is needed with points');
    }
    return this.prisma.tenantTransaction(async (tx) => {
      const { teamId, isLeader, leaderId } = await this.findTeam(tx, user);
      if (!teamId) {
        throw new NotFoundException('Team not found');
      }
      const waits = hasOwnPoints && !isLeader;
      const tag = await this.save(() =>
        tx.noteTag.create({
          data: {
            brokerageId: user.brokerageId,
            teamId,
            name: dto.name,
            description: dto.description,
            intent: dto.intent ?? null,
            points: dto.points ?? null,
            reason: hasOwnPoints ? dto.reason : null,
            suggestedIntent: dto.suggestedIntent ?? null,
            status: waits ? NoteTagStatus.WAITING : NoteTagStatus.ACTIVE,
            createdById: user.id,
          },
          include: TAG_INCLUDE,
        }),
      );
      if (waits && leaderId) {
        await tx.notification.createMany({
          data: [
            {
              brokerageId: user.brokerageId,
              userId: leaderId,
              type: NotificationType.NOTE_TAG_WAITING,
              title: 'A note tag waits for you',
              body: `${tag.createdBy?.fullName ?? 'A broker'} added "${tag.name}"`,
              entityId: tag.id,
              dedupeKey: `note-tag-waiting:${tag.id}`,
            },
          ],
          skipDuplicates: true,
        });
      }
      return toDto(tag, await this.pointsOf(tx, teamId));
    });
  }

  /** PATCH /note-tags/:id: the team leader approves, changes or rejects. It applies to every lead with the tag. */
  async review(
    user: Actor,
    id: string,
    { status, intent, points }: ReviewNoteTagDto,
  ): Promise<NoteTagDto> {
    if (intent !== undefined && points !== undefined) {
      throw new BadRequestException('Send an intent or points, not both');
    }
    return this.prisma.tenantTransaction(async (tx) => {
      const teamId = await this.findLedTag(tx, user, id);
      const tag = await tx.noteTag.update({
        where: { id },
        data: {
          status,
          ...(intent === undefined ? {} : { intent, points: null }),
          ...(points === undefined ? {} : { points, intent: null }),
          reviewedById: user.id,
          reviewedAt: new Date(),
        },
        include: TAG_INCLUDE,
      });
      return toDto(tag, await this.pointsOf(tx, teamId));
    });
  }

  /** DELETE /note-tags/:id: nobody can pick it any more, and its notes stay with 0 points. */
  async remove(user: Actor, id: string): Promise<void> {
    await this.prisma.tenantTransaction(async (tx) => {
      await this.findLedTag(tx, user, id);
      await tx.noteTag.update({
        where: { id },
        data: {
          status: NoteTagStatus.REMOVED,
          reviewedById: user.id,
          reviewedAt: new Date(),
        },
      });
    });
  }

  private async askM1(
    user: Actor,
    { name, description }: DescribeTagDto,
  ): Promise<M1TagMatch | null> {
    if (!this.m1Client.isConfigured()) {
      return null;
    }
    try {
      return await this.m1Client.matchTag({ name, description }, user.id);
    } catch (error: unknown) {
      // The agent can pick the meaning by hand, so this is not an error for them
      this.logger.warn(
        `Tag not matched: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return null;
    }
  }

  private async findTeam(
    tx: Prisma.TransactionClient,
    user: Actor,
  ): Promise<{
    teamId: string | null;
    isLeader: boolean;
    leaderId: string | null;
  }> {
    const { ledTeam, team } = await tx.user.findUniqueOrThrow({
      where: { id: user.id },
      select: {
        ledTeam: { select: { id: true, leaderId: true } },
        team: { select: { id: true, leaderId: true } },
      },
    });
    const isLeader = user.role === Role.TEAM_LEADER && ledTeam !== null;
    const own = isLeader ? ledTeam : team;
    return {
      teamId: own?.id ?? null,
      isLeader,
      leaderId: own?.leaderId ?? null,
    };
  }

  /** The team of a live tag that the caller may manage. Any other tag is not found. */
  private async findLedTag(
    tx: Prisma.TransactionClient,
    user: Actor,
    id: string,
  ): Promise<string> {
    const tag = await tx.noteTag.findFirst({
      where: {
        id,
        status: { not: NoteTagStatus.REMOVED },
        team: { leaderId: user.id },
      },
      select: { teamId: true },
    });
    if (!tag) {
      throw new NotFoundException('Tag not found');
    }
    return tag.teamId;
  }

  private liveTags(
    tx: Prisma.TransactionClient,
    teamId: string,
  ): Promise<TagWithAuthor[]> {
    return tx.noteTag.findMany({
      where: { teamId, status: { not: NoteTagStatus.REMOVED } },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      include: TAG_INCLUDE,
    });
  }

  private async pointsOf(
    tx: Prisma.TransactionClient,
    teamId: string | null,
  ): Promise<ScoringPoints> {
    const rules = await this.scoringRulesService.findForTeams(
      tx,
      teamId ? [teamId] : [],
    );
    return rules.get(teamId ?? '')?.points ?? THESIS_POINTS;
  }

  private async save<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException({
          code: 'TAG_EXISTS',
          message: 'The team already has a tag with this name',
        });
      }
      throw error;
    }
  }
}

function toDto(tag: TagWithAuthor, table: ScoringPoints): NoteTagDto {
  const intent = isPointsIntent(tag.intent) ? tag.intent : null;
  const closest = isPointsIntent(tag.suggestedIntent)
    ? tag.suggestedIntent
    : null;
  return {
    id: tag.id,
    name: tag.name,
    description: tag.description,
    intent,
    points: pointsOfTag(tag, table),
    ownPoints: tag.points,
    reason: tag.reason,
    closestIntent: closest,
    closestPoints: closest && pointsOfIntent(closest, table),
    status: tag.status,
    createdBy: tag.createdBy,
    createdAt: tag.createdAt,
  };
}
