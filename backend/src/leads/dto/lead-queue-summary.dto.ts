import { ApiProperty } from '@nestjs/swagger';
import { LeadStatus } from '@prisma/client';

export class StatusCountsDto implements Record<LeadStatus, number> {
  @ApiProperty({ description: 'Count of leads in NEW status' })
  NEW!: number;

  @ApiProperty({ description: 'Count of leads in CONTACTED status' })
  CONTACTED!: number;

  @ApiProperty({ description: 'Count of leads in QUALIFIED status' })
  QUALIFIED!: number;

  @ApiProperty({ description: 'Count of leads in PROPERTIES_SENT status' })
  PROPERTIES_SENT!: number;

  @ApiProperty({ description: 'Count of leads in SITE_VISIT status' })
  SITE_VISIT!: number;

  @ApiProperty({ description: 'Count of leads in NEGOTIATION status' })
  NEGOTIATION!: number;

  @ApiProperty({ description: 'Count of leads in WON status' })
  WON!: number;

  @ApiProperty({ description: 'Count of leads in LOST status' })
  LOST!: number;
}

export class LeadQueueSummaryDto {
  @ApiProperty({
    type: StatusCountsDto,
    description: 'Lead counts grouped by pipeline status (all statuses present)',
  })
  byStatus!: Record<LeadStatus, number>;

  @ApiProperty({
    description: 'Count of leads with overdue nextFollowUpAt (before start of today in Africa/Cairo)',
  })
  overdueFollowUps!: number;

  @ApiProperty({
    description: 'Count of leads with nextFollowUpAt due today (Africa/Cairo day bounds)',
  })
  dueToday!: number;

  @ApiProperty({
    description: 'Count of leads assigned today (assignedAt in Africa/Cairo day bounds)',
  })
  newToday!: number;

  @ApiProperty({
    description: 'Total leads assigned to caller in this brokerage',
  })
  total!: number;
}
