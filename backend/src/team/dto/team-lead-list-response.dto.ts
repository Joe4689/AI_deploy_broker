import { ApiProperty } from '@nestjs/swagger';
import { TeamLeadListItemDto } from './team-lead-list-item.dto';

export class TeamLeadTabCountsDto {
  @ApiProperty({ description: 'Total leads in team scope' })
  all!: number;

  @ApiProperty({ description: 'Open unreplied leads in team scope' })
  unreplied!: number;

  @ApiProperty({ description: 'Open stale leads (4+ Cairo days) in team scope' })
  stale!: number;

  @ApiProperty({ description: 'Won leads with deal signed this Cairo month in team scope' })
  won!: number;
}

export class TeamLeadListResponseDto {
  @ApiProperty({
    type: [TeamLeadListItemDto],
    description: 'List of team leads for the requested page',
  })
  items!: TeamLeadListItemDto[];

  @ApiProperty({ description: 'Current page number (1-based)' })
  page!: number;

  @ApiProperty({ description: 'Number of items per page' })
  limit!: number;

  @ApiProperty({ description: 'Total count matching filters' })
  total!: number;

  @ApiProperty({
    type: TeamLeadTabCountsDto,
    description: 'Counts for each team-leads tab',
  })
  counts!: TeamLeadTabCountsDto;
}
