import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LeadPriority, LeadStatus, PropertyType } from '@prisma/client';
import { CampaignSummaryDto } from './campaign-summary.dto';
import { LeadScoringDto } from './lead-scoring.dto';

export class LeadListItemDto {
  @ApiProperty({ description: 'Lead unique identifier (CUID)' })
  id!: string;

  @ApiProperty({ description: 'Full name' })
  fullName!: string;

  @ApiProperty({ description: 'Decrypted phone number (E.164 format)' })
  phone!: string;

  @ApiProperty({ enum: LeadStatus, description: 'Lead pipeline status' })
  status!: LeadStatus;

  @ApiProperty({ enum: LeadPriority, description: 'Priority level' })
  priority!: LeadPriority;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Current score (0-100), the same as scoring.score',
  })
  score!: number | null;

  @ApiPropertyOptional({
    type: () => LeadScoringDto,
    nullable: true,
    description: 'The current score and its reasons. Null before the first run',
  })
  scoring!: LeadScoringDto | null;

  @ApiPropertyOptional({
    enum: PropertyType,
    nullable: true,
    description: 'Interested property type',
  })
  propertyType!: PropertyType | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      'Minimum budget in EGP (represented as a number, never Decimal)',
  })
  budgetMin!: number | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      'Maximum budget in EGP (represented as a number, never Decimal)',
  })
  budgetMax!: number | null;

  @ApiProperty({
    type: [String],
    description: 'Preferred geographic areas / compounds',
  })
  preferredAreas!: string[];

  @ApiPropertyOptional({
    type: Date,
    nullable: true,
    description: 'Next scheduled follow-up timestamp (ISO 8601)',
  })
  nextFollowUpAt!: Date | null;

  @ApiPropertyOptional({
    type: Date,
    nullable: true,
    description: 'Last contacted timestamp (ISO 8601)',
  })
  lastContactedAt!: Date | null;

  @ApiPropertyOptional({
    type: Date,
    nullable: true,
    description: 'When the client last wrote (ISO 8601)',
  })
  lastClientMessageAt!: Date | null;

  @ApiPropertyOptional({
    type: Date,
    nullable: true,
    description: 'Assignment timestamp (ISO 8601)',
  })
  assignedAt!: Date | null;

  @ApiProperty({ description: 'Creation timestamp (ISO 8601)' })
  createdAt!: Date;

  @ApiPropertyOptional({
    type: CampaignSummaryDto,
    nullable: true,
    description: 'Associated marketing campaign (summary only)',
  })
  campaign!: CampaignSummaryDto | null;
}
