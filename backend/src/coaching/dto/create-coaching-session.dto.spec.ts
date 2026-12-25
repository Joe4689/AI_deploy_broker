import { ValidationPipe } from '@nestjs/common';
import { CoachingTopic } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateCoachingSessionDto } from './create-coaching-session.dto';

describe('CreateCoachingSessionDto (Validation Unit)', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  const futureIso = () =>
    new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  it('accepts a valid coaching session payload', async () => {
    const dto = plainToInstance(CreateCoachingSessionDto, {
      topic: CoachingTopic.CALL_HANDLING,
      notes: '  Focus on qualifying budget early.\nReview call script.  ',
      leadId: 'clh1cairo0001000000000001',
      actionItems: [
        {
          title: '  Listen to 3 recorded calls  ',
          dueAt: futureIso(),
        },
      ],
    });

    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
    expect(dto.notes).toBe(
      'Focus on qualifying budget early.\nReview call script.',
    );
    expect(dto.actionItems?.[0]?.title).toBe('Listen to 3 recorded calls');
  });

  it('rejects 11 action items', async () => {
    const dto = plainToInstance(CreateCoachingSessionDto, {
      topic: CoachingTopic.FOLLOW_UP_DISCIPLINE,
      notes: 'Too many items',
      actionItems: Array.from({ length: 11 }, (_, idx) => ({
        title: `Action item ${idx + 1}`,
        dueAt: futureIso(),
      })),
    });

    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'actionItems')).toBe(true);
  });

  it('rejects notes exceeding 4000 characters (4001 chars)', async () => {
    const dto = plainToInstance(CreateCoachingSessionDto, {
      topic: CoachingTopic.OBJECTION_HANDLING,
      notes: 'a'.repeat(4001),
    });

    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'notes')).toBe(true);
  });

  it('rejects non-ISO dueAt', async () => {
    const dto = plainToInstance(CreateCoachingSessionDto, {
      topic: CoachingTopic.CLOSING,
      notes: 'Review closing checklist',
      actionItems: [
        {
          title: 'Practice closing script',
          dueAt: 'tomorrow at 5pm',
        },
      ],
    });

    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'actionItems')).toBe(true);
  });

  it('rejects unknown coaching topic', async () => {
    const dto = plainToInstance(CreateCoachingSessionDto, {
      topic: 'UNKNOWN_TOPIC',
      notes: 'Some coaching notes',
    });

    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'topic')).toBe(true);
  });

  it('rejects control characters in action item title', async () => {
    const dto = plainToInstance(CreateCoachingSessionDto, {
      topic: CoachingTopic.CRM_USAGE,
      notes: 'Log every call immediately',
      actionItems: [
        {
          title: 'Update CRM\u0000after calls',
          dueAt: futureIso(),
        },
      ],
    });

    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'actionItems')).toBe(true);
  });

  it('rejects non-whitelisted fields', async () => {
    const payload = {
      topic: CoachingTopic.OTHER,
      notes: 'Valid notes',
      teamLeaderId: 'usr-tampered',
      brokerageId: 'brk-tampered',
    };

    await expect(
      pipe.transform(payload, {
        type: 'body',
        metatype: CreateCoachingSessionDto,
      }),
    ).rejects.toThrow();
  });
});
