import { ApiProperty } from '@nestjs/swagger';

export class DealTotalsDto {
  @ApiProperty({ example: 5 })
  count!: number;

  @ApiProperty({ example: 52500000 })
  totalValue!: number;

  @ApiProperty({ example: 1312500 })
  totalCommission!: number;
}

export class DealListItemDto {
  @ApiProperty({ example: 'clh1cairodeal000000000001' })
  id!: string;

  @ApiProperty({ example: 'clh1cairo0001000000000010' })
  leadId!: string;

  @ApiProperty({ example: 'Nader Seif' })
  leadName!: string;

  @ApiProperty({ example: 'Palm Hills Standalone Villa' })
  propertyTitle!: string;

  @ApiProperty({ example: 'Palm Hills October' })
  projectName!: string;

  @ApiProperty({ example: 'V-102', nullable: true })
  unitCode!: string | null;

  @ApiProperty({ example: 'CT-2026/042', nullable: true })
  contractNumber!: string | null;

  @ApiProperty({ example: '2026-10-24T10:00:00.000Z' })
  signedAt!: Date;

  @ApiProperty({ example: 22000000 })
  finalPrice!: number;

  @ApiProperty({ example: 2.5, nullable: true })
  commissionPercent!: number | null;

  @ApiProperty({ example: 550000, nullable: true })
  commissionAmount!: number | null;

  @ApiProperty({ example: 2 })
  documentsCount!: number;

  @ApiProperty({ example: '2026-10-24T10:00:00.000Z' })
  createdAt!: Date;
}

export class GetMyDealsResponseDto {
  @ApiProperty({ type: [DealListItemDto] })
  items!: DealListItemDto[];

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 5 })
  total!: number;

  @ApiProperty({ type: DealTotalsDto })
  totals!: DealTotalsDto;
}
