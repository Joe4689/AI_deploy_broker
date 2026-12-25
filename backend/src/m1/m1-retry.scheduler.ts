import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { MessageAnalysisService } from './message-analysis.service';

export const M1_RETRY_CRON_NAME = 'm1_retry_pending_analyses';

@Injectable()
export class M1RetryScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(M1RetryScheduler.name);
  private readonly isEnabled: boolean;

  constructor(
    private readonly messageAnalysisService: MessageAnalysisService,
    private readonly configService: ConfigService,
    private readonly schedulerRegistry: SchedulerRegistry,
  ) {
    this.isEnabled = this.configService.get<boolean>(
      'NOTIFICATIONS_SCHEDULER_ENABLED',
      true,
    );
  }

  onModuleInit() {
    if (!this.isEnabled) {
      this.logger.log(
        'M1 retry scheduler is disabled (NOTIFICATIONS_SCHEDULER_ENABLED=false)',
      );
      return;
    }

    const retryJob = new CronJob('*/5 * * * *', () =>
      this.runJob('pending M1 analysis retry', () =>
        this.messageAnalysisService.retryPending(new Date()),
      ),
    );
    this.schedulerRegistry.addCronJob(M1_RETRY_CRON_NAME, retryJob);
    retryJob.start();

    this.logger.log(
      'M1 retry scheduler initialized with 5-minute retry cron',
    );
  }

  async onModuleDestroy() {
    try {
      if (this.schedulerRegistry.doesExist('cron', M1_RETRY_CRON_NAME)) {
        await this.schedulerRegistry.getCronJob(M1_RETRY_CRON_NAME).stop();
        this.schedulerRegistry.deleteCronJob(M1_RETRY_CRON_NAME);
      }
    } catch {}
  }

  private runJob(jobDescription: string, task: () => Promise<void>): void {
    void task().catch((err: unknown) => {
      this.logger.error(
        `Error executing scheduled ${jobDescription}: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    });
  }
}
