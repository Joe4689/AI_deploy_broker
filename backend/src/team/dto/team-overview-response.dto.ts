import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CoachingReviewReason } from '@prisma/client';

export class TeamOverviewIdentityDto {
  @ApiProperty({ description: 'Team unique identifier (CUID)' })
  id!: string;

  @ApiProperty({ description: 'Team name' })
  name!: string;
}

export class TeamOverviewUnrepliedDto {
  @ApiProperty({ description: 'Number of open unreplied leads in the team' })
  count!: number;

  @ApiProperty({
    description:
      'Active Cairo minutes elapsed on the longest-waiting unreplied lead (0 when none)',
  })
  longestMin!: number;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'User ID of the owner of the longest-waiting unreplied lead, or null when none',
  })
  brokerId!: string | null;
}

export class TeamOverviewFirstReplyDto {
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      'Team median first-reply time in active Cairo minutes over the last 30 days, or null when no replies',
  })
  teamMin!: number | null;

  @ApiProperty({ example: 15, description: 'Target first-reply time in minutes' })
  targetMin!: number;
}

export class TeamOverviewTargetDto {
  @ApiProperty({ description: 'Deals closed so far in the current Cairo quarter' })
  done!: number;

  @ApiProperty({ description: 'Team deals target for the current Cairo quarter' })
  total!: number;

  @ApiProperty({ type: Date, description: 'Exclusive end of the current Cairo quarter' })
  endsAt!: Date;

  @ApiProperty({ description: 'Calendar days remaining in the current Cairo quarter' })
  daysLeft!: number;
}

export class TeamOverviewStaleDto {
  @ApiProperty({ description: 'Number of open stale leads (4+ Cairo calendar days untouched)' })
  count!: number;

  @ApiProperty({ example: 4, description: 'Stale threshold in Cairo calendar days' })
  days!: number;

  @ApiProperty({
    type: [String],
    description: 'Up to 2 team member user IDs with the most stale leads',
  })
  topBrokerIds!: string[];

  @ApiProperty({ description: 'Combined stale lead count held by topBrokerIds' })
  topCount!: number;
}

export class TeamOverviewDistributionTodayDto {
  @ApiProperty({ description: 'LEAD_WITHDRAWN activities today on team leads' })
  auto!: number;

  @ApiProperty({ description: 'LEAD_REASSIGNED activities today by the team leader' })
  manual!: number;
}

export class TeamOverviewCoachingQueueItemDto {
  @ApiProperty({ description: 'Broker user ID' })
  brokerId!: string;

  @ApiProperty({ enum: CoachingReviewReason, description: 'Review reason' })
  reason!: CoachingReviewReason;

  @ApiProperty({ description: 'Coaching review ID (CUID)' })
  reviewId!: string;

  @ApiPropertyOptional({
    type: Date,
    nullable: true,
    description: 'Scheduled timestamp of the broker’s upcoming 1:1, or null',
  })
  oneOnOneAt!: Date | null;
}

export class TeamOverviewResponseDto {
  @ApiProperty({ type: Date, description: 'Server snapshot timestamp' })
  asOf!: Date;

  @ApiProperty({ type: TeamOverviewIdentityDto })
  team!: TeamOverviewIdentityDto;

  @ApiProperty({ description: 'Count of active members in the team (including leader)' })
  brokerCount!: number;

  @ApiProperty({ description: 'Total open leads assigned to team members' })
  activeLeads!: number;

  @ApiProperty({ type: TeamOverviewUnrepliedDto })
  unreplied!: TeamOverviewUnrepliedDto;

  @ApiProperty({ type: TeamOverviewFirstReplyDto })
  firstReply!: TeamOverviewFirstReplyDto;

  @ApiPropertyOptional({
    type: TeamOverviewTargetDto,
    nullable: true,
    description: 'Current-quarter team target summary, or null if not set',
  })
  target!: TeamOverviewTargetDto | null;

  @ApiProperty({ type: TeamOverviewStaleDto })
  stale!: TeamOverviewStaleDto;

  @ApiProperty({ type: TeamOverviewDistributionTodayDto })
  distributionToday!: TeamOverviewDistributionTodayDto;

  @ApiProperty({ type: [TeamOverviewCoachingQueueItemDto] })
  coachingQueue!: TeamOverviewCoachingQueueItemDto[];
}
