import { ApiProperty } from '@nestjs/swagger';
import { PropertyListItemDto } from './property-list-item.dto';

export class PropertyMatchDto {
  @ApiProperty({ type: () => PropertyListItemDto })
  property: PropertyListItemDto;

  @ApiProperty({ example: 85, description: 'Matching score from 0 to 100' })
  score: number;

  @ApiProperty({
    type: [String],
    example: ['Price within budget', 'Location matches preferred area (New Cairo)'],
  })
  reasons: string[];

  @ApiProperty({ example: false, description: 'Whether this property was already shared with the lead' })
  alreadyShared: boolean;
}
