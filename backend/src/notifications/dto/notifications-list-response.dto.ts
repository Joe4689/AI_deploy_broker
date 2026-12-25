import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationDto } from './notification.dto';

export class NotificationsListResponseDto {
  @ApiProperty({
    type: [NotificationDto],
    description: 'List of notifications for the caller',
  })
  items!: NotificationDto[];

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Opaque cursor for retrieving the next page of notifications',
  })
  nextCursor!: string | null;
}
