import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FinishingType, PropertyType } from '@prisma/client';
import { ProjectSummaryDto } from './project-summary.dto';

export class PropertyListItemDto {
  @ApiProperty({ example: 'clh1prop0000000000000001' })
  id: string;

  @ApiProperty({ example: 'Palm Hills 3-Bed Apartment' })
  title: string;

  @ApiProperty({ enum: PropertyType, example: PropertyType.APARTMENT })
  propertyType: PropertyType;

  @ApiPropertyOptional({ example: 3, nullable: true })
  bedrooms: number | null;

  @ApiPropertyOptional({ example: 2, nullable: true })
  bathrooms: number | null;

  @ApiProperty({ example: 180 })
  areaSqm: number;

  @ApiProperty({ example: 9000000, description: 'Minimum price in EGP' })
  priceMin: number;

  @ApiProperty({ example: 11000000, description: 'Maximum price in EGP' })
  priceMax: number;

  @ApiPropertyOptional({ example: 10, nullable: true, description: 'Down payment percentage' })
  downPaymentPercent: number | null;

  @ApiPropertyOptional({ example: 8, nullable: true, description: 'Installment duration in years' })
  installmentYears: number | null;

  @ApiPropertyOptional({ enum: FinishingType, example: FinishingType.SEMI_FINISHED, nullable: true })
  finishing: FinishingType | null;

  @ApiPropertyOptional({ example: '2028-06-30T00:00:00.000Z', nullable: true })
  deliveryDate: Date | null;

  @ApiProperty({ example: true })
  isAvailable: boolean;

  @ApiPropertyOptional({ example: 'Modern prime location unit overlooking greenery', nullable: true })
  description: string | null;

  @ApiProperty({ type: [String], example: ['https://example.com/prop1.jpg'] })
  imageUrls: string[];

  @ApiProperty({ type: () => ProjectSummaryDto })
  project: ProjectSummaryDto;

  @ApiProperty({ example: '2026-10-24T00:00:00.000Z' })
  createdAt: Date;

  @ApiProperty({ example: '2026-10-24T00:00:00.000Z' })
  updatedAt: Date;
}
