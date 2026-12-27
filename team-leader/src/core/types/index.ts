/**
 * Shared data model. Used by the mock API today and the Node backend later.
 * Dates are local ISO strings without a zone ("2026-11-29T11:07:00").
 */

export type Lang = 'en' | 'ar';
export type Gender = 'male' | 'female';
/** Text that exists in both languages (names, project names). Customer messages are never this. */
export interface Localized {
  en: string;
  ar: string;
}

/* ------------------------------------------------------------------ AI */

export type AIStatus = 'pending' | 'ready' | 'low_confidence' | 'unavailable';

export type ReasonCode =
  | 'asked_payment_plan'
  | 'fast_replies'
  | 'budget_fits_units'
  | 'visit_booked_soon'
  | 'opened_brochure'
  | 'new_no_reply'
  | 'waiting_on_you'
  | 'no_reply_days'
  | 'quiet_after_prices'
  | 'referral_warm'
  | 'asked_for_callback'
  // From the score rules
  | 'intent'
  | 'fast_reply'
  | `detail_${DetailGroup}`
  | 'note'
  | 'notes_limit'
  | 'postponed_limit';

export interface Reason {
  code: ReasonCode;
  /** Values for the reason sentence. Times are ISO strings, amounts are numbers. */
  params?: Record<string, string | number>;
  /** What it adds to the score now, or takes from it. */
  points?: number;
}

export interface AIResult<T> {
  status: AIStatus;
  value: T | null;
  /** 0–1 */
  confidence?: number;
  reasons?: Reason[];
  /** M1 provenance: the message the value was extracted from. */
  sourceMessageId?: string;
  modelVersion: string;
}

/* ------------------------------------------------------------------ Leads */

export const STAGES = ['new', 'contacted', 'qualified', 'visit_booked', 'negotiating'] as const;
export type StageKey = (typeof STAGES)[number];
/** 1 = New … 5 = Negotiating */
export type LeadStage = 1 | 2 | 3 | 4 | 5;
export type LeadOutcome = 'open' | 'won' | 'lost';
export type LeadSource = 'facebook' | 'portal' | 'referral' | 'whatsapp';
export type Bucket = 'hot' | 'warm' | 'cold';
export type WaitingOn = 'broker' | 'lead' | 'scheduled';

export type NextActionKind =
  | 'call_offer_visit'
  | 'confirm_visit'
  | 'call_after_brochure'
  | 'first_call'
  | 'send_units'
  | 'follow_up'
  | 're_engage'
  | 'call';

export interface NextAction {
  kind: NextActionKind;
  params?: Record<string, string | number>;
}

export interface LeadScore {
  score: number;
  bucket: Bucket;
  /** Up to 7 last scores, oldest first. */
  trend: number[];
  nextAction?: NextAction;
}

/** Why a lead has no normal score. */
export type ScoreNote = 'not_scored' | 'no_messages' | 'needs_review' | 'do_not_contact';

export interface LeadScoreResult extends AIResult<LeadScore> {
  note?: ScoreNote;
}

export type AreaKey =
  | 'new_cairo'
  | 'fifth_settlement'
  | 'new_heliopolis'
  | 'new_capital_road'
  | 'sheikh_zayed'
  | 'october'
  | 'mostakbal'
  | 'new_zayed'
  | 'october_gardens'
  | 'new_capital'
  | 'maadi'
  | 'heliopolis'
  | 'el_shorouk'
  | 'madinaty'
  | 'north_coast'
  | 'new_alamein'
  | 'ras_el_hekma'
  | 'dabaa'
  | 'sidi_abdelrahman'
  | 'ain_sokhna'
  | 'el_gouna';

export type UnitType =
  | 'apartment'
  | 'studio'
  | 'duplex'
  | 'penthouse'
  | 'townhouse'
  | 'twin_house'
  | 'villa'
  | 'chalet'
  | 'office'
  | 'retail'
  | 'clinic'
  | 'fnb'
  | 'other';

export type SlotKey = 'budget' | 'area' | 'unit' | 'payment' | 'delivery';

export type SlotValue =
  | { kind: 'budget'; min: number; max: number }
  | { kind: 'area'; area: AreaKey }
  /** Without bedrooms when the profile does not hold them. */
  | { kind: 'unit'; unitType: UnitType; bedrooms?: number }
  | { kind: 'payment'; plan: 'installments' | 'cash'; years?: number }
  | { kind: 'delivery'; year: number };

/** The details M1 finds in a message, by their M1 names. */
export type ChatDetailName =
  | 'location'
  | 'project'
  | 'property_type'
  | 'total_price'
  | 'down_payment'
  | 'monthly_installment'
  | 'bedrooms'
  | 'area_m2'
  | 'currency'
  | 'finishing'
  | 'payment_type'
  | 'delivery_date'
  | 'meeting_datetime'
  | 'features'
  | 'floor'
  | 'levels'
  | 'bathrooms'
  | 'plan_years'
  | 'purpose'
  | 'outdoor_area_m2'
  | 'price_per_m2'
  | 'resale_over'
  /** Something the client refuses. `kind` says what it is. */
  | 'excluded';

export type InstallmentPeriod = 'monthly' | 'quarterly' | 'semi_annual' | 'yearly';

/** Said outright, worked out from their words, or calculated from a number they gave. */
export type ExtractionKind = 'explicit' | 'inferred' | 'calculated';

/** Something the client said in the chat, from the newest message that mentions it. */
export interface ChatDetail {
  name: ChatDetailName;
  /** A range without a `max` is "4 or more". */
  value: string | number | { min: number; max: number | null };
  /** A currency code, "m2", "years" or "%". */
  unit: string | null;
  period?: InstallmentPeriod;
  /** Only for "excluded": the detail that is refused. */
  kind?: ChatDetailName;
  extractionKind: ExtractionKind;
  /** The client's own words. */
  words: string;
  confidence: number;
  /** M1 was not sure about the whole message. */
  needsReview: boolean;
  at: string;
  messageId: string;
}

/** Why the lead is waiting, shown in the Leads table "Waiting since" column. */
export type WaitingKind =
  | 'replied'
  | 'visit'
  | 'opened_brochure'
  | 'waiting_on_you'
  | 'no_first_reply'
  | 'no_reply'
  | 'quiet_after_prices';

export interface Lead {
  id: string;
  name: Localized;
  gender: Gender;
  /** E.164, for example "+201001234567". */
  phone: string;
  source: LeadSource;
  projectId: string;
  /** Budget from the ad form in EGP. */
  budget: { min: number; max: number };
  stage: LeadStage;
  outcome: LeadOutcome;
  score: LeadScoreResult;
  slots: Partial<Record<SlotKey, AIResult<SlotValue>>>;
  /** Only on a lead opened by itself, not in lists. */
  chatDetails?: ChatDetail[];
  createdAt: string;
  /** Drives the WhatsApp 24 h reply window. */
  lastInboundAt: string | null;
  lastActivityAt: string;
  waitingOn: WaitingOn;
  waiting: { kind: WaitingKind; since: string };
  /** Shown in Today's queue when true and not snoozed. */
  needsYouToday: boolean;
  snoozedUntil: string | null;
  assignedTo: string;
  /** "Free Thursday after 4" style availability picked up from a call note. */
  availability: { weekday: number; afterHour: number; fromCallAt: string } | null;
  notes: LeadNote[];
  /** Minutes until the broker's first reply; null = no reply yet. */
  firstReplyMin?: number | null;
  /** When the deal was won or lost. */
  closedAt?: string;
  /** Extra detail line for team views, e.g. "3 bedroom villa · cash or 5 year plan". */
  summary?: Localized;
}

/* ------------------------------------------------------------------ Notes and their tags */

/** Tags that every team has. Each counts as one intent. */
export const READY_TAGS = ['READY_TO_RESERVE', 'WANTS_A_VISIT', 'MADE_AN_OFFER', 'MUST_ASK_FAMILY', 'DISLIKED_UNIT', 'POSTPONED', 'BOUGHT_ELSEWHERE'] as const;
export type ReadyTagCode = (typeof READY_TAGS)[number];

/** Only an active tag moves the score. */
export type NoteTagStatus = 'active' | 'waiting' | 'rejected' | 'removed';

export interface LeadNote {
  id: string;
  text: string;
  createdAt: string;
  by?: Localized;
  /** A ready-made tag has a code, and one of the team's own has an id and a name. */
  tag?: { code: ReadyTagCode | null; id: string | null; name: string | null; status: NoteTagStatus };
  undone?: boolean;
}

/** The tag of a new note. */
export type NoteTagRef = { readyTag: ReadyTagCode } | { noteTagId: string };

/** A tag that the team wrote. It counts as an intent, or has the agent's own points. */
export interface NoteTag {
  id: string;
  name: string;
  description: string;
  intent: IntentCode | null;
  /** What it adds now: 0 until it is approved. */
  points: number;
  ownPoints: number | null;
  reason: string | null;
  /** The intent that the AI found closest, to compare the own points with. */
  closestIntent: IntentCode | null;
  closestPoints: number | null;
  status: NoteTagStatus;
  createdBy: Localized | null;
}

export interface NoteTags {
  ready: { code: ReadyTagCode; intent: IntentCode; points: number }[];
  custom: NoteTag[];
  /** The team leader approves, changes and removes tags. */
  canManage: boolean;
  canCreate: boolean;
  /** The most that all notes together add or take away. */
  limit: number;
}

/** What a new tag would count as. */
export interface TagMatch {
  intent: IntentCode | null;
  sure: boolean;
  /** False when the AI could not be asked. */
  available: boolean;
  similar: NoteTag[];
  similarReady: ReadyTagCode | null;
}

export interface NewNoteTag {
  name: string;
  description: string;
  intent?: IntentCode;
  points?: number;
  reason?: string;
  suggestedIntent?: IntentCode;
}

export interface TagReview {
  status: 'active' | 'rejected';
  intent?: IntentCode;
  points?: number;
}

/* ------------------------------------------------------------------ Scoring */

export type DetailGroup = 'budget' | 'place' | 'propertyType' | 'size';

/** One press of "Score leads": reads new client messages, then scores open leads. */
export interface ScoringRun {
  id: string;
  status: 'running' | 'completed' | 'failed';
  /** A word list read the messages, not an AI model. */
  usedWordList: boolean;
  messages: { total: number; read: number; failed: number; waiting: number };
  leads: { total: number; scored: number; notUpdated: number };
  /** Code of the problem that left messages unread or stopped the run. */
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface ScoringPoints {
  intents: Partial<Record<IntentCode, number>>;
  details: Record<DetailGroup, number>;
  /** The most a lead can get from all details together. */
  detailsMax: number;
  fastReply: number;
}

export interface ScoringRules {
  /** 0 until the team saves its own points. */
  version: number;
  points: ScoringPoints;
  thesisPoints: ScoringPoints;
  canEdit: boolean;
  savedAt: string | null;
  savedBy: Localized | null;
}

/* ------------------------------------------------------------------ Messages */

export type MessageDirection = 'in' | 'out';
export type MessageKind = 'text' | 'voice' | 'property' | 'template' | 'system';
export type MessageStatus = 'sent' | 'delivered' | 'read' | 'failed';

export type IntentCode =
  | 'unit_interest'
  | 'payment_plan_question'
  | 'budget'
  | 'visit_request'
  | 'price_objection'
  | 'delivery'
  | 'price_inquiry'
  | 'availability'
  | 'viewing_request'
  | 'property_search'
  | 'negotiation'
  | 'financing'
  | 'location_question'
  | 'follow_up'
  | 'unit_details_inquiry'
  | 'developer_or_roi_inquiry'
  | 'call_or_meeting_request'
  | 'buying_readiness'
  | 'product_or_location_mismatch'
  | 'decision_maker_blocker'
  | 'meeting_cancellation'
  | 'timeline_postponement'
  | 'passive_brush_off'
  | 'not_interested'
  | 'opt_out'
  | 'broker_complaint'
  | 'wrong_number_or_invalid'
  | 'sell_or_trade_in'
  | 'listing_forward'
  | 'other';

export interface Intent {
  code: IntentCode;
  /** The extracted slot this intent carries, if any. */
  slot?: SlotValue;
  confidence: number;
}

export interface Message {
  id: string;
  leadId: string;
  direction: MessageDirection;
  kind: MessageKind;
  /** Exactly as written by the customer or broker. Never reformatted. */
  body: string;
  sentAt: string;
  status: MessageStatus;
  read: boolean;
  intents?: AIResult<Intent[]>;
  transcript?: AIResult<string>;
  voice?: {
    durationSec: number;
    /** Empty when unknown. */
    waveform: number[];
    noisy?: boolean;
    /** Live mode. `saving`: still on its way from WhatsApp. */
    audio?: 'saving' | 'saved' | 'failed';
    /** No transcription module has read it yet. */
    notTranscribed?: boolean;
  };
  property?: { unitId: string };
  template?: { templateId: string };
  /** "Added to his profile" line. */
  profileUpdate?: { slots: SlotKey[]; intents: IntentCode[]; reverted: boolean };
}

export interface ConversationSummary {
  leadId: string;
  last: Message;
  unread: number;
  transcribing: boolean;
}

export interface Template {
  id: string;
  name: Localized;
  status: 'approved' | 'pending';
  /** Egyptian Arabic body with {{name}}-style variables. */
  body: string;
}

/* ------------------------------------------------------------------ Inventory and matching */

export type Finishing = 'fully_finished' | 'semi_finished' | 'core_shell';

export interface Project {
  id: string;
  name: Localized;
  developer: Localized;
  area: AreaKey;
  /** Short location line, for example "New Cairo". */
  location: Localized;
  typesLabel: Localized;
  unitTypes: UnitType[];
  fromPrice: number;
  /** null = ready to move. */
  delivery: number | null;
  plan: { downPct: number; years: number };
}

export interface Unit {
  id: string;
  projectId: string;
  type: UnitType;
  bedrooms: number;
  areaSqm: number;
  price: number;
  delivery: number | null;
  finishing: Finishing;
  plan: { downPct: number; years: number };
}

export type ReactionKind = 'liked' | 'wrong_area' | 'wants_visit' | 'too_expensive';

export interface Reaction {
  kind: ReactionKind;
  status: 'suggested' | 'confirmed';
  source: 'ai' | 'broker';
  at: string;
  sourceMessageId?: string;
}

export type FailedFilter =
  | { code: 'over_budget'; amount: number }
  | { code: 'bedrooms'; have: number; want: number }
  | { code: 'area'; have: AreaKey; want: AreaKey }
  | { code: 'type'; have: UnitType; want: UnitType };

export type MatchReason =
  | { code: 'within_budget'; ok: true }
  | { code: 'area'; area: AreaKey; ok: boolean }
  | { code: 'bedrooms'; count: number; ok: boolean }
  | { code: 'plan'; years: number; want: number; ok: boolean };

export interface Match {
  unit: Unit;
  project: Project;
  fit: AIResult<number>;
  hardFilterPass: boolean;
  failedFilters: FailedFilter[];
  reasons: MatchReason[];
  rawReasons?: string[];
  /** Latest reaction the broker confirmed. */
  reaction?: Reaction;
  /** Reaction M1 inferred from a reply, waiting for one-tap confirmation. */
  suggestion?: Reaction;
  sentAt?: string;
}

export interface LeadMatches {
  leadId: string;
  matches: Match[];
  excluded: Match[];
  /** Reactions across all units, newest first. */
  history: { unitId: string; reaction: Reaction }[];
}

export interface PropertyFilters {
  q?: string;
  budgetMin?: number;
  budgetMax?: number;
  area?: AreaKey;
  unitType?: UnitType;
  bedrooms?: number;
  delivery?: number | 'ready';
  sort?: 'match' | 'price' | 'delivery';
  leadId?: string;
}

export interface ProjectResult {
  project: Project;
  fit: AIResult<number> | null;
}

export interface PropertySearch {
  results: ProjectResult[];
  total: number;
  inventory: { projects: number; developers: number; updatedAt: string };
}

/* ------------------------------------------------------------------ Calls, visits, agenda */

export type CallOutcome =
  | 'interested'
  | 'call_later'
  | 'not_interested'
  | 'no_answer'
  | 'busy'
  | 'wrong_number';

export interface CallLogInput {
  leadId: string;
  startedAt: string;
  durationSec: number;
  direction: 'outgoing' | 'incoming';
  outcome: CallOutcome;
  notes: string;
  nextFollowUp: { at: string; kind: 'visit' | 'call' } | null;
  stageTo: LeadStage | null;
}

export interface CallLog extends CallLogInput {
  id: string;
}

export type MeetingPoint = 'sales_office' | 'pick_up';

export interface VisitInput {
  leadId: string;
  unitId: string;
  startsAt: string;
  meetingPoint: MeetingPoint;
  sendConfirmation: boolean;
  confirmationBody: string;
  addToAgenda: boolean;
}

export interface Visit {
  id: string;
  leadId: string;
  unitId: string;
  startsAt: string;
  meetingPoint: MeetingPoint;
  status: 'booked' | 'suggested' | 'done';
  /** Whether the customer confirmed the booked visit. */
  confirmed?: boolean;
}

export type AgendaKind =
  | 'call'
  | 'call_back'
  | 'first_call'
  | 'follow_up'
  | 'send_units'
  | 'confirm_visit'
  | 'visit'
  | 'task';

export type AgendaChannel = 'phone' | 'whatsapp' | 'visit' | 'task';

export interface AgendaItem {
  id: string;
  kind: AgendaKind;
  channel: AgendaChannel;
  leadId: string | null;
  /** Free text for custom tasks. */
  title?: string;
  context: Localized;
  dueAt: string;
  done: boolean;
  doneAt: string | null;
}

export interface AgendaSuggestion {
  id: string;
  kind: 'call_before' | 'book_free_slot';
  leadId: string;
  params: Record<string, string | number>;
}

/* ------------------------------------------------------------------ Corrections (training signal) */

export type CorrectionPayload =
  | { target: 'intent'; messageId: string; intent: IntentCode; correctTo: IntentCode | null }
  | { target: 'slot'; leadId: string; slot: SlotKey; value: SlotValue | null; previous: SlotValue | null }
  | { target: 'profile_update'; messageId: string; action: 'wrong' | 'undo' }
  | { target: 'score'; leadId: string; reason: 'too_high' | 'too_low' | 'wrong_next_step' }
  | { target: 'suggestion'; leadId: string; action: 'done' | 'snooze' | 'skip'; reason?: string }
  | { target: 'reaction'; leadId: string; unitId: string; reaction: ReactionKind; accepted: boolean };

/* ------------------------------------------------------------------ Metrics */

export interface TodaySummary {
  asOf: string;
  needsYou: number;
  callsWaiting: { count: number; hot: number; oldestWaitMin: number };
  firstReply: { youMin: number; teamMin: number };
  visitsThisWeek: { count: number; next: { leadId: string; at: string } | null };
  goingCold: { count: number; days: number };
  pipeline: Record<StageKey, number>;
  target: { done: number; total: number; teamDone: number; teamTotal: number; team: Localized; workingDaysLeft: number; endsAt: string };
  coaching: { quietAfterPrices: number; followUpGapDays: number; followUpTargetDays: number };
}

export interface PerformanceMetrics {
  asOf: string;
  weekStart: string;
  weekEnd: string;
  firstReply: { youMin: number; teamMin: number; targetMin: number };
  followUpGap: { youDays: number; targetDays: number };
  stale: { count: number; days: number; leadIds: string[] };
  newToVisit: { youDays: number; teamDays: number };
  /** Average minutes per weekday, null on the weekend. Sunday first. */
  firstReplyByDay: { date: string; minutes: number | null }[];
  calls: { total: number; avgSec: number; reachedPct: number; byOutcome: { outcome: CallOutcome; count: number }[] };
  tips: { quietNoVisit: { quiet: number; noVisit: number }; slowReplies: { count: number; afterHour: number }; stale: { leadIds: string[]; minDays: number; maxDays: number } };
  deals: { done: number; total: number; recent: { id: string; name: Localized; projectId: string; closedAt: string; amount: number }[] };
}

/* ------------------------------------------------------------------ Copilot */

export type CopilotScreen =
  | 'today'
  | 'leads'
  | 'workspace'
  | 'chats'
  | 'agenda'
  | 'properties'
  | 'matches'
  | 'performance'
  | 'settings'
  | 'team';

export interface CopilotRequest {
  text: string;
  lang: Lang;
  context: { screen: CopilotScreen; leadId?: string };
}

export type CopilotBlock =
  | { type: 'text'; text: string }
  | { type: 'leads'; rows: { leadId: string; line: string; action: 'draft' | 'open_chat' | 'call' }[] }
  | { type: 'draft'; leadId: string; body: string; mode: 'free' | 'template'; templateId?: string }
  | { type: 'units'; rows: { projectId: string; unitId: string; line: string }[] };

export interface CopilotAnswer {
  id: string;
  blocks: CopilotBlock[];
  sources: string | null;
}

/* ------------------------------------------------------------------ Settings and user */

export type Numerals = 'latn' | 'arab';
export type PriceStyle = 'short' | 'words';
export type ThemePreference = 'light' | 'dark' | 'system';

export interface UserSettings {
  language: Lang;
  numerals: Record<Lang, Numerals>;
  priceStyle: Record<Lang, PriceStyle>;
  theme: ThemePreference;
  addressAs: Gender;
  notifications: { hotLead: boolean; newLead: boolean; visitReminders: boolean; quietHours: boolean };
}

export type WhatsAppState = 'not_set_up' | 'off' | 'connecting' | 'scan_qr' | 'connected' | 'reconnecting';
export type WhatsAppOffReason = 'qr_expired' | 'logged_out' | 'refused_by_whatsapp' | 'used_elsewhere' | 'outdated' | 'failed';

export interface WhatsAppStatus {
  state: WhatsAppState;
  phone: string;
  /** The code to draw, while `scan_qr`. */
  qr?: string;
  /** Why it is off, when nobody turned it off. */
  reason?: WhatsAppOffReason;
  templates: Template[];
}

/** Somebody whose number WhatsApp hides, so the broker says who it is. */
export interface WhatsAppSender {
  id: string;
  name: string | null;
  lastMessageAt: string;
}

export interface LiveListeners {
  /** A new message, or a voice note that changed. */
  onMessage: (message: Message) => void;
  /** The AI read a message of this lead, or the lead has a new score. */
  onLead: (leadId: string) => void;
  onWhatsApp: (status: WhatsAppStatus) => void;
  onSenders: () => void;
  /** Connected, or connected again: what happened before this was not heard. */
  onOpen: () => void;
}

export type Role = 'broker' | 'team_leader';

export interface CurrentUser {
  id: string;
  name: Localized;
  gender: Gender;
  role: Role;
  title: Localized;
  team: Localized;
}

export interface Notification {
  id: string;
  kind: 'hot_lead' | 'new_lead' | 'visit_reminder' | 'broker_complaint' | 'note_tag';
  leadId: string;
  at: string;
  read: boolean;
  params?: Record<string, string | number>;
  title?: string;
  body?: string;
}

/* ------------------------------------------------------------------ Team leader */

export type BrokerLevel = 'senior' | 'broker' | 'junior' | 'team_leader';
/** Workload / health status shown on Team today. */
export type BrokerStatus = 'on_track' | 'at_capacity' | 'needs_coaching' | 'behind';
/** Target pace status shown on Targets. */
export type TargetStatus = 'ahead' | 'on_track' | 'at_risk' | 'behind';

export interface Broker {
  id: string;
  name: Localized;
  gender: Gender;
  level: BrokerLevel;
  isYou: boolean;
  /** Active leads above this number stop automatic assignment. */
  capacity: number;
  phone: string;
  joinedAt: string;
  languages: Localized;
  areas: Localized;
  needsCoaching: boolean;
}

export interface BrokerStats {
  brokerId: string;
  active: number;
  stale: number;
  unreplied: number;
  firstReplyMin: number;
  q4Done: number;
  q4Target: number;
  projected: { min: number; max: number };
  status: BrokerStatus;
  visitsToDeals: { deals: number; visits: number };
  week: { calls: number; replies: number; visits: number; notes: number };
  pipeline: Record<StageKey, number>;
  potential: number;
}

export interface BrokerRow {
  broker: Broker;
  stats: BrokerStats;
}

export type AttentionKind = 'hot_unreplied' | 'at_capacity' | 'stale_pattern' | 'visit_unconfirmed';

export interface AttentionItem {
  id: string;
  kind: AttentionKind;
  brokerId: string;
  leadId?: string;
  params: Record<string, string | number>;
  nudgedAt?: string;
}

export interface TeamSummary {
  asOf: string;
  team: Localized;
  brokerCount: number;
  activeLeads: number;
  hotWaiting: { count: number; longestMin: number; brokerId: string | null };
  firstReply: { teamMin: number; targetMin: number };
  q4: { done: number; total: number; workingDaysLeft: number; endsAt: string; weeklyNeeded: number };
  stale: { count: number; days: number; topBrokerIds: string[]; topCount: number };
  distribution: { auto: number; manual: number; skippedBrokerIds: string[] };
  rules: number;
  coachingQueue: { brokerId: string; kind: 'prices_before_visit' | 'slow_first_reply'; reviewId: string | null; oneOnOneAt: string | null }[];
}

export type TeamTab = 'all' | 'unreplied' | 'stale' | 'pool' | 'won';

export interface TeamLeadQuery {
  tab: TeamTab;
  q?: string;
  brokerId?: string;
  bucket?: Bucket;
  stage?: LeadStage;
  source?: LeadSource;
}

export interface TeamLeadsResult {
  rows: Lead[];
  counts: Record<TeamTab, number>;
}

export type ReassignReason = 'no_first_reply' | 'workload' | 'area_expertise' | 'client_asked' | 'other';

export interface ReassignInput {
  leadIds: string[];
  toBrokerId: string;
  reason: ReassignReason;
  sendHistory: boolean;
  tellPrevious: boolean;
  sendIntro: boolean;
}

export type SuggestionFact =
  | { kind: 'deals_in_area'; count: number; projectId: string }
  | { kind: 'first_reply'; minutes: number }
  | { kind: 'load'; active: number; capacity: number }
  | { kind: 'knows_area'; projectId: string };

export interface BrokerSuggestion {
  brokerId: string;
  fit: number;
  facts: SuggestionFact[];
  overCapacity: boolean;
}

export interface CoachingComment {
  id: string;
  afterMessageId: string;
  text: Localized;
  at: string;
}

export interface CoachingFeedback {
  rating: 'keep' | 'work_on';
  message: string;
  addToOneOnOne: boolean;
  status: 'draft' | 'sent';
  savedAt: string;
}

export interface CoachingReview {
  id: string;
  brokerId: string;
  leadId: string;
  reason: 'prices_before_visit' | 'slow_first_reply' | 'won_example';
  status: 'to_review' | 'reviewed';
  messages: Message[];
  comments: CoachingComment[];
  points: Localized[];
  gapAfter?: { messageId: string; days: number };
  feedback: CoachingFeedback | null;
  /** Draft text prepared for the leader in both languages (before anything is saved). */
  suggestedFeedback?: Localized;
}

export interface CoachingNote {
  id: string;
  brokerId: string;
  at: string;
  text: Localized;
}

export interface CopilotPattern {
  brokerId: string;
  confidence: number;
  text: Localized;
  evidence: { leadId: string; name: Localized; projectId: string }[];
  reviewedAt: string | null;
}

export interface OneOnOne {
  brokerId: string;
  at: string;
  durationMin: number;
  agenda: { id: string; text: Localized; done: boolean }[];
}

export interface TargetRow {
  brokerId: string;
  target: number;
  closed: number;
  projected: { min: number; max: number };
}

export interface TargetSplit {
  quarter: Localized;
  start: string;
  end: string;
  teamTarget: number;
  salesValue: number;
  setBy: Localized;
  rows: TargetRow[];
  savedAt: string;
}

export interface BrokerDetail {
  broker: Broker;
  stats: BrokerStats;
  team: { firstReplyMin: number; activeAvg: number; staleAvg: number; visitsToDeals: { deals: number; visits: number } };
  pattern: CopilotPattern | null;
  oneOnOne: OneOnOne | null;
  notes: CoachingNote[];
}
