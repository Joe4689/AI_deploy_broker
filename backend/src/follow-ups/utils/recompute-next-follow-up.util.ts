import { FollowUpStatus, Prisma } from '@prisma/client';

/**
 * Recomputes and sets lead.nextFollowUpAt to min(dueAt) of that lead's PENDING follow-ups,
 * or null if there are no pending follow-ups.
 * Must be executed within the same transaction as any create/update/complete/cancel of a follow-up.
 */
export async function recomputeLeadNextFollowUp(
  tx: Prisma.TransactionClient,
  leadId: string,
): Promise<Date | null> {
  const earliestPending = await tx.followUp.findFirst({
    where: {
      leadId,
      status: FollowUpStatus.PENDING,
    },
    orderBy: {
      dueAt: 'asc',
    },
    select: {
      dueAt: true,
    },
  });

  const nextFollowUpAt = earliestPending?.dueAt ?? null;

  await tx.lead.update({
    where: { id: leadId },
    data: { nextFollowUpAt },
  });

  return nextFollowUpAt;
}
