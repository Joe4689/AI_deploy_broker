import { ApiProperty } from '@nestjs/swagger';
import { Seniority } from '@prisma/client';

export class TeamDashboardMemberInfoDto {
  @ApiProperty({ description: 'Team member user ID' })
  id!: string;

  @ApiProperty({ description: 'Team member full name' })
  fullName!: string;

  @ApiProperty({ enum: Seniority, description: 'Team member seniority level' })
  seniority!: Seniority;

  @ApiProperty({ description: 'Whether the user account is active' })
  isActive!: boolean;
}

export class TeamDashboardTotalsDto {
  @ApiProperty({
    description: 'Current open leads (not WON or LOST) assigned to member',
  })
  activeLeads!: number;

  @ApiProperty({
    description:
      'Distinct leads assigned to member in period or withdrawn from member in period',
  })
  newLeadsInPeriod!: number;

  @ApiProperty({
    description:
      'Share of newLeadsInPeriod currently assigned to member and moved out of NEW (0-1, 2 decimals)',
  })
  contactedRate!: number;

  @ApiProperty({
    description:
      'Pending follow-ups owned by member with dueAt < now on open leads',
  })
  overdueFollowUps!: number;

  @ApiProperty({
    description: 'Completed site visits scheduled in period for member',
  })
  siteVisitsCompleted!: number;

  @ApiProperty({
    description: 'Deals won (closedById = member, signedAt in period)',
  })
  dealsWon!: number;

  @ApiProperty({
    description: 'Total commission amount from deals won in period as decimal string',
  })
  commission!: string;

  @ApiProperty({
    description:
      'Count of LEAD_REASSIGNED and LEAD_WITHDRAWN activities from member in period',
  })
  leadsWithdrawnFrom!: number;

  @ApiProperty({
    description:
      'Count of LEAD_REASSIGNED and LEAD_WITHDRAWN activities to member in period',
  })
  leadsReceived!: number;

  @ApiProperty({
    description: 'Current count of OPEN coaching action items for member',
  })
  coachingOpenItems!: number;

  @ApiProperty({
    description:
      'Current count of OPEN coaching action items for member with dueAt < now',
  })
  coachingOverdueItems!: number;
}

export class TeamDashboardMemberRowDto extends TeamDashboardTotalsDto {
  @ApiProperty({ type: TeamDashboardMemberInfoDto })
  member!: TeamDashboardMemberInfoDto;
}
