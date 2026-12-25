import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CoachingTopic } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { CUID_REGEX } from '../../common/pipes/parse-cuid.pipe';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';

export class CreateCoachingActionItemDto {
  @ApiProperty({
    maxLength: 300,
    description: 'Action item title (max 300 characters, no control characters)',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @IsString()
  @MaxLength(300)
  @NoControlCharacters()
  title!: string;

  @ApiProperty({
    type: String,
    description: 'Due date/time in ISO 8601 format (must be in the future)',
  })
  @IsNotEmpty()
  @IsISO8601(
    { strict: true },
    { message: 'dueAt must be a valid ISO 8601 date string' },
  )
  dueAt!: string;
}

export class CreateCoachingSessionDto {
  @ApiProperty({
    enum: CoachingTopic,
    description: 'Coaching session topic',
  })
  @IsNotEmpty()
  @IsEnum(CoachingTopic)
  topic!: CoachingTopic;

  @ApiProperty({
    maxLength: 4000,
    description: 'Private coaching notes (max 4000 characters)',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @IsString()
  @MaxLength(4000)
  @NoControlCharacters({ allowNewlines: true })
  notes!: string;

  @ApiPropertyOptional({
    description: 'Optional lead ID associated with this coaching session (CUID)',
  })
  @IsOptional()
  @IsString()
  @Matches(CUID_REGEX, { message: 'leadId must be a valid CUID' })
  leadId?: string;

  @ApiPropertyOptional({
    type: [CreateCoachingActionItemDto],
    maxItems: 10,
    description: 'Optional list of action items (0 to 10)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => CreateCoachingActionItemDto)
  actionItems?: CreateCoachingActionItemDto[];
}
