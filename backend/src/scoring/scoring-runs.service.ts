import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  LeadStatus,
  Prisma,
  Role,
  ScoringRun,
  ScoringRunStatus,
  ScoringTrigger,
  User,
} from '@prisma/client';
import { M1Client } from '../m1/m1.client';
import {
  MessageAnalysisService,
  ReadOutcome,
  UnreadMessage,
} from '../m1/message-analysis.service';
import { PrismaService } from '../prisma/prisma.service';
import { TeamAccessService } from '../team/team-access.service';
import { ScoringProvidersDto, ScoringRunDto } from './dto/scoring-run.dto';
import { LeadScoresService } from './lead-scores.service';

type Actor = Pick<User, 'id' | 'role' | 'brokerageId'>;

export const MESSAGES_PER_RUN = 200;
const READERS = 5;
const RETRY_DELAY_MS = 500;
const FAILURES_BEFORE_STOP = 5;
const HEARTBEAT_MS = 15_000;
// A run with no heartbeat for this long died with its server
const DEAD_AFTER_MS = 2 * 60_000;

@Injectable()
export class ScoringRunsService implements OnModuleDestroy {
  private readonly logger = new Logger(ScoringRunsService.name);
  private readonly active = new Set<Promise<void>>();
  private stopping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly m1Client: M1Client,
    private readonly messageAnalysisService: MessageAnalysisService,
    private readonly teamAccessService: TeamAccessService,
    private readonly leadScoresService: LeadScoresService,
  ) {}

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    await Promise.all(this.active);
  }

  /** POST /scoring-runs: saves the run and answers. The work goes on in the background. */
  async start(user: Actor): Promise<ScoringRunDto> {
    if (!this.m1Client.isConfigured()) {
      throw new ServiceUnavailableException({
        code: 'AI_NOT_CONFIGURED',
        message: 'The message reader (M1) is not set up',
      });
    }
    const { run, messages } = await this.prisma.tenantTransaction(async (tx) =>
      this.createRun(tx, {
        brokerageId: user.brokerageId,
        assigneeIds: await this.findScope(user, tx),
        startedById: user.id,
        trigger: ScoringTrigger.MANUAL,
      }),
    );
    const work = this.execute(run, messages).finally(() =>
      this.active.delete(work),
    );
    this.active.add(work);
    return toDto(run);
  }

  /** GET /scoring-runs/latest */
  async getLatest(user: Actor): Promise<ScoringRunDto | null> {
    const run = await this.prisma.tenant.scoringRun.findFirst({
      where: { assigneeIds: { has: user.id } },
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
    });
    return run && toDto(run);
  }

  /** GET /scoring-runs/:id */
  async getRun(id: string, user: Actor): Promise<ScoringRunDto> {
    const run = await this.prisma.tenant.scoringRun.findFirst({
      where: {
        id,
        OR: [
          { startedById: user.id },
          { assigneeIds: { hasSome: await this.findScope(user) } },
        ],
      },
    });
    if (!run) {
      throw new NotFoundException('Scoring run not found');
    }
    return toDto(run);
  }

  /** Whose leads the caller may score: their own, or their whole team's. */
  private async findScope(
    user: Actor,
    tx?: Prisma.TransactionClient,
  ): Promise<string[]> {
    const team =
      user.role === Role.TEAM_LEADER
        ? await this.teamAccessService.getLedTeamMemberIds(user.id, tx)
        : [];
    return team.length > 0 ? team : [user.id];
  }

  private async createRun(
    tx: Prisma.TransactionClient,
    data: {
      brokerageId: string;
      assigneeIds: string[];
      startedById: string;
      trigger: ScoringTrigger;
    },
  ): Promise<{ run: ScoringRun; messages: UnreadMessage[] }> {
    const { brokerageId, assigneeIds } = data;
    // Two presses at once: the second one waits here, then sees the first one's run
    await tx.$executeRaw`SELECT id FROM brokerages WHERE id = ${brokerageId} FOR NO KEY UPDATE`;

    const now = new Date();
    const overlapping: Prisma.ScoringRunWhereInput = {
      status: ScoringRunStatus.RUNNING,
      assigneeIds: { hasSome: assigneeIds },
    };
    await tx.scoringRun.updateMany({
      where: {
        ...overlapping,
        heartbeatAt: { lt: new Date(now.getTime() - DEAD_AFTER_MS) },
      },
      data: {
        status: ScoringRunStatus.FAILED,
        error: 'interrupted',
        finishedAt: now,
      },
    });
    const running = await tx.scoringRun.findFirst({
      where: overlapping,
      select: { id: true },
    });
    if (running) {
      throw new ConflictException({
        code: 'RUN_IN_PROGRESS',
        message: 'A scoring run already covers some of these leads',
        runId: running.id,
      });
    }

    const leads = openLeadsOf(assigneeIds);
    const unread = newestLeadsFirst(
      await this.messageAnalysisService.listUnread(tx, brokerageId, leads, now),
    );
    const messages = unread.slice(0, MESSAGES_PER_RUN);
    const run = await tx.scoringRun.create({
      data: {
        ...data,
        messagesTotal: messages.length,
        messagesLeft: unread.length - messages.length,
        leadsTotal: await tx.lead.count({ where: leads }),
      },
    });
    return { run, messages };
  }

  /** Never throws: it runs with nobody waiting for it. */
  private async execute(
    run: ScoringRun,
    messages: UnreadMessage[],
  ): Promise<void> {
    const startedAt = Date.now();
    const heartbeat = setInterval(() => {
      void this.updateRun(run, { heartbeatAt: new Date() }).catch(
        () => undefined,
      );
    }, HEARTBEAT_MS);
    let result: Prisma.ScoringRunUpdateInput;
    try {
      const reading = await this.readMessages(run, messages);
      const leads = this.stopping
        ? null
        : await this.leadScoresService.scoreOpenLeads(
            run,
            openLeadsOf(run.assigneeIds),
            (scored) =>
              this.updateRun(run, { leadsScored: { increment: scored } }),
          );
      result = {
        ...reading,
        ...(leads
          ? {
              status: ScoringRunStatus.COMPLETED,
              leadsTotal: leads.scored + leads.notUpdated,
              leadsScored: leads.scored,
              leadsNotUpdated: leads.notUpdated,
            }
          : { status: ScoringRunStatus.FAILED, error: 'interrupted' }),
      };
    } catch (error: unknown) {
      // Names only: a message could repeat client text
      this.logger.error(
        `Scoring run failed runId=${run.id}: ${error instanceof Error ? error.name : 'unknown'}`,
      );
      result = { status: ScoringRunStatus.FAILED, error: 'internal_error' };
    } finally {
      clearInterval(heartbeat);
    }
    try {
      const done = await this.updateRun(run, {
        ...result,
        finishedAt: new Date(),
      });
      this.logger.log(
        `Scoring run ${done.status} runId=${run.id} ms=${Date.now() - startedAt} read=${done.messagesRead}/${done.messagesTotal} scored=${done.leadsScored}/${done.leadsTotal} error=${done.error}`,
      );
    } catch (error: unknown) {
      this.logger.error(
        `Scoring run could not be closed runId=${run.id}: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
  }

  private updateRun(
    run: ScoringRun,
    data: Prisma.ScoringRunUpdateInput,
  ): Promise<ScoringRun> {
    return this.prisma.tenantTransactionFor(run.brokerageId, (tx) =>
      tx.scoringRun.update({ where: { id: run.id }, data }),
    );
  }

  /** Reads several messages at a time, and stops early when M1 or its models are down. */
  private async readMessages(
    run: ScoringRun,
    messages: UnreadMessage[],
  ): Promise<Prisma.ScoringRunUpdateInput> {
    const queue = [...messages];
    let read = 0;
    let failuresInARow = 0;
    let error: string | null = null;
    let providers: ScoringProvidersDto | null = null;

    const work = async () => {
      while (!this.stopping && failuresInARow < FAILURES_BEFORE_STOP) {
        const message = queue.shift();
        if (!message) {
          return;
        }
        const outcome = await this.readWithOneRetry(run.brokerageId, message);
        if (outcome.result === 'UNREAD') {
          error = outcome.code;
          failuresInARow += outcome.needsFixing ? FAILURES_BEFORE_STOP : 1;
          continue;
        }
        failuresInARow = 0;
        if (outcome.result === 'DONE') {
          providers = outcome.providers;
          read += 1;
          await this.updateRun(run, { messagesRead: { increment: 1 } });
        }
      }
    };
    await Promise.all(Array.from({ length: READERS }, work));

    return {
      messagesRead: read,
      messagesFailed: messages.length - read,
      error,
      ...(providers ? { providers } : {}),
    };
  }

  private async readWithOneRetry(
    brokerageId: string,
    message: UnreadMessage,
  ): Promise<ReadOutcome> {
    const first = await this.messageAnalysisService.read(brokerageId, message);
    if (first.result !== 'UNREAD' || first.needsFixing || this.stopping) {
      return first;
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    return this.messageAnalysisService.read(brokerageId, {
      id: message.id,
      attempts: first.attempts,
    });
  }
}

function openLeadsOf(assigneeIds: string[]): Prisma.LeadWhereInput {
  return {
    assignedToId: { in: assigneeIds },
    status: { notIn: [LeadStatus.WON, LeadStatus.LOST] },
  };
}

/** Leads with the newest client messages first, and each lead's messages kept together. */
export function newestLeadsFirst(messages: UnreadMessage[]): UnreadMessage[] {
  const newest = new Map<string, number>();
  for (const { leadId, at } of messages) {
    newest.set(leadId, Math.max(newest.get(leadId) ?? 0, at.getTime()));
  }
  return [...messages].sort(
    (a, b) =>
      newest.get(b.leadId)! - newest.get(a.leadId)! ||
      a.leadId.localeCompare(b.leadId) ||
      a.at.getTime() - b.at.getTime(),
  );
}

function toDto(run: ScoringRun): ScoringRunDto {
  const died =
    run.status === ScoringRunStatus.RUNNING &&
    run.heartbeatAt.getTime() < Date.now() - DEAD_AFTER_MS;
  return {
    id: run.id,
    status: died ? ScoringRunStatus.FAILED : run.status,
    trigger: run.trigger,
    providers: run.providers as unknown as ScoringProvidersDto | null,
    messages: {
      total: run.messagesTotal,
      read: run.messagesRead,
      failed: run.messagesFailed,
      left: run.messagesLeft,
    },
    leads: {
      total: run.leadsTotal,
      scored: run.leadsScored,
      notUpdated: run.leadsNotUpdated,
    },
    error: died ? 'interrupted' : run.error,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
  };
}
