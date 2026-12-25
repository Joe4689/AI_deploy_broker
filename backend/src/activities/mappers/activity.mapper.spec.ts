import {
  ActivityDirection,
  ActivityType,
  CallOutcome,
  MessageAnalysisStatus,
} from '@prisma/client';
import { ActivityMapper, ActivityPrismaEntity } from './activity.mapper';

describe('ActivityMapper', () => {
  let mapper: ActivityMapper;

  beforeEach(() => {
    mapper = new ActivityMapper();
  });

  it('maps Activity entity to ActivityDto and excludes internal sensitive fields', () => {
    const entity: ActivityPrismaEntity = {
      id: 'act-1',
      brokerageId: 'brk-secret-id',
      leadId: 'lead-1',
      userId: 'usr-1',
      type: ActivityType.CALL,
      direction: ActivityDirection.OUTBOUND,
      callOutcome: CallOutcome.ANSWERED,
      durationSeconds: 120,
      content: 'Discussed pricing',
      fromStatus: null,
      toStatus: null,
      occurredAt: new Date('2026-10-24T10:00:00Z'),
      createdAt: new Date('2026-10-24T10:01:00Z'),
      user: {
        id: 'usr-1',
        fullName: 'Agent Tarek',
      },
    };

    const dto = mapper.toDto(entity);

    expect(dto.id).toBe('act-1');
    expect(dto.type).toBe(ActivityType.CALL);
    expect(dto.direction).toBe(ActivityDirection.OUTBOUND);
    expect(dto.callOutcome).toBe(CallOutcome.ANSWERED);
    expect(dto.durationSeconds).toBe(120);
    expect(dto.content).toBe('Discussed pricing');
    expect(dto.user).toEqual({ id: 'usr-1', fullName: 'Agent Tarek' });

    // Verify sensitive/internal fields are not present on ActivityDto
    const keys = Object.keys(dto);
    expect(keys).not.toContain('brokerageId');
    expect(keys).not.toContain('userId');
    expect(keys).not.toContain('leadId');
  });

  it('toCreateResponseDto appends lead summary', () => {
    const entity: ActivityPrismaEntity = {
      id: 'act-1',
      brokerageId: 'brk-1',
      leadId: 'lead-1',
      userId: 'usr-1',
      type: ActivityType.NOTE,
      direction: ActivityDirection.OUTBOUND,
      callOutcome: null,
      durationSeconds: null,
      content: 'Internal note',
      fromStatus: null,
      toStatus: null,
      occurredAt: new Date('2026-10-24T10:00:00Z'),
      createdAt: new Date('2026-10-24T10:01:00Z'),
      user: {
        id: 'usr-1',
        fullName: 'Agent Tarek',
      },
    };

    const leadSummary = {
      id: 'lead-1',
      status: 'CONTACTED' as any,
      lastContactedAt: new Date('2026-10-24T10:00:00Z'),
      nextFollowUpAt: null,
    };

    const res = mapper.toCreateResponseDto(entity, leadSummary);
    expect(res.id).toBe('act-1');
    expect(res.lead).toEqual(leadSummary);
    expect(res.aiAnalysis).toBeNull();

    const aiAnalysis = {
      id: 'ma-1',
      status: MessageAnalysisStatus.DONE,
      needsReview: false,
    };
    const inboundRes = mapper.toCreateResponseDto(
      { ...entity, type: ActivityType.WHATSAPP, direction: ActivityDirection.INBOUND },
      leadSummary,
      aiAnalysis,
    );
    expect(inboundRes.direction).toBe(ActivityDirection.INBOUND);
    expect(inboundRes.aiAnalysis).toEqual(aiAnalysis);
  });

  it('maps LEAD_REASSIGNED and LEAD_WITHDRAWN with fromUser and toUser without leaking raw IDs', () => {
    const reassignedEntity: ActivityPrismaEntity = {
      id: 'act-2',
      brokerageId: 'brk-1',
      leadId: 'lead-1',
      userId: 'usr-tl',
      type: ActivityType.LEAD_REASSIGNED,
      direction: ActivityDirection.OUTBOUND,
      callOutcome: null,
      durationSeconds: null,
      content: 'Reassigned to senior broker',
      fromStatus: null,
      toStatus: null,
      occurredAt: new Date('2026-11-27T10:00:00Z'),
      createdAt: new Date('2026-11-27T10:00:00Z'),
      user: { id: 'usr-tl', fullName: 'Tarek Nabil' },
      fromUser: { id: 'usr-1', fullName: 'Amr Hassan' },
      toUser: { id: 'usr-2', fullName: 'Salma Mahmoud' },
    };

    const reassignedDto = mapper.toDto(reassignedEntity);
    expect(reassignedDto.type).toBe(ActivityType.LEAD_REASSIGNED);
    expect(reassignedDto.content).toBe('Reassigned to senior broker');
    expect(reassignedDto.fromUser).toEqual({
      id: 'usr-1',
      fullName: 'Amr Hassan',
    });
    expect(reassignedDto.toUser).toEqual({
      id: 'usr-2',
      fullName: 'Salma Mahmoud',
    });
    expect(Object.keys(reassignedDto)).not.toContain('fromUserId');
    expect(Object.keys(reassignedDto)).not.toContain('toUserId');

    const withdrawnEntity: ActivityPrismaEntity = {
      ...reassignedEntity,
      id: 'act-3',
      type: ActivityType.LEAD_WITHDRAWN,
      content: 'Fresh lead lifetime expired',
    };
    const withdrawnDto = mapper.toDto(withdrawnEntity);
    expect(withdrawnDto.type).toBe(ActivityType.LEAD_WITHDRAWN);
    expect(withdrawnDto.fromUser).toEqual({
      id: 'usr-1',
      fullName: 'Amr Hassan',
    });
    expect(withdrawnDto.toUser).toEqual({
      id: 'usr-2',
      fullName: 'Salma Mahmoud',
    });
  });
});
