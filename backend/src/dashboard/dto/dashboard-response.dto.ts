import { ApiProperty } from '@nestjs/swagger';
import { LeadStatus } from '@prisma/client';
import { DashboardPeriod } from './dashboard-query.dto';

export class DashboardActivityDto {
  @ApiProperty({ description: 'Total phone calls logged in period' })
  calls!: number;

  @ApiProperty({ description: 'Total answered phone calls in period' })
  answeredCalls!: number;

  @ApiProperty({ description: 'Total WhatsApp messages logged in period' })
  whatsappMessages!: number;

  @ApiProperty({ description: 'Total notes logged in period' })
  notes!: number;

  @ApiProperty({ description: 'Total property shared activities in period' })
  propertiesShared!: number;

  @ApiProperty({
    description: 'Unique leads contacted (via calls or WhatsApp) in period',
  })
  uniqueLeadsContacted!: number;
}

export class DashboardPipelineDto {
  @ApiProperty({
    description: "Current snapshot of caller's queue by lead status",
    type: Object,
  })
  byStatus!: Record<LeadStatus, number>;

  @ApiProperty({ description: "Total leads currently in caller's queue" })
  total!: number;
}

export class DashboardMovementDto {
  @ApiProperty({
    description: 'New leads assigned to caller during the period',
  })
  newLeadsAssigned!: number;

  @ApiProperty({
    description:
      'Count of status transitions made by caller in period grouped by destination status',
    type: Object,
  })
  movedTo!: Record<LeadStatus, number>;

  @ApiProperty({
    description: 'Count of leads transitioned to LOST by caller in period',
  })
  lost!: number;
}

export class DashboardVisitsDto {
  @ApiProperty({
    description: 'Total site visits scheduled in period for caller',
  })
  scheduled!: number;

  @ApiProperty({
    description: 'Total site visits marked COMPLETED in period for caller',
  })
  completed!: number;

  @ApiProperty({
    description: 'Total site visits marked NO_SHOW in period for caller',
  })
  noShow!: number;

  @ApiProperty({
    description: 'Total site visits marked CANCELLED in period for caller',
  })
  cancelled!: number;
}

export class DashboardOffersDto {
  @ApiProperty({
    description: 'Offers proposed by caller (created in period)',
  })
  proposed!: number;

  @ApiProperty({
    description: 'Caller offers accepted (responded in period)',
  })
  accepted!: number;

  @ApiProperty({
    description: 'Caller offers rejected (responded in period)',
  })
  rejected!: number;
}

export class DashboardDealsDto {
  @ApiProperty({ description: 'Count of deals closed by caller in period' })
  count!: number;

  @ApiProperty({ description: 'Total value of deals closed by caller in period' })
  totalValue!: number;

  @ApiProperty({
    description: 'Total commission earned from deals closed by caller in period',
  })
  totalCommission!: number;
}

export class DashboardFollowUpsDto {
  @ApiProperty({ description: 'Follow-ups due in the period for caller' })
  dueInPeriod!: number;

  @ApiProperty({
    description:
      'Follow-ups due in period completed on time (completedAt <= dueAt + 60m)',
  })
  completedOnTime!: number;

  @ApiProperty({
    description:
      'Follow-ups due in period completed late (completedAt > dueAt + 60m)',
  })
  completedLate!: number;

  @ApiProperty({
    description:
      'Pending follow-ups overdue now (caller follow-ups where lead is still assigned to caller)',
  })
  overdueNow!: number;
}

export class DashboardResponseDto {
  @ApiProperty({
    enum: DashboardPeriod,
    description: 'Selected period (today, week, month)',
  })
  period!: DashboardPeriod;

  @ApiProperty({
    description: 'Start of period in UTC (matching Cairo-local boundary)',
  })
  from!: string;

  @ApiProperty({
    description: 'End of period in UTC (matching Cairo-local boundary)',
  })
  to!: string;

  @ApiProperty({ type: DashboardActivityDto })
  activity!: DashboardActivityDto;

  @ApiProperty({ type: DashboardPipelineDto })
  pipeline!: DashboardPipelineDto;

  @ApiProperty({ type: DashboardMovementDto })
  movement!: DashboardMovementDto;

  @ApiProperty({ type: DashboardVisitsDto })
  visits!: DashboardVisitsDto;

  @ApiProperty({ type: DashboardOffersDto })
  offers!: DashboardOffersDto;

  @ApiProperty({ type: DashboardDealsDto })
  deals!: DashboardDealsDto;

  @ApiProperty({ type: DashboardFollowUpsDto })
  followUps!: DashboardFollowUpsDto;
}
