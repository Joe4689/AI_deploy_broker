import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AddAgendaItemDto } from './add-agenda-item.dto';
import { PlanOneOnOneDto } from './plan-one-on-one.dto';
import { ToggleAgendaItemDto } from './toggle-agenda-item.dto';

describe('One-on-One DTOs (Validation Unit)', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  it('accepts a valid future scheduledAt within 90 days and valid durationMin', async () => {
    const scheduledAt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
    const dto = await pipe.transform(
      { scheduledAt, durationMin: 45 },
      { type: 'body', metatype: PlanOneOnOneDto },
    );
    expect(dto.scheduledAt).toBe(scheduledAt);
    expect(dto.durationMin).toBe(45);
  });

  it('rejects scheduledAt in the past with BadRequestException (400)', async () => {
    const pastIso = new Date(Date.now() - 60 * 1000).toISOString();
    await expect(
      pipe.transform(
        { scheduledAt: pastIso },
        { type: 'body', metatype: PlanOneOnOneDto },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects scheduledAt more than 90 days in the future with BadRequestException (400)', async () => {
    const tooFarIso = new Date(Date.now() + 91 * 24 * 3600 * 1000).toISOString();
    await expect(
      pipe.transform(
        { scheduledAt: tooFarIso },
        { type: 'body', metatype: PlanOneOnOneDto },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects durationMin of 10 with BadRequestException (400)', async () => {
    const futureIso = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    await expect(
      pipe.transform(
        { scheduledAt: futureIso, durationMin: 10 },
        { type: 'body', metatype: PlanOneOnOneDto },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects durationMin above 120 with BadRequestException (400)', async () => {
    const futureIso = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    await expect(
      pipe.transform(
        { scheduledAt: futureIso, durationMin: 121 },
        { type: 'body', metatype: PlanOneOnOneDto },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects agenda item text with newlines or > 200 chars', async () => {
    const newlineDto = plainToInstance(AddAgendaItemDto, {
      text: 'Line 1\nLine 2',
    });
    const newlineErrors = await validate(newlineDto);
    expect(newlineErrors.some((e) => e.property === 'text')).toBe(true);

    const longDto = plainToInstance(AddAgendaItemDto, {
      text: 'a'.repeat(201),
    });
    const longErrors = await validate(longDto);
    expect(longErrors.some((e) => e.property === 'text')).toBe(true);
  });

  it('requires boolean done on ToggleAgendaItemDto', async () => {
    const invalidDto = plainToInstance(ToggleAgendaItemDto, {
      done: 'true',
    });
    const errors = await validate(invalidDto);
    expect(errors.some((e) => e.property === 'done')).toBe(true);
  });
});
