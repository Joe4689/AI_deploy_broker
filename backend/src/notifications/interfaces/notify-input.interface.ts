import { NotificationType } from '@prisma/client';

export interface NotifyInput {
  userId: string;
  brokerageId: string;
  type: NotificationType;
  title: string;
  body: string;
  leadId?: string;
  entityId?: string;
  dedupeKey: string;
}
