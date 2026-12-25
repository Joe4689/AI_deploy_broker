import { Injectable, Logger } from '@nestjs/common';
import {
  ActivityDirection,
  ActivityType,
  MessageAnalysisStatus,
  Prisma,
} from '@prisma/client';
import { BrokeragesDirectory } from '../prisma/brokerages-directory.service';
import { PrismaService } from '../prisma/prisma.service';
import { M1Client } from './m1.client';
import {
  AiAnalysisSummary,
  M1_CONTEXT_LIMIT,
  M1_MAX_ATTEMPTS,
  M1_RETRY_AGE_MS,
  M1_STALE_CLAIM_MS,
  M1AnalyzeRequest,
  M1ContextMessage,
  M1RejectedError,
  M1TransportError,
} from './m1.types';
import { buildRedactTerms } from './redact-terms';

const RETRY_BATCH_CAP = 50;

@Injectable()
export class MessageAnalysisService {
  // Logs carry ids, reasons and error names only: error messages can echo client text
  private readonly logger = new Logger(MessageAnalysisService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly brokeragesDirectory: BrokeragesDirectory,
    private readonly m1Client: M1Client,
  ) {}

  /**
   * Creates the PENDING row inside the caller's activity transaction, so a committed inbound
   * message always has an analysis the retry job can pick up. Returns null when M1 is off.
   */
  async createPending(
    tx: Prisma.TransactionClient,
    data: { brokerageId: string; leadId: string; activityId: string },
  ): Promise<string | null> {
    if (!this.m1Client.isConfigured()) {
      return null;
    }
    const analysis = await tx.messageAnalysis.create({
      data: { ...data, status: MessageAnalysisStatus.PENDING, attempts: 0 },
      select: { id: true },
    });
    return analysis.id;
  }

  /**
   * Runs the first M1 attempt for a row created by createPending, after the activity committed.
   * Never throws into the caller's activity request and never logs raw message text.
   */
  async analyzeActivity(
    brokerageId: string,
    analysisId: string,
  ): Promise<AiAnalysisSummary> {
    const pending: AiAnalysisSummary = {
      id: analysisId,
      status: MessageAnalysisStatus.PENDING,
      needsReview: false,
    };
    try {
      return (await this.claimAndRun(brokerageId, analysisId, 0)) ?? pending;
    } catch (error: unknown) {
      this.logger.error(
        `Failed to start analysis analysisId=${analysisId}: ${
          error instanceof Error ? error.name : 'unknown'
        }`,
      );
      return pending;
    }
  }

  /**
   * Retries PENDING analyses older than 1 minute with attempts < 3 across active brokerages,
   * and fails claims that were abandoned on their last attempt.
   */
  async retryPending(now: Date = new Date()): Promise<void> {
    if (!this.m1Client.isConfigured()) {
      return;
    }

    const activeBrokerageIds = await this.brokeragesDirectory.listActiveIds();

    for (const brokerageId of activeBrokerageIds) {
      try {
        await this.retryForBrokerage(brokerageId, now);
      } catch (error: unknown) {
        this.logger.error(
          `Failed to retry pending analyses for brokerage=${brokerageId}: ${
            error instanceof Error ? error.name : 'unknown'
          }`,
        );
      }
    }
  }

  private async retryForBrokerage(
    brokerageId: string,
    now: Date,
  ): Promise<void> {
    const candidates = await this.prisma.tenantTransactionFor(
      brokerageId,
      async (tx) => {
        // Last attempt claimed but never finished (process died): no more calls, just fail it
        await tx.messageAnalysis.updateMany({
          where: {
            status: MessageAnalysisStatus.PENDING,
            attempts: { gte: M1_MAX_ATTEMPTS },
            updatedAt: { lt: new Date(now.getTime() - M1_STALE_CLAIM_MS) },
          },
          data: {
            status: MessageAnalysisStatus.FAILED,
            lastError: 'abandoned',
          },
        });
        return tx.messageAnalysis.findMany({
          where: {
            status: MessageAnalysisStatus.PENDING,
            attempts: { lt: M1_MAX_ATTEMPTS },
            updatedAt: { lt: new Date(now.getTime() - M1_RETRY_AGE_MS) },
          },
          orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
          take: RETRY_BATCH_CAP,
          select: { id: true, attempts: true },
        });
      },
    );

    for (const candidate of candidates) {
      await this.claimAndRun(brokerageId, candidate.id, candidate.attempts);
    }
  }

  /**
   * Claims attempt expectedAttempts + 1 with a conditional update (so two workers never both call
   * M1 for one row), builds the request and runs it. Returns null if another worker claimed it.
   */
  private async claimAndRun(
    brokerageId: string,
    analysisId: string,
    expectedAttempts: number,
  ): Promise<AiAnalysisSummary | null> {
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
      return null;
    }
    if (request === 'missing') {
      return {
        id: analysisId,
        status: MessageAnalysisStatus.FAILED,
        needsReview: false,
      };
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
    attemptNumber: number,
    request: M1AnalyzeRequest,
  ): Promise<AiAnalysisSummary> {
    try {
      const result = await this.m1Client.analyze(request, analysisId);

      // Fenced to this attempt: a stale worker must not overwrite a newer result
      const { count } = await this.prisma.tenantTransactionFor(
        brokerageId,
        (tx) =>
          tx.messageAnalysis.updateMany({
            where: {
              id: analysisId,
              status: MessageAnalysisStatus.PENDING,
              attempts: attemptNumber,
            },
            data: {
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
          }),
      );

      if (count === 0) {
        this.logger.warn(
          `Stale M1 result ignored analysisId=${analysisId} attempt=${attemptNumber} traceId=${result.trace_id}`,
        );
        return {
          id: analysisId,
          status: MessageAnalysisStatus.PENDING,
          needsReview: false,
        };
      }

      this.logger.log(
        `M1 analysis DONE analysisId=${analysisId} traceId=${result.trace_id} abstained=${result.abstained}`,
      );

      return {
        id: analysisId,
        status: MessageAnalysisStatus.DONE,
        needsReview: result.abstained,
      };
    } catch (error: unknown) {
      if (error instanceof M1TransportError) {
        const nextStatus =
          attemptNumber >= M1_MAX_ATTEMPTS
            ? MessageAnalysisStatus.FAILED
            : MessageAnalysisStatus.PENDING;

        this.logger.warn(
          `M1 transport error analysisId=${analysisId} attempt=${attemptNumber} status=${nextStatus} reason=${error.reason}`,
        );

        await this.safePersistFailure(
          brokerageId,
          analysisId,
          attemptNumber,
          nextStatus,
          error.reason,
        );

        return {
          id: analysisId,
          status: nextStatus,
          needsReview: false,
        };
      }

      if (error instanceof M1RejectedError) {
        this.logger.warn(
          `M1 rejected analysisId=${analysisId} attempt=${attemptNumber} reason=${error.reason}`,
        );

        await this.safePersistFailure(
          brokerageId,
          analysisId,
          attemptNumber,
          MessageAnalysisStatus.FAILED,
          error.reason,
        );

        return {
          id: analysisId,
          status: MessageAnalysisStatus.FAILED,
          needsReview: false,
        };
      }

      this.logger.error(
        `Unexpected error during M1 analysisId=${analysisId}: ${
          error instanceof Error ? error.name : 'unknown'
        }`,
      );

      return {
        id: analysisId,
        status: MessageAnalysisStatus.PENDING,
        needsReview: false,
      };
    }
  }

  private async safePersistFailure(
    brokerageId: string,
    analysisId: string,
    attemptNumber: number,
    status: MessageAnalysisStatus,
    lastError: string,
  ): Promise<void> {
    try {
      await this.prisma.tenantTransactionFor(brokerageId, (tx) =>
        tx.messageAnalysis.updateMany({
          where: {
            id: analysisId,
            status: MessageAnalysisStatus.PENDING,
            attempts: attemptNumber,
          },
          data: { status, lastError },
        }),
      );
    } catch (persistError: unknown) {
      this.logger.error(
        `Failed to persist M1 failure state for analysisId=${analysisId}: ${
          persistError instanceof Error ? persistError.name : 'unknown'
        }`,
      );
    }
  }
}
