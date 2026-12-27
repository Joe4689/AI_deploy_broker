import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { M1Client } from '../m1/m1.client';
import {
  MessageAnalysisService,
  UnreadMessage,
} from '../m1/message-analysis.service';
import { PrismaService } from '../prisma/prisma.service';
import { LeadScoresService } from './lead-scores.service';
import { ScoringProvidersDto } from './dto/scoring-run.dto';

// After hours offline, many messages arrive at once
const READERS = 5;

/**
 * Reads a client's WhatsApp message as it arrives, then scores that one lead. What it cannot read, for
 * example while M1 is down, waits for the next press of Score leads.
 */
@Injectable()
export class LiveScoringService implements OnModuleDestroy {
  private readonly logger = new Logger(LiveScoringService.name);
  private readonly waiting: (() => Promise<void>)[] = [];
  private readonly active = new Set<Promise<void>>();
  private stopping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly m1Client: M1Client,
    private readonly messageAnalysisService: MessageAnalysisService,
    private readonly leadScoresService: LeadScoresService,
  ) {}

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    await Promise.all(this.active);
  }

  /** `onChange` is called after each reading, and says if the lead has a new score. Never throws. */
  async readAndScore(
    brokerageId: string,
    leadId: string,
    onChange: (scored: boolean) => void,
  ): Promise<void> {
    if (!this.m1Client.isConfigured()) {
      return;
    }
    try {
      const unread = await this.prisma.tenantTransactionFor(brokerageId, (tx) =>
        this.messageAnalysisService.listUnread(
          tx,
          brokerageId,
          { id: leadId },
          new Date(),
        ),
      );
      await Promise.all(
        unread.map((message) =>
          this.whenFree(() => this.readOne(brokerageId, message, onChange)),
        ),
      );
    } catch (error: unknown) {
      this.logFailure(leadId, error);
    }
  }

  private async readOne(
    brokerageId: string,
    message: UnreadMessage,
    onChange: (scored: boolean) => void,
  ): Promise<void> {
    try {
      const outcome = await this.messageAnalysisService.readWithOneRetry(
        brokerageId,
        message,
        () => this.stopping,
      );
      if (outcome.result === 'UNREAD' || outcome.result === 'TAKEN') {
        return;
      }
      const providers: ScoringProvidersDto | null =
        outcome.result === 'DONE' ? outcome.providers : null;
      // Not scored while another message of the lead is unread. The last reading scores for all
      const scored = await this.leadScoresService.scoreOneLead(
        brokerageId,
        message.leadId,
        providers,
      );
      onChange(scored);
    } catch (error: unknown) {
      this.logFailure(message.leadId, error);
    }
  }

  /** Runs at most READERS jobs at a time, in the order they came. */
  private whenFree(job: () => Promise<void>): Promise<void> {
    return new Promise((resolve) => {
      this.waiting.push(() => job().finally(resolve));
      this.startWaiting();
    });
  }

  private startWaiting(): void {
    while (
      !this.stopping &&
      this.active.size < READERS &&
      this.waiting.length > 0
    ) {
      const work = this.waiting.shift()!().finally(() => {
        this.active.delete(work);
        this.startWaiting();
      });
      this.active.add(work);
    }
  }

  /** Names only: a message could repeat client text. */
  private logFailure(leadId: string, error: unknown): void {
    this.logger.error(
      `Live scoring failed leadId=${leadId}: ${error instanceof Error ? error.name : 'unknown'}`,
    );
  }
}
