import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PropertyType } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';
import { FieldCryptoService } from '../../crypto/field-crypto.service';

export class CreateLeadDto {
  @ApiProperty({
    minLength: 2,
    maxLength: 100,
    description: 'Lead full name (2..100 characters, trimmed, no control characters)',
    example: 'Karim Mansour',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 100)
  @NoControlCharacters()
  fullName!: string;

  @ApiProperty({
    description:
      'Egyptian mobile phone number (normalized with FieldCryptoService.normalizePhone to +201[0125]XXXXXXXX)',
    example: '01012345678',
  })
  @IsString()
  @NoControlCharacters()
  @Transform(({ value }) => {
    if (typeof value !== 'string') return value;
    if (/[a-zA-Z\u0600-\u06FF]/.test(value)) return value;
    return FieldCryptoService.normalizePhone(value);
  })
  @Matches(/^\+201[0125]\d{8}$/, {
    message:
      'phone must be a valid Egyptian mobile number (+201[0125]XXXXXXXX)',
  })
  phone!: string;

  @ApiPropertyOptional({
    maxLength: 255,
    description: 'Optional lead email address',
    example: 'karim@example.com',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(255)
  @NoControlCharacters()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({
    minimum: 0,
    maximum: 1_000_000_000,
    description: 'Minimum budget in EGP',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1_000_000_000)
  budgetMin?: number;

  @ApiPropertyOptional({
    minimum: 0,
    maximum: 1_000_000_000,
    description: 'Maximum budget in EGP',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1_000_000_000)
  budgetMax?: number;

  @ApiPropertyOptional({
    type: [String],
    description:
      'Preferred areas/compounds (up to 10 trimmed strings, 1-60 chars each, deduplicated)',
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (!Array.isArray(value)) return value;
    const trimmed = value.map((v) =>
      typeof v === 'string' ? v.trim() : v,
    );
    return Array.from(new Set(trimmed));
  })
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @Length(1, 60, { each: true })
  @NoControlCharacters()
  preferredAreas?: string[];

  @ApiPropertyOptional({
    enum: PropertyType,
    description: 'Interested property type',
  })
  @IsOptional()
  @IsEnum(PropertyType)
  propertyType?: PropertyType;

  @ApiPropertyOptional({
    maxLength: 2000,
    description: 'Lead notes (max 2000 characters)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  @NoControlCharacters({ allowNewlines: true })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  notes?: string;
}
