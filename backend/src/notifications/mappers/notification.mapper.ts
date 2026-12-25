import { Injectable } from '@nestjs/common';
import { Notification, Prisma } from '@prisma/client';
import { NotificationDto } from '../dto/notification.dto';

/** Relations loaded for every notification returned as a NotificationDto. */
export const NOTIFICATION_INCLUDE = {
  lead: { select: { id: true, fullName: true } },
} satisfies Prisma.NotificationInclude;

export type NotificationWithLead = Notification & {
  lead?: {
    id: string;
    fullName: string;
  } | null;
};

@Injectable()
export class NotificationMapper {
  toDto(notification: NotificationWithLead): NotificationDto {
    return {
      id: notification.id,
      type: notification.type,
      title: notification.title,
      body: notification.body,
      lead: notification.lead
        ? {
            id: notification.lead.id,
            fullName: notification.lead.fullName,
          }
        : null,
      entityId: notification.entityId ?? null,
      readAt: notification.readAt ?? null,
      createdAt: notification.createdAt,
    };
  }
}
