import { jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { NotificationsService } from './notifications.service';
import {
  PURGE_CRON_NAME,
  REMINDER_CRON_NAME,
  ReminderScheduler,
} from './reminder.scheduler';

describe('ReminderScheduler', () => {
  let notificationsService: jest.Mocked<NotificationsService>;
  let schedulerRegistry: SchedulerRegistry;
  let addCronJobMock: ReturnType<typeof jest.fn>;
  let deleteCronJobMock: ReturnType<typeof jest.fn>;

  beforeEach(() => {
    notificationsService = {
      generateDueReminders: jest.fn().mockResolvedValue(undefined),
      purgeOld: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<NotificationsService>;

    const createdJobs: { stop: () => void }[] = [];
    addCronJobMock = jest.fn((name: string, job: { stop: () => void }) => {
      createdJobs.push(job);
    });
    deleteCronJobMock = jest.fn();

    schedulerRegistry = {
      addCronJob: addCronJobMock,
      doesExist: jest.fn().mockReturnValue(true),
      getCronJob: jest.fn(() => ({
        stop: () => {
          createdJobs.forEach((j) => j.stop());
        },
      })),
      deleteCronJob: deleteCronJobMock,
    } as unknown as SchedulerRegistry;
  });

  it('does NOT register any cron jobs when NOTIFICATIONS_SCHEDULER_ENABLED is false', () => {
    const configService = {
      get: jest.fn().mockReturnValue(false),
    } as unknown as ConfigService;

    const scheduler = new ReminderScheduler(
      notificationsService,
      configService,
      schedulerRegistry,
    );

    scheduler.onModuleInit();

    expect(addCronJobMock).not.toHaveBeenCalled();
  });

  it('registers reminder and purge cron jobs when NOTIFICATIONS_SCHEDULER_ENABLED is true', async () => {
    const configService = {
      get: jest.fn().mockReturnValue(true),
    } as unknown as ConfigService;

    const scheduler = new ReminderScheduler(
      notificationsService,
      configService,
      schedulerRegistry,
    );

    scheduler.onModuleInit();

    expect(addCronJobMock).toHaveBeenCalledTimes(2);
    expect(addCronJobMock).toHaveBeenCalledWith(
      REMINDER_CRON_NAME,
      expect.anything(),
    );
    expect(addCronJobMock).toHaveBeenCalledWith(
      PURGE_CRON_NAME,
      expect.anything(),
    );

    await scheduler.onModuleDestroy();
    expect(deleteCronJobMock).toHaveBeenCalledWith(REMINDER_CRON_NAME);
    expect(deleteCronJobMock).toHaveBeenCalledWith(PURGE_CRON_NAME);
  });
});
