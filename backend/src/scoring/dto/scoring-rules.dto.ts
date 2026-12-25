import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsObject, Max, Min } from 'class-validator';
import { AssignedToUserDto } from '../../leads/dto/assigned-to-user.dto';
import { POINTS_LIMIT, THESIS_POINTS } from '../scoring-points';
import type { ScoringPoints } from '../scoring-points';

const POINTS_SCHEMA = {
  type: 'object',
  additionalProperties: true,
  example: THESIS_POINTS,
} as const;

export class ScoringRulesDto {
  @ApiProperty({
    description:
      'Version in use. 0 means the thesis points: the team saved none',
  })
  version!: number;

  @ApiProperty({
    ...POINTS_SCHEMA,
    description: "The points that score this team's leads from the next run",
  })
  points!: ScoringPoints;

  @ApiProperty({
    ...POINTS_SCHEMA,
    description: 'The thesis points, to compare with or to go back to',
  })
  thesisPoints!: ScoringPoints;

  @ApiProperty({ description: 'True when the caller leads the team' })
  canEdit!: boolean;

  @ApiProperty({ type: Date, nullable: true })
  savedAt!: Date | null;

  @ApiProperty({ type: () => AssignedToUserDto, nullable: true })
  savedBy!: AssignedToUserDto | null;
}

export class SaveScoringRulesDto {
  @ApiProperty({
    description:
      'The version that was on the page. The save is refused when someone else saved after it',
  })
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  basedOnVersion!: number;

  @ApiProperty({
    ...POINTS_SCHEMA,
    description: `The whole table, in whole numbers. Intents: -${POINTS_LIMIT} to ${POINTS_LIMIT}. The rest: 0 to ${POINTS_LIMIT}`,
  })
  // Its contents are checked by findPointsProblems
  @IsObject()
  points!: ScoringPoints;
}
