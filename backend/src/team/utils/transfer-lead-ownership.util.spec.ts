import { jest } from '@jest/globals';
import { NotificationType } from '@prisma/client';
import { NotificationsService } from '../../notifications/notifications.service';
import { notifyOwnershipChange } from './transfer-lead-ownership.util';

describe('notifyOwnershipChange', () => {
  const change = {
    activityId: 'act-1',
    leadId: 'lead-1',
    leadName: 'Ahmed Zaki',
    fromUserId: 'usr-1',
    toUserId: 'usr-2',
    kind: 'LEAD_REASSIGNED' as const,
  };

  it('does not throw when a notification fails, and still sends the other one', async () => {
    const notify = jest
      .fn<NotificationsService['notify']>()
      .mockRejectedValueOnce(new Error('db down'))
      .mockResolvedValueOnce(undefined);
    const notifications = { notify } as unknown as NotificationsService;

    await expect(
      notifyOwnershipChange(notifications, 'brk-1', change),
    ).resolves.toBeUndefined();

    expect(notify).toHaveBeenCalledTimes(2);
    expect(notify.mock.calls[1][0]).toMatchObject({
      userId: 'usr-1',
      type: NotificationType.LEAD_REASSIGNED_AWAY,
      body: 'Lead Ahmed Zaki was reassigned to another team member',
      dedupeKey: 'ownership:act-1',
    });
  });

  it('uses the leftTeam wording variant for the old owner when leftTeam is true', async () => {
    const notify = jest
      .fn<NotificationsService['notify']>()
      .mockResolvedValue(undefined);
    const notifications = { notify } as unknown as NotificationsService;

    await notifyOwnershipChange(notifications, 'brk-1', change, {
      leftTeam: true,
    });

    expect(notify).toHaveBeenCalledTimes(2);
    expect(notify.mock.calls[1][0]).toMatchObject({
      userId: 'usr-1',
      type: NotificationType.LEAD_REASSIGNED_AWAY,
      body: 'Lead Ahmed Zaki was reassigned by your team leader',
    });
  });
});
