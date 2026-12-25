import { jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { M1_RETRY_CRON_NAME, M1RetryScheduler } from './m1-retry.scheduler';
import { MessageAnalysisService } from './message-analysis.service';

describe('M1RetryScheduler', () => {
  let messageAnalysisService: jest.Mocked<MessageAnalysisService>;
  let schedulerRegistry: SchedulerRegistry;
  let addCronJobMock: ReturnType<typeof jest.fn>;
  let deleteCronJobMock: ReturnType<typeof jest.fn>;

  beforeEach(() => {
    messageAnalysisService = {
      retryPending: jest
        .fn<() => Promise<void>>()
        .mockResolvedValue(undefined),
    } as unknown as jest.Mocked<MessageAnalysisService>;

    const createdJobs: { stop: () => void }[] = [];
    addCronJobMock = jest.fn((_name: string, job: { stop: () => void }) => {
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

  it('does NOT register the M1 retry cron when NOTIFICATIONS_SCHEDULER_ENABLED is false', () => {
    const configService = {
      get: jest.fn().mockReturnValue(false),
    } as unknown as ConfigService;

    const scheduler = new M1RetryScheduler(
      messageAnalysisService,
      configService,
      schedulerRegistry,
    );

    scheduler.onModuleInit();

    expect(addCronJobMock).not.toHaveBeenCalled();
  });

  it('registers and cleans up the M1 retry cron when NOTIFICATIONS_SCHEDULER_ENABLED is true', async () => {
    const configService = {
      get: jest.fn().mockReturnValue(true),
    } as unknown as ConfigService;

    const scheduler = new M1RetryScheduler(
      messageAnalysisService,
      configService,
      schedulerRegistry,
    );

    scheduler.onModuleInit();

    expect(addCronJobMock).toHaveBeenCalledTimes(1);
    expect(addCronJobMock).toHaveBeenCalledWith(
      M1_RETRY_CRON_NAME,
      expect.anything(),
    );

    await scheduler.onModuleDestroy();
    expect(deleteCronJobMock).toHaveBeenCalledWith(M1_RETRY_CRON_NAME);
  });
});
