import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PropertyFeedback } from '@prisma/client';
import {
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  NotEquals,
} from 'class-validator';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';

export class UpdateFeedbackDto {
  @ApiProperty({
    enum: PropertyFeedback,
    example: PropertyFeedback.INTERESTED,
    description: 'Updated feedback status (cannot be PENDING)',
  })
  @IsEnum(PropertyFeedback)
  @NotEquals(PropertyFeedback.PENDING, {
    message: 'feedback cannot be PENDING',
  })
  feedback: PropertyFeedback;

  @ApiPropertyOptional({
    maxLength: 1000,
    description: 'Optional feedback note',
    example: 'Client liked the layout and requested an on-site visit.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @NoControlCharacters()
  note?: string;
}
