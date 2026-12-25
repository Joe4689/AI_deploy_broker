import { ApiProperty } from '@nestjs/swagger';
import { PropertyListItemDto } from './property-list-item.dto';

export class PropertyListResponseDto {
  @ApiProperty({ type: [PropertyListItemDto] })
  items: PropertyListItemDto[];

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 20 })
  limit: number;

  @ApiProperty({ example: 15 })
  total: number;
}
