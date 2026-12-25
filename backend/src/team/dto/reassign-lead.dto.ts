import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';
import {
  USER_ID_MAX_LENGTH,
  USER_ID_REGEX,
} from '../../common/validation/user-id.constant';

export class ReassignLeadDto {
  @ApiProperty({
    description: 'Target active team member user ID',
    example: 'usr-cairo-broker-2',
  })
  @IsNotEmpty()
  @IsString()
  @MaxLength(USER_ID_MAX_LENGTH)
  @NoControlCharacters()
  @Matches(USER_ID_REGEX, {
    message:
      'toUserId must contain only alphanumeric characters, hyphens, or underscores',
  })
  toUserId!: string;

  @ApiPropertyOptional({
    maxLength: 500,
    description: 'Optional reason for reassigning the lead (max 500 chars)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  @NoControlCharacters({ allowNewlines: true })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  reason?: string;
}
