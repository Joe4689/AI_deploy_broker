import { ApiProperty } from '@nestjs/swagger';

export class DealProjectSummaryDto {
  @ApiProperty({ example: 'clh1cairoproj000000000001' })
  id!: string;

  @ApiProperty({ example: 'Palm Hills October' })
  name!: string;

  @ApiProperty({ example: 'Palm Hills Developments' })
  developerName!: string;
}

export class DealPropertySummaryDto {
  @ApiProperty({ example: 'clh1cairoprop000000000002' })
  id!: string;

  @ApiProperty({ example: 'Palm Hills Standalone Villa' })
  title!: string;

  @ApiProperty({ type: DealProjectSummaryDto })
  project!: DealProjectSummaryDto;
}

export class DealUserSummaryDto {
  @ApiProperty({ example: 'usr-cairo-broker-1' })
  id!: string;

  @ApiProperty({ example: 'Amr Hassan' })
  fullName!: string;
}

export class DealOfferSummaryDto {
  @ApiProperty({ example: 'clh1cairooff0000000000003' })
  id!: string;

  @ApiProperty({ example: 1 })
  version!: number;

  @ApiProperty({ example: 'V-102', nullable: true })
  unitCode!: string | null;
}

export class DealLeadSummaryDto {
  @ApiProperty({ example: 'clh1cairo0001000000000010' })
  id!: string;

  @ApiProperty({ example: 'Nader Seif' })
  fullName!: string;
}

export class DocumentsSummaryDto {
  @ApiProperty({ example: 2 })
  totalCount!: number;

  @ApiProperty({ example: 1 })
  uploadedCount!: number;

  @ApiProperty({ example: 1 })
  pendingCount!: number;
}

export class DealDto {
  @ApiProperty({ example: 'clh1cairodeal000000000001' })
  id!: string;

  @ApiProperty({ example: 'clh1cairo0001000000000010' })
  leadId!: string;

  @ApiProperty({ example: 'clh1cairooff0000000000003' })
  offerId!: string;

  @ApiProperty({ example: 'clh1cairoprop000000000002' })
  propertyId!: string;

  @ApiProperty({ example: 'usr-cairo-broker-1' })
  closedById!: string;

  @ApiProperty({ example: 'CT-2026/042', nullable: true })
  contractNumber!: string | null;

  @ApiProperty({ example: '2026-10-24T10:00:00.000Z' })
  signedAt!: Date;

  @ApiProperty({ example: 22000000 })
  finalPrice!: number;

  @ApiProperty({ example: 3300000 })
  downPaymentAmount!: number;

  @ApiProperty({ example: 7 })
  installmentYears!: number;

  @ApiProperty({ example: 2.5, nullable: true })
  commissionPercent!: number | null;

  @ApiProperty({ example: 550000, nullable: true })
  commissionAmount!: number | null;

  @ApiProperty({ example: 'Signed at sales center', nullable: true })
  notes!: string | null;

  @ApiProperty({ example: '2026-10-24T10:00:00.000Z' })
  createdAt!: Date;

  @ApiProperty({ example: '2026-10-24T10:00:00.000Z' })
  updatedAt!: Date;

  @ApiProperty({ type: DealPropertySummaryDto })
  property!: DealPropertySummaryDto;

  @ApiProperty({ type: DealUserSummaryDto })
  closedBy!: DealUserSummaryDto;

  @ApiProperty({ type: DealOfferSummaryDto })
  offer!: DealOfferSummaryDto;

  @ApiProperty({ type: DealLeadSummaryDto })
  lead!: DealLeadSummaryDto;

  @ApiProperty({ type: DocumentsSummaryDto })
  documentsSummary!: DocumentsSummaryDto;
}
