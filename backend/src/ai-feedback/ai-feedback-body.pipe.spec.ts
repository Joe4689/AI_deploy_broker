import { BadRequestException } from '@nestjs/common';
import { AiFeedbackTarget } from '@prisma/client';
import { AiFeedbackBodyPipe } from './ai-feedback-body.pipe';

describe('AiFeedbackBodyPipe (Validation Unit)', () => {
  const pipe = new AiFeedbackBodyPipe();
  const validCuid1 = 'clh1cairo0001000000000001';
  const validCuid2 = 'clh1cairo0002000000000002';

  it('accepts valid INTENT with correctTo: null or snake_case string', async () => {
    const withNull = await pipe.transform(
      {
        target: AiFeedbackTarget.INTENT,
        activityId: validCuid1,
        intent: 'budget',
        correctTo: null,
      },
      { type: 'body' },
    );
    expect(withNull).toEqual({
      target: AiFeedbackTarget.INTENT,
      activityId: validCuid1,
      intent: 'budget',
      correctTo: null,
    });

    const withCorrection = await pipe.transform(
      {
        target: AiFeedbackTarget.INTENT,
        activityId: validCuid1,
        intent: 'other',
        correctTo: 'price_inquiry',
      },
      { type: 'body' },
    );
    expect(withCorrection).toEqual({
      target: AiFeedbackTarget.INTENT,
      activityId: validCuid1,
      intent: 'other',
      correctTo: 'price_inquiry',
    });
  });

  it('rejects INTENT with invalid intent format ("Budget!"), invalid correctTo, or missing correctTo', async () => {
    await expect(
      pipe.transform(
        {
          target: AiFeedbackTarget.INTENT,
          activityId: validCuid1,
          intent: 'Budget!',
          correctTo: null,
        },
        { type: 'body' },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        {
          target: AiFeedbackTarget.INTENT,
          activityId: validCuid1,
          intent: 'budget',
          correctTo: 'PriceInquiry',
        },
        { type: 'body' },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        {
          target: AiFeedbackTarget.INTENT,
          activityId: validCuid1,
          intent: 'budget',
        },
        { type: 'body' },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('accepts valid PROFILE_UPDATE and rejects invalid action', async () => {
    const valid = await pipe.transform(
      {
        target: AiFeedbackTarget.PROFILE_UPDATE,
        activityId: validCuid1,
        action: 'wrong',
      },
      { type: 'body' },
    );
    expect(valid).toEqual({
      target: AiFeedbackTarget.PROFILE_UPDATE,
      activityId: validCuid1,
      action: 'wrong',
    });

    await expect(
      pipe.transform(
        {
          target: AiFeedbackTarget.PROFILE_UPDATE,
          activityId: validCuid1,
          action: 'redo',
        },
        { type: 'body' },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('accepts valid SLOT including null values and rejects value/previous > 1024 serialized bytes', async () => {
    const valid = await pipe.transform(
      {
        target: AiFeedbackTarget.SLOT,
        leadId: validCuid1,
        slot: 'budget_max',
        value: { amount: 5000000, currency: 'EGP' },
        previous: null,
      },
      { type: 'body' },
    );
    expect(valid).toEqual({
      target: AiFeedbackTarget.SLOT,
      leadId: validCuid1,
      slot: 'budget_max',
      value: { amount: 5000000, currency: 'EGP' },
      previous: null,
    });

    const exact1024 = 'a'.repeat(1022); // JSON string adds 2 quotes => 1024 bytes
    const validBoundary = await pipe.transform(
      {
        target: AiFeedbackTarget.SLOT,
        leadId: validCuid1,
        slot: 'note_slot',
        value: exact1024,
        previous: null,
      },
      { type: 'body' },
    );
    expect(validBoundary).toMatchObject({ value: exact1024 });

    await expect(
      pipe.transform(
        {
          target: AiFeedbackTarget.SLOT,
          leadId: validCuid1,
          slot: 'note_slot',
          value: 'a'.repeat(1023), // 1025 bytes serialized
          previous: null,
        },
        { type: 'body' },
      ),
    ).rejects.toThrow(BadRequestException);

    // Multi-byte UTF-8 check: 512 Arabic chars = 1024 bytes + 2 quotes = 1026 bytes
    await expect(
      pipe.transform(
        {
          target: AiFeedbackTarget.SLOT,
          leadId: validCuid1,
          slot: 'note_slot',
          value: null,
          previous: 'ا'.repeat(512),
        },
        { type: 'body' },
      ),
    ).rejects.toThrow(BadRequestException);

    // Missing previous (undefined) rejected
    await expect(
      pipe.transform(
        {
          target: AiFeedbackTarget.SLOT,
          leadId: validCuid1,
          slot: 'budget_max',
          value: 5000000,
        },
        { type: 'body' },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('accepts valid SCORE and rejects invalid reason ("meh")', async () => {
    const valid = await pipe.transform(
      {
        target: AiFeedbackTarget.SCORE,
        leadId: validCuid1,
        reason: 'too_high',
      },
      { type: 'body' },
    );
    expect(valid).toEqual({
      target: AiFeedbackTarget.SCORE,
      leadId: validCuid1,
      reason: 'too_high',
    });

    await expect(
      pipe.transform(
        {
          target: AiFeedbackTarget.SCORE,
          leadId: validCuid1,
          reason: 'meh',
        },
        { type: 'body' },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('accepts valid SUGGESTION with or without reason and rejects multiline/overlong reason', async () => {
    const withoutReason = await pipe.transform(
      {
        target: AiFeedbackTarget.SUGGESTION,
        leadId: validCuid1,
        action: 'done',
      },
      { type: 'body' },
    );
    expect(withoutReason).toEqual({
      target: AiFeedbackTarget.SUGGESTION,
      leadId: validCuid1,
      action: 'done',
    });

    const withReason = await pipe.transform(
      {
        target: AiFeedbackTarget.SUGGESTION,
        leadId: validCuid1,
        action: 'snooze',
        reason: '  Client asked to call next week  ',
      },
      { type: 'body' },
    );
    expect(withReason).toEqual({
      target: AiFeedbackTarget.SUGGESTION,
      leadId: validCuid1,
      action: 'snooze',
      reason: 'Client asked to call next week',
    });

    await expect(
      pipe.transform(
        {
          target: AiFeedbackTarget.SUGGESTION,
          leadId: validCuid1,
          action: 'skip',
          reason: 'Line 1\nLine 2',
        },
        { type: 'body' },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        {
          target: AiFeedbackTarget.SUGGESTION,
          leadId: validCuid1,
          action: 'skip',
          reason: 'a'.repeat(201),
        },
        { type: 'body' },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('accepts valid REACTION and rejects non-boolean accepted or invalid reaction', async () => {
    const valid = await pipe.transform(
      {
        target: AiFeedbackTarget.REACTION,
        leadId: validCuid1,
        propertyId: validCuid2,
        reaction: 'wants_visit',
        accepted: true,
      },
      { type: 'body' },
    );
    expect(valid).toEqual({
      target: AiFeedbackTarget.REACTION,
      leadId: validCuid1,
      propertyId: validCuid2,
      reaction: 'wants_visit',
      accepted: true,
    });

    await expect(
      pipe.transform(
        {
          target: AiFeedbackTarget.REACTION,
          leadId: validCuid1,
          propertyId: validCuid2,
          reaction: 'liked',
          accepted: 'true',
        },
        { type: 'body' },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        {
          target: AiFeedbackTarget.REACTION,
          leadId: validCuid1,
          propertyId: validCuid2,
          reaction: 'love_it',
          accepted: true,
        },
        { type: 'body' },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects extra fields (forbidNonWhitelisted) and unknown targets ("OTHER", prototype keys, non-objects)', async () => {
    await expect(
      pipe.transform(
        {
          target: AiFeedbackTarget.SCORE,
          leadId: validCuid1,
          reason: 'too_low',
          extraField: 'should-fail',
        },
        { type: 'body' },
      ),
    ).rejects.toThrow(BadRequestException);

    // Field from another target variant is also rejected
    await expect(
      pipe.transform(
        {
          target: AiFeedbackTarget.INTENT,
          activityId: validCuid1,
          leadId: validCuid2,
          intent: 'budget',
          correctTo: null,
        },
        { type: 'body' },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform(
        {
          target: 'OTHER',
          leadId: validCuid1,
        },
        { type: 'body' },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      pipe.transform({ target: 'toString' }, { type: 'body' }),
    ).rejects.toThrow(BadRequestException);

    await expect(pipe.transform(null, { type: 'body' })).rejects.toThrow(
      BadRequestException,
    );

    await expect(pipe.transform([], { type: 'body' })).rejects.toThrow(
      BadRequestException,
    );
  });
});
