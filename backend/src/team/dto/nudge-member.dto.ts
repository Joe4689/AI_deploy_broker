import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { CUID_REGEX } from '../../common/pipes/parse-cuid.pipe';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';

export class NudgeMemberDto {
  @ApiPropertyOptional({
    type: [String],
    maxItems: 20,
    description: 'Optional list of unique lead CUIDs assigned to the member (0–20)',
    example: ['clh1cairo0001000000000001'],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsString({ each: true })
  @Matches(CUID_REGEX, {
    each: true,
    message: 'Each leadId must be a valid CUID',
  })
  leadIds?: string[];

  @ApiPropertyOptional({
    maxLength: 300,
    description: 'Optional single-line note for the broker (max 300 chars)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  @NoControlCharacters()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  note?: string;
}
