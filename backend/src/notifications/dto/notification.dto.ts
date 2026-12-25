import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationType } from '@prisma/client';
import { NotificationLeadDto } from './notification-lead.dto';

export class NotificationDto {
  @ApiProperty({
    description: 'Unique notification ID (CUID)',
    example: 'cnotif0000000000000000001',
  })
  id!: string;

  @ApiProperty({
    enum: NotificationType,
    description: 'Type of notification',
    example: NotificationType.FOLLOW_UP_DUE,
  })
  type!: NotificationType;

  @ApiProperty({
    description: 'Notification title',
    example: 'Follow-up due',
  })
  title!: string;

  @ApiProperty({
    description: 'Notification body',
    example: 'CALL with Ahmed Hassan at 14:30',
  })
  body!: string;

  @ApiPropertyOptional({
    type: NotificationLeadDto,
    nullable: true,
    description: 'Associated lead summary if applicable',
  })
  lead!: NotificationLeadDto | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Target entity ID (e.g. follow-up or site visit ID)',
    example: 'fu-cairo-001',
  })
  entityId!: string | null;

  @ApiPropertyOptional({
    type: Date,
    nullable: true,
    description: 'Timestamp when notification was read, or null if unread',
  })
  readAt!: Date | null;

  @ApiProperty({
    description: 'Timestamp when notification was created',
  })
  createdAt!: Date;
}
