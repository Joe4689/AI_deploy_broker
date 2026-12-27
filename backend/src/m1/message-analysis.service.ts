import { Injectable, Logger } from '@nestjs/common';
import {
  ActivityDirection,
  ActivityType,
  MessageAnalysisStatus,
  NotificationType,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { M1Client } from './m1.client';
import {
  AiAnalysisSummary,
  M1_CONTEXT_LIMIT,
  M1_MAX_ATTEMPTS,
  M1_STALE_CLAIM_MS,
  M1AnalysisResult,
  M1AnalyzeRequest,
  M1ContextMessage,
  M1RejectedError,
  M1TransportError,
  M1UnavailableError,
} from './m1.types';
import { buildRedactTerms } from './redact-terms';

const RETRY_DELAY_MS = 500;

/** What M1 reads: a client's WhatsApp message with text. */
export const CLIENT_MESSAGE = {
  type: ActivityType.WHATSAPP,
  direction: ActivityDirection.INBOUND,
  content: { not: null },
} satisfies Prisma.ActivityWhereInput;

export interface UnreadMessage {
  id: string;
  leadId: string;
  attempts: number;
  at: Date;
}

export type ReadOutcome =
  | { result: 'DONE'; providers: { intents: string; slots: string } }
  // No reading, and no more attempts: a person has to look at it
  | { result: 'FAILED' }
  // Still unread, with this many attempts used. A later try can read it, unless something must be
  // fixed first
  | { result: 'UNREAD'; code: string; attempts: number; needsFixing: boolean }
  // Another run is reading it
  | { result: 'TAKEN' };

@Injectable()
export class MessageAnalysisService {
  // Logs carry ids, reasons and error names only: error messages can echo client text
  private readonly logger = new Logger(MessageAnalysisService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly m1Client: M1Client,
  ) {}

  /**
   * Creates the PENDING row inside the caller's activity transaction. A scoring run reads it, or
   * LiveScoringService when it came from WhatsApp. Returns null when M1 is off.
   */
  async createPending(
    tx: Prisma.TransactionClient,
    data: { brokerageId: string; leadId: string; activityId: string },
  ): Promise<AiAnalysisSummary | null> {
    if (!this.m1Client.isConfigured()) {
      return null;
    }
    const { id, status } = await tx.messageAnalysis.create({
      data: { ...data, status: MessageAnalysisStatus.PENDING, attempts: 0 },
      select: { id: true, status: true },
    });
    return { id, status, needsReview: false };
  }

  /**
   * Every message of these leads that still has to be read, oldest first. Messages logged while M1
   * was off get their row here. A last attempt that never finished is given up.
   */
  async listUnread(
    tx: Prisma.TransactionClient,
    brokerageId: string,
    lead: Prisma.LeadWhereInput,
    now: Date,
  ): Promise<UnreadMessage[]> {
    const withoutRow = await tx.activity.findMany({
      where: { ...CLIENT_MESSAGE, lead, messageAnalysis: null },
      select: { id: true, leadId: true },
    });
    await tx.messageAnalysis.createMany({
      data: withoutRow.map(({ id, leadId }) => ({
        brokerageId,
        leadId,
        activityId: id,
      })),
      skipDuplicates: true,
    });
    await tx.messageAnalysis.updateMany({
      where: {
        lead,
        status: MessageAnalysisStatus.PENDING,
        attempts: { gte: M1_MAX_ATTEMPTS },
        updatedAt: { lt: new Date(now.getTime() - M1_STALE_CLAIM_MS) },
      },
      data: { status: MessageAnalysisStatus.FAILED, lastError: 'abandoned' },
    });
    const rows = await tx.messageAnalysis.findMany({
      where: {
        lead,
        status: MessageAnalysisStatus.PENDING,
        attempts: { lt: M1_MAX_ATTEMPTS },
      },
      orderBy: [{ activity: { occurredAt: 'asc' } }, { id: 'asc' }],
      select: {
        id: true,
        leadId: true,
        attempts: true,
        activity: { select: { occurredAt: true } },
      },
    });
    return rows.map(({ activity, ...row }) => ({
      ...row,
      at: activity.occurredAt,
    }));
  }

  /** Reads one message. Never throws and never logs its text. */
  async read(
    brokerageId: string,
    message: Pick<UnreadMessage, 'id' | 'attempts'>,
  ): Promise<ReadOutcome> {
    try {
      return await this.claimAndRun(brokerageId, message.id, message.attempts);
    } catch (error: unknown) {
      this.logger.error(
        `Unexpected error during M1 analysisId=${message.id}: ${
          error instanceof Error ? error.name : 'unknown'
        }`,
      );
      return {
        result: 'UNREAD',
        code: 'internal_error',
        attempts: message.attempts + 1,
        needsFixing: false,
      };
    }
  }

  /** A short hiccup of a model is common, so an unread message gets one more try. */
  async readWithOneRetry(
    brokerageId: string,
    message: Pick<UnreadMessage, 'id' | 'attempts'>,
    isStopping: () => boolean,
  ): Promise<ReadOutcome> {
    const first = await this.read(brokerageId, message);
    if (first.result !== 'UNREAD' || first.needsFixing || isStopping()) {
      return first;
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    return this.read(brokerageId, { id: message.id, attempts: first.attempts });
  }

  /**
   * Claims attempt expectedAttempts + 1 with a conditional update (so two workers never both call
   * M1 for one row), builds the request and runs it.
   */
  private async claimAndRun(
    brokerageId: string,
    analysisId: string,
    expectedAttempts: number,
  ): Promise<ReadOutcome> {
    const attemptNumber = expectedAttempts + 1;
    const request = await this.prisma.tenantTransactionFor(
      brokerageId,
      async (tx): Promise<M1AnalyzeRequest | 'missing' | null> => {
        const claimed = await tx.messageAnalysis.updateMany({
          where: {
            id: analysisId,
            status: MessageAnalysisStatus.PENDING,
            attempts: expectedAttempts,
          },
          data: { attempts: attemptNumber },
        });
        if (claimed.count === 0) {
          return null;
        }

        const analysis = await tx.messageAnalysis.findUniqueOrThrow({
          where: { id: analysisId },
          select: {
            activity: {
              select: {
                id: true,
                leadId: true,
                content: true,
                occurredAt: true,
                createdAt: true,
                user: { select: { fullName: true } },
                lead: {
                  select: {
                    fullName: true,
                    assignedTo: { select: { fullName: true } },
                  },
                },
              },
            },
          },
        });
        const activity = analysis.activity;
        if (!activity.content || !activity.content.trim()) {
          await tx.messageAnalysis.update({
            where: { id: analysisId },
            data: {
              status: MessageAnalysisStatus.FAILED,
              lastError: 'missing_content',
            },
          });
          return 'missing';
        }

        return {
          conversation_id: activity.leadId,
          message_id: activity.id,
          sender: 'client',
          text: activity.content.trim(),
          context: await this.loadRecentContext(tx, activity),
          redact_terms: buildRedactTerms([
            activity.lead.fullName,
            activity.user.fullName,
            activity.lead.assignedTo?.fullName,
          ]),
          timestamp: activity.occurredAt.toISOString(),
        };
      },
    );

    if (request === null) {
      return { result: 'TAKEN' };
    }
    if (request === 'missing') {
      return { result: 'FAILED' };
    }
    return this.executeAttempt(brokerageId, analysisId, attemptNumber, request);
  }

  private async loadRecentContext(
    tx: Prisma.TransactionClient,
    activity: {
      id: string;
      leadId: string;
      occurredAt: Date;
      createdAt: Date;
    },
  ): Promise<M1ContextMessage[]> {
    const prevRows = await tx.activity.findMany({
      where: {
        leadId: activity.leadId,
        type: ActivityType.WHATSAPP,
        id: { not: activity.id },
        content: { not: null },
        OR: [
          { occurredAt: { lt: activity.occurredAt } },
          {
            occurredAt: activity.occurredAt,
            OR: [
              { createdAt: { lt: activity.createdAt } },
              { createdAt: activity.createdAt, id: { lt: activity.id } },
            ],
          },
        ],
      },
      orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      take: M1_CONTEXT_LIMIT * 2,
      select: {
        direction: true,
        content: true,
      },
    });

    return prevRows
      .filter((r): r is { direction: ActivityDirection; content: string } =>
        Boolean(r.content && r.content.trim().length > 0),
      )
      .slice(0, M1_CONTEXT_LIMIT)
      .reverse()
      .map((r) => ({
        role: r.direction === ActivityDirection.INBOUND ? 'client' : 'broker',
        text: r.content.trim(),
      }));
  }

  private async executeAttempt(
    brokerageId: string,
    analysisId: string,
    attempt: number,
    request: M1AnalyzeRequest,
  ): Promise<ReadOutcome> {
    let result: M1AnalysisResult;
    try {
      result = await this.m1Client.analyze(request, analysisId);
    } catch (error: unknown) {
      return this.handleFailure(brokerageId, analysisId, attempt, error);
    }

    const saved = await this.finishAttempt(
      brokerageId,
      analysisId,
      attempt,
      {
        status: MessageAnalysisStatus.DONE,
        lastError: null,
        traceId: result.trace_id,
        intents: result.intents,
        intentScores: result.intent_scores as Prisma.InputJsonValue,
        slots: result.slots as unknown as Prisma.InputJsonValue,
        abstained: result.abstained,
        abstainReason: result.abstain_reason,
        warnings: result.warnings,
        modelVersion: result.model_version,
        normalizerVersion: result.normalizer_version,
        calibrationVersion: result.calibration_version,
        intentProvider: result.intent_provider,
        intentProviderVersion: result.intent_provider_version,
      },
      !result.abstained && result.intents.includes('broker_complaint'),
    );
    this.logger.log(
      `M1 analysis ${saved ? 'DONE' : 'ignored as stale'} analysisId=${analysisId} traceId=${result.trace_id} abstained=${result.abstained}`,
    );
    return saved
      ? {
          result: 'DONE',
          providers: {
            intents: result.intent_provider_version,
            slots: result.model_version,
          },
        }
      : { result: 'TAKEN' };
  }

  private async handleFailure(
    brokerageId: string,
    analysisId: string,
    attempt: number,
    error: unknown,
  ): Promise<ReadOutcome> {
    if (error instanceof M1UnavailableError) {
      this.logger.warn(
        `M1 unavailable analysisId=${analysisId} code=${error.code}`,
      );
      // An outage is not the message's fault, so it gets its attempt back
      await this.finishAttempt(brokerageId, analysisId, attempt, {
        attempts: attempt - 1,
        lastError: error.code,
      });
      return {
        result: 'UNREAD',
        code: error.code,
        attempts: attempt - 1,
        needsFixing: error.needsFixing,
      };
    }
    if (!(
      error instanceof M1TransportError || error instanceof M1RejectedError
    )) {
      throw error;
    }
    const isFinal =
      error instanceof M1RejectedError || attempt >= M1_MAX_ATTEMPTS;
    this.logger.warn(
      `M1 failed analysisId=${analysisId} attempt=${attempt} reason=${error.reason} final=${isFinal}`,
    );
    await this.finishAttempt(brokerageId, analysisId, attempt, {
      status: isFinal
        ? MessageAnalysisStatus.FAILED
        : MessageAnalysisStatus.PENDING,
      lastError: error.reason,
    });
    return isFinal
      ? { result: 'FAILED' }
      : {
          result: 'UNREAD',
          code: `m1_${error.reason}`,
          attempts: attempt,
          needsFixing: false,
        };
  }

  /** Fenced to this attempt: a stale worker must not overwrite a newer result. */
  private async finishAttempt(
    brokerageId: string,
    analysisId: string,
    attempt: number,
    data: Prisma.MessageAnalysisUpdateManyMutationInput,
    hasComplaint = false,
  ): Promise<boolean> {
    const { count } = await this.prisma.tenantTransactionFor(
      brokerageId,
      async (tx) => {
        const updated = await tx.messageAnalysis.updateMany({
          where: {
            id: analysisId,
            status: MessageAnalysisStatus.PENDING,
            attempts: attempt,
          },
          data,
        });
        if (updated.count > 0 && hasComplaint) {
          await this.alertTeamLeader(tx, brokerageId, analysisId);
        }
        return updated;
      },
    );
    return count > 0;
  }

  /** A complaint about a broker goes to their team leader, once per message. */
  private async alertTeamLeader(
    tx: Prisma.TransactionClient,
    brokerageId: string,
    analysisId: string,
  ): Promise<void> {
    const { activityId, lead } = await tx.messageAnalysis.findUniqueOrThrow({
      where: { id: analysisId },
      select: {
        activityId: true,
        lead: {
          select: {
            id: true,
            fullName: true,
            assignedToId: true,
            assignedTo: {
              select: {
                fullName: true,
                team: { select: { leaderId: true } },
              },
            },
          },
        },
      },
    });
    const leaderId = lead.assignedTo?.team?.leaderId;
    if (!leaderId || leaderId === lead.assignedToId) {
      return;
    }
    await tx.notification.createMany({
      data: [
        {
          brokerageId,
          userId: leaderId,
          type: NotificationType.BROKER_COMPLAINT,
          title: 'A client may have complained',
          body: `${lead.fullName} about ${lead.assignedTo?.fullName}`,
          leadId: lead.id,
          dedupeKey: `broker-complaint:${activityId}`,
        },
      ],
      skipDuplicates: true,
    });
  }
}
