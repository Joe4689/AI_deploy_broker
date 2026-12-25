import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';
import {
  IsFutureDate,
  IsValidDownPayment,
  IsValidInstallmentYears,
  IsValidMaintenanceDeposit,
} from './validators/offer.validators';

export class CreateOfferDto {
  @ApiProperty({
    description: 'Property unique identifier (CUID)',
    example: 'clh1cairoprop000000000001',
  })
  @IsNotEmpty()
  @IsString()
  propertyId!: string;

  @ApiPropertyOptional({
    description: 'Unit code within project/building (max 40 chars, alphanumeric, hyphens, slashes, spaces)',
    example: 'B12-304',
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  @Matches(/^[A-Za-z0-9\-/ ]+$/, {
    message:
      'unitCode may only contain letters, numbers, hyphens, slashes, and spaces',
  })
  unitCode?: string;

  @ApiPropertyOptional({
    description: 'Floor number (-2..100)',
    example: 3,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(-2)
  @Max(100)
  floor?: number;

  @ApiProperty({
    description: 'Area in square meters (20..5000)',
    example: 180,
  })
  @Type(() => Number)
  @IsInt()
  @Min(20)
  @Max(5000)
  areaSqm!: number;

  @ApiProperty({
    description: 'Total unit price (> 0, <= 10,000,000,000)',
    example: 10500000,
  })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(10_000_000_000)
  totalPrice!: number;

  @ApiProperty({
    description:
      'Down payment amount (>= 0, <= totalPrice; must equal totalPrice when installmentYears is 0)',
    example: 1575000,
  })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsValidDownPayment()
  downPaymentAmount!: number;

  @ApiProperty({
    description:
      'Installment duration in years (0..15; 0 indicates 100% cash purchase)',
    example: 8,
  })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(15)
  @IsValidInstallmentYears()
  installmentYears!: number;

  @ApiPropertyOptional({
    description: 'Discount percent (0..50, max 2 decimal places)',
    example: 5,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(50)
  discountPercent?: number;

  @ApiPropertyOptional({
    description: 'Maintenance deposit amount (>= 0, <= totalPrice)',
    example: 800000,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsValidMaintenanceDeposit()
  maintenanceDeposit?: number;

  @ApiPropertyOptional({
    type: String,
    description: 'Estimated delivery date in ISO 8601 format (must be in the future)',
    example: '2028-06-30T00:00:00.000Z',
  })
  @IsOptional()
  @IsISO8601(
    { strict: true },
    { message: 'deliveryDate must be a valid ISO 8601 date string' },
  )
  @IsFutureDate()
  deliveryDate?: string;

  @ApiPropertyOptional({
    description:
      'Payment plan free-text notes (max 2000 characters, no control characters)',
    example: 'Equal quarterly installments after initial down payment',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  @NoControlCharacters({ allowNewlines: true })
  paymentPlanNotes?: string;
}
