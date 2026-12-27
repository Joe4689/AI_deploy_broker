import {
  ActivityType,
  CallOutcome,
  Lead,
  LeadStatus,
  Prisma,
} from '@prisma/client';
import { tryStatusTransition } from '../../leads/utils/lead-transition.util';

/** What a call or a WhatsApp message from the broker to the client changes on the lead. */
export async function recordContact(
  tx: Prisma.TransactionClient,
  contact: {
    lead: Pick<Lead, 'id' | 'status' | 'brokerageId'>;
    userId: string;
    occurredAt: Date;
    type: ActivityType;
    callOutcome?: CallOutcome;
  },
): Promise<void> {
  const { lead, userId, occurredAt, type, callOutcome } = contact;
  const isCall = type === ActivityType.CALL;
  if (!isCall && type !== ActivityType.WHATSAPP) {
    return;
  }
  const reachedClient =
    !isCall ||
    callOutcome === CallOutcome.ANSWERED ||
    callOutcome === CallOutcome.CALLBACK_REQUESTED;
  if (lead.status === LeadStatus.NEW && reachedClient) {
    // Best-effort: a concurrent request may already have moved the lead out of NEW
    await tryStatusTransition(tx, {
      leadId: lead.id,
      fromStatus: LeadStatus.NEW,
      toStatus: LeadStatus.CONTACTED,
      brokerageId: lead.brokerageId,
      userId,
    });
  }
  // Conditional so a concurrent, older interaction can never move it backwards
  await tx.lead.updateMany({
    where: {
      id: lead.id,
      OR: [{ lastContactedAt: null }, { lastContactedAt: { lt: occurredAt } }],
    },
    data: { lastContactedAt: occurredAt },
  });
}
