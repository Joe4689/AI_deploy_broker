import { ValidationPipe } from '@nestjs/common';
import { ActivityDirection, ActivityType, CallOutcome } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateActivityDto } from './create-activity.dto';

describe('CreateActivityDto Validation', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  describe('Type-dependent rules', () => {
    it('accepts valid CALL activity with required callOutcome and optional durationSeconds', async () => {
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.CALL,
        callOutcome: CallOutcome.ANSWERED,
        durationSeconds: 180,
      });
      const errors = await validate(dto);
      expect(errors.length).toBe(0);
    });

    it('rejects CALL activity missing callOutcome', async () => {
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.CALL,
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('callOutcome');
    });

    it('rejects CALL activity with invalid durationSeconds (> 14400)', async () => {
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.CALL,
        callOutcome: CallOutcome.ANSWERED,
        durationSeconds: 15000,
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('durationSeconds');
    });

    it('rejects CALL activity with negative durationSeconds', async () => {
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.CALL,
        callOutcome: CallOutcome.ANSWERED,
        durationSeconds: -5,
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('durationSeconds');
    });

    it('accepts valid NOTE activity with non-empty content', async () => {
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.NOTE,
        content: 'Client requested follow-up next Monday',
      });
      const errors = await validate(dto);
      expect(errors.length).toBe(0);
    });

    it('rejects NOTE activity without content', async () => {
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.NOTE,
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('content');
    });

    it.each([
      ['a ready-made tag', { type: 'NOTE', readyTag: 'POSTPONED' }, []],
      [
        "a team's own tag",
        { type: 'NOTE', noteTagId: 'clh1notetag0000000000001' },
        [],
      ],
      [
        'an unknown tag',
        { type: 'NOTE', content: 'x', readyTag: 'RICH' },
        ['readyTag'],
      ],
      [
        'a tag on a message',
        { type: 'WHATSAPP', readyTag: 'POSTPONED' },
        ['readyTag'],
      ],
    ])('checks a note with %s', async (_name, body, wrong) => {
      const errors = await validate(plainToInstance(CreateActivityDto, body));
      expect(errors.map(({ property }) => property)).toEqual(wrong);
    });

    it('rejects NOTE activity with empty/whitespace content', async () => {
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.NOTE,
        content: '   ',
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('content');
    });

    it('rejects NOTE activity containing control characters', async () => {
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.NOTE,
        content: 'Invalid note with \x00 null byte',
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('content');
    });

    it('accepts valid WHATSAPP activity with optional content', async () => {
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.WHATSAPP,
        content: 'Sent project brochure on WhatsApp',
      });
      const errors = await validate(dto);
      expect(errors.length).toBe(0);
    });

    it('rejects WHATSAPP activity with callOutcome', async () => {
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.WHATSAPP,
        callOutcome: CallOutcome.ANSWERED,
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('callOutcome');
    });

    it('rejects WHATSAPP activity with durationSeconds', async () => {
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.WHATSAPP,
        durationSeconds: 60,
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('durationSeconds');
    });

    it('rejects STATUS_CHANGE activity type with 400 validation error', async () => {
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.STATUS_CHANGE,
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('type');
    });

    it('accepts INBOUND WHATSAPP activity with non-empty content', async () => {
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.WHATSAPP,
        direction: ActivityDirection.INBOUND,
        content: 'عايز فيلا في التجمع ب 2 مليون',
      });
      const errors = await validate(dto);
      expect(errors.length).toBe(0);
    });

    it('accepts OUTBOUND WHATSAPP activity without content', async () => {
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.WHATSAPP,
        direction: ActivityDirection.OUTBOUND,
      });
      const errors = await validate(dto);
      expect(errors.length).toBe(0);
    });

    it('rejects INBOUND with CALL type', async () => {
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.CALL,
        callOutcome: CallOutcome.ANSWERED,
        direction: ActivityDirection.INBOUND,
        content: 'Client called',
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors.some((e) => e.property === 'direction')).toBe(true);
    });

    it('rejects INBOUND with NOTE type', async () => {
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.NOTE,
        direction: ActivityDirection.INBOUND,
        content: 'Some note',
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors.some((e) => e.property === 'direction')).toBe(true);
    });

    it('rejects INBOUND WHATSAPP without content or with blank content', async () => {
      const missing = plainToInstance(CreateActivityDto, {
        type: ActivityType.WHATSAPP,
        direction: ActivityDirection.INBOUND,
      });
      const missingErrors = await validate(missing);
      expect(missingErrors.length).toBeGreaterThan(0);
      expect(missingErrors.some((e) => e.property === 'content')).toBe(true);

      const blank = plainToInstance(CreateActivityDto, {
        type: ActivityType.WHATSAPP,
        direction: ActivityDirection.INBOUND,
        content: '   ',
      });
      const blankErrors = await validate(blank);
      expect(blankErrors.length).toBeGreaterThan(0);
      expect(blankErrors.some((e) => e.property === 'content')).toBe(true);
    });
  });

  describe('Date validation (occurredAt)', () => {
    it('accepts valid occurredAt in the past within 30 days', async () => {
      const pastDate = new Date(
        Date.now() - 5 * 24 * 3600 * 1000,
      ).toISOString();
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.NOTE,
        content: 'Valid note',
        occurredAt: pastDate,
      });
      const errors = await validate(dto);
      expect(errors.length).toBe(0);
    });

    it('accepts occurredAt within 2 minutes clock skew in the future', async () => {
      const nearFuture = new Date(Date.now() + 60 * 1000).toISOString();
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.NOTE,
        content: 'Valid note',
        occurredAt: nearFuture,
      });
      const errors = await validate(dto);
      expect(errors.length).toBe(0);
    });

    it('rejects occurredAt more than 2 minutes in the future', async () => {
      const futureDate = new Date(Date.now() + 5 * 60 * 1000).toISOString();
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.NOTE,
        content: 'Future note',
        occurredAt: futureDate,
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('occurredAt');
    });

    it('rejects occurredAt older than 30 days', async () => {
      const oldDate = new Date(
        Date.now() - 35 * 24 * 3600 * 1000,
      ).toISOString();
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.NOTE,
        content: 'Too old note',
        occurredAt: oldDate,
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('occurredAt');
    });
  });

  describe('CUID validation (completeFollowUpId)', () => {
    it('accepts valid CUID completeFollowUpId', async () => {
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.NOTE,
        content: 'Note with follow up',
        completeFollowUpId: 'clh1cairo0001000000000001',
      });
      const errors = await validate(dto);
      expect(errors.length).toBe(0);
    });

    it('rejects invalid CUID completeFollowUpId', async () => {
      const dto = plainToInstance(CreateActivityDto, {
        type: ActivityType.NOTE,
        content: 'Note with invalid follow up',
        completeFollowUpId: 'not-a-cuid',
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('completeFollowUpId');
    });
  });

  describe('Field tampering rejection', () => {
    it('rejects non-whitelisted fields (userId, brokerageId, leadId, status)', async () => {
      const payload = {
        type: ActivityType.NOTE,
        content: 'Tampered activity',
        userId: 'usr-tampered',
        brokerageId: 'brk-tampered',
        leadId: 'lead-tampered',
        status: 'WON',
      };

      await expect(
        pipe.transform(payload, {
          type: 'body',
          metatype: CreateActivityDto,
        }),
      ).rejects.toThrow();
    });
  });
});
