import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { NoControlCharacters } from '../../../common/validation/no-control-characters.decorator';

export class AddAgendaItemDto {
  @ApiProperty({
    maxLength: 200,
    description: 'Single-line agenda item text (1–200 characters)',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @IsString()
  @MaxLength(200)
  @NoControlCharacters()
  text!: string;
}
