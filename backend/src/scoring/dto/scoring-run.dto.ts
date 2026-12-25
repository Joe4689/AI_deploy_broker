import { ApiProperty } from '@nestjs/swagger';
import { ScoringRunStatus, ScoringTrigger } from '@prisma/client';

export class ScoringProvidersDto {
  @ApiProperty({ example: 'jev-1.16+q2' })
  intents!: string;

  @ApiProperty({ example: 'gpt-6-luna+p4' })
  slots!: string;
}

export class ScoringMessagesDto {
  @ApiProperty({ description: 'Client messages this run set out to read' })
  total!: number;

  @ApiProperty()
  read!: number;

  @ApiProperty({ description: 'Tried, or given up on, without a reading' })
  failed!: number;

  @ApiProperty({
    description: 'Over the limit of one run: the next run reads them',
  })
  left!: number;
}

export class ScoringLeadsDto {
  @ApiProperty({ description: 'Open leads the run covers' })
  total!: number;

  @ApiProperty()
  scored!: number;

  @ApiProperty({
    description: 'Kept their old score, because a message is still unread',
  })
  notUpdated!: number;
}

export class ScoringRunDto {
  @ApiProperty({ description: 'Run unique identifier (CUID)' })
  id!: string;

  @ApiProperty({ enum: ScoringRunStatus })
  status!: ScoringRunStatus;

  @ApiProperty({ enum: ScoringTrigger })
  trigger!: ScoringTrigger;

  @ApiProperty({
    type: () => ScoringProvidersDto,
    nullable: true,
    description: 'What read the messages. Null when this run read none',
  })
  providers!: ScoringProvidersDto | null;

  @ApiProperty({ type: () => ScoringMessagesDto })
  messages!: ScoringMessagesDto;

  @ApiProperty({ type: () => ScoringLeadsDto })
  leads!: ScoringLeadsDto;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Why messages were left unread, or why the run failed (e.g. provider_out_of_credit, m1_unreachable, interrupted)',
  })
  error!: string | null;

  @ApiProperty()
  startedAt!: Date;

  @ApiProperty({ type: Date, nullable: true })
  finishedAt!: Date | null;
}
