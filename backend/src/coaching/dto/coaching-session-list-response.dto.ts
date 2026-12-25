import { ApiProperty } from '@nestjs/swagger';
import { CoachingSessionDto } from './coaching-session.dto';

export class CoachingSessionListResponseDto {
  @ApiProperty({
    type: [CoachingSessionDto],
    description: 'List of coaching sessions for the requested page',
  })
  items!: CoachingSessionDto[];

  @ApiProperty({ description: 'Current page number (1-based)' })
  page!: number;

  @ApiProperty({ description: 'Number of items per page' })
  limit!: number;

  @ApiProperty({ description: 'Total count matching filters' })
  total!: number;
}
