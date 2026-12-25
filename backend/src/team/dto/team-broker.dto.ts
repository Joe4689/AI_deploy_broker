import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CoachingTopic, Role, Seniority } from '@prisma/client';
import { OneOnOneDto } from '../../coaching/one-on-ones/dto/one-on-one.dto';
import type { BrokerHealthStatus } from '../metrics/team-read-metrics.util';
import { TeamTargetProjectionDto } from '../targets/dto/team-targets-response.dto';

export class VisitsToDealsDto {
  @ApiProperty({ description: 'Deals closed in the current Cairo quarter' })
  deals!: number;

  @ApiProperty({ description: 'Completed site visits in the current Cairo quarter' })
  visits!: number;
}

export class BrokerWeekActivityDto {
  @ApiProperty({ description: 'Outbound calls in the current Cairo work week' })
  calls!: number;

  @ApiProperty({ description: 'Outbound WhatsApp replies in the current Cairo work week' })
  replies!: number;

  @ApiProperty({ description: 'Completed site visits in the current Cairo work week' })
  visits!: number;

  @ApiProperty({ description: 'Notes logged in the current Cairo work week' })
  notes!: number;
}

export class BrokerOpenPipelineDto {
  @ApiProperty()
  NEW!: number;

  @ApiProperty()
  CONTACTED!: number;

  @ApiProperty()
  QUALIFIED!: number;

  @ApiProperty()
  PROPERTIES_SENT!: number;

  @ApiProperty()
  SITE_VISIT!: number;

  @ApiProperty()
  NEGOTIATION!: number;
}

export class TeamBrokerStatsDto {
  @ApiProperty({ description: 'Open leads count' })
  active!: number;

  @ApiProperty({ description: 'Open stale leads count (4+ Cairo days untouched)' })
  stale!: number;

  @ApiProperty({ description: 'Open unreplied leads count' })
  unreplied!: number;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Median first-reply time in active Cairo minutes (last 30 days), or null',
  })
  firstReplyMin!: number | null;

  @ApiProperty({ description: 'Deals closed in the current Cairo quarter' })
  closed!: number;

  @ApiProperty({ description: 'Current-quarter deal target (0 if unset)' })
  target!: number;

  @ApiProperty({ type: TeamTargetProjectionDto })
  projected!: TeamTargetProjectionDto;

  @ApiProperty({ enum: ['at_capacity', 'needs_coaching', 'behind', 'on_track'] })
  status!: BrokerHealthStatus;

  @ApiProperty({ type: VisitsToDealsDto })
  visitsToDeals!: VisitsToDealsDto;

  @ApiProperty({ type: BrokerWeekActivityDto })
  week!: BrokerWeekActivityDto;

  @ApiProperty({ type: BrokerOpenPipelineDto })
  pipeline!: BrokerOpenPipelineDto;
}

export class TeamBrokerRowDto {
  @ApiProperty({ description: 'Member user ID' })
  userId!: string;

  @ApiProperty({ description: 'Member full name' })
  fullName!: string;

  @ApiProperty({ enum: Role })
  role!: Role;

  @ApiProperty({ enum: Seniority })
  seniority!: Seniority;

  @ApiProperty({ description: 'True when this row represents the calling team leader' })
  isYou!: boolean;

  @ApiProperty({ type: Date, description: 'User creation/join timestamp' })
  joinedAt!: Date;

  @ApiProperty({ description: 'Display-only active lead capacity threshold' })
  capacity!: number;

  @ApiProperty({ type: TeamBrokerStatsDto })
  stats!: TeamBrokerStatsDto;
}

export class TeamBrokerComparisonDto {
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Team median first-reply time in active Cairo minutes, or null',
  })
  firstReplyMin!: number | null;

  @ApiProperty({ description: 'Average active leads per active team member' })
  activeAvg!: number;

  @ApiProperty({ description: 'Average stale leads per active team member' })
  staleAvg!: number;

  @ApiProperty({ type: VisitsToDealsDto })
  visitsToDeals!: VisitsToDealsDto;
}

export class BrokerCoachingNoteDto {
  @ApiProperty({ description: 'Coaching session ID (CUID)' })
  id!: string;

  @ApiProperty({ type: Date })
  createdAt!: Date;

  @ApiProperty({ enum: CoachingTopic })
  topic!: CoachingTopic;

  @ApiProperty()
  notes!: string;
}

export class TeamBrokerDetailDto extends TeamBrokerRowDto {
  @ApiProperty({ type: TeamBrokerComparisonDto })
  team!: TeamBrokerComparisonDto;

  @ApiPropertyOptional({
    type: OneOnOneDto,
    nullable: true,
    description: 'Newest 1:1 planned by caller for this broker, or null',
  })
  oneOnOne!: OneOnOneDto | null;

  @ApiProperty({
    type: [BrokerCoachingNoteDto],
    description: 'Latest 10 coaching sessions authored by caller for this broker',
  })
  notes!: BrokerCoachingNoteDto[];
}
