import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ActivityDirection,
  CoachingFeedbackRating,
  CoachingReviewReason,
  CoachingReviewStatus,
} from '@prisma/client';
import {
  CoachingLeadSummaryDto,
  CoachingUserSummaryDto,
} from '../../dto/coaching-session.dto';

export class CoachingCandidateDto {
  @ApiProperty({ description: 'Lead ID (CUID)' })
  leadId!: string;

  @ApiProperty({ description: 'Lead full name' })
  leadName!: string;

  @ApiProperty({ description: 'Broker user ID' })
  brokerId!: string;

  @ApiProperty({ description: 'Broker full name' })
  brokerName!: string;

  @ApiProperty({
    enum: CoachingReviewReason,
    description: 'Rule-based reason this lead is a review candidate',
  })
  reason!: CoachingReviewReason;

  @ApiProperty({
    type: Date,
    description: 'Assignment timestamp (SLOW_FIRST_REPLY) or deal signedAt (WON_EXAMPLE)',
  })
  occurredAt!: Date;
}

export class CoachingReviewFeedbackDto {
  @ApiPropertyOptional({
    enum: CoachingFeedbackRating,
    nullable: true,
    description: 'Feedback rating',
  })
  rating!: CoachingFeedbackRating | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Feedback message',
  })
  message!: string | null;

  @ApiProperty({ description: 'Whether first sentence is added to future 1:1 on send' })
  addToOneOnOne!: boolean;

  @ApiPropertyOptional({
    type: Date,
    nullable: true,
    description: 'Timestamp when feedback was last saved',
  })
  savedAt!: Date | null;
}

export class CoachingReviewCommentDto {
  @ApiProperty({ description: 'Comment ID (CUID)' })
  id!: string;

  @ApiProperty({ description: 'Anchored WhatsApp activity ID (CUID)' })
  afterActivityId!: string;

  @ApiProperty({ description: 'Comment text' })
  text!: string;

  @ApiProperty({ type: Date, description: 'Creation timestamp' })
  createdAt!: Date;
}

export class CoachingReviewMessageDto {
  @ApiProperty({ description: 'Activity ID (CUID)' })
  id!: string;

  @ApiProperty({ enum: ActivityDirection, description: 'Message direction' })
  direction!: ActivityDirection;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'Message text' })
  content!: string | null;

  @ApiProperty({ type: Date, description: 'Message timestamp' })
  occurredAt!: Date;

  @ApiProperty({ type: CoachingUserSummaryDto, description: 'Activity user summary' })
  user!: CoachingUserSummaryDto;
}

export class CoachingReviewDto {
  @ApiProperty({ description: 'Coaching review ID (CUID)' })
  id!: string;

  @ApiProperty({ enum: CoachingReviewReason, description: 'Review reason' })
  reason!: CoachingReviewReason;

  @ApiProperty({ enum: CoachingReviewStatus, description: 'Review status' })
  status!: CoachingReviewStatus;

  @ApiProperty({ type: CoachingLeadSummaryDto, description: 'Reviewed lead' })
  lead!: CoachingLeadSummaryDto;

  @ApiProperty({ type: CoachingUserSummaryDto, description: 'Coached broker' })
  broker!: CoachingUserSummaryDto;

  @ApiProperty({ type: CoachingUserSummaryDto, description: 'Authoring team leader' })
  teamLeader!: CoachingUserSummaryDto;

  @ApiPropertyOptional({
    type: CoachingReviewFeedbackDto,
    nullable: true,
    description: 'Draft or sent feedback, or null if none saved yet',
  })
  feedback!: CoachingReviewFeedbackDto | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Linked coaching session ID once sent',
  })
  coachingSessionId!: string | null;

  @ApiProperty({ description: 'Number of leader comments on this review' })
  commentCount!: number;

  @ApiProperty({ type: Date, description: 'Creation timestamp' })
  createdAt!: Date;

  @ApiProperty({ type: Date, description: 'Last update timestamp' })
  updatedAt!: Date;
}

export class CoachingReviewDetailDto extends CoachingReviewDto {
  @ApiProperty({
    type: [CoachingReviewMessageDto],
    description: 'Lead WhatsApp activities (both directions), oldest first, max 200',
  })
  messages!: CoachingReviewMessageDto[];

  @ApiProperty({
    type: [CoachingReviewCommentDto],
    description: 'Leader-only comments ordered oldest first',
  })
  comments!: CoachingReviewCommentDto[];
}
