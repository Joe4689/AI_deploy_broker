import { Prisma, Role } from '@prisma/client';
import { pickNextAgent } from './pick-next-agent.util';

/**
 * Picks the next eligible agent in brokerage round-robin order (excluding `excludeUserId`)
 * and advances `rotationCursorUserId` when an agent is picked.
 * Caller must already hold the lead row lock and brokerage `FOR NO KEY UPDATE` lock.
 */
export async function advanceRotation(
  tx: Prisma.TransactionClient,
  brokerageId: string,
  excludeUserId: string,
): Promise<string | null> {
  const [brokerage, agents] = await Promise.all([
    tx.brokerage.findUnique({
      where: { id: brokerageId },
      select: { rotationCursorUserId: true },
    }),
    tx.user.findMany({
      where: {
        brokerageId,
        isActive: true,
        role: { in: [Role.BROKER, Role.TEAM_LEADER] },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    }),
  ]);

  if (!brokerage) {
    return null;
  }

  const nextUserId = pickNextAgent(
    agents,
    brokerage.rotationCursorUserId,
    excludeUserId,
  );
  if (!nextUserId) {
    return null;
  }

  await tx.brokerage.update({
    where: { id: brokerageId },
    data: { rotationCursorUserId: nextUserId },
  });

  return nextUserId;
}
