import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FollowUpType } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';
import { IsValidDueAt } from './validators/follow-up.validators';

export class CreateFollowUpDto {
  @ApiProperty({
    enum: FollowUpType,
    description: 'Type of scheduled follow-up (CALL, WHATSAPP, MEETING)',
  })
  @IsNotEmpty()
  @IsEnum(FollowUpType)
  type!: FollowUpType;

  @ApiProperty({
    type: String,
    description:
      'Scheduled due date/time in ISO 8601 format (> now - 1 min, < now + 365 days)',
  })
  @IsNotEmpty()
  @IsISO8601(
    { strict: true },
    { message: 'dueAt must be a valid ISO 8601 date string' },
  )
  @IsValidDueAt()
  dueAt!: string;

  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'Optional note for the follow-up (max 1000 characters, no control characters)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @NoControlCharacters({ allowNewlines: true })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  note?: string;
}
