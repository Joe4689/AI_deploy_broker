import { ApiProperty } from '@nestjs/swagger';

export class OneOnOneAgendaItemDto {
  @ApiProperty({ description: 'Agenda item unique identifier (CUID)' })
  id!: string;

  @ApiProperty({ description: 'Agenda item text' })
  text!: string;

  @ApiProperty({ description: 'Whether the agenda item is done' })
  done!: boolean;
}

export class OneOnOneDto {
  @ApiProperty({ description: '1:1 unique identifier (CUID)' })
  id!: string;

  @ApiProperty({ type: Date, description: 'Scheduled timestamp' })
  scheduledAt!: Date;

  @ApiProperty({ description: 'Duration in minutes' })
  durationMin!: number;

  @ApiProperty({
    type: [OneOnOneAgendaItemDto],
    description: 'Agenda items ordered by creation time ascending',
  })
  agenda!: OneOnOneAgendaItemDto[];
}
