import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateDealDto } from './create-deal.dto';
import { UploadUrlRequestDto } from './upload-url-request.dto';

describe('Deals DTO Validation', () => {
  const validOfferId = 'clh1cairooff0000000000003';
  const now = new Date();
  const validSignedAt = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();

  describe('CreateDealDto', () => {
    it('accepts valid deal payload', async () => {
      const dto = plainToInstance(CreateDealDto, {
        offerId: validOfferId,
        signedAt: validSignedAt,
        contractNumber: 'CT-2026/042-A',
        commissionPercent: 2.5,
        notes: 'Signed at sales center with 10% cash reservation.',
      });

      const errors = await validate(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });
      expect(errors.length).toBe(0);
    });

    it('rejects forbidden/tampered fields (brokerageId, closedById, finalPrice, storageKey, status)', async () => {
      const dto = plainToInstance(CreateDealDto, {
        offerId: validOfferId,
        signedAt: validSignedAt,
        brokerageId: 'tampered-brokerage-id',
        closedById: 'tampered-user-id',
        finalPrice: 1000000,
        storageKey: 'tampered-key',
        status: 'TAMPERED',
      });

      const errors = await validate(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });

      const forbiddenProps = errors.map((e) => e.property);
      expect(forbiddenProps).toContain('brokerageId');
      expect(forbiddenProps).toContain('closedById');
      expect(forbiddenProps).toContain('finalPrice');
      expect(forbiddenProps).toContain('storageKey');
      expect(forbiddenProps).toContain('status');
    });

    it('rejects invalid offerId format', async () => {
      const dto = plainToInstance(CreateDealDto, {
        offerId: 'invalid-id-not-cuid',
        signedAt: validSignedAt,
      });

      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'offerId')).toBe(true);
    });

    it('rejects signedAt older than 60 days', async () => {
      const tooOld = new Date(
        now.getTime() - 61 * 24 * 3600 * 1000,
      ).toISOString();
      const dto = plainToInstance(CreateDealDto, {
        offerId: validOfferId,
        signedAt: tooOld,
      });

      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'signedAt')).toBe(true);
    });

    it('rejects signedAt more than 5 minutes in the future', async () => {
      const tooFarFuture = new Date(
        now.getTime() + 10 * 60 * 1000,
      ).toISOString();
      const dto = plainToInstance(CreateDealDto, {
        offerId: validOfferId,
        signedAt: tooFarFuture,
      });

      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'signedAt')).toBe(true);
    });

    it('rejects contractNumber with invalid characters or length > 60', async () => {
      const invalidCharsDto = plainToInstance(CreateDealDto, {
        offerId: validOfferId,
        signedAt: validSignedAt,
        contractNumber: 'CT#2026$042', // # and $ not allowed
      });
      const errorsChars = await validate(invalidCharsDto);
      expect(errorsChars.some((e) => e.property === 'contractNumber')).toBe(
        true,
      );

      const tooLongDto = plainToInstance(CreateDealDto, {
        offerId: validOfferId,
        signedAt: validSignedAt,
        contractNumber: 'A'.repeat(61),
      });
      const errorsLong = await validate(tooLongDto);
      expect(errorsLong.some((e) => e.property === 'contractNumber')).toBe(
        true,
      );
    });

    it('rejects commissionPercent out of bounds or exceeding 2 decimal places', async () => {
      const negativeDto = plainToInstance(CreateDealDto, {
        offerId: validOfferId,
        signedAt: validSignedAt,
        commissionPercent: -0.5,
      });
      expect(
        (await validate(negativeDto)).some(
          (e) => e.property === 'commissionPercent',
        ),
      ).toBe(true);

      const tooHighDto = plainToInstance(CreateDealDto, {
        offerId: validOfferId,
        signedAt: validSignedAt,
        commissionPercent: 10.5,
      });
      expect(
        (await validate(tooHighDto)).some(
          (e) => e.property === 'commissionPercent',
        ),
      ).toBe(true);

      const tooManyDecimalsDto = plainToInstance(CreateDealDto, {
        offerId: validOfferId,
        signedAt: validSignedAt,
        commissionPercent: 2.125,
      });
      expect(
        (await validate(tooManyDecimalsDto)).some(
          (e) => e.property === 'commissionPercent',
        ),
      ).toBe(true);
    });

    it('rejects notes containing control characters', async () => {
      const dto = plainToInstance(CreateDealDto, {
        offerId: validOfferId,
        signedAt: validSignedAt,
        notes: 'Notes with \x00 null byte',
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'notes')).toBe(true);
    });
  });

  describe('UploadUrlRequestDto', () => {
    it('accepts valid upload request', async () => {
      const dto = plainToInstance(UploadUrlRequestDto, {
        fileName: 'signed-contract.pdf',
        contentType: 'application/pdf',
        sizeBytes: 1024 * 1024,
      });

      const errors = await validate(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });
      expect(errors.length).toBe(0);
    });

    it('rejects forbidden/tampered fields in upload request (storageKey, status, documentId)', async () => {
      const dto = plainToInstance(UploadUrlRequestDto, {
        fileName: 'signed-contract.pdf',
        contentType: 'application/pdf',
        sizeBytes: 1024 * 1024,
        storageKey: 'injected-key',
        status: 'UPLOADED',
        documentId: 'fake-id',
      });

      const errors = await validate(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });
      const forbiddenProps = errors.map((e) => e.property);
      expect(forbiddenProps).toContain('storageKey');
      expect(forbiddenProps).toContain('status');
      expect(forbiddenProps).toContain('documentId');
    });

    it('rejects unallowed contentType', async () => {
      const dto = plainToInstance(UploadUrlRequestDto, {
        fileName: 'file.exe',
        contentType: 'application/x-msdownload',
        sizeBytes: 1024,
      });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'contentType')).toBe(true);
    });

    it('rejects sizeBytes less than 1 or exceeding 10MB', async () => {
      const zeroDto = plainToInstance(UploadUrlRequestDto, {
        fileName: 'empty.pdf',
        contentType: 'application/pdf',
        sizeBytes: 0,
      });
      expect(
        (await validate(zeroDto)).some((e) => e.property === 'sizeBytes'),
      ).toBe(true);

      const tooLargeDto = plainToInstance(UploadUrlRequestDto, {
        fileName: 'huge.pdf',
        contentType: 'application/pdf',
        sizeBytes: 10_485_761,
      });
      expect(
        (await validate(tooLargeDto)).some((e) => e.property === 'sizeBytes'),
      ).toBe(true);
    });
  });
});
