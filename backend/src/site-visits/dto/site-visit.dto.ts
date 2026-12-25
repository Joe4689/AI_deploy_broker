import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LeadStatus, SiteVisitStatus, VisitOutcome } from '@prisma/client';

export class SiteVisitUserSummaryDto {
  @ApiProperty({ description: 'User unique identifier (CUID)' })
  id!: string;

  @ApiProperty({ description: 'Full name of the broker/user' })
  fullName!: string;
}

export class SiteVisitProjectSummaryDto {
  @ApiProperty({ description: 'Project unique identifier (CUID)' })
  id!: string;

  @ApiProperty({ description: 'Project name' })
  name!: string;

  @ApiProperty({ description: 'Developer name' })
  developerName!: string;

  @ApiProperty({ description: 'Geographic area of the project' })
  area!: string;
}

export class SiteVisitPropertySummaryDto {
  @ApiProperty({ description: 'Property unique identifier (CUID)' })
  id!: string;

  @ApiProperty({ description: 'Property title' })
  title!: string;
}

export class SiteVisitLeadSummaryDto {
  @ApiProperty({ description: 'Lead unique identifier (CUID)' })
  id!: string;

  @ApiProperty({ description: 'Lead full name' })
  fullName!: string;

  @ApiProperty({ description: 'Decrypted phone number in E.164 format' })
  phone!: string;

  @ApiProperty({ enum: LeadStatus, description: 'Current status of the lead' })
  status!: LeadStatus;
}

export class SiteVisitDto {
  @ApiProperty({ description: 'Site visit unique identifier (CUID)' })
  id!: string;

  @ApiProperty({ description: 'Lead unique identifier (CUID)' })
  leadId!: string;

  @ApiProperty({
    type: () => SiteVisitProjectSummaryDto,
    description: 'Project details',
  })
  project!: SiteVisitProjectSummaryDto;

  @ApiPropertyOptional({
    type: () => SiteVisitPropertySummaryDto,
    nullable: true,
    description: 'Specific property/unit visited, or null',
  })
  property!: SiteVisitPropertySummaryDto | null;

  @ApiProperty({
    type: Date,
    description: 'Scheduled visit start time',
  })
  scheduledAt!: Date;

  @ApiProperty({
    type: Number,
    description: 'Duration of the visit in minutes',
    example: 60,
  })
  durationMinutes!: number;

  @ApiProperty({
    type: Date,
    description: 'Computed end time of the visit (scheduledAt + durationMinutes)',
  })
  endsAt!: Date;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Designated meeting point, or null',
  })
  meetingPoint!: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Visit notes, or null',
  })
  note!: string | null;

  @ApiProperty({
    enum: SiteVisitStatus,
    description: 'Current status of the site visit',
  })
  status!: SiteVisitStatus;

  @ApiProperty({
    type: Number,
    description: 'Number of times this site visit has been rescheduled',
  })
  rescheduleCount!: number;

  @ApiPropertyOptional({
    enum: VisitOutcome,
    nullable: true,
    description: 'Outcome of the completed visit, or null',
  })
  outcome!: VisitOutcome | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Debrief note or no-show reason, or null',
  })
  outcomeNote!: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Reason for cancellation, or null',
  })
  cancelReason!: string | null;

  @ApiPropertyOptional({
    type: Date,
    nullable: true,
    description: 'Timestamp when the visit was marked completed, or null',
  })
  completedAt!: Date | null;

  @ApiProperty({
    type: Date,
    description: 'Record creation timestamp',
  })
  createdAt!: Date;

  @ApiProperty({
    type: Date,
    description: 'Record last updated timestamp',
  })
  updatedAt!: Date;

  @ApiProperty({
    type: () => SiteVisitUserSummaryDto,
    description: 'Broker assigned to the site visit',
  })
  user!: SiteVisitUserSummaryDto;
}

export class SiteVisitAgendaItemDto extends SiteVisitDto {
  @ApiProperty({
    type: () => SiteVisitLeadSummaryDto,
    description: 'Assigned lead details with decrypted phone',
  })
  lead!: SiteVisitLeadSummaryDto;
}

export class SiteVisitAgendaResponseDto {
  @ApiProperty({
    type: () => [SiteVisitAgendaItemDto],
    description: 'List of site visits matching agenda filter',
  })
  items!: SiteVisitAgendaItemDto[];

  @ApiProperty({ description: 'Current page number' })
  page!: number;

  @ApiProperty({ description: 'Items per page limit' })
  limit!: number;

  @ApiProperty({ description: 'Total count of matching site visits' })
  total!: number;
}
