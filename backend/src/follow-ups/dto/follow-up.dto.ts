import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FollowUpStatus, FollowUpType, LeadStatus } from '@prisma/client';

export class FollowUpUserSummaryDto {
  @ApiProperty({ description: 'User unique identifier (CUID)' })
  id!: string;

  @ApiProperty({ description: 'Full name of user assigned to follow-up' })
  fullName!: string;
}

export class AgendaLeadSummaryDto {
  @ApiProperty({ description: 'Lead unique identifier (CUID)' })
  id!: string;

  @ApiProperty({ description: 'Full name of the lead' })
  fullName!: string;

  @ApiProperty({ description: 'Decrypted phone number in E.164 format' })
  phone!: string;

  @ApiProperty({ enum: LeadStatus, description: 'Current status of the lead' })
  status!: LeadStatus;
}

export class FollowUpDto {
  @ApiProperty({ description: 'Follow-up unique identifier (CUID)' })
  id!: string;

  @ApiProperty({ description: 'Lead unique identifier (CUID)' })
  leadId!: string;

  @ApiProperty({ enum: FollowUpType, description: 'Follow-up type' })
  type!: FollowUpType;

  @ApiProperty({
    type: Date,
    description: 'Scheduled due date/time of follow-up',
  })
  dueAt!: Date;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Follow-up note or description, or null',
  })
  note!: string | null;

  @ApiProperty({ enum: FollowUpStatus, description: 'Status of the follow-up' })
  status!: FollowUpStatus;

  @ApiPropertyOptional({
    type: Date,
    nullable: true,
    description: 'Timestamp when the follow-up was completed, or null',
  })
  completedAt!: Date | null;

  @ApiProperty({
    type: Date,
    description: 'Timestamp when follow-up record was created',
  })
  createdAt!: Date;

  @ApiProperty({
    type: Date,
    description: 'Timestamp when follow-up record was last updated',
  })
  updatedAt!: Date;

  @ApiProperty({
    type: () => FollowUpUserSummaryDto,
    description: 'User who created/owns the follow-up',
  })
  user!: FollowUpUserSummaryDto;
}

export class AgendaItemDto extends FollowUpDto {
  @ApiProperty({
    type: () => AgendaLeadSummaryDto,
    description: 'Summary of the assigned lead with decrypted phone',
  })
  lead!: AgendaLeadSummaryDto;
}

export class AgendaResponseDto {
  @ApiProperty({
    type: () => [AgendaItemDto],
    description: 'List of scheduled agenda items',
  })
  items!: AgendaItemDto[];

  @ApiProperty({ description: 'Current page number' })
  page!: number;

  @ApiProperty({ description: 'Items per page limit' })
  limit!: number;

  @ApiProperty({ description: 'Total count of matching agenda items' })
  total!: number;
}
