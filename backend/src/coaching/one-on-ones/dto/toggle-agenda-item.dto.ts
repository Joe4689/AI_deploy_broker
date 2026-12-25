import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class ToggleAgendaItemDto {
  @ApiProperty({ description: 'Whether the agenda item is completed' })
  @IsBoolean()
  done!: boolean;
}
