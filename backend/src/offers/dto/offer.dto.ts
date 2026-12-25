import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OfferStatus } from '@prisma/client';

export class OfferPropertyProjectSummaryDto {
  @ApiProperty({ example: 'clh1cairoproj000000000001' })
  id!: string;

  @ApiProperty({ example: 'Palm Hills New Cairo' })
  name!: string;

  @ApiProperty({ example: 'Palm Hills Developments' })
  developerName!: string;
}

export class OfferPropertySummaryDto {
  @ApiProperty({ example: 'clh1cairoprop000000000001' })
  id!: string;

  @ApiProperty({ example: 'Palm Hills Villa Type A' })
  title!: string;

  @ApiProperty({ type: OfferPropertyProjectSummaryDto })
  project!: OfferPropertyProjectSummaryDto;
}

export class OfferUserSummaryDto {
  @ApiProperty({ example: 'usr-cairo-broker-1' })
  id!: string;

  @ApiProperty({ example: 'Karim Mansour' })
  fullName!: string;
}

export class OfferDto {
  @ApiProperty({ example: 'clh1cairooff0000000000001' })
  id!: string;

  @ApiProperty({ example: 'clh1cairo0001000000000005' })
  leadId!: string;

  @ApiProperty({ type: OfferPropertySummaryDto })
  property!: OfferPropertySummaryDto;

  @ApiProperty({ example: 1 })
  version!: number;

  @ApiPropertyOptional({ example: 'B12-304', nullable: true })
  unitCode!: string | null;

  @ApiPropertyOptional({ example: 3, nullable: true })
  floor!: number | null;

  @ApiProperty({ example: 180 })
  areaSqm!: number;

  @ApiProperty({ example: 10500000, description: 'Total price in EGP' })
  totalPrice!: number;

  @ApiProperty({ example: 1575000, description: 'Down payment amount in EGP' })
  downPaymentAmount!: number;

  @ApiProperty({
    example: 15,
    description: 'Down payment percentage computed to 2 decimals',
  })
  downPaymentPercent!: number;

  @ApiProperty({ example: 8, description: 'Installment years (0 = cash)' })
  installmentYears!: number;

  @ApiPropertyOptional({
    example: 92968.75,
    nullable: true,
    description:
      'Monthly installment amount in EGP rounded to 2 decimals (null when cash). The maintenance deposit is paid separately and does not affect it.',
  })
  monthlyInstallment!: number | null;

  @ApiPropertyOptional({ example: 5, nullable: true })
  discountPercent!: number | null;

  @ApiPropertyOptional({ example: 800000, nullable: true })
  maintenanceDeposit!: number | null;

  @ApiPropertyOptional({ example: '2028-06-30T00:00:00.000Z', nullable: true })
  deliveryDate!: Date | null;

  @ApiPropertyOptional({
    example: 'Equal quarterly installments after down payment',
    nullable: true,
  })
  paymentPlanNotes!: string | null;

  @ApiProperty({ enum: OfferStatus, example: OfferStatus.PROPOSED })
  status!: OfferStatus;

  @ApiPropertyOptional({
    example: 'Client approved payment plan structure',
    nullable: true,
  })
  clientResponseNote!: string | null;

  @ApiPropertyOptional({ example: '2026-10-24T12:00:00.000Z', nullable: true })
  respondedAt!: Date | null;

  @ApiProperty({ type: OfferUserSummaryDto })
  createdBy!: OfferUserSummaryDto;

  @ApiProperty({ example: '2026-10-24T10:00:00.000Z' })
  createdAt!: Date;
}
