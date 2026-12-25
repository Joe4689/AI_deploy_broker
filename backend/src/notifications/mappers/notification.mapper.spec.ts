import { NotificationType } from '@prisma/client';
import { NotificationMapper, NotificationWithLead } from './notification.mapper';

describe('NotificationMapper', () => {
  let mapper: NotificationMapper;

  beforeEach(() => {
    mapper = new NotificationMapper();
  });

  it('maps entity to NotificationDto and hides internal fields (dedupeKey, brokerageId, userId)', () => {
    const entity: NotificationWithLead = {
      id: 'cnotif123456789012345678',
      brokerageId: 'brk-cairo',
      userId: 'usr-broker-1',
      type: NotificationType.FOLLOW_UP_DUE,
      title: 'Follow-up due',
      body: 'CALL with Ahmed Hassan at 14:30',
      leadId: 'lead-1',
      lead: {
        id: 'lead-1',
        fullName: 'Ahmed Hassan',
      },
      entityId: 'fu-1',
      dedupeKey: 'FOLLOW_UP_DUE:fu-1:2026-10-24T12:00:00.000Z',
      readAt: null,
      createdAt: new Date('2026-10-24T10:00:00.000Z'),
    };

    const dto = mapper.toDto(entity);

    expect(dto).toEqual({
      id: 'cnotif123456789012345678',
      type: NotificationType.FOLLOW_UP_DUE,
      title: 'Follow-up due',
      body: 'CALL with Ahmed Hassan at 14:30',
      lead: {
        id: 'lead-1',
        fullName: 'Ahmed Hassan',
      },
      entityId: 'fu-1',
      readAt: null,
      createdAt: new Date('2026-10-24T10:00:00.000Z'),
    });

    // Explicit check that internal fields are not leaked
    expect('dedupeKey' in dto).toBe(false);
    expect('brokerageId' in dto).toBe(false);
    expect('userId' in dto).toBe(false);
  });

  it('handles null lead and null entityId cleanly', () => {
    const entity: NotificationWithLead = {
      id: 'cnotif999999999999999999',
      brokerageId: 'brk-cairo',
      userId: 'usr-broker-2',
      type: NotificationType.LEAD_WITHDRAWN,
      title: 'Lead withdrawn',
      body: 'Lead was withdrawn',
      leadId: null,
      lead: null,
      entityId: null,
      dedupeKey: 'LEAD_WITHDRAWN:lead-999',
      readAt: new Date('2026-10-24T11:00:00.000Z'),
      createdAt: new Date('2026-10-24T10:00:00.000Z'),
    };

    const dto = mapper.toDto(entity);

    expect(dto.lead).toBeNull();
    expect(dto.entityId).toBeNull();
    expect(dto.readAt).toEqual(new Date('2026-10-24T11:00:00.000Z'));
  });
});
