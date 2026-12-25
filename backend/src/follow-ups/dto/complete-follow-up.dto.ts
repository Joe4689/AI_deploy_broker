import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';

export class CompleteFollowUpDto {
  @ApiPropertyOptional({
    maxLength: 1000,
    description:
      'Optional completion note. If provided, also writes a NOTE activity on the lead in the same transaction.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @NoControlCharacters({ allowNewlines: true })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  note?: string;
}
