import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LeadScoreState } from '@prisma/client';
import type { LeadBucket } from '../../scoring/score-lead';

export const LEAD_BUCKETS = [
  'HOT',
  'WARM',
  'COLD',
] as const satisfies readonly LeadBucket[];

export class ScoreReasonDto {
  @ApiProperty({
    example: 'viewing_request',
    description:
      'An intent, detail_budget, detail_place, detail_propertyType, detail_size, fast_reply, note (a tagged note), notes_limit or postponed_limit',
  })
  code!: string;

  @ApiProperty({
    example: 7.5,
    description: 'Points it adds now, after fading',
  })
  points!: number;

  @ApiPropertyOptional({ description: 'When the client wrote it (ISO 8601)' })
  at?: string;

  @ApiPropertyOptional({ description: 'The message on the timeline' })
  activityId?: string;

  @ApiPropertyOptional({
    description: "Only for note: a ready-made tag, or the id of a team's own",
  })
  tagKey?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: "Only for note: the name of a team's own tag",
  })
  tagName?: string | null;

  @ApiPropertyOptional({ description: 'Only for note: who wrote it' })
  by?: string;
}

export class ScoreTrendPointDto {
  @ApiProperty()
  score!: number;

  @ApiProperty()
  scoredAt!: Date;
}

export class LeadScoringDto {
  @ApiProperty({ enum: LeadScoreState })
  state!: LeadScoreState;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: '0 to 100, or null for NO_MESSAGES and NEEDS_REVIEW',
  })
  score!: number | null;

  @ApiProperty({
    enum: LEAD_BUCKETS,
    nullable: true,
    description: 'HOT from 70, WARM from 40, COLD below',
  })
  bucket!: LeadBucket | null;

  @ApiProperty({
    type: () => [ScoreReasonDto],
    description: 'Up to 3 reasons, the largest first',
  })
  reasons!: ScoreReasonDto[];

  @ApiProperty({ description: 'Version of the scoring formula' })
  rulesVersion!: string;

  @ApiProperty({
    description: "Version of the team's points. 0 means the thesis points",
  })
  pointsVersion!: number;

  @ApiProperty()
  scoredAt!: Date;

  @ApiPropertyOptional({
    type: () => [ScoreTrendPointDto],
    description: 'Up to 7 latest scores, oldest first. Only in GET /leads/:id',
  })
  trend?: ScoreTrendPointDto[];
}
