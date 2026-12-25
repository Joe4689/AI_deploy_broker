import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SiteVisitStatus, VisitOutcome } from '@prisma/client';
import { CreateSiteVisitDto } from './create-site-visit.dto';
import { UpdateSiteVisitDto } from './update-site-visit.dto';
import { CompleteSiteVisitDto } from './complete-site-visit.dto';
import { NoShowSiteVisitDto } from './no-show-site-visit.dto';
import { CancelSiteVisitDto } from './cancel-site-visit.dto';
import { GetLeadSiteVisitsQueryDto } from './get-lead-site-visits-query.dto';
import {
  GetSiteVisitsAgendaQueryDto,
  SiteVisitAgendaRange,
} from './get-site-visits-agenda-query.dto';

describe('Site Visits DTOs Validation (Unit)', () => {
  describe('CreateSiteVisitDto', () => {
    it('validates a valid create DTO', async () => {
      const validDate = new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString();
      const plain = {
        projectId: 'clh1cairo0001000000000001',
        propertyId: 'clh1cairo0001000000000002',
        scheduledAt: validDate,
        durationMinutes: 90,
        meetingPoint: 'Main Entrance',
        note: 'Customer wants morning view',
      };

      const dto = plainToInstance(CreateSiteVisitDto, plain);
      const errors = await validate(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });

      expect(errors.length).toBe(0);
      expect(dto.durationMinutes).toBe(90);
    });

    it('rejects durationMinutes out of bounds (15..480)', async () => {
      const validDate = new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString();

      const tooShort = plainToInstance(CreateSiteVisitDto, {
        projectId: 'clh1cairo0001000000000001',
        scheduledAt: validDate,
        durationMinutes: 10,
      });
      const errorsShort = await validate(tooShort);
      expect(errorsShort.some((e) => e.property === 'durationMinutes')).toBe(true);

      const tooLong = plainToInstance(CreateSiteVisitDto, {
        projectId: 'clh1cairo0001000000000001',
        scheduledAt: validDate,
        durationMinutes: 500,
      });
      const errorsLong = await validate(tooLong);
      expect(errorsLong.some((e) => e.property === 'durationMinutes')).toBe(true);
    });

    it('rejects scheduledAt in the distant past or distant future', async () => {
      const tooOld = plainToInstance(CreateSiteVisitDto, {
        projectId: 'clh1cairo0001000000000001',
        scheduledAt: new Date(Date.now() - 10 * 60 * 1000).toISOString(), // 10 min past
      });
      const errorsOld = await validate(tooOld);
      expect(errorsOld.some((e) => e.property === 'scheduledAt')).toBe(true);

      const tooFar = plainToInstance(CreateSiteVisitDto, {
        projectId: 'clh1cairo0001000000000001',
        scheduledAt: new Date(Date.now() + 100 * 24 * 3600 * 1000).toISOString(), // 100 days future
      });
      const errorsFar = await validate(tooFar);
      expect(errorsFar.some((e) => e.property === 'scheduledAt')).toBe(true);
    });

    it('rejects control characters in meetingPoint and note', async () => {
      const validDate = new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString();

      const withCtrlMeeting = plainToInstance(CreateSiteVisitDto, {
        projectId: 'clh1cairo0001000000000001',
        scheduledAt: validDate,
        meetingPoint: 'Gate\x001',
      });
      const errors1 = await validate(withCtrlMeeting);
      expect(errors1.some((e) => e.property === 'meetingPoint')).toBe(true);

      const withCtrlNote = plainToInstance(CreateSiteVisitDto, {
        projectId: 'clh1cairo0001000000000001',
        scheduledAt: validDate,
        note: 'Note\x07Alert',
      });
      const errors2 = await validate(withCtrlNote);
      expect(errors2.some((e) => e.property === 'note')).toBe(true);
    });

    it('forbids tampering fields (userId, status, rescheduleCount, completedAt)', async () => {
      const validDate = new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString();
      const plain = {
        projectId: 'clh1cairo0001000000000001',
        scheduledAt: validDate,
        userId: 'usr-hacker',
        status: 'COMPLETED',
        rescheduleCount: 5,
        completedAt: new Date().toISOString(),
      };

      const dto = plainToInstance(CreateSiteVisitDto, plain);
      const errors = await validate(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });

      expect(errors.length).toBeGreaterThan(0);
      const forbiddenProps = errors.map((e) => e.property);
      expect(forbiddenProps).toContain('userId');
      expect(forbiddenProps).toContain('status');
      expect(forbiddenProps).toContain('rescheduleCount');
      expect(forbiddenProps).toContain('completedAt');
    });
  });

  describe('UpdateSiteVisitDto', () => {
    it('validates a partial update successfully', async () => {
      const validDate = new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString();
      const plain = {
        scheduledAt: validDate,
        durationMinutes: 45,
        meetingPoint: 'Clubhouse',
      };

      const dto = plainToInstance(UpdateSiteVisitDto, plain);
      const errors = await validate(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });

      expect(errors.length).toBe(0);
    });

    it('rejects control characters in meetingPoint and note', async () => {
      const dto = plainToInstance(UpdateSiteVisitDto, {
        meetingPoint: 'Clubhouse\x00',
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'meetingPoint')).toBe(true);
    });
  });

  describe('CompleteSiteVisitDto', () => {
    it('accepts valid outcome and note', async () => {
      const plain = {
        outcome: VisitOutcome.VERY_INTERESTED,
        note: 'Client loved the penthouse',
      };

      const dto = plainToInstance(CompleteSiteVisitDto, plain);
      const errors = await validate(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });

      expect(errors.length).toBe(0);
    });

    it('rejects invalid outcome enum value', async () => {
      const plain = {
        outcome: 'SUPER_INTERESTED',
      };

      const dto = plainToInstance(CompleteSiteVisitDto, plain);
      const errors = await validate(dto);

      expect(errors.some((e) => e.property === 'outcome')).toBe(true);
    });
  });

  describe('NoShowSiteVisitDto', () => {
    it('accepts valid note', async () => {
      const plain = {
        note: 'Customer phone went straight to voicemail',
      };

      const dto = plainToInstance(NoShowSiteVisitDto, plain);
      const errors = await validate(dto);

      expect(errors.length).toBe(0);
    });

    it('rejects note over 1000 characters', async () => {
      const plain = {
        note: 'x'.repeat(1001),
      };

      const dto = plainToInstance(NoShowSiteVisitDto, plain);
      const errors = await validate(dto);

      expect(errors.some((e) => e.property === 'note')).toBe(true);
    });
  });

  describe('CancelSiteVisitDto', () => {
    it('accepts valid reason between 3 and 500 characters', async () => {
      const plain = {
        reason: 'Client cancelled due to travel',
      };

      const dto = plainToInstance(CancelSiteVisitDto, plain);
      const errors = await validate(dto);

      expect(errors.length).toBe(0);
    });

    it('rejects reason shorter than 3 or longer than 500 characters', async () => {
      const tooShort = plainToInstance(CancelSiteVisitDto, { reason: 'No' });
      const errorsShort = await validate(tooShort);
      expect(errorsShort.some((e) => e.property === 'reason')).toBe(true);

      const tooLong = plainToInstance(CancelSiteVisitDto, {
        reason: 'a'.repeat(501),
      });
      const errorsLong = await validate(tooLong);
      expect(errorsLong.some((e) => e.property === 'reason')).toBe(true);
    });
  });

  describe('GetLeadSiteVisitsQueryDto', () => {
    it('transforms and validates repeatable status parameter', async () => {
      const plain = {
        status: ['SCHEDULED', 'COMPLETED'],
      };

      const dto = plainToInstance(GetLeadSiteVisitsQueryDto, plain);
      const errors = await validate(dto);

      expect(errors.length).toBe(0);
      expect(dto.status).toEqual([
        SiteVisitStatus.SCHEDULED,
        SiteVisitStatus.COMPLETED,
      ]);
    });
  });

  describe('GetSiteVisitsAgendaQueryDto', () => {
    it('validates default values and pagination', async () => {
      const plain = {};

      const dto = plainToInstance(GetSiteVisitsAgendaQueryDto, plain);
      const errors = await validate(dto);

      expect(errors.length).toBe(0);
      expect(dto.range).toBe(SiteVisitAgendaRange.ALL);
      expect(dto.page).toBe(1);
      expect(dto.limit).toBe(20);
    });

    it('rejects limit > 50', async () => {
      const plain = {
        limit: 100,
      };

      const dto = plainToInstance(GetSiteVisitsAgendaQueryDto, plain);
      const errors = await validate(dto);

      expect(errors.some((e) => e.property === 'limit')).toBe(true);
    });
  });
});
