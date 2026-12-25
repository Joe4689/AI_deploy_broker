import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CoachingTopic } from '@prisma/client';
import { CoachingActionItemDto } from './coaching-action-item.dto';

export class CoachingUserSummaryDto {
  @ApiProperty({ description: 'User unique identifier' })
  id!: string;

  @ApiProperty({ description: 'User full name' })
  fullName!: string;
}

export class CoachingLeadSummaryDto {
  @ApiProperty({ description: 'Lead unique identifier (CUID)' })
  id!: string;

  @ApiProperty({ description: 'Lead full name' })
  fullName!: string;
}

export class CoachingSessionDto {
  @ApiProperty({ description: 'Coaching session unique identifier (CUID)' })
  id!: string;

  @ApiProperty({ enum: CoachingTopic, description: 'Coaching topic' })
  topic!: CoachingTopic;

  @ApiProperty({ description: 'Coaching session notes' })
  notes!: string;

  @ApiPropertyOptional({
    type: CoachingLeadSummaryDto,
    nullable: true,
    description: 'Optional linked lead summary',
  })
  lead!: CoachingLeadSummaryDto | null;

  @ApiProperty({
    type: CoachingUserSummaryDto,
    description: 'Authoring team leader summary',
  })
  teamLeader!: CoachingUserSummaryDto;

  @ApiProperty({
    type: CoachingUserSummaryDto,
    description: 'Coached broker summary',
  })
  broker!: CoachingUserSummaryDto;

  @ApiPropertyOptional({
    type: Date,
    nullable: true,
    description: 'Timestamp when broker acknowledged the session, or null',
  })
  acknowledgedAt!: Date | null;

  @ApiProperty({ description: 'Creation timestamp' })
  createdAt!: Date;

  @ApiProperty({
    type: [CoachingActionItemDto],
    description: 'Action items ordered by dueAt ascending',
  })
  actionItems!: CoachingActionItemDto[];
}
