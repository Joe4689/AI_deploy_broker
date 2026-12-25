import { ApiProperty } from '@nestjs/swagger';
import { LeadListItemDto } from './lead-list-item.dto';

export class LeadListResponseDto {
  @ApiProperty({
    type: [LeadListItemDto],
    description: 'List of leads for the requested page',
  })
  items!: LeadListItemDto[];

  @ApiProperty({ description: 'Current page number (1-based)' })
  page!: number;

  @ApiProperty({ description: 'Number of items per page' })
  limit!: number;

  @ApiProperty({ description: 'Total count matching filters' })
  total!: number;
}
