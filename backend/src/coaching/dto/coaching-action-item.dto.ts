import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CoachingItemStatus } from '@prisma/client';

export class CoachingActionItemDto {
  @ApiProperty({ description: 'Action item unique identifier (CUID)' })
  id!: string;

  @ApiProperty({ description: 'Action item title' })
  title!: string;

  @ApiProperty({ description: 'Due timestamp' })
  dueAt!: Date;

  @ApiProperty({
    enum: CoachingItemStatus,
    description: 'Current status of the action item',
  })
  status!: CoachingItemStatus;

  @ApiPropertyOptional({
    type: Date,
    nullable: true,
    description: 'Completion timestamp when status is DONE, otherwise null',
  })
  completedAt!: Date | null;
}
