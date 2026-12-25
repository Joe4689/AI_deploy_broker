import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';
import { NoControlCharacters } from '../../common/validation/no-control-characters.decorator';

export class CancelSiteVisitDto {
  @ApiProperty({
    minLength: 3,
    maxLength: 500,
    description: 'Reason for cancellation (3..500 characters, no control characters)',
    example: 'Client had an emergency and requested full cancellation.',
  })
  @IsNotEmpty()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  @NoControlCharacters({ allowNewlines: true })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  reason!: string;
}
