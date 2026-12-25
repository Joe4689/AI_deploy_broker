import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';
import { IsValidSignedAt } from './validators/deal.validators';

export class CreateDealDto {
  @ApiProperty({
    description: 'ID of the accepted offer being closed (CUID format)',
    example: 'clh1cairooff0000000000003',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^c[a-z0-9]{24}$/, {
    message: 'offerId must be a valid 25-character CUID',
  })
  offerId!: string;

  @ApiProperty({
    description:
      'Date/time the contract was signed (between 60 days in the past and 5 minutes in the future)',
    example: '2026-10-24T10:00:00.000Z',
  })
  @IsDateString(
    { strict: true },
    { message: 'signedAt must be a valid ISO 8601 date string' },
  )
  @IsValidSignedAt()
  signedAt!: string;

  @ApiPropertyOptional({
    description:
      'Official contract number (max 60 characters, alphanumeric, hyphens, slashes, spaces)',
    example: 'CT-2026/042',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  @Matches(/^[A-Za-z0-9\-/ ]+$/, {
    message:
      'contractNumber may only contain alphanumeric characters, hyphens, slashes, and spaces',
  })
  contractNumber?: string;

  @ApiPropertyOptional({
    description:
      'Commission percent negotiated for the deal (0.00 to 10.00, up to 2 decimal places)',
    example: 2.5,
  })
  @IsOptional()
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'commissionPercent must have at most 2 decimal places' },
  )
  @Min(0, { message: 'commissionPercent cannot be negative' })
  @Max(10, { message: 'commissionPercent cannot exceed 10%' })
  commissionPercent?: number;

  @ApiPropertyOptional({
    description: 'Closing notes (max 2000 characters, no control characters)',
    example: 'Signed at Emaar sales center, 5% reservation paid.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  @NoControlCharacters({ allowNewlines: true })
  notes?: string;
}
