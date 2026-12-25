import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { NotificationsService } from './notifications.service';

export const REMINDER_CRON_NAME = 'notifications_generate_due_reminders';
export const PURGE_CRON_NAME = 'notifications_purge_old';

@Injectable()
export class ReminderScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReminderScheduler.name);
  private readonly isEnabled: boolean;

  constructor(
    private readonly notificationsService: NotificationsService,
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
        'Notification reminder scheduler is disabled (NOTIFICATIONS_SCHEDULER_ENABLED=false)',
      );
      return;
    }

    // 1. Every 5 minutes: generate due reminders
    const reminderJob = new CronJob('*/5 * * * *', () =>
      this.runJob('reminder generation', () =>
        this.notificationsService.generateDueReminders(new Date()),
      ),
    );
    this.schedulerRegistry.addCronJob(REMINDER_CRON_NAME, reminderJob);
    reminderJob.start();

    // 2. Daily 03:00 Africa/Cairo: purge notifications > 90 days
    const purgeJob = new CronJob(
      '0 3 * * *',
      () =>
        this.runJob('notification purge', () =>
          this.notificationsService.purgeOld(new Date()),
        ),
      null,
      false,
      'Africa/Cairo',
    );
    this.schedulerRegistry.addCronJob(PURGE_CRON_NAME, purgeJob);
    purgeJob.start();

    this.logger.log(
      'Notification reminder scheduler initialized with 5-minute reminder and daily 03:00 Cairo purge crons',
    );
  }

  async onModuleDestroy() {
    for (const name of [REMINDER_CRON_NAME, PURGE_CRON_NAME]) {
      try {
        if (this.schedulerRegistry.doesExist('cron', name)) {
          await this.schedulerRegistry.getCronJob(name).stop();
          this.schedulerRegistry.deleteCronJob(name);
        }
      } catch {}
    }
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
