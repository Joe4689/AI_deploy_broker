import { jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { LeadRotationService } from './lead-rotation.service';
import { ROTATION_CRON_NAME, RotationScheduler } from './rotation.scheduler';

describe('RotationScheduler', () => {
  let leadRotationService: jest.Mocked<LeadRotationService>;
  let schedulerRegistry: SchedulerRegistry;
  let addCronJobMock: ReturnType<typeof jest.fn>;
  let deleteCronJobMock: ReturnType<typeof jest.fn>;

  beforeEach(() => {
    leadRotationService = {
      rotateExpiredLeads: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<LeadRotationService>;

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

  it('does NOT register the rotation cron when NOTIFICATIONS_SCHEDULER_ENABLED is false', () => {
    const configService = {
      get: jest.fn().mockReturnValue(false),
    } as unknown as ConfigService;

    const scheduler = new RotationScheduler(
      leadRotationService,
      configService,
      schedulerRegistry,
    );

    scheduler.onModuleInit();

    expect(addCronJobMock).not.toHaveBeenCalled();
  });

  it('registers and cleans up the rotation cron when NOTIFICATIONS_SCHEDULER_ENABLED is true', async () => {
    const configService = {
      get: jest.fn().mockReturnValue(true),
    } as unknown as ConfigService;

    const scheduler = new RotationScheduler(
      leadRotationService,
      configService,
      schedulerRegistry,
    );

    scheduler.onModuleInit();

    expect(addCronJobMock).toHaveBeenCalledTimes(1);
    expect(addCronJobMock).toHaveBeenCalledWith(
      ROTATION_CRON_NAME,
      expect.anything(),
    );

    await scheduler.onModuleDestroy();
    expect(deleteCronJobMock).toHaveBeenCalledWith(ROTATION_CRON_NAME);
  });
});
