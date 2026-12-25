import { Injectable } from '@nestjs/common';
import {
  ActivityDirection,
  ActivityType,
  MessageAnalysisStatus,
  Prisma,
  ScoringRun,
} from '@prisma/client';
import { M1Intent, M1Slot } from '../m1/m1.types';
import { PrismaService } from '../prisma/prisma.service';
import {
  ClientMessage,
  RULES_VERSION,
  scoreLead,
  ScoreInput,
} from './score-lead';
import { THESIS_POINTS } from './scoring-points';
import { ScoringRulesService, TeamRules } from './scoring-rules.service';

const LEADS_PER_BATCH = 50;
const BATCH_TIMEOUT_MS = 20_000;

const SCORING_SELECT = {
  id: true,
  assignedTo: { select: { teamId: true, ledTeam: { select: { id: true } } } },
  activities: {
    where: { type: ActivityType.WHATSAPP, content: { not: null } },
    orderBy: [{ occurredAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      direction: true,
      occurredAt: true,
      messageAnalysis: {
        select: { status: true, abstained: true, intents: true, slots: true },
      },
    },
  },
} satisfies Prisma.LeadSelect;

type LeadToScore = Prisma.LeadGetPayload<{ select: typeof SCORING_SELECT }>;

@Injectable()
export class LeadScoresService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scoringRulesService: ScoringRulesService,
  ) {}

  /** Scores every lead with no unread message. The others keep the score they had. */
  async scoreOpenLeads(
    run: ScoringRun,
    where: Prisma.LeadWhereInput,
    onScored: (count: number) => Promise<unknown>,
  ): Promise<{ scored: number; notUpdated: number }> {
    const ids = await this.prisma.tenantTransactionFor(
      run.brokerageId,
      async (tx) =>
        (await tx.lead.findMany({ where, select: { id: true } })).map(
          (lead) => lead.id,
        ),
    );
    let scored = 0;
    let notUpdated = 0;
    for (let start = 0; start < ids.length; start += LEADS_PER_BATCH) {
      const batch = ids.slice(start, start + LEADS_PER_BATCH);
      const result = await this.prisma.tenantTransactionFor(
        run.brokerageId,
        (tx) =>
          this.scoreBatch(tx, run, { AND: [where, { id: { in: batch } }] }),
        { timeout: BATCH_TIMEOUT_MS },
      );
      scored += result.scored;
      notUpdated += result.notUpdated;
      await onScored(result.scored);
    }
    return { scored, notUpdated };
  }

  private async scoreBatch(
    tx: Prisma.TransactionClient,
    run: ScoringRun,
    where: Prisma.LeadWhereInput,
  ): Promise<{ scored: number; notUpdated: number }> {
    const leads = await tx.lead.findMany({ where, select: SCORING_SELECT });
    const ready = leads.filter((lead) => !hasUnreadMessage(lead));
    const rules = await this.scoringRulesService.findForTeams(tx, [
      ...new Set(ready.map(teamOf).filter((id): id is string => id !== null)),
    ]);
    const now = new Date();

    await tx.leadScore.createMany({
      data: ready.map((lead) =>
        toScoreRow(run, lead, rules.get(teamOf(lead) ?? ''), now),
      ),
    });
    // Plain SQL, so that a new score does not count as an edit of the lead (updatedAt)
    const scored = await tx.$executeRaw`
      UPDATE leads SET score = s.score, "currentScoreId" = s.id
      FROM lead_scores s
      WHERE s."runId" = ${run.id} AND s."leadId" = leads.id
        AND leads.id = ANY(${ready.map((lead) => lead.id)})`;
    return { scored, notUpdated: leads.length - ready.length };
  }
}

/** A leader's own leads follow the team they lead. */
function teamOf({ assignedTo }: LeadToScore): string | null {
  return assignedTo?.ledTeam?.id ?? assignedTo?.teamId ?? null;
}

function hasUnreadMessage({ activities }: LeadToScore): boolean {
  return activities.some(
    ({ direction, messageAnalysis }) =>
      direction === ActivityDirection.INBOUND &&
      (!messageAnalysis ||
        messageAnalysis.status === MessageAnalysisStatus.PENDING),
  );
}

function toScoreRow(
  run: ScoringRun,
  lead: LeadToScore,
  rules: TeamRules | undefined,
  now: Date,
): Prisma.LeadScoreCreateManyInput {
  const input: ScoreInput = {
    clientMessages: lead.activities
      .filter(({ direction }) => direction === ActivityDirection.INBOUND)
      .map(toClientMessage),
    brokerMessageBeforeLatest: findBrokerMessageBeforeLatest(lead),
    points: rules?.points ?? THESIS_POINTS,
    now,
  };
  const { state, score, contributions } = scoreLead(input);
  return {
    brokerageId: run.brokerageId,
    leadId: lead.id,
    runId: run.id,
    state,
    score,
    contributions: contributions as unknown as Prisma.InputJsonValue,
    // What was known at this moment, to train a later model on
    features: {
      clientMessages: input.clientMessages.map((message) => ({
        ...message,
        at: message.at.toISOString(),
      })),
      brokerMessageBeforeLatest:
        input.brokerMessageBeforeLatest?.toISOString() ?? null,
    } as unknown as Prisma.InputJsonValue,
    rulesVersion: RULES_VERSION,
    rulesId: rules?.id ?? null,
    scoredAt: now,
  };
}

function toClientMessage({
  id,
  occurredAt,
  messageAnalysis,
}: LeadToScore['activities'][number]): ClientMessage {
  const isReadable =
    messageAnalysis?.status === MessageAnalysisStatus.DONE &&
    !messageAnalysis.abstained;
  const slots = (messageAnalysis?.slots ?? []) as unknown as M1Slot[];
  return {
    activityId: id,
    at: occurredAt,
    intents: isReadable ? (messageAnalysis.intents as M1Intent[]) : null,
    slots: [...new Set(slots.map((slot) => slot.name))],
  };
}

function findBrokerMessageBeforeLatest({
  activities,
}: LeadToScore): Date | null {
  const latest = activities.findLastIndex(
    ({ direction }) => direction === ActivityDirection.INBOUND,
  );
  return (
    activities
      .slice(0, Math.max(latest, 0))
      .findLast(({ direction }) => direction === ActivityDirection.OUTBOUND)
      ?.occurredAt ?? null
  );
}
