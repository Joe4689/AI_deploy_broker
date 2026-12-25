import { ValidationPipe } from '@nestjs/common';
import { FollowUpType } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateFollowUpDto } from './create-follow-up.dto';
import { UpdateFollowUpDto } from './update-follow-up.dto';

describe('FollowUp DTOs Validation', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  describe('CreateFollowUpDto', () => {
    it('accepts valid follow-up payload', async () => {
      const validDueAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      const dto = plainToInstance(CreateFollowUpDto, {
        type: FollowUpType.CALL,
        dueAt: validDueAt,
        note: 'Call client about site visit',
      });
      const errors = await validate(dto);
      expect(errors.length).toBe(0);
    });

    it('rejects missing type', async () => {
      const validDueAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      const dto = plainToInstance(CreateFollowUpDto, {
        dueAt: validDueAt,
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('type');
    });

    it('rejects missing dueAt', async () => {
      const dto = plainToInstance(CreateFollowUpDto, {
        type: FollowUpType.MEETING,
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('dueAt');
    });

    it('rejects dueAt older than 1 minute in the past', async () => {
      const oldDueAt = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      const dto = plainToInstance(CreateFollowUpDto, {
        type: FollowUpType.CALL,
        dueAt: oldDueAt,
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('dueAt');
    });

    it('rejects dueAt more than 365 days in the future', async () => {
      const farFuture = new Date(Date.now() + 370 * 24 * 3600 * 1000).toISOString();
      const dto = plainToInstance(CreateFollowUpDto, {
        type: FollowUpType.CALL,
        dueAt: farFuture,
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('dueAt');
    });

    it('rejects note with control characters', async () => {
      const validDueAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      const dto = plainToInstance(CreateFollowUpDto, {
        type: FollowUpType.CALL,
        dueAt: validDueAt,
        note: 'Invalid note \x01 control char',
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('note');
    });

    it('rejects field tampering (userId, brokerageId, status, completedAt)', async () => {
      const payload = {
        type: FollowUpType.CALL,
        dueAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        userId: 'usr-tampered',
        brokerageId: 'brk-tampered',
        status: 'DONE',
        completedAt: new Date().toISOString(),
      };

      await expect(
        pipe.transform(payload, {
          type: 'body',
          metatype: CreateFollowUpDto,
        }),
      ).rejects.toThrow();
    });
  });

  describe('UpdateFollowUpDto', () => {
    it('accepts partial update payload', async () => {
      const validDueAt = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
      const dto = plainToInstance(UpdateFollowUpDto, {
        dueAt: validDueAt,
      });
      const errors = await validate(dto);
      expect(errors.length).toBe(0);
    });

    it('rejects invalid dueAt in update', async () => {
      const pastDueAt = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const dto = plainToInstance(UpdateFollowUpDto, {
        dueAt: pastDueAt,
      });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].property).toBe('dueAt');
    });

    it('rejects field tampering on update', async () => {
      const payload = {
        note: 'Updated note',
        completedAt: new Date().toISOString(),
      };

      await expect(
        pipe.transform(payload, {
          type: 'body',
          metatype: UpdateFollowUpDto,
        }),
      ).rejects.toThrow();
    });
  });
});
