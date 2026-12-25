import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { LeadRotationService } from './lead-rotation.service';

export const ROTATION_CRON_NAME = 'team_rotate_expired_fresh_leads';

@Injectable()
export class RotationScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RotationScheduler.name);
  private readonly isEnabled: boolean;

  constructor(
    private readonly leadRotationService: LeadRotationService,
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
        'Lead rotation scheduler is disabled (NOTIFICATIONS_SCHEDULER_ENABLED=false)',
      );
      return;
    }

    const rotationJob = new CronJob('*/5 * * * *', () =>
      this.runJob('expired fresh lead rotation', () =>
        this.leadRotationService.rotateExpiredLeads(new Date()),
      ),
    );
    this.schedulerRegistry.addCronJob(ROTATION_CRON_NAME, rotationJob);
    rotationJob.start();

    this.logger.log(
      'Lead rotation scheduler initialized with 5-minute rotation cron',
    );
  }

  async onModuleDestroy() {
    try {
      if (this.schedulerRegistry.doesExist('cron', ROTATION_CRON_NAME)) {
        await this.schedulerRegistry.getCronJob(ROTATION_CRON_NAME).stop();
        this.schedulerRegistry.deleteCronJob(ROTATION_CRON_NAME);
      }
    } catch {}
  }

  /** Fires a scheduled task without awaiting it, logging (never throwing) on failure. */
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
