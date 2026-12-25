import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';

export class NoShowSiteVisitDto {
  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'Reason or notes regarding the no-show (max 1000 characters, no control characters)',
    example: 'Client did not answer phone calls at meeting time.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @NoControlCharacters({ allowNewlines: true })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  note?: string;
}
