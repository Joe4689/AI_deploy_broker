import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { VisitOutcome } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';

export class CompleteSiteVisitDto {
  @ApiProperty({
    enum: VisitOutcome,
    description: 'Outcome of the completed site visit',
    example: VisitOutcome.VERY_INTERESTED,
  })
  @IsNotEmpty()
  @IsEnum(VisitOutcome)
  outcome!: VisitOutcome;

  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'Debrief notes or client feedback (max 1000 characters, no control characters)',
    example: 'Client loved the layout and asked for payment plan proposals.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @NoControlCharacters({ allowNewlines: true })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  note?: string;
}
