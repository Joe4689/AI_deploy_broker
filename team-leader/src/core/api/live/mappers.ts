import { toIso } from '../../logic/dates';
import type {
  AgendaItem,
  AIResult,
  AreaKey,
  AttentionItem,
  BrokerDetail,
  BrokerLevel,
  BrokerRow,
  BrokerStatus,
  BrokerSuggestion,
  Bucket,
  CallLog,
  CallOutcome,
  ChatDetail,
  ChatDetailName,
  CoachingReview,
  CurrentUser,
  ExtractionKind,
  FailedFilter,
  Finishing,
  InstallmentPeriod,
  Intent,
  IntentCode,
  Lead,
  LeadNote,
  LeadOutcome,
  LeadScoreResult,
  LeadSource,
  LeadStage,
  Localized,
  Match,
  MatchReason,
  Message,
  NoteTagStatus,
  Notification,
  OneOnOne,
  Project,
  ReactionKind,
  ReadyTagCode,
  Reason,
  ReasonCode,
  Role,
  SlotKey,
  SlotValue,
  StageKey,
  TargetSplit,
  TeamSummary,
  Unit,
  UnitType,
  Visit,
  WhatsAppOffReason,
  WhatsAppState,
  WhatsAppStatus,
} from '../../types';
import { STAGES } from '../../types';

/* ------------------------------------------------------------------ Backend DTO shapes */

export type BackendRole = 'BROKER' | 'TEAM_LEADER' | 'MARKETING_MANAGER' | 'SALES_MANAGER';
export type BackendSeniority = 'JUNIOR' | 'MID' | 'SENIOR';
export type BackendLeadStatus = 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'PROPERTIES_SENT' | 'SITE_VISIT' | 'NEGOTIATION' | 'WON' | 'LOST';
export type BackendPropertyType = Uppercase<UnitType>;
export type BackendFinishing = 'CORE_AND_SHELL' | 'SEMI_FINISHED' | 'FULLY_FINISHED' | 'FURNISHED';
export type BackendCallOutcome = 'ANSWERED' | 'NO_ANSWER' | 'BUSY' | 'WRONG_NUMBER' | 'CALLBACK_REQUESTED';

export interface BackendUserResponse {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: BackendRole;
  seniority: BackendSeniority;
  teamId: string | null;
  brokerageId: string;
}

export interface BackendProfileResponse extends BackendUserResponse {
  team: { id: string; name: string } | null;
}

export interface BackendLeadScoringDto {
  state: 'SCORED' | 'NO_MESSAGES' | 'DO_NOT_CONTACT' | 'NEEDS_REVIEW';
  score: number | null;
  bucket: 'HOT' | 'WARM' | 'COLD' | null;
  reasons: { code: string; points: number; at?: string; activityId?: string; tagKey?: string; tagName?: string | null; by?: string }[];
  rulesVersion: string;
  pointsVersion: number;
  scoredAt: string;
  trend?: { score: number; scoredAt: string }[];
}

export interface BackendChatDetailDto {
  name: ChatDetailName;
  value: string | number | boolean | { min: number; max: number | null };
  unit: string | null;
  period?: InstallmentPeriod;
  kind?: ChatDetailName;
  extractionKind: ExtractionKind;
  raw: string;
  confidence: number;
  needsReview: boolean;
  at: string;
  activityId: string;
}

export interface BackendLeadDto {
  id: string;
  fullName: string;
  phone: string;
  status: BackendLeadStatus;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  score: number | null;
  /** null before the first scoring run. */
  scoring?: BackendLeadScoringDto | null;
  propertyType: BackendPropertyType | string | null;
  budgetMin: string | number | null;
  budgetMax: string | number | null;
  preferredAreas: string[];
  nextFollowUpAt: string | null;
  /** Last call or message from the broker. */
  lastContactedAt: string | null;
  lastClientMessageAt?: string | null;
  assignedAt: string | null;
  createdAt: string;
  updatedAt?: string;
  notes?: string | null;
  lostReason?: string | null;
  campaign: { id: string; name: string; platform: string } | null;
  assignedTo?: { id: string; fullName: string } | null;
  assignee?: { id: string; fullName: string } | null;
  stuckReasons?: string[];
  /** Only in GET /leads/:id. */
  chatDetails?: BackendChatDetailDto[];
}

export interface BackendActivityDto {
  id: string;
  type: string;
  direction: 'OUTBOUND' | 'INBOUND';
  callOutcome: BackendCallOutcome | null;
  durationSeconds: number | null;
  content: string | null;
  fromStatus: BackendLeadStatus | null;
  toStatus: BackendLeadStatus | null;
  occurredAt: string;
  createdAt: string;
  user: { id: string; fullName: string };
  tag?: { code: ReadyTagCode | null; id: string | null; name: string | null; status: 'ACTIVE' | 'WAITING' | 'REJECTED' | 'REMOVED' };
  undoneAt?: string;
  voiceNote?: {
    seconds: number;
    audio: 'SAVING' | 'SAVED' | 'FAILED';
    transcript: 'WAITING' | 'DONE' | 'FAILED';
    confidence: number | null;
    transcriber: string | null;
  };
}

export interface BackendWhatsAppConnectionDto {
  status: Uppercase<WhatsAppState>;
  qr?: string;
  phone?: string | null;
  reason?: Uppercase<WhatsAppOffReason>;
}

export interface BackendAiSuggestionDto {
  analysisId: string;
  activityId?: string;
  createdAt: string;
  messageExcerpt: string;
  intents: string[];
  suggestions: { field: 'propertyType' | 'preferredAreas' | 'budgetMax'; value: string | number; label: string; extractionKind: ExtractionKind; raw: string }[];
  details: { name: string; value: string | number | boolean; unit: string | null }[];
  abstained: boolean;
  abstainReason: string | null;
  needsReview: boolean;
  traceId: string | null;
  modelVersion: string | null;
  intentProvider: string | null;
}

export interface BackendProjectSummaryDto {
  id: string;
  name: string;
  developerName: string;
  city: string;
  area: string;
  description?: string | null;
}

export interface BackendPropertyDto {
  id: string;
  title: string;
  propertyType: BackendPropertyType | string;
  bedrooms: number | null;
  bathrooms: number | null;
  areaSqm: number;
  priceMin: string | number;
  priceMax: string | number;
  downPaymentPercent: number | null;
  installmentYears: number | null;
  finishing: BackendFinishing | null;
  deliveryDate: string | null;
  isAvailable: boolean;
  description: string | null;
  imageUrls: string[];
  project: BackendProjectSummaryDto;
  createdAt: string;
  updatedAt: string;
}

export interface BackendPropertyMatchDto {
  property: BackendPropertyDto;
  score: number;
  reasons: string[];
  alreadyShared: boolean;
}

export interface BackendPropertyOptionDto {
  id: string;
  leadId: string;
  propertyId: string;
  channel: string;
  sendCount: number;
  firstSentAt: string;
  lastSentAt: string;
  feedback: 'PENDING' | 'INTERESTED' | 'NOT_INTERESTED' | 'NEEDS_INFO' | 'VISIT_REQUESTED';
  feedbackNote: string | null;
  feedbackAt: string | null;
  property: BackendPropertyDto;
}

export interface BackendSiteVisitDto {
  id: string;
  leadId: string;
  project: { id: string; name: string; developerName: string; area: string };
  property: { id: string; title: string } | null;
  scheduledAt: string;
  durationMinutes: number;
  endsAt: string;
  meetingPoint: string | null;
  note: string | null;
  status: 'SCHEDULED' | 'COMPLETED' | 'NO_SHOW' | 'CANCELLED';
}

export interface BackendFollowUpDto {
  id: string;
  leadId: string;
  type: 'CALL' | 'WHATSAPP' | 'MEETING';
  dueAt: string;
  note: string | null;
  status: 'PENDING' | 'DONE' | 'CANCELLED';
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BackendNotificationDto {
  id: string;
  type: string;
  title: string;
  body: string;
  lead: { id: string; fullName: string } | null;
  entityId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface BackendTeamOverviewDto {
  asOf: string;
  team: { id: string; name: string };
  brokerCount: number;
  activeLeads: number;
  unreplied: { count: number; longestMin: number; brokerId: string | null };
  firstReply: { teamMin: number; targetMin: number };
  target: { done: number; total: number; endsAt: string; daysLeft: number } | null;
  stale: { count: number; days: number; topBrokerIds: string[]; topCount: number };
  distributionToday: { auto: number; manual: number };
  coachingQueue: { brokerId: string; reason: string; reviewId: string | null; oneOnOneAt: string | null }[];
}

export interface BackendTeamAttentionDto {
  id: string;
  kind: 'unreplied' | 'at_capacity' | 'stale_pattern' | 'visit_tomorrow';
  brokerId: string;
  leadId?: string;
  params: Record<string, string | number>;
  nudgedAt?: string;
}

export interface BackendBrokerDto {
  userId: string;
  fullName: string;
  role: BackendRole;
  seniority: BackendSeniority;
  isYou: boolean;
  joinedAt: string;
  capacity: number;
  stats: {
    active: number;
    stale: number;
    unreplied: number;
    firstReplyMin: number;
    closed: number;
    target: number;
    projected: { min: number; max: number };
    status: BrokerStatus;
    visitsToDeals: { deals: number; visits: number };
    week: { calls: number; replies: number; visits: number; notes: number };
    pipeline: Partial<Record<BackendLeadStatus, number>>;
  };
}

export interface BackendOneOnOneDto {
  id: string;
  scheduledAt: string;
  durationMin: number;
  agenda: { id: string; text: string; done: boolean }[];
}

export interface BackendBrokerDetailDto extends BackendBrokerDto {
  team: { firstReplyMin: number; activeAvg: number; staleAvg: number; visitsToDeals: { deals: number; visits: number } };
  oneOnOne: BackendOneOnOneDto | null;
  notes: { id: string; createdAt: string; topic: string; notes: string }[];
}

export interface BackendSuggestedBrokerDto {
  userId: string;
  fullName: string;
  fit: number;
  facts: (
    | { kind: 'deals_in_area'; count: number }
    | { kind: 'first_reply'; minutes: number }
    | { kind: 'knows_area'; count: number }
    | { kind: 'load'; active: number; capacity: number }
  )[];
  active: number;
  capacity: number;
  overCapacity: boolean;
}

export interface BackendCoachingReviewDto {
  id: string;
  reason: 'SLOW_FIRST_REPLY' | 'WON_EXAMPLE' | 'OTHER';
  status: 'TO_REVIEW' | 'REVIEWED';
  lead: { id: string; fullName: string };
  broker: { id: string; fullName: string };
  teamLeader: { id: string; fullName: string };
  feedback: { rating: 'KEEP' | 'WORK_ON' | null; message: string | null; addToOneOnOne: boolean; savedAt: string | null } | null;
  coachingSessionId: string | null;
  commentCount: number;
  createdAt: string;
  updatedAt: string;
  messages?: { id: string; direction: 'INBOUND' | 'OUTBOUND'; content: string | null; occurredAt: string }[];
  comments?: { id: string; afterActivityId: string; text: string; createdAt: string }[];
}

export interface BackendTeamTargetsDto {
  quarter: { label: string; start: string; end: string };
  teamTarget: number;
  salesValue: number | null;
  setBy: string | null;
  savedAt: string | null;
  rows: { userId: string; fullName: string; isYou: boolean; target: number; closed: number; projected: { min: number; max: number }; status: string }[];
  totals: { target: number; closed: number; projected: { min: number; max: number } };
}

/* ------------------------------------------------------------------ Primitives & basic mappers */

export function toLocalized(text: string): Localized {
  return { en: text, ar: text };
}

export function toNumber(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function toNullableNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Ensures ISO timestamps parse cleanly in `core/logic/dates.ts` as local-time compatible ISO strings. */
export function normalizeIso(iso: string | Date | null | undefined): string {
  if (!iso) return toIso(new Date());
  if (iso instanceof Date) return toIso(iso);
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? iso : toIso(parsed);
}

/* ------------------------------------------------------------------ Stage & Outcome */

const STATUS_TO_STAGE: Record<BackendLeadStatus, LeadStage> = {
  NEW: 1,
  CONTACTED: 2,
  QUALIFIED: 3,
  PROPERTIES_SENT: 3,
  SITE_VISIT: 4,
  NEGOTIATION: 5,
  WON: 5,
  LOST: 5,
};

const STAGE_TO_STATUS: Record<LeadStage, BackendLeadStatus> = {
  1: 'NEW',
  2: 'CONTACTED',
  3: 'QUALIFIED',
  4: 'SITE_VISIT',
  5: 'NEGOTIATION',
};

export function mapStatusToStage(status: string): LeadStage {
  return STATUS_TO_STAGE[status as BackendLeadStatus] ?? 1;
}

export function mapStatusToOutcome(status: string): LeadOutcome {
  if (status === 'WON') return 'won';
  if (status === 'LOST') return 'lost';
  return 'open';
}

export function mapStageToStatus(stage: LeadStage): BackendLeadStatus {
  return STAGE_TO_STATUS[stage];
}

/* ------------------------------------------------------------------ Areas & Property types */

const AREA_STRING_TO_KEY: Record<string, AreaKey> = {
  'new cairo': 'new_cairo',
  'fifth settlement': 'fifth_settlement',
  'new heliopolis': 'new_heliopolis',
  'sheikh zayed': 'sheikh_zayed',
  '6th of october': 'october',
  october: 'october',
  'new zayed': 'new_zayed',
  'october gardens': 'october_gardens',
  'new capital': 'new_capital',
  'mostakbal city': 'mostakbal',
  maadi: 'maadi',
  heliopolis: 'heliopolis',
  'el shorouk': 'el_shorouk',
  shorouk: 'el_shorouk',
  madinaty: 'madinaty',
  'north coast': 'north_coast',
  'new alamein': 'new_alamein',
  'ras el hekma': 'ras_el_hekma',
  dabaa: 'dabaa',
  'sidi abdelrahman': 'sidi_abdelrahman',
  'ain sokhna': 'ain_sokhna',
  'el gouna': 'el_gouna',
};

const AREA_KEY_TO_STRING: Record<AreaKey, string> = {
  new_cairo: 'New Cairo',
  fifth_settlement: 'Fifth Settlement',
  new_heliopolis: 'New Heliopolis',
  new_capital_road: 'New Capital road',
  sheikh_zayed: 'Sheikh Zayed',
  october: '6th of October',
  mostakbal: 'Mostakbal City',
  new_zayed: 'New Zayed',
  october_gardens: 'October Gardens',
  new_capital: 'New Capital',
  maadi: 'Maadi',
  heliopolis: 'Heliopolis',
  el_shorouk: 'El Shorouk',
  madinaty: 'Madinaty',
  north_coast: 'North Coast',
  new_alamein: 'New Alamein',
  ras_el_hekma: 'Ras El Hekma',
  dabaa: 'Dabaa',
  sidi_abdelrahman: 'Sidi Abdelrahman',
  ain_sokhna: 'Ain Sokhna',
  el_gouna: 'El Gouna',
};

export function toAreaKey(area: string | null | undefined): AreaKey | null {
  if (!area) return null;
  const key = area.trim().toLowerCase();
  return AREA_STRING_TO_KEY[key] ?? null;
}

export function areaKeyToString(area: AreaKey): string {
  return AREA_KEY_TO_STRING[area];
}

const UNIT_TYPES: ReadonlySet<string> = new Set<UnitType>([
  'apartment',
  'studio',
  'duplex',
  'penthouse',
  'townhouse',
  'twin_house',
  'villa',
  'chalet',
  'office',
  'retail',
  'clinic',
  'fnb',
  'other',
]);

export function toUnitType(propertyType: string | null | undefined): UnitType {
  if (!propertyType) return 'apartment';
  const type = propertyType.toLowerCase();
  return UNIT_TYPES.has(type) ? (type as UnitType) : 'other';
}

export function toPropertyType(unitType: UnitType): BackendPropertyType {
  return unitType.toUpperCase() as BackendPropertyType;
}

export function mapFinishing(finishing: BackendFinishing | string | null | undefined): Finishing {
  if (finishing === 'FULLY_FINISHED' || finishing === 'FURNISHED') return 'fully_finished';
  if (finishing === 'SEMI_FINISHED') return 'semi_finished';
  return 'core_shell';
}

/* ------------------------------------------------------------------ Role & User */

export function mapRole(role: BackendRole | string): Role {
  return role === 'TEAM_LEADER' ? 'team_leader' : 'broker';
}

export function mapLevel(role: BackendRole, seniority: BackendSeniority): BrokerLevel {
  if (role === 'TEAM_LEADER') return 'team_leader';
  if (seniority === 'SENIOR') return 'senior';
  if (seniority === 'JUNIOR') return 'junior';
  return 'broker';
}

const TITLE_LABELS: Record<Role, Localized> = {
  broker: { en: 'Broker', ar: 'بروكر' },
  team_leader: { en: 'Team leader', ar: 'قائد فريق' },
};

export function mapUser(user: BackendUserResponse, teamName: string | null = null): CurrentUser {
  const role = mapRole(user.role);
  return {
    id: user.id,
    name: toLocalized(user.fullName),
    gender: 'male',
    role,
    title: TITLE_LABELS[role],
    team: teamName ? toLocalized(teamName) : { en: 'Team', ar: 'الفريق' },
  };
}

/* ------------------------------------------------------------------ Leads */

function mapCampaignSource(platform?: string | null): LeadSource {
  switch (platform?.toUpperCase()) {
    case 'FACEBOOK':
    case 'INSTAGRAM':
    case 'TIKTOK':
      return 'facebook';
    case 'GOOGLE':
      return 'portal';
    default:
      return 'referral';
  }
}

const SCORE_NOTES = {
  NO_MESSAGES: 'no_messages',
  NEEDS_REVIEW: 'needs_review',
  DO_NOT_CONTACT: 'do_not_contact',
} as const;

function mapScoreReason({ code, points, at, tagKey, tagName, by }: BackendLeadScoringDto['reasons'][number]): Reason {
  const time: Record<string, string> = at ? { at: normalizeIso(at) } : {};
  if (code === 'note') return { code, params: { tag: tagKey ?? '', tagName: tagName ?? '', by: by ?? '', ...time }, points };
  if (KNOWN_INTENTS.has(code)) return { code: 'intent', params: { intent: code, ...time }, points };
  return { code: code as ReasonCode, params: time, points };
}

export function mapScore(dto: BackendLeadScoringDto | null | undefined): LeadScoreResult {
  if (!dto) return { status: 'unavailable', value: null, modelVersion: '', note: 'not_scored' };
  const { state, score, bucket } = dto;
  return {
    ...(score === null || bucket === null
      ? { status: 'unavailable', value: null }
      : {
          status: 'ready',
          value: { score, bucket: bucket.toLowerCase() as Bucket, trend: (dto.trend ?? []).map((point) => point.score) },
        }),
    reasons: dto.reasons.map(mapScoreReason),
    modelVersion: dto.rulesVersion,
    ...(state === 'SCORED' ? {} : { note: SCORE_NOTES[state] }),
  };
}

function mapChatDetail({ raw, activityId, at, value, ...detail }: BackendChatDetailDto): ChatDetail {
  return { ...detail, value: typeof value === 'boolean' ? raw : value, words: raw, at: normalizeIso(at), messageId: activityId };
}

export function mapLead(dto: BackendLeadDto, notesList?: LeadNote[]): Lead {
  const budgetMin = toNumber(dto.budgetMin);
  const budgetMax = toNumber(dto.budgetMax);
  const slots: Partial<Record<SlotKey, AIResult<SlotValue>>> = {};

  if (budgetMin > 0 || budgetMax > 0) {
    slots.budget = {
      status: 'ready',
      value: { kind: 'budget', min: budgetMin, max: budgetMax || budgetMin },
      confidence: 1,
      modelVersion: 'crm',
    };
  }

  for (const rawArea of dto.preferredAreas ?? []) {
    const area = toAreaKey(rawArea);
    if (area) {
      slots.area = { status: 'ready', value: { kind: 'area', area }, confidence: 1, modelVersion: 'crm' };
      break;
    }
  }

  if (dto.propertyType) {
    slots.unit = {
      status: 'ready',
      // The profile has no bedrooms: they are only in the chat details
      value: { kind: 'unit', unitType: toUnitType(dto.propertyType) },
      confidence: 1,
      modelVersion: 'crm',
    };
  }

  const createdAt = normalizeIso(dto.createdAt);
  const contactedAt = dto.lastContactedAt && normalizeIso(dto.lastContactedAt);
  const clientWroteAt = dto.lastClientMessageAt ? normalizeIso(dto.lastClientMessageAt) : null;
  const clientWroteLast = clientWroteAt !== null && (!contactedAt || clientWroteAt > contactedAt);
  const lastActivityAt = (clientWroteLast ? clientWroteAt : contactedAt) ?? normalizeIso(dto.assignedAt ?? dto.createdAt);
  const doNotContact = dto.scoring?.state === 'DO_NOT_CONTACT';
  const outcome = mapStatusToOutcome(dto.status);
  const unreplied = outcome === 'open' && !dto.lastContactedAt;
  const needsReply = outcome === 'open' && clientWroteLast && !doNotContact;
  const waitingOn = dto.status === 'SITE_VISIT' ? 'scheduled' : unreplied || needsReply ? 'broker' : 'lead';
  const waiting =
    dto.status === 'SITE_VISIT'
      ? { kind: 'visit' as const, since: normalizeIso(dto.nextFollowUpAt ?? lastActivityAt) }
      : unreplied
        ? { kind: 'no_first_reply' as const, since: normalizeIso(dto.assignedAt ?? dto.createdAt) }
        : { kind: needsReply ? ('waiting_on_you' as const) : ('no_reply' as const), since: lastActivityAt };

  const notes = notesList ? [...notesList] : [];
  if (dto.notes && !notes.some((n) => n.text === dto.notes)) {
    notes.push({ id: `lead-note-${dto.id}`, text: dto.notes, createdAt: normalizeIso(dto.updatedAt ?? dto.createdAt) });
  }

  return {
    id: dto.id,
    name: toLocalized(dto.fullName),
    gender: 'male',
    phone: dto.phone,
    source: mapCampaignSource(dto.campaign?.platform),
    projectId: '',
    budget: { min: budgetMin, max: budgetMax },
    stage: mapStatusToStage(dto.status),
    outcome,
    score: mapScore(dto.scoring),
    slots,
    chatDetails: dto.chatDetails?.map(mapChatDetail),
    createdAt,
    lastInboundAt: clientWroteAt ?? contactedAt,
    lastActivityAt,
    waitingOn,
    waiting,
    needsYouToday: outcome === 'open' && !doNotContact,
    snoozedUntil: null,
    assignedTo: dto.assignedTo?.id ?? dto.assignee?.id ?? '',
    availability: null,
    notes,
    firstReplyMin: unreplied ? null : undefined,
    closedAt: outcome !== 'open' ? normalizeIso(dto.updatedAt ?? dto.createdAt) : undefined,
  };
}

/* ------------------------------------------------------------------ Messages & M1 */

const KNOWN_INTENTS = new Set<string>([
  'unit_interest',
  'payment_plan_question',
  'budget',
  'visit_request',
  'price_objection',
  'delivery',
  'price_inquiry',
  'availability',
  'viewing_request',
  'property_search',
  'negotiation',
  'financing',
  'location_question',
  'follow_up',
  'unit_details_inquiry',
  'developer_or_roi_inquiry',
  'call_or_meeting_request',
  'buying_readiness',
  'product_or_location_mismatch',
  'decision_maker_blocker',
  'meeting_cancellation',
  'timeline_postponement',
  'passive_brush_off',
  'not_interested',
  'opt_out',
  'broker_complaint',
  'wrong_number_or_invalid',
  'sell_or_trade_in',
  'listing_forward',
  'other',
]);

export function mapM1Intent(intent: string): Intent {
  const code: IntentCode = KNOWN_INTENTS.has(intent) ? (intent as IntentCode) : 'other';
  return { code, confidence: 0.9 };
}

export function mapMessage(activity: BackendActivityDto, leadId: string, analysis?: BackendAiSuggestionDto | null): Message {
  const direction = activity.direction === 'INBOUND' ? 'in' : 'out';
  let intents: AIResult<Intent[]> | undefined;
  if (direction === 'in' && analysis) {
    intents = analysis.abstained
      ? { status: 'low_confidence', value: analysis.intents.map(mapM1Intent), confidence: 0.6, modelVersion: analysis.modelVersion ?? 'm1' }
      : { status: 'ready', value: analysis.intents.map(mapM1Intent), confidence: 0.9, modelVersion: analysis.modelVersion ?? 'm1' };
  }
  return {
    id: activity.id,
    leadId,
    direction,
    kind: 'text',
    body: activity.content ?? '',
    sentAt: normalizeIso(activity.occurredAt),
    status: 'sent',
    read: true,
    intents,
    ...mapVoiceNote(activity),
  };
}

function mapVoiceNote({ voiceNote, content }: BackendActivityDto): Partial<Message> {
  if (!voiceNote) return {};
  const { seconds, audio, transcript, confidence, transcriber } = voiceNote;
  return {
    kind: 'voice',
    voice: {
      durationSec: seconds,
      waveform: [],
      audio: audio.toLowerCase() as Lowercase<typeof audio>,
      ...(transcript === 'WAITING' ? { notTranscribed: true } : {}),
    },
    ...(transcript === 'WAITING'
      ? {}
      : {
          transcript:
            transcript === 'DONE'
              ? { status: 'ready', value: content ?? '', confidence: confidence ?? undefined, modelVersion: transcriber ?? '' }
              : { status: 'unavailable', value: '', modelVersion: transcriber ?? '' },
        }),
  };
}

export function mapWhatsApp({ status, qr, phone, reason }: BackendWhatsAppConnectionDto): WhatsAppStatus {
  return {
    state: status.toLowerCase() as WhatsAppState,
    phone: phone ?? '',
    ...(qr ? { qr } : {}),
    ...(reason ? { reason: reason.toLowerCase() as WhatsAppOffReason } : {}),
    templates: [],
  };
}

export function mapNote({ id, content, occurredAt, user, tag, undoneAt }: BackendActivityDto): LeadNote {
  return {
    id,
    text: content ?? '',
    createdAt: normalizeIso(occurredAt),
    by: toLocalized(user.fullName),
    ...(tag ? { tag: { ...tag, status: tag.status.toLowerCase() as NoteTagStatus } } : {}),
    ...(undoneAt ? { undone: true } : {}),
  };
}

/* ------------------------------------------------------------------ Calls & Visits & Agenda */

export function mapBackendCallOutcome(outcome: BackendCallOutcome | null): CallOutcome {
  switch (outcome) {
    case 'ANSWERED':
      return 'interested';
    case 'CALLBACK_REQUESTED':
      return 'call_later';
    case 'NO_ANSWER':
      return 'no_answer';
    case 'BUSY':
      return 'busy';
    case 'WRONG_NUMBER':
      return 'wrong_number';
    default:
      return 'interested';
  }
}

export function toBackendCallOutcome(outcome: CallOutcome): BackendCallOutcome {
  switch (outcome) {
    case 'interested':
    case 'not_interested':
      return 'ANSWERED';
    case 'call_later':
      return 'CALLBACK_REQUESTED';
    case 'no_answer':
      return 'NO_ANSWER';
    case 'busy':
      return 'BUSY';
    case 'wrong_number':
      return 'WRONG_NUMBER';
  }
}

export function mapCallLog(activity: BackendActivityDto, leadId: string): CallLog {
  return {
    id: activity.id,
    leadId,
    startedAt: normalizeIso(activity.occurredAt),
    durationSec: activity.durationSeconds ?? 0,
    direction: activity.direction === 'INBOUND' ? 'incoming' : 'outgoing',
    outcome: mapBackendCallOutcome(activity.callOutcome),
    notes: activity.content ?? '',
    nextFollowUp: null,
    stageTo: activity.toStatus ? mapStatusToStage(activity.toStatus) : null,
  };
}

export function mapSiteVisit(dto: BackendSiteVisitDto): Visit {
  return {
    id: dto.id,
    leadId: dto.leadId,
    unitId: dto.property?.id ?? dto.project.id,
    startsAt: normalizeIso(dto.scheduledAt),
    meetingPoint: dto.meetingPoint?.toLowerCase().includes('pick') ? 'pick_up' : 'sales_office',
    status: dto.status === 'COMPLETED' ? 'done' : 'booked',
    confirmed: true,
  };
}

export function mapAgendaItem(dto: BackendFollowUpDto): AgendaItem {
  const kind = dto.type === 'MEETING' ? 'visit' : dto.type === 'WHATSAPP' ? 'follow_up' : 'call';
  const channel = dto.type === 'MEETING' ? 'visit' : dto.type === 'WHATSAPP' ? 'whatsapp' : 'phone';
  return {
    id: dto.id,
    kind,
    channel,
    leadId: dto.leadId,
    title: dto.note ?? undefined,
    context: toLocalized(dto.note ?? ''),
    dueAt: normalizeIso(dto.dueAt),
    done: dto.status === 'DONE',
    doneAt: dto.completedAt ? normalizeIso(dto.completedAt) : null,
  };
}

/* ------------------------------------------------------------------ Properties & Matches */

export function mapProjectSummary(dto: BackendProjectSummaryDto, sample?: BackendPropertyDto): Project {
  const delivery = sample?.deliveryDate ? new Date(sample.deliveryDate).getFullYear() : null;
  return {
    id: dto.id,
    name: toLocalized(dto.name),
    developer: toLocalized(dto.developerName),
    area: toAreaKey(dto.area) ?? 'new_cairo',
    location: toLocalized(dto.area),
    typesLabel: toLocalized(sample ? toUnitType(sample.propertyType) : ''),
    unitTypes: sample ? [toUnitType(sample.propertyType)] : ['apartment'],
    fromPrice: sample ? toNumber(sample.priceMin) : 0,
    delivery,
    plan: { downPct: sample?.downPaymentPercent ?? 10, years: sample?.installmentYears ?? 7 },
  };
}

export function mapPropertyToUnit(dto: BackendPropertyDto): Unit {
  return {
    id: dto.id,
    projectId: dto.project.id,
    type: toUnitType(dto.propertyType),
    bedrooms: dto.bedrooms ?? 0,
    areaSqm: dto.areaSqm,
    price: toNumber(dto.priceMin),
    delivery: dto.deliveryDate ? new Date(dto.deliveryDate).getFullYear() : null,
    finishing: mapFinishing(dto.finishing),
    plan: { downPct: dto.downPaymentPercent ?? 10, years: dto.installmentYears ?? 7 },
  };
}

export function mapFeedbackToReaction(feedback: BackendPropertyOptionDto['feedback']): ReactionKind | null {
  switch (feedback) {
    case 'INTERESTED':
    case 'NEEDS_INFO':
      return 'liked';
    case 'VISIT_REQUESTED':
      return 'wants_visit';
    case 'NOT_INTERESTED':
      return 'too_expensive';
    default:
      return null;
  }
}

export function mapPropertyMatch(
  dto: BackendPropertyMatchDto,
  option?: BackendPropertyOptionDto,
  lead?: Lead,
): Match {
  const unit = mapPropertyToUnit(dto.property);
  const project = mapProjectSummary(dto.property.project, dto.property);
  const hardFilterPass = dto.score >= 50;
  const reasons: MatchReason[] = [];
  const failedFilters: FailedFilter[] = [];

  for (const r of dto.reasons) {
    const lower = r.toLowerCase();
    if (lower.includes('within budget') || lower.includes('partially overlaps')) {
      reasons.push({ code: 'within_budget', ok: true });
    } else if (lower.includes('exceeds budget')) {
      const over = lead && lead.budget.max > 0 ? Math.max(0, unit.price - lead.budget.max) : 0;
      failedFilters.push({ code: 'over_budget', amount: over });
    } else if (lower.includes('preferred area')) {
      reasons.push({ code: 'area', area: project.area, ok: true });
    }
  }

  if (!hardFilterPass && failedFilters.length === 0) {
    const wantedArea = lead?.slots.area?.value?.kind === 'area' ? lead.slots.area.value.area : null;
    const wantedUnit = lead?.slots.unit?.value?.kind === 'unit' ? lead.slots.unit.value.unitType : null;
    if (wantedArea && wantedArea !== project.area) {
      failedFilters.push({ code: 'area', have: project.area, want: wantedArea });
    } else if (wantedUnit && wantedUnit !== unit.type) {
      failedFilters.push({ code: 'type', have: unit.type, want: wantedUnit });
    } else {
      failedFilters.push({ code: 'over_budget', amount: 0 });
    }
  }

  const reactionKind = option ? mapFeedbackToReaction(option.feedback) : null;
  const fitRatio = Math.max(0, Math.min(1, dto.score / 100));

  return {
    unit,
    project,
    fit: {
      status: dto.score < 75 ? 'low_confidence' : 'ready',
      value: fitRatio,
      confidence: fitRatio,
      modelVersion: 'crm-rules',
    },
    hardFilterPass,
    failedFilters,
    reasons,
    rawReasons: dto.reasons,
    reaction:
      reactionKind && option
        ? {
            kind: reactionKind,
            status: 'confirmed',
            source: 'broker',
            at: normalizeIso(option.feedbackAt ?? option.lastSentAt),
          }
        : undefined,
    sentAt: option ? normalizeIso(option.lastSentAt) : undefined,
  };
}

/* ------------------------------------------------------------------ Notifications */

const NOTIFICATION_KINDS: Partial<Record<string, Notification['kind']>> = {
  SITE_VISIT_UPCOMING: 'visit_reminder',
  FOLLOW_UP_DUE: 'visit_reminder',
  BROKER_COMPLAINT: 'broker_complaint',
  NOTE_TAG_WAITING: 'note_tag',
};

export function mapNotification(dto: BackendNotificationDto): Notification {
  return {
    id: dto.id,
    kind: NOTIFICATION_KINDS[dto.type] ?? 'new_lead',
    leadId: dto.lead?.id ?? '',
    at: normalizeIso(dto.createdAt),
    read: Boolean(dto.readAt),
    title: dto.title,
    body: dto.body,
  };
}

/* ------------------------------------------------------------------ Team */

export function mapTeamOverview(dto: BackendTeamOverviewDto): TeamSummary {
  const done = dto.target?.done ?? 0;
  const total = dto.target?.total ?? 0;
  const daysLeft = dto.target?.daysLeft ?? 0;
  const weeks = daysLeft > 0 ? daysLeft / 5 : 1;
  return {
    asOf: normalizeIso(dto.asOf),
    team: toLocalized(dto.team.name),
    brokerCount: dto.brokerCount,
    activeLeads: dto.activeLeads,
    hotWaiting: {
      count: dto.unreplied.count,
      longestMin: dto.unreplied.longestMin,
      brokerId: dto.unreplied.brokerId,
    },
    firstReply: dto.firstReply,
    q4: {
      done,
      total,
      workingDaysLeft: daysLeft,
      endsAt: normalizeIso(dto.target?.endsAt ?? new Date()),
      weeklyNeeded: Math.max(0, Math.round((total - done) / weeks)),
    },
    stale: dto.stale,
    distribution: {
      auto: dto.distributionToday.auto,
      manual: dto.distributionToday.manual,
      skippedBrokerIds: [],
    },
    rules: 4,
    coachingQueue: dto.coachingQueue.map((c) => ({
      brokerId: c.brokerId,
      kind: c.reason.toLowerCase().includes('price') ? 'prices_before_visit' : 'slow_first_reply',
      reviewId: c.reviewId,
      oneOnOneAt: c.oneOnOneAt ? normalizeIso(c.oneOnOneAt) : null,
    })),
  };
}

export function mapAttentionItem(dto: BackendTeamAttentionDto): AttentionItem {
  const kindMap: Record<BackendTeamAttentionDto['kind'], AttentionItem['kind']> = {
    unreplied: 'hot_unreplied',
    at_capacity: 'at_capacity',
    stale_pattern: 'stale_pattern',
    visit_tomorrow: 'visit_unconfirmed',
  };
  return {
    id: dto.id,
    kind: kindMap[dto.kind],
    brokerId: dto.brokerId,
    leadId: dto.leadId,
    params: dto.params,
    nudgedAt: dto.nudgedAt ? normalizeIso(dto.nudgedAt) : undefined,
  };
}

export function mapPipeline(pipeline: Partial<Record<BackendLeadStatus, number>>): Record<StageKey, number> {
  const out = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<StageKey, number>;
  out.new = pipeline.NEW ?? 0;
  out.contacted = pipeline.CONTACTED ?? 0;
  out.qualified = (pipeline.QUALIFIED ?? 0) + (pipeline.PROPERTIES_SENT ?? 0);
  out.visit_booked = pipeline.SITE_VISIT ?? 0;
  out.negotiating = pipeline.NEGOTIATION ?? 0;
  return out;
}

export function mapBrokerRow(dto: BackendBrokerDto): BrokerRow {
  const level = mapLevel(dto.role, dto.seniority);
  return {
    broker: {
      id: dto.userId,
      name: toLocalized(dto.fullName),
      gender: 'male',
      level,
      isYou: dto.isYou,
      capacity: dto.capacity,
      phone: '',
      joinedAt: normalizeIso(dto.joinedAt),
      languages: { en: 'Arabic, English', ar: 'عربي، إنجليزي' },
      areas: { en: '', ar: '' },
      needsCoaching: dto.stats.status === 'needs_coaching',
    },
    stats: {
      brokerId: dto.userId,
      active: dto.stats.active,
      stale: dto.stats.stale,
      unreplied: dto.stats.unreplied,
      firstReplyMin: dto.stats.firstReplyMin,
      q4Done: dto.stats.closed,
      q4Target: dto.stats.target,
      projected: dto.stats.projected,
      status: dto.stats.status,
      visitsToDeals: dto.stats.visitsToDeals,
      week: dto.stats.week,
      pipeline: mapPipeline(dto.stats.pipeline),
      potential: 0,
    },
  };
}

export function mapOneOnOne(dto: BackendOneOnOneDto, brokerId: string): OneOnOne {
  return {
    brokerId,
    at: normalizeIso(dto.scheduledAt),
    durationMin: dto.durationMin,
    agenda: dto.agenda.map((a) => ({ id: a.id, text: toLocalized(a.text), done: a.done })),
  };
}

export function mapBrokerDetail(dto: BackendBrokerDetailDto): BrokerDetail {
  const row = mapBrokerRow(dto);
  return {
    broker: row.broker,
    stats: row.stats,
    team: dto.team,
    pattern: null,
    oneOnOne: dto.oneOnOne ? mapOneOnOne(dto.oneOnOne, dto.userId) : null,
    notes: dto.notes.map((n) => ({
      id: n.id,
      brokerId: dto.userId,
      at: normalizeIso(n.createdAt),
      text: toLocalized(n.notes),
    })),
  };
}

export function mapSuggestedBroker(dto: BackendSuggestedBrokerDto): BrokerSuggestion {
  return {
    brokerId: dto.userId,
    fit: dto.fit,
    facts: dto.facts.map((f) => {
      if (f.kind === 'deals_in_area') return { kind: 'deals_in_area', count: f.count, projectId: '' };
      if (f.kind === 'knows_area') return { kind: 'knows_area', projectId: '' };
      return f;
    }),
    overCapacity: dto.overCapacity,
  };
}

export function mapCoachingReview(dto: BackendCoachingReviewDto): CoachingReview {
  const reason =
    dto.reason === 'SLOW_FIRST_REPLY'
      ? 'slow_first_reply'
      : dto.reason === 'WON_EXAMPLE'
        ? 'won_example'
        : 'prices_before_visit';
  return {
    id: dto.id,
    brokerId: dto.broker.id,
    leadId: dto.lead.id,
    reason,
    status: dto.status === 'REVIEWED' ? 'reviewed' : 'to_review',
    messages: (dto.messages ?? []).map((m) => ({
      id: m.id,
      leadId: dto.lead.id,
      direction: m.direction === 'INBOUND' ? 'in' : 'out',
      kind: 'text',
      body: m.content ?? '',
      sentAt: normalizeIso(m.occurredAt),
      status: 'sent',
      read: true,
    })),
    comments: (dto.comments ?? []).map((c) => ({
      id: c.id,
      afterMessageId: c.afterActivityId,
      text: toLocalized(c.text),
      at: normalizeIso(c.createdAt),
    })),
    points: [],
    feedback:
      dto.feedback && dto.feedback.rating && dto.feedback.message
        ? {
            rating: dto.feedback.rating === 'KEEP' ? 'keep' : 'work_on',
            message: dto.feedback.message,
            addToOneOnOne: dto.feedback.addToOneOnOne,
            status: dto.status === 'REVIEWED' ? 'sent' : 'draft',
            savedAt: normalizeIso(dto.feedback.savedAt ?? dto.updatedAt),
          }
        : null,
  };
}

export function mapTeamTargets(dto: BackendTeamTargetsDto): TargetSplit {
  return {
    quarter: toLocalized(dto.quarter.label),
    start: normalizeIso(dto.quarter.start),
    end: normalizeIso(dto.quarter.end),
    teamTarget: dto.teamTarget,
    salesValue: dto.salesValue ?? 0,
    setBy: toLocalized(dto.setBy ?? 'Sales'),
    rows: dto.rows.map((r) => ({
      brokerId: r.userId,
      target: r.target,
      closed: r.closed,
      projected: r.projected,
    })),
    savedAt: normalizeIso(dto.savedAt ?? dto.quarter.start),
  };
}
