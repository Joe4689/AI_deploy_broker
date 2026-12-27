import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NoteTagStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';
import { AssignedToUserDto } from '../../leads/dto/assigned-to-user.dto';
import {
  READY_TAG_CODES,
  TAG_DESCRIPTION_MAX,
  TAG_NAME_MAX,
} from '../note-tags';
import type { ReadyTag } from '../note-tags';
import { NOTES_LIMIT } from '../score-lead';
import { POINTS_INTENTS } from '../scoring-points';
import type { PointsIntent } from '../scoring-points';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class ReadyTagDto {
  @ApiProperty({ enum: READY_TAG_CODES })
  code!: ReadyTag;

  @ApiProperty({ enum: POINTS_INTENTS })
  intent!: PointsIntent;

  @ApiProperty({
    description: `What it adds now, from -${NOTES_LIMIT} to ${NOTES_LIMIT}`,
  })
  points!: number;
}

export class NoteTagDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty({
    enum: POINTS_INTENTS,
    nullable: true,
    description: 'The intent it counts as, or null',
  })
  intent!: PointsIntent | null;

  @ApiProperty({ description: 'What it adds now. 0 until it is approved' })
  points!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: "The agent's own points, or null when it counts as an intent",
  })
  ownPoints!: number | null;

  @ApiProperty({ type: String, nullable: true })
  reason!: string | null;

  @ApiProperty({
    enum: POINTS_INTENTS,
    nullable: true,
    description: 'The closest intent, to compare the own points with',
  })
  closestIntent!: PointsIntent | null;

  @ApiProperty({ type: Number, nullable: true })
  closestPoints!: number | null;

  @ApiProperty({ enum: NoteTagStatus })
  status!: NoteTagStatus;

  @ApiProperty({ type: () => AssignedToUserDto, nullable: true })
  createdBy!: AssignedToUserDto | null;

  @ApiProperty()
  createdAt!: Date;
}

export class NoteTagsDto {
  @ApiProperty({ type: () => [ReadyTagDto] })
  ready!: ReadyTagDto[];

  @ApiProperty({
    type: () => [NoteTagDto],
    description: "The team's own tags, waiting ones first",
  })
  custom!: NoteTagDto[];

  @ApiProperty({ description: 'True when the caller leads the team' })
  canManage!: boolean;

  @ApiProperty({
    description: 'False when the caller is in no team, so they cannot add tags',
  })
  canCreate!: boolean;

  @ApiProperty({
    description: 'The most that all notes together add or take away',
  })
  limit!: number;
}

export class DescribeTagDto {
  @ApiProperty({ maxLength: TAG_NAME_MAX, example: 'Waiting for his bonus' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(TAG_NAME_MAX)
  @NoControlCharacters()
  name!: string;

  @ApiProperty({
    maxLength: TAG_DESCRIPTION_MAX,
    description:
      'What the tag means, with no client names or numbers. The AI reads it once',
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(TAG_DESCRIPTION_MAX)
  @NoControlCharacters()
  description!: string;
}

export class TagMatchDto {
  @ApiProperty({
    enum: POINTS_INTENTS,
    nullable: true,
    description: 'The closest intent, or null when none fits',
  })
  intent!: PointsIntent | null;

  @ApiProperty({ description: 'False when a person should pick instead' })
  sure!: boolean;

  @ApiProperty({ description: 'What the tag would add as this intent' })
  points!: number;

  @ApiProperty({
    description: 'False when the AI could not be asked. The agent picks then',
  })
  available!: boolean;

  @ApiProperty({
    type: () => [NoteTagDto],
    description: "The team's tags with nearly the same name, closest first",
  })
  similar!: NoteTagDto[];

  @ApiProperty({
    enum: READY_TAG_CODES,
    nullable: true,
    description: 'The ready-made tag that means the same, or null',
  })
  similarReady!: ReadyTag | null;
}

export class CreateNoteTagDto extends DescribeTagDto {
  @ApiPropertyOptional({
    enum: POINTS_INTENTS,
    description: 'The intent it counts as. Without it and points, it adds 0',
  })
  @IsOptional()
  @IsIn(POINTS_INTENTS)
  intent?: PointsIntent;

  @ApiPropertyOptional({
    minimum: -NOTES_LIMIT,
    maximum: NOTES_LIMIT,
    description: "The agent's own points. They count once the leader approves",
  })
  @IsOptional()
  @IsInt()
  @Min(-NOTES_LIMIT)
  @Max(NOTES_LIMIT)
  points?: number;

  @ApiPropertyOptional({
    maxLength: TAG_DESCRIPTION_MAX,
    description: 'Why these points. Needed with points',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(TAG_DESCRIPTION_MAX)
  @NoControlCharacters()
  reason?: string;

  @ApiPropertyOptional({
    enum: POINTS_INTENTS,
    description: 'The intent the AI found, kept for the leader to compare',
  })
  @IsOptional()
  @IsIn(POINTS_INTENTS)
  suggestedIntent?: PointsIntent;
}

export class ReviewNoteTagDto {
  @ApiProperty({
    enum: [NoteTagStatus.ACTIVE, NoteTagStatus.REJECTED],
    description:
      'ACTIVE approves the tag, also with the changes below. REJECTED keeps it on its notes with 0 points',
  })
  @IsIn([NoteTagStatus.ACTIVE, NoteTagStatus.REJECTED])
  status!: 'ACTIVE' | 'REJECTED';

  @ApiPropertyOptional({ enum: POINTS_INTENTS })
  @IsOptional()
  @IsIn(POINTS_INTENTS)
  intent?: PointsIntent;

  @ApiPropertyOptional({ minimum: -NOTES_LIMIT, maximum: NOTES_LIMIT })
  @IsOptional()
  @IsInt()
  @Min(-NOTES_LIMIT)
  @Max(NOTES_LIMIT)
  points?: number;
}
