import { Injectable } from '@nestjs/common';
import {
  ActivityDirection,
  ActivityType,
  MessageAnalysisStatus,
  NoteTagStatus,
  Prisma,
  ScoringRun,
  ScoringRunStatus,
  ScoringTrigger,
} from '@prisma/client';
import { ACTIVE_LEAD_STATUSES } from '../leads/utils/lead-transition.util';
import { CLIENT_MESSAGE } from '../m1/message-analysis.service';
import { M1Intent, SUGGESTION_CONFIDENCE_FLOOR } from '../m1/m1.types';
import { parseStoredSlots } from '../m1/stored-slots';
import { PrismaService } from '../prisma/prisma.service';
import { ScoringProvidersDto } from './dto/scoring-run.dto';
import { isPointsIntent, READY_TAGS, ReadyTag } from './note-tags';
import {
  ClientMessage,
  RULES_VERSION,
  scoreLead,
  ScoreInput,
  TaggedNote,
} from './score-lead';
import { THESIS_POINTS } from './scoring-points';
import { ScoringRulesService, TeamRules } from './scoring-rules.service';

const LEADS_PER_BATCH = 50;
const BATCH_TIMEOUT_MS = 20_000;

const SCORING_SELECT = {
  id: true,
  assignedTo: { select: { teamId: true, ledTeam: { select: { id: true } } } },
  activities: {
    where: {
      OR: [
        { type: ActivityType.WHATSAPP, content: { not: null } },
        {
          type: ActivityType.NOTE,
          undoneAt: null,
          OR: [{ readyTag: { not: null } }, { noteTagId: { not: null } }],
        },
      ],
    },
    orderBy: [{ occurredAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      type: true,
      direction: true,
      occurredAt: true,
      readyTag: true,
      noteTag: {
        select: {
          id: true,
          name: true,
          intent: true,
          points: true,
          status: true,
        },
      },
      user: { select: { fullName: true } },
      messageAnalysis: {
        select: {
          status: true,
          abstained: true,
          abstainReason: true,
          intents: true,
          slots: true,
        },
      },
    },
  },
} satisfies Prisma.LeadSelect;

type LeadToScore = Prisma.LeadGetPayload<{ select: typeof SCORING_SELECT }>;
type ScoredActivity = LeadToScore['activities'][number];

const isMessage = ({ type }: ScoredActivity) => type === ActivityType.WHATSAPP;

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

  /** Right after a WhatsApp message was read. False when a message is still unread, or the lead is closed. */
  async scoreOneLead(
    brokerageId: string,
    leadId: string,
    providers: ScoringProvidersDto | null,
  ): Promise<boolean> {
    return this.prisma.tenantTransactionFor(brokerageId, async (tx) => {
      // Two readings that end together: the second one waits, and then sees both
      await tx.$executeRaw`SELECT id FROM leads WHERE id = ${leadId} FOR NO KEY UPDATE`;
      const where: Prisma.LeadWhereInput = {
        id: leadId,
        status: { in: [...ACTIVE_LEAD_STATUSES] },
        // The same test as hasUnreadMessage, before a run is made for nothing
        activities: {
          none: {
            ...CLIENT_MESSAGE,
            OR: [
              { messageAnalysis: null },
              { messageAnalysis: { status: MessageAnalysisStatus.PENDING } },
            ],
          },
        },
      };
      const lead = await tx.lead.findFirst({
        where,
        select: { assignedToId: true },
      });
      if (!lead) {
        return false;
      }
      const run = await tx.scoringRun.create({
        data: {
          brokerageId,
          trigger: ScoringTrigger.MESSAGE,
          assigneeIds: lead.assignedToId ? [lead.assignedToId] : [],
          status: ScoringRunStatus.COMPLETED,
          messagesTotal: 1,
          messagesRead: providers ? 1 : 0,
          messagesFailed: providers ? 0 : 1,
          leadsTotal: 1,
          leadsScored: 1,
          ...(providers
            ? {
                providers: {
                  intents: providers.intents,
                  slots: providers.slots,
                },
              }
            : {}),
          finishedAt: new Date(),
        },
      });
      const { scored } = await this.scoreBatch(tx, run, { id: leadId });
      return scored > 0;
    });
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
    notes: lead.activities
      .filter((activity) => !isMessage(activity))
      .flatMap(toTaggedNote),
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
      notes: input.notes.map(({ by: _by, ...note }) => ({
        ...note,
        at: note.at.toISOString(),
      })),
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
}: ScoredActivity): ClientMessage {
  const slots = parseStoredSlots(messageAnalysis?.slots ?? null).filter(
    ({ confidence }) => confidence >= SUGGESTION_CONFIDENCE_FLOOR,
  );
  // "3 bedrooms in Zayed" says what the client wants, even when no intent was clear enough
  const hasOnlyDetails =
    messageAnalysis?.abstainReason === 'no_intent_above_threshold' &&
    slots.length > 0;
  const isReadable =
    messageAnalysis?.status === MessageAnalysisStatus.DONE &&
    (!messageAnalysis.abstained || hasOnlyDetails);
  return {
    activityId: id,
    at: occurredAt,
    intents: isReadable ? (messageAnalysis.intents as M1Intent[]) : null,
    slots: [...new Set(slots.map((slot) => slot.name))],
  };
}

function toTaggedNote({
  id,
  occurredAt,
  readyTag,
  noteTag,
  user,
}: ScoredActivity): TaggedNote[] {
  const note = { activityId: id, at: occurredAt, by: user.fullName };
  if (readyTag !== null && readyTag in READY_TAGS) {
    const intent = READY_TAGS[readyTag as ReadyTag];
    return [{ ...note, tagKey: readyTag, tagName: null, intent, points: null }];
  }
  // A tag that waits, or was rejected or removed, leaves its notes with 0 points
  if (noteTag?.status !== NoteTagStatus.ACTIVE) {
    return [];
  }
  return [
    {
      ...note,
      tagKey: noteTag.id,
      tagName: noteTag.name,
      intent: isPointsIntent(noteTag.intent) ? noteTag.intent : null,
      points: noteTag.points,
    },
  ];
}

function findBrokerMessageBeforeLatest(lead: LeadToScore): Date | null {
  const activities = lead.activities.filter(isMessage);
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
