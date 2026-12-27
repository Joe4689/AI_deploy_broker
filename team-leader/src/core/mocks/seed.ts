import { toIso } from '../logic/dates';
import type {
  AgendaItem,
  AgendaSuggestion,
  AIResult,
  Broker,
  Bucket,
  CallLog,
  CoachingNote,
  CoachingReview,
  CopilotPattern,
  CurrentUser,
  Gender,
  Intent,
  IntentCode,
  Lead,
  LeadScore,
  LeadSource,
  LeadStage,
  Localized,
  Message,
  NextAction,
  NoteTag,
  Notification,
  OneOnOne,
  PerformanceMetrics,
  Project,
  Reaction,
  ReadyTagCode,
  Reason,
  ScoringPoints,
  SlotKey,
  SlotValue,
  TargetSplit,
  Template,
  Unit,
  UserSettings,
  Visit,
  WaitingKind,
  WaitingOn,
  WhatsAppStatus,
} from '../types';

/**
 * Canonical mock dataset (spec section 7.1). Every screen reads from this, so numbers agree:
 * today is Sunday 29 Nov 2026, the broker is Mariam Samir, 24 active leads
 * (New 6 · Contacted 7 · Qualified 5 · Visit booked 3 · Negotiating 3; Hot 6 · Warm 9 · Cold 9).
 */

export const MODEL_VERSION = 'm2-score-1.4.0';
export const M1_VERSION = 'm1-intent-2.1.0';
export const M4_VERSION = 'm4-match-1.2.0';

/** Local ISO time relative to the demo day (0 = Sun 29 Nov 2026). */
export const d = (dayOffset: number, hour = 0, minute = 0): string => toIso(new Date(2026, 10, 29 + dayOffset, hour, minute));

const L = (en: string, ar: string): Localized => ({ en, ar });

/* ------------------------------------------------------------------ Projects and units */

const project = (
  id: string,
  name: Localized,
  developer: Localized,
  area: Project['area'],
  location: Localized,
  typesLabel: Localized,
  fromPrice: number,
  delivery: number | null,
  downPct: number,
  years: number,
  unitTypes: Project['unitTypes'] = ['apartment'],
): Project => ({ id, name, developer, area, location, typesLabel, fromPrice, delivery, plan: { downPct, years }, unitTypes });

const APTS = L('Apartments', 'شقق');
const NC = L('New Cairo', 'التجمع');

export const projects: Project[] = [
  project('mv-icity', L('Mountain View iCity', 'ماونتن فيو آي سيتي'), L('Mountain View', 'ماونتن فيو'), 'new_cairo', NC, L('Apartments, townhouses', 'شقق وتاون هاوس'), 6_400_000, 2028, 10, 8, ['apartment', 'townhouse']),
  project('sodic-east', L('SODIC East', 'سوديك إيست'), L('SODIC', 'سوديك'), 'new_cairo', L('New Heliopolis', 'هليوبوليس الجديدة'), L('Apartments, duplexes', 'شقق ودوبلكس'), 5_900_000, 2027, 5, 7, ['apartment', 'duplex']),
  project('taj-city', L('Taj City', 'تاج سيتي'), L('Madinet Masr', 'مدينة مصر'), 'new_cairo', NC, APTS, 6_800_000, 2027, 10, 6),
  project('sarai', L('Sarai', 'سراي'), L('Madinet Masr', 'مدينة مصر'), 'new_cairo', L('New Capital road', 'طريق العاصمة'), L('Apartments, villas', 'شقق وفيلات'), 6_100_000, 2028, 5, 9, ['apartment', 'villa']),
  project('hyde-park', L('Hyde Park', 'هايد بارك'), L('Hyde Park', 'هايد بارك'), 'new_cairo', L('Fifth Settlement', 'التجمع الخامس'), APTS, 6_900_000, null, 20, 5),
  project('address-east', L('The Address East', 'ذا أدريس إيست'), L('Dorra', 'درة'), 'new_cairo', NC, APTS, 6_300_000, 2029, 10, 8),
  project('mivida', L('Mivida', 'ميفيدا'), L('Emaar Misr', 'إعمار مصر'), 'new_cairo', NC, L('Apartments, villas', 'شقق وفيلات'), 6_950_000, 2027, 10, 7, ['apartment', 'villa']),
  project('eastown', L('Eastown', 'إيستاون'), L('SODIC', 'سوديك'), 'new_cairo', NC, APTS, 6_600_000, 2026, 10, 6),
  project('villette', L('Villette', 'فيليت'), L('SODIC', 'سوديك'), 'new_cairo', NC, L('Apartments, townhouses', 'شقق وتاون هاوس'), 7_000_000, 2028, 5, 8, ['apartment', 'townhouse']),
  project('stone-residence', L('Stone Residence', 'ستون ريزيدنس'), L('Rooya', 'رؤية'), 'new_cairo', NC, APTS, 5_500_000, 2027, 10, 7),
  project('galleria', L('Galleria Moon Valley', 'جاليريا مون فالي'), L('Arabia Holding', 'أرابيا القابضة'), 'new_cairo', NC, APTS, 6_200_000, 2028, 10, 8),
  project('azad', L('Azad', 'آزاد'), L('Tameer', 'تعمير'), 'new_cairo', NC, APTS, 5_000_000, 2027, 10, 7),
  project('la-vista-city', L('La Vista City', 'لافيستا سيتي'), L('La Vista', 'لافيستا'), 'new_cairo', NC, L('Apartments, villas', 'شقق وفيلات'), 6_000_000, 2028, 10, 8, ['apartment', 'villa']),
  project('the-square', L('The Square', 'ذا سكوير'), L('Al Ahly Sabbour', 'الأهلي صبور'), 'new_cairo', NC, APTS, 6_850_000, 2027, 10, 7),
  project('zed-east', L('Zed East', 'زد إيست'), L('Ora', 'أورا'), 'new_cairo', NC, L('Apartments, villas', 'شقق وفيلات'), 9_800_000, 2028, 5, 8, ['apartment', 'villa']),
  project('palm-hills-october', L('Palm Hills October', 'بالم هيلز أكتوبر'), L('Palm Hills', 'بالم هيلز'), 'october', L('6th of October', 'أكتوبر'), APTS, 3_900_000, 2027, 10, 7),
  project('o-west', L('O West', 'أو ويست'), L('Orascom', 'أوراسكوم'), 'october', L('6th of October', 'أكتوبر'), APTS, 5_500_000, 2027, 5, 8),
  project('badya', L('Badya', 'بادية'), L('Palm Hills', 'بالم هيلز'), 'october', L('6th of October', 'أكتوبر'), APTS, 4_800_000, 2028, 5, 9),
  project('mv-chillout', L('Mountain View Chillout Park', 'ماونتن فيو تشيل أوت بارك'), L('Mountain View', 'ماونتن فيو'), 'october', L('6th of October', 'أكتوبر'), APTS, 5_200_000, 2027, 10, 8),
  project('sodic-west', L('SODIC West', 'سوديك ويست'), L('SODIC', 'سوديك'), 'sheikh_zayed', L('Sheikh Zayed', 'الشيخ زايد'), L('Apartments, villas', 'شقق وفيلات'), 7_900_000, null, 20, 5, ['apartment', 'villa']),
  project('allegria', L('Allegria', 'أليجريا'), L('SODIC', 'سوديك'), 'sheikh_zayed', L('Sheikh Zayed', 'الشيخ زايد'), L('Villas', 'فيلات'), 12_000_000, null, 20, 5, ['villa']),
];

const unit = (id: string, projectId: string, bedrooms: number, areaSqm: number, price: number, delivery: number | null, finishing: Unit['finishing'], downPct: number, years: number, type: Unit['type'] = 'apartment'): Unit => ({
  id,
  projectId,
  type,
  bedrooms,
  areaSqm,
  price,
  delivery,
  finishing,
  plan: { downPct, years },
});

/** Unit-level inventory. Only projects with a live unit feed have units; the rest show project-level data. */
export const units: Unit[] = [
  unit('u-mv-3bd', 'mv-icity', 3, 165, 6_400_000, 2028, 'fully_finished', 10, 8),
  unit('u-se-3bd', 'sodic-east', 3, 172, 5_900_000, 2027, 'semi_finished', 5, 7),
  unit('u-ze-4bd', 'zed-east', 4, 210, 9_800_000, 2028, 'fully_finished', 5, 8),
  unit('u-pho-3bd', 'palm-hills-october', 3, 160, 5_600_000, 2027, 'semi_finished', 10, 7),
  unit('u-pho-2a', 'palm-hills-october', 2, 118, 3_900_000, 2027, 'semi_finished', 10, 7),
  unit('u-pho-2b', 'palm-hills-october', 2, 124, 4_050_000, 2027, 'semi_finished', 10, 7),
  unit('u-pho-2c', 'palm-hills-october', 2, 131, 4_200_000, 2027, 'fully_finished', 10, 7),
  unit('u-hp-2bd', 'hyde-park', 2, 128, 6_900_000, null, 'fully_finished', 20, 5),
  unit('u-hp-4bd', 'hyde-park', 4, 240, 10_500_000, null, 'fully_finished', 20, 5),
];

/** M4 fit scores for known lead–unit pairs; other pairs fall back to the ranking formula. */
export const fitOverrides: Record<string, number> = {
  'lead-ahmed:u-mv-3bd': 0.94,
  'lead-ahmed:u-se-3bd': 0.89,
  'lead-karim:u-pho-2c': 0.91,
  'lead-karim:u-pho-2b': 0.87,
  'lead-karim:u-pho-2a': 0.84,
};

/* ------------------------------------------------------------------ Leads */

const bucketOf = (score: number): Bucket => (score >= 80 ? 'hot' : score >= 50 ? 'warm' : 'cold');

const scoreResult = (score: number, trend: number[], nextAction: NextAction, reasons: Reason[], confidence = 0.9): AIResult<LeadScore> => ({
  status: 'ready',
  // Days before the first score are 0 in the seed
  value: { score, bucket: bucketOf(score), trend: trend.filter((v) => v > 0), nextAction },
  confidence,
  reasons,
  modelVersion: MODEL_VERSION,
});

const slot = (value: SlotValue, confidence: number, sourceMessageId?: string): AIResult<SlotValue> => ({
  status: confidence < 0.75 ? 'low_confidence' : 'ready',
  value,
  confidence,
  sourceMessageId,
  modelVersion: M1_VERSION,
});

interface LeadSeed {
  id: string;
  name: Localized;
  gender: Gender;
  phone: string;
  source: LeadSource;
  projectId: string;
  budget: [number, number];
  stage: LeadStage;
  score: number;
  trend: number[];
  next: NextAction;
  reasons: Reason[];
  createdAt: string;
  lastInboundAt: string | null;
  lastActivityAt: string;
  waitingOn: WaitingOn;
  waiting: [WaitingKind, string];
  needsYouToday?: boolean;
  slots?: Partial<Record<SlotKey, AIResult<SlotValue>>>;
}

const M = 1_000_000;

const lead = (s: LeadSeed): Lead => ({
  id: s.id,
  name: s.name,
  gender: s.gender,
  phone: s.phone,
  source: s.source,
  projectId: s.projectId,
  budget: { min: s.budget[0], max: s.budget[1] },
  stage: s.stage,
  outcome: 'open',
  score: scoreResult(s.score, s.trend, s.next, s.reasons),
  slots: s.slots ?? { budget: slot({ kind: 'budget', min: s.budget[0], max: s.budget[1] }, 0.92) },
  createdAt: s.createdAt,
  lastInboundAt: s.lastInboundAt,
  lastActivityAt: s.lastActivityAt,
  waitingOn: s.waitingOn,
  waiting: { kind: s.waiting[0], since: s.waiting[1] },
  needsYouToday: s.needsYouToday ?? false,
  snoozedUntil: null,
  assignedTo: 'user-mariam',
  availability: null,
  notes: [],
});

const flat = (n: number, start: number) => Array.from({ length: 7 }, (_, i) => Math.max(1, Math.min(100, start + Math.round(((n - start) * i) / 6))));

/** Mariam Samir's 24 leads (identical to the broker app, so both apps tell the same story). */
export const mariamLeads: Lead[] = [
  {
    ...lead({
      id: 'lead-ahmed',
      name: L('Ahmed Hassan', 'أحمد حسن'),
      gender: 'male',
      phone: '+201001234567',
      source: 'facebook',
      projectId: 'mv-icity',
      budget: [6 * M, 7 * M],
      stage: 3,
      score: 92,
      trend: [64, 66, 70, 75, 81, 88, 92],
      next: { kind: 'call_offer_visit', params: { weekday: 4, hour: 16, projectId: 'mv-icity' } },
      reasons: [
        { code: 'asked_payment_plan', params: { at: d(0, 11, 7) } },
        { code: 'fast_replies', params: { minutes: 2, times: 4 } },
        { code: 'budget_fits_units', params: { count: 2 } },
      ],
      createdAt: d(-8, 14, 30),
      lastInboundAt: d(0, 11, 7),
      lastActivityAt: d(0, 11, 7),
      waitingOn: 'broker',
      waiting: ['replied', d(0, 11, 7)],
      needsYouToday: true,
      slots: {
        budget: slot({ kind: 'budget', min: 6 * M, max: 7 * M }, 0.93, 'm-ahmed-3'),
        area: slot({ kind: 'area', area: 'new_cairo' }, 0.95, 'm-ahmed-1'),
        unit: slot({ kind: 'unit', unitType: 'apartment', bedrooms: 3 }, 0.96, 'm-ahmed-1'),
        payment: slot({ kind: 'payment', plan: 'installments', years: 8 }, 0.8, 'm-ahmed-1'),
        delivery: slot({ kind: 'delivery', year: 2028 }, 0.58, 'm-ahmed-3'),
      },
    }),
    chatDetails: [
      { name: 'project', value: 'Mountain View iCity', unit: null, words: 'ماونتن فيو آي سيتي', confidence: 0.9, needsReview: false, extractionKind: 'explicit', at: d(0, 10, 42), messageId: 'm-ahmed-1' },
      { name: 'bedrooms', value: 3, unit: null, words: '٣ أوض', confidence: 0.96, needsReview: false, extractionKind: 'explicit', at: d(0, 10, 42), messageId: 'm-ahmed-1' },
    ],
    notes: [{ id: 'note-ahmed-1', text: 'Prefers a ground or first floor. Works in Nasr City, so New Cairo is close.', createdAt: d(-5, 13, 0) }],
  },
  lead({
    id: 'lead-mona',
    name: L('Mona Adel', 'منى عادل'),
    gender: 'female',
    phone: '+201015550192',
    source: 'portal',
    projectId: 'sodic-east',
    budget: [9 * M, 9 * M],
    stage: 4,
    score: 88,
    trend: [70, 74, 76, 80, 83, 86, 88],
    next: { kind: 'confirm_visit', params: { at: d(1, 16, 0), projectId: 'sodic-east' } },
    reasons: [
      { code: 'visit_booked_soon', params: { at: d(1, 16, 0) } },
      { code: 'fast_replies', params: { minutes: 5, times: 3 } },
      { code: 'budget_fits_units', params: { count: 4 } },
    ],
    createdAt: d(-12, 10, 0),
    lastInboundAt: d(0, 10, 20),
    lastActivityAt: d(0, 10, 20),
    waitingOn: 'scheduled',
    waiting: ['visit', d(1, 16, 0)],
    needsYouToday: true,
    slots: {
      budget: slot({ kind: 'budget', min: 9 * M, max: 9 * M }, 0.95),
      area: slot({ kind: 'area', area: 'new_cairo' }, 0.94),
      unit: slot({ kind: 'unit', unitType: 'apartment', bedrooms: 3 }, 0.9),
    },
  }),
  lead({
    id: 'lead-youssef',
    name: L('Youssef Ramy', 'يوسف رامي'),
    gender: 'male',
    phone: '+201224407781',
    source: 'facebook',
    projectId: 'zed-east',
    budget: [11 * M, 11 * M],
    stage: 3,
    score: 83,
    trend: [58, 60, 61, 63, 66, 74, 83],
    next: { kind: 'call_after_brochure', params: { projectId: 'zed-east' } },
    reasons: [
      { code: 'opened_brochure', params: { projectId: 'zed-east' } },
      { code: 'fast_replies', params: { minutes: 10, times: 2 } },
      { code: 'budget_fits_units', params: { count: 1 } },
    ],
    createdAt: d(-6, 9, 0),
    lastInboundAt: d(-1, 20, 15),
    lastActivityAt: d(0, 10, 44),
    waitingOn: 'broker',
    waiting: ['opened_brochure', d(0, 10, 44)],
    needsYouToday: true,
    slots: {
      budget: slot({ kind: 'budget', min: 11 * M, max: 11 * M }, 0.9),
      area: slot({ kind: 'area', area: 'new_cairo' }, 0.92),
      unit: slot({ kind: 'unit', unitType: 'apartment', bedrooms: 4 }, 0.86),
    },
  }),
  lead({
    id: 'lead-hossam',
    name: L('Hossam Kamal', 'حسام كمال'),
    gender: 'male',
    phone: '+201006654321',
    source: 'portal',
    projectId: 'taj-city',
    budget: [6_500_000, 6_500_000],
    stage: 5,
    score: 82,
    trend: flat(82, 74),
    next: { kind: 'follow_up', params: { since: d(-1, 15, 0) } },
    reasons: [{ code: 'fast_replies', params: { minutes: 15, times: 3 } }, { code: 'budget_fits_units', params: { count: 2 } }],
    createdAt: d(-21, 11, 0),
    lastInboundAt: d(-1, 14, 40),
    lastActivityAt: d(-1, 15, 0),
    waitingOn: 'lead',
    waiting: ['no_reply', d(-1, 15, 0)],
  }),
  lead({
    id: 'lead-laila',
    name: L('Laila Mostafa', 'ليلى مصطفى'),
    gender: 'female',
    phone: '+201127788990',
    source: 'facebook',
    projectId: 'mivida',
    budget: [8_500_000, 8_500_000],
    stage: 4,
    score: 81,
    trend: flat(81, 72),
    next: { kind: 'confirm_visit', params: { at: d(3, 13, 0), projectId: 'mivida' } },
    reasons: [{ code: 'visit_booked_soon', params: { at: d(3, 13, 0) } }, { code: 'fast_replies', params: { minutes: 8, times: 2 } }],
    createdAt: d(-15, 12, 0),
    lastInboundAt: d(-1, 19, 5),
    lastActivityAt: d(-1, 19, 5),
    waitingOn: 'scheduled',
    waiting: ['visit', d(3, 13, 0)],
  }),
  lead({
    id: 'lead-tarek',
    name: L('Tarek Mansour', 'طارق منصور'),
    gender: 'male',
    phone: '+201553321100',
    source: 'referral',
    projectId: 'sarai',
    budget: [7_200_000, 7_200_000],
    stage: 5,
    score: 80,
    trend: flat(80, 70),
    next: { kind: 'follow_up', params: { since: d(-1, 18, 0) } },
    reasons: [{ code: 'referral_warm' }, { code: 'budget_fits_units', params: { count: 1 } }],
    createdAt: d(-25, 10, 0),
    lastInboundAt: d(-1, 17, 30),
    lastActivityAt: d(-1, 18, 0),
    waitingOn: 'lead',
    waiting: ['no_reply', d(-1, 18, 0)],
  }),
  lead({
    id: 'lead-rania',
    name: L('Rania Saeed', 'رانيا سعيد'),
    gender: 'female',
    phone: '+201146672233',
    source: 'facebook',
    projectId: 'eastown',
    budget: [7_500_000, 7_500_000],
    stage: 3,
    score: 76,
    trend: flat(76, 66),
    next: { kind: 'call' },
    reasons: [{ code: 'waiting_on_you', params: { since: d(0, 10, 29) } }, { code: 'fast_replies', params: { minutes: 6, times: 3 } }],
    createdAt: d(-9, 16, 0),
    lastInboundAt: d(0, 10, 29),
    lastActivityAt: d(0, 10, 29),
    waitingOn: 'broker',
    waiting: ['replied', d(0, 10, 29)],
    needsYouToday: true,
  }),
  lead({
    id: 'lead-mahmoud',
    name: L('Mahmoud Adly', 'محمود عدلي'),
    gender: 'male',
    phone: '+201067711223',
    source: 'portal',
    projectId: 'hyde-park',
    budget: [8_500_000, 8_500_000],
    stage: 5,
    score: 73,
    trend: flat(73, 69),
    next: { kind: 'follow_up', params: { since: d(-2, 12, 0) } },
    reasons: [{ code: 'budget_fits_units', params: { count: 1 } }],
    createdAt: d(-30, 10, 0),
    lastInboundAt: d(-2, 11, 0),
    lastActivityAt: d(-2, 12, 0),
    waitingOn: 'lead',
    waiting: ['no_reply', d(-2, 12, 0)],
  }),
  lead({
    id: 'lead-karim',
    name: L('Karim Fawzy', 'كريم فوزي'),
    gender: 'male',
    phone: '+201098823310',
    source: 'referral',
    projectId: 'palm-hills-october',
    budget: [4_200_000, 4_200_000],
    stage: 2,
    score: 71,
    trend: flat(71, 65),
    next: { kind: 'send_units', params: { count: 3, projectId: 'palm-hills-october' } },
    reasons: [{ code: 'waiting_on_you', params: { since: d(0, 8, 19) } }, { code: 'referral_warm' }, { code: 'budget_fits_units', params: { count: 3 } }],
    createdAt: d(-4, 13, 0),
    lastInboundAt: d(0, 8, 19),
    lastActivityAt: d(0, 8, 19),
    waitingOn: 'broker',
    waiting: ['waiting_on_you', d(0, 8, 19)],
    needsYouToday: true,
    slots: {
      budget: slot({ kind: 'budget', min: 4_200_000, max: 4_200_000 }, 0.91),
      area: slot({ kind: 'area', area: 'october' }, 0.93),
      unit: slot({ kind: 'unit', unitType: 'apartment', bedrooms: 2 }, 0.88),
    },
  }),
  lead({
    id: 'lead-yasmin',
    name: L('Yasmin Fouad', 'ياسمين فؤاد'),
    gender: 'female',
    phone: '+201011122334',
    source: 'facebook',
    projectId: 'villette',
    budget: [9 * M, 9 * M],
    stage: 4,
    score: 69,
    trend: flat(69, 60),
    next: { kind: 'confirm_visit', params: { at: d(8, 11, 0), projectId: 'villette' } },
    reasons: [{ code: 'visit_booked_soon', params: { at: d(8, 11, 0) } }],
    createdAt: d(-18, 15, 0),
    lastInboundAt: d(-2, 16, 0),
    lastActivityAt: d(-2, 16, 0),
    waitingOn: 'scheduled',
    waiting: ['visit', d(8, 11, 0)],
  }),
  lead({
    id: 'lead-nour',
    name: L('Nour Ibrahim', 'نور إبراهيم'),
    gender: 'male',
    phone: '+201112076645',
    source: 'facebook',
    projectId: 'hyde-park',
    budget: [8 * M, 8 * M],
    stage: 1,
    score: 67,
    trend: [0, 0, 0, 0, 0, 60, 67],
    next: { kind: 'first_call', params: { source: 'facebook', since: d(0, 11, 1) } },
    reasons: [{ code: 'new_no_reply', params: { source: 'facebook', since: d(0, 11, 1) } }],
    createdAt: d(0, 11, 1),
    lastInboundAt: d(0, 11, 1),
    lastActivityAt: d(0, 11, 1),
    waitingOn: 'broker',
    waiting: ['no_first_reply', d(0, 11, 1)],
    needsYouToday: true,
  }),
  lead({
    id: 'lead-amr',
    name: L('Amr Zaki', 'عمرو زكي'),
    gender: 'male',
    phone: '+201283344556',
    source: 'referral',
    projectId: 'address-east',
    budget: [6_800_000, 6_800_000],
    stage: 3,
    score: 62,
    trend: flat(62, 58),
    next: { kind: 'follow_up', params: { since: d(-2, 13, 0) } },
    reasons: [{ code: 'referral_warm' }],
    createdAt: d(-14, 12, 0),
    lastInboundAt: d(-2, 12, 30),
    lastActivityAt: d(-2, 13, 0),
    waitingOn: 'lead',
    waiting: ['no_reply', d(-2, 13, 0)],
  }),
  lead({
    id: 'lead-heba',
    name: L('Heba Samy', 'هبة سامي'),
    gender: 'female',
    phone: '+201004433221',
    source: 'facebook',
    projectId: 'galleria',
    budget: [6_200_000, 6_200_000],
    stage: 1,
    score: 58,
    trend: [0, 0, 0, 0, 52, 55, 58],
    next: { kind: 'follow_up', params: { since: d(-1, 10, 0) } },
    reasons: [{ code: 'fast_replies', params: { minutes: 20, times: 1 } }],
    createdAt: d(-2, 9, 30),
    lastInboundAt: d(-1, 9, 40),
    lastActivityAt: d(-1, 10, 0),
    waitingOn: 'lead',
    waiting: ['no_reply', d(-1, 10, 0)],
  }),
  lead({
    id: 'lead-salma',
    name: L('Salma Nabil', 'سلمى نبيل'),
    gender: 'female',
    phone: '+201009041128',
    source: 'portal',
    projectId: 'zed-east',
    budget: [12 * M, 12 * M],
    stage: 2,
    score: 54,
    trend: [66, 64, 62, 60, 58, 56, 54],
    next: { kind: 'follow_up', params: { since: d(-4, 10, 0) } },
    reasons: [{ code: 'no_reply_days', params: { since: d(-4, 10, 0) } }, { code: 'asked_payment_plan', params: { at: d(-5, 18, 0) } }],
    createdAt: d(-10, 11, 0),
    lastInboundAt: d(-4, 10, 0),
    lastActivityAt: d(-4, 12, 0),
    waitingOn: 'lead',
    waiting: ['no_reply', d(-4, 12, 0)],
    needsYouToday: true,
  }),
  lead({
    id: 'lead-sameh',
    name: L('Sameh Nagy', 'سامح ناجي'),
    gender: 'male',
    phone: '+201221100998',
    source: 'portal',
    projectId: 'stone-residence',
    budget: [5_500_000, 5_500_000],
    stage: 1,
    score: 51,
    trend: [0, 0, 0, 48, 49, 50, 51],
    next: { kind: 'follow_up', params: { since: d(-2, 14, 0) } },
    reasons: [{ code: 'budget_fits_units', params: { count: 1 } }],
    createdAt: d(-3, 12, 0),
    lastInboundAt: d(-2, 13, 0),
    lastActivityAt: d(-2, 14, 0),
    waitingOn: 'lead',
    waiting: ['no_reply', d(-2, 14, 0)],
  }),
  lead({
    id: 'lead-ola',
    name: L('Ola Hamdy', 'علا حمدي'),
    gender: 'female',
    phone: '+201062233445',
    source: 'facebook',
    projectId: 'azad',
    budget: [5 * M, 5 * M],
    stage: 1,
    score: 45,
    trend: [0, 0, 40, 42, 43, 44, 45],
    next: { kind: 'follow_up', params: { since: d(-3, 11, 0) } },
    reasons: [],
    createdAt: d(-3, 10, 0),
    lastInboundAt: d(-3, 10, 0),
    lastActivityAt: d(-3, 11, 0),
    waitingOn: 'lead',
    waiting: ['no_reply', d(-3, 11, 0)],
  }),
  lead({
    id: 'lead-khaled',
    name: L('Khaled Barakat', 'خالد بركات'),
    gender: 'male',
    phone: '+201150099887',
    source: 'facebook',
    projectId: 'la-vista-city',
    budget: [6 * M, 6 * M],
    stage: 1,
    score: 42,
    trend: [0, 0, 0, 40, 41, 41, 42],
    next: { kind: 'follow_up', params: { since: d(-2, 10, 0) } },
    reasons: [],
    createdAt: d(-2, 9, 0),
    lastInboundAt: d(-2, 9, 0),
    lastActivityAt: d(-2, 10, 0),
    waitingOn: 'lead',
    waiting: ['no_reply', d(-2, 10, 0)],
  }),
  lead({
    id: 'lead-nadia',
    name: L('Nadia Ezzat', 'نادية عزت'),
    gender: 'female',
    phone: '+201273344112',
    source: 'portal',
    projectId: 'the-square',
    budget: [7 * M, 7 * M],
    stage: 1,
    score: 38,
    trend: [0, 0, 0, 0, 36, 37, 38],
    next: { kind: 'follow_up', params: { since: d(-1, 12, 0) } },
    reasons: [],
    createdAt: d(-1, 11, 0),
    lastInboundAt: d(-1, 11, 0),
    lastActivityAt: d(-1, 12, 0),
    waitingOn: 'lead',
    waiting: ['no_reply', d(-1, 12, 0)],
  }),
  lead({
    id: 'lead-mostafa',
    name: L('Mostafa Lotfy', 'مصطفى لطفي'),
    gender: 'male',
    phone: '+201095566778',
    source: 'whatsapp',
    projectId: 'o-west',
    budget: [5_500_000, 5_500_000],
    stage: 2,
    score: 35,
    trend: flat(35, 44),
    next: { kind: 'follow_up', params: { since: d(-3, 15, 0) } },
    reasons: [],
    createdAt: d(-16, 10, 0),
    lastInboundAt: d(-3, 14, 0),
    lastActivityAt: d(-3, 15, 0),
    waitingOn: 'lead',
    waiting: ['no_reply', d(-3, 15, 0)],
  }),
  lead({
    id: 'lead-omar',
    name: L('Omar Sherif', 'عمر شريف'),
    gender: 'male',
    phone: '+201207339054',
    source: 'whatsapp',
    projectId: 'hyde-park',
    budget: [7 * M, 7 * M],
    stage: 2,
    score: 31,
    trend: [48, 45, 42, 39, 36, 33, 31],
    next: { kind: 're_engage', params: { since: d(-11, 12, 0) } },
    reasons: [{ code: 'no_reply_days', params: { since: d(-11, 12, 0) } }, { code: 'asked_for_callback' }],
    createdAt: d(-20, 10, 0),
    lastInboundAt: d(-11, 11, 0),
    lastActivityAt: d(-11, 12, 0),
    waitingOn: 'lead',
    waiting: ['no_reply', d(-11, 12, 0)],
    needsYouToday: true,
  }),
  lead({
    id: 'lead-dina',
    name: L('Dina Mahmoud', 'دينا محمود'),
    gender: 'female',
    phone: '+201063182207',
    source: 'facebook',
    projectId: 'mv-icity',
    budget: [5 * M, 5 * M],
    stage: 2,
    score: 28,
    trend: [45, 42, 38, 35, 32, 30, 28],
    next: { kind: 're_engage', params: { since: d(-6, 13, 0) } },
    reasons: [{ code: 'quiet_after_prices', params: { since: d(-6, 13, 0) } }],
    createdAt: d(-13, 10, 0),
    lastInboundAt: d(-6, 13, 0),
    lastActivityAt: d(-6, 13, 0),
    waitingOn: 'lead',
    waiting: ['quiet_after_prices', d(-6, 13, 0)],
  }),
  lead({
    id: 'lead-reem',
    name: L('Reem Ashraf', 'ريم أشرف'),
    gender: 'female',
    phone: '+201145566009',
    source: 'facebook',
    projectId: 'badya',
    budget: [4_800_000, 4_800_000],
    stage: 2,
    score: 26,
    trend: flat(26, 35),
    next: { kind: 'follow_up', params: { since: d(-3, 16, 0) } },
    reasons: [],
    createdAt: d(-17, 10, 0),
    lastInboundAt: d(-3, 15, 0),
    lastActivityAt: d(-3, 16, 0),
    waitingOn: 'lead',
    waiting: ['no_reply', d(-3, 16, 0)],
  }),
  lead({
    id: 'lead-walid',
    name: L('Walid Shaker', 'وليد شاكر'),
    gender: 'male',
    phone: '+201206677889',
    source: 'facebook',
    projectId: 'mv-chillout',
    budget: [5_200_000, 5_200_000],
    stage: 2,
    score: 24,
    trend: flat(24, 33),
    next: { kind: 'follow_up', params: { since: d(-2, 11, 0) } },
    reasons: [],
    createdAt: d(-19, 10, 0),
    lastInboundAt: d(-2, 10, 0),
    lastActivityAt: d(-2, 11, 0),
    waitingOn: 'lead',
    waiting: ['no_reply', d(-2, 11, 0)],
  }),
  lead({
    id: 'lead-sherine',
    name: L('Sherine Adel', 'شيرين عادل'),
    gender: 'female',
    phone: '+201017788665',
    source: 'portal',
    projectId: 'allegria',
    budget: [12 * M, 12 * M],
    stage: 3,
    score: 22,
    trend: flat(22, 40),
    next: { kind: 'follow_up', params: { since: d(-3, 12, 0) } },
    reasons: [],
    createdAt: d(-24, 10, 0),
    lastInboundAt: d(-3, 11, 30),
    lastActivityAt: d(-3, 12, 0),
    waitingOn: 'lead',
    waiting: ['no_reply', d(-3, 12, 0)],
  }),
];

/* ------------------------------------------------------------------ Messages */

const intents = (list: Intent[], status: AIResult<Intent[]>['status'] = 'ready'): AIResult<Intent[]> => ({
  status,
  value: list,
  confidence: list.length ? Math.min(...list.map((i) => i.confidence)) : undefined,
  modelVersion: M1_VERSION,
});

const msg = (m: Partial<Message> & Pick<Message, 'id' | 'leadId' | 'direction' | 'sentAt'>): Message => ({
  kind: 'text',
  body: '',
  status: m.direction === 'out' ? 'read' : 'delivered',
  read: true,
  ...m,
});

const wave = (seed: number): number[] => Array.from({ length: 28 }, (_, i) => 0.25 + Math.abs(Math.sin(seed + i * 0.9)) * 0.75);

const mariamMessages: Message[] = [
  // Ahmed: earlier contact
  msg({ id: 'm-ahmed-0a', leadId: 'lead-ahmed', direction: 'out', kind: 'property', sentAt: d(-2, 18, 0), property: { unitId: 'u-ze-4bd' } }),
  msg({
    id: 'm-ahmed-0b',
    leadId: 'lead-ahmed',
    direction: 'in',
    sentAt: d(-2, 18, 20),
    body: 'حلوة بس غالية عليا شوية',
    intents: intents([{ code: 'price_objection', confidence: 0.9 }]),
  }),
  // Ahmed: today (copy from the Figma frames)
  msg({
    id: 'm-ahmed-1',
    leadId: 'lead-ahmed',
    direction: 'in',
    sentAt: d(0, 10, 42),
    body: 'السلام عليكم، شفت إعلان ماونتن فيو آي سيتي. خطة السداد إيه لشقة ٣ أوض؟',
    intents: intents([
      { code: 'unit_interest', slot: { kind: 'unit', unitType: 'apartment', bedrooms: 3 }, confidence: 0.95 },
      { code: 'payment_plan_question', confidence: 0.93 },
    ]),
  }),
  msg({ id: 'm-ahmed-2', leadId: 'lead-ahmed', direction: 'out', sentAt: d(0, 10, 45), body: 'أهلاً يا أستاذ أحمد، عندنا خطة على ٨ سنين بمقدم ١٠٪. ميزانيتك في حدود كام؟' }),
  msg({
    id: 'm-ahmed-3',
    leadId: 'lead-ahmed',
    direction: 'in',
    kind: 'voice',
    sentAt: d(0, 10, 51),
    voice: { durationSec: 24, waveform: wave(1) },
    transcript: { status: 'ready', value: 'بص أنا في حدود ٦ لـ ٧ مليون، ولو ينفع نعاين الأسبوع ده يبقى تمام', confidence: 0.82, modelVersion: 'asr-eg-0.9.3' },
    intents: intents([
      { code: 'budget', slot: { kind: 'budget', min: 6 * M, max: 7 * M }, confidence: 0.91 },
      { code: 'visit_request', confidence: 0.88 },
    ]),
  }),
  msg({ id: 'm-ahmed-4', leadId: 'lead-ahmed', direction: 'in', kind: 'system', sentAt: d(0, 10, 51), profileUpdate: { slots: ['budget'], intents: ['visit_request'], reverted: false } }),
  msg({ id: 'm-ahmed-5', leadId: 'lead-ahmed', direction: 'out', kind: 'property', sentAt: d(0, 10, 58), property: { unitId: 'u-mv-3bd' } }),
  msg({
    id: 'm-ahmed-6',
    leadId: 'lead-ahmed',
    direction: 'in',
    sentAt: d(0, 11, 7),
    read: false,
    body: 'el se3r 3aly shwaya, fe 7aga a2al men keda?',
    intents: intents([{ code: 'price_objection', confidence: 0.86 }]),
  }),

  // Mona
  msg({ id: 'm-mona-1', leadId: 'lead-mona', direction: 'out', sentAt: d(0, 9, 50), body: 'أهلاً يا مدام منى، المعاينة في سوديك إيست يوم الاتنين الساعة ٤ مناسبة؟' }),
  msg({
    id: 'm-mona-2',
    leadId: 'lead-mona',
    direction: 'in',
    sentAt: d(0, 10, 20),
    read: false,
    body: 'تمام، الاتنين الساعة ٤ مناسب',
    intents: intents([{ code: 'visit_request', confidence: 0.94 }]),
  }),

  // Nour: new lead, no first reply yet
  msg({ id: 'm-nour-1', leadId: 'lead-nour', direction: 'in', sentAt: d(0, 11, 1), read: false, body: 'السلام عليكم، شفت الإعلان على فيسبوك', intents: intents([], 'pending') }),

  // Rania
  msg({ id: 'm-rania-1', leadId: 'lead-rania', direction: 'out', sentAt: d(-1, 13, 0), body: 'أهلاً يا مدام رانيا، بعتلك أسعار إيستاون. تحبي نحدد معاد؟' }),
  msg({
    id: 'm-rania-2',
    leadId: 'lead-rania',
    direction: 'in',
    sentAt: d(0, 10, 29),
    body: 'ممكن نتكلم في التليفون النهارده؟',
    intents: intents([{ code: 'visit_request', confidence: 0.62 }], 'low_confidence'),
  }),

  // Karim: voice note still transcribing
  msg({ id: 'm-karim-1', leadId: 'lead-karim', direction: 'out', sentAt: d(-1, 17, 0), body: 'أهلاً يا كريم، عندي كذا وحدة في بالم هيلز أكتوبر في حدود ميزانيتك.' }),
  msg({
    id: 'm-karim-2',
    leadId: 'lead-karim',
    direction: 'in',
    kind: 'voice',
    sentAt: d(0, 8, 19),
    voice: { durationSec: 41, waveform: wave(4) },
    transcript: { status: 'pending', value: null, modelVersion: 'asr-eg-0.9.3' },
    intents: intents([], 'pending'),
  }),

  // Youssef
  msg({ id: 'm-youssef-1', leadId: 'lead-youssef', direction: 'out', kind: 'property', sentAt: d(-1, 19, 0), property: { unitId: 'u-ze-4bd' } }),
  msg({ id: 'm-youssef-2', leadId: 'lead-youssef', direction: 'in', sentAt: d(-1, 20, 15), body: 'ممكن البروشور تاني؟' }),

  // Salma: window closed 3 days ago
  msg({ id: 'm-salma-1', leadId: 'lead-salma', direction: 'in', sentAt: d(-4, 10, 0), body: 'طيب وخطة السداد بتاعة زد إيست إيه؟', intents: intents([{ code: 'payment_plan_question', confidence: 0.92 }]) }),
  msg({ id: 'm-salma-2', leadId: 'lead-salma', direction: 'out', sentAt: d(-4, 12, 0), body: 'أي أخبار عن خطة السداد؟' }),

  // Omar
  msg({ id: 'm-omar-1', leadId: 'lead-omar', direction: 'in', sentAt: d(-11, 11, 0), body: 'كلمني بعد الإجازة' }),
  msg({ id: 'm-omar-2', leadId: 'lead-omar', direction: 'out', sentAt: d(-11, 12, 0), body: 'لسه مهتم بهايد بارك؟' }),

  // Dina: voice note that could not be transcribed
  msg({ id: 'm-dina-1', leadId: 'lead-dina', direction: 'out', sentAt: d(-6, 12, 30), body: 'أسعار ماونتن فيو آي سيتي بتبدأ من ٦٫٤ مليون، والمقدم ١٠٪.' }),
  msg({
    id: 'm-dina-2',
    leadId: 'lead-dina',
    direction: 'in',
    kind: 'voice',
    sentAt: d(-6, 13, 0),
    voice: { durationSec: 72, waveform: wave(7), noisy: true },
    transcript: { status: 'unavailable', value: null, modelVersion: 'asr-eg-0.9.3' },
    intents: intents([], 'unavailable'),
  }),
  msg({ id: 'm-dina-3', leadId: 'lead-dina', direction: 'out', sentAt: d(-5, 10, 0), status: 'failed', body: 'سمعت رسالتك، ممكن أكلمك النهارده؟' }),
];

/* ------------------------------------------------------------------ Reactions, sent units */

export interface StoredReaction extends Reaction {
  leadId: string;
  unitId: string;
}

export const reactions: StoredReaction[] = [
  { leadId: 'lead-ahmed', unitId: 'u-ze-4bd', kind: 'too_expensive', status: 'confirmed', source: 'ai', at: d(-2, 18, 25), sourceMessageId: 'm-ahmed-0b' },
  { leadId: 'lead-ahmed', unitId: 'u-mv-3bd', kind: 'wants_visit', status: 'confirmed', source: 'broker', at: d(0, 10, 52) },
  { leadId: 'lead-ahmed', unitId: 'u-mv-3bd', kind: 'too_expensive', status: 'suggested', source: 'ai', at: d(0, 11, 7), sourceMessageId: 'm-ahmed-6' },
];

/* ------------------------------------------------------------------ Calls, visits, agenda */

export const calls: CallLog[] = [
  { id: 'call-ahmed-1', leadId: 'lead-ahmed', startedAt: d(-7, 12, 0), durationSec: 0, direction: 'outgoing', outcome: 'no_answer', notes: '', nextFollowUp: null, stageTo: null },
  { id: 'call-ahmed-2', leadId: 'lead-ahmed', startedAt: d(-5, 12, 30), durationSec: 252, direction: 'outgoing', outcome: 'interested', notes: 'Interested in 3-bed apartments in New Cairo.', nextFollowUp: null, stageTo: 3 },
  { id: 'call-ahmed-3', leadId: 'lead-ahmed', startedAt: d(-2, 17, 40), durationSec: 128, direction: 'incoming', outcome: 'call_later', notes: 'Asked to send options on WhatsApp.', nextFollowUp: null, stageTo: null },
  { id: 'call-mona-1', leadId: 'lead-mona', startedAt: d(-3, 15, 0), durationSec: 410, direction: 'outgoing', outcome: 'interested', notes: 'Wants to see SODIC East in person.', nextFollowUp: null, stageTo: 4 },
];

export const visits: Visit[] = [
  { id: 'visit-mona', leadId: 'lead-mona', unitId: 'u-se-3bd', startsAt: d(1, 16, 0), meetingPoint: 'sales_office', status: 'booked', confirmed: false },
  { id: 'visit-laila', leadId: 'lead-laila', unitId: 'u-se-3bd', startsAt: d(3, 13, 0), meetingPoint: 'sales_office', status: 'booked', confirmed: true },
  { id: 'visit-sherif-k', leadId: 'lead-t-sherif', unitId: 'u-se-3bd', startsAt: d(2, 13, 0), meetingPoint: 'sales_office', status: 'booked', confirmed: false },
  { id: 'visit-yasmin', leadId: 'lead-yasmin', unitId: 'u-se-3bd', startsAt: d(8, 11, 0), meetingPoint: 'pick_up', status: 'booked' },
  { id: 'visit-ahmed-suggested', leadId: 'lead-ahmed', unitId: 'u-mv-3bd', startsAt: d(4, 16, 0), meetingPoint: 'sales_office', status: 'suggested' },
];

const item = (id: string, kind: AgendaItem['kind'], channel: AgendaItem['channel'], leadId: string | null, dueAt: string, context: Localized, done = false, title?: string): AgendaItem => ({
  id,
  kind,
  channel,
  leadId,
  dueAt,
  context,
  done,
  doneAt: done ? dueAt : null,
  title,
});

/** Tarek's own agenda ("My work"). */
export const agenda: AgendaItem[] = [
  item('a-t-standup', 'task', 'task', null, d(0, 9, 0), L('Team Delta · weekly targets', 'فريق دلتا · تارجت الأسبوع'), true, 'Team stand-up'),
  item('a-t-hazem', 'call', 'phone', 'lead-t-hazem', d(0, 12, 0), L('Mivida villas · send the price range', 'فيلات ميفيدا · ابعت نطاق الأسعار')),
  item('a-t-mai', 'follow_up', 'whatsapp', 'lead-t-mai', d(0, 14, 0), L('Eastown brochure', 'بروشور إيستاون')),
  item('a-t-sherif', 'confirm_visit', 'whatsapp', 'lead-t-sherif', d(0, 15, 0), L('Villette visit on Tuesday', 'معاينة فيليت يوم التلات')),
  item('a-t-ingy', 'first_call', 'phone', 'lead-t-ingy', d(0, 17, 0), L('New from Facebook · Galleria Moon Valley', 'جديدة من فيسبوك · جاليريا مون فالي')),
  item('a-t-1on1', 'task', 'task', null, d(4, 14, 0), L('1:1 with Ali Mostafa', 'جلسة فردية مع علي مصطفى'), false, '1:1 with Ali Mostafa'),
  item('a-t-rasha', 'follow_up', 'whatsapp', 'lead-t-rasha', d(1, 11, 0), L('Hyde Park · final offer', 'هايد بارك · العرض النهائي')),
];

export const agendaSuggestions: AgendaSuggestion[] = [{ id: 's-t-ingy', kind: 'call_before', leadId: 'lead-t-ingy', params: { hour: 17 } }];

/* ------------------------------------------------------------------ User, settings, templates */

/** Tables 4.4 and 4.5 of the thesis, as in backend/src/scoring/scoring-points.ts. */
export const thesisPoints: ScoringPoints = {
  intents: {
    viewing_request: 30,
    buying_readiness: 30,
    call_or_meeting_request: 20,
    negotiation: 15,
    price_inquiry: 10,
    availability: 10,
    financing: 10,
    unit_details_inquiry: 10,
    property_search: 10,
    location_question: 5,
    developer_or_roi_inquiry: 5,
    follow_up: 5,
    price_objection: -5,
    decision_maker_blocker: -5,
    product_or_location_mismatch: -10,
    passive_brush_off: -10,
    meeting_cancellation: -10,
    timeline_postponement: -15,
    not_interested: -30,
    broker_complaint: -10,
    other: 0,
    sell_or_trade_in: 0,
    listing_forward: 0,
  },
  details: { budget: 10, place: 5, propertyType: 5, size: 5 },
  detailsMax: 20,
  fastReply: 10,
};

export const readyTagIntents: Record<ReadyTagCode, IntentCode> = {
  READY_TO_RESERVE: 'buying_readiness',
  WANTS_A_VISIT: 'viewing_request',
  MADE_AN_OFFER: 'negotiation',
  MUST_ASK_FAMILY: 'decision_maker_blocker',
  DISLIKED_UNIT: 'product_or_location_mismatch',
  POSTPONED: 'timeline_postponement',
  BOUGHT_ELSEWHERE: 'not_interested',
};

export const noteTags: NoteTag[] = [
  {
    id: 'tag-bonus',
    name: 'Waiting for bonus',
    description: 'The client buys after the yearly bonus',
    intent: 'timeline_postponement',
    points: -15,
    ownPoints: null,
    reason: null,
    closestIntent: 'timeline_postponement',
    closestPoints: -15,
    status: 'active',
    createdBy: L('Mariam Adel', 'مريم عادل'),
  },
  {
    id: 'tag-second-unit',
    name: 'Buying a second unit',
    description: 'A past client who wants one more unit',
    intent: null,
    points: 0,
    ownPoints: 15,
    reason: 'Past clients decide fast',
    closestIntent: 'property_search',
    closestPoints: 10,
    status: 'waiting',
    createdBy: L('Omar Khaled', 'عمر خالد'),
  },
];

export const user: CurrentUser = {
  id: 'user-tarek',
  name: L('Tarek Nabil', 'طارق نبيل'),
  gender: 'male',
  role: 'team_leader',
  title: L('Team leader', 'قائد فريق'),
  team: L('Delta', 'دلتا'),
};

export const templates: Template[] = [
  {
    id: 'tpl-visit',
    name: L('Visit confirmation', 'تأكيد معاينة'),
    status: 'approved',
    body: 'أهلاً يا {{name}}، بنأكد معاد المعاينة يوم {{day}} {{date}} الساعة {{time}} في {{place}}. لو حابب تغيّر المعاد ابعتلنا.',
  },
  {
    id: 'tpl-follow-prices',
    name: L('Follow up after prices', 'متابعة بعد الأسعار'),
    status: 'approved',
    body: 'أهلاً يا {{name}}، حبيت أطمن {{onYou}} بخصوص {{project}}. لو {{wouldLike}} نتكلم في خطة سداد أنسب أو نحدد معاد معاينة، أنا {{available}} النهارده.',
  },
  {
    id: 'tpl-reengage',
    name: L('Re-engage after 7 days', 'رجوع بعد ٧ أيام'),
    status: 'pending',
    body: 'أهلاً يا {{name}}، بقالنا فترة ما اتكلمناش. لسه {{interested}} بـ{{project}}؟ عندنا عروض جديدة الأسبوع ده.',
  },
];

export const whatsapp: Omit<WhatsAppStatus, 'templates'> = { state: 'connected', phone: '+201005550101' };

export const defaultSettings = (language: 'en' | 'ar'): UserSettings => ({
  language,
  numerals: { en: 'latn', ar: 'arab' },
  priceStyle: { en: 'short', ar: 'words' },
  theme: 'system',
  addressAs: user.gender,
  notifications: { hotLead: true, newLead: true, visitReminders: true, quietHours: false },
});

export const notifications: Notification[] = [
  { id: 'n-hazem-hot', kind: 'hot_lead', leadId: 'lead-t-hazem', at: d(0, 10, 50), read: false, params: { score: 86, projectId: 'mivida', minutes: 15 } },
  { id: 'n-ingy-new', kind: 'new_lead', leadId: 'lead-t-ingy', at: d(0, 10, 54), read: false },
  { id: 'n-sherif-visit', kind: 'visit_reminder', leadId: 'lead-t-sherif', at: d(0, 8, 0), read: true },
];

/* ------------------------------------------------------------------ Metrics (M5) */

export const teamNumbers = { firstReplyMin: 15, newToVisitDays: 7.4, teamDone: 31, teamTotal: 48 };

export const performance: PerformanceMetrics = {
  asOf: d(0, 9, 40),
  weekStart: d(-7),
  weekEnd: d(-1),
  firstReply: { youMin: 11, teamMin: 15, targetMin: 10 },
  followUpGap: { youDays: 1.8, targetDays: 2 },
  stale: { count: 1, days: 4, leadIds: ['lead-t-fady'] },
  newToVisit: { youDays: 5.2, teamDays: 7.4 },
  firstReplyByDay: [
    { date: d(-7), minutes: 12 },
    { date: d(-6), minutes: 9 },
    { date: d(-5), minutes: 11 },
    { date: d(-4), minutes: 14 },
    { date: d(-3), minutes: 10 },
    { date: d(-2), minutes: null },
    { date: d(-1), minutes: 8 },
  ],
  calls: { total: 12, avgSec: 231, reachedPct: 0.75, byOutcome: [{ outcome: 'interested', count: 5 }, { outcome: 'call_later', count: 3 }, { outcome: 'no_answer', count: 3 }, { outcome: 'not_interested', count: 1 }] },
  tips: { quietNoVisit: { quiet: 2, noVisit: 1 }, slowReplies: { count: 1, afterHour: 21 }, stale: { leadIds: ['lead-t-fady'], minDays: 5, maxDays: 5 } },
  deals: {
    done: 3,
    total: 4,
    recent: [
      { id: 'deal-t-1', name: L('Waleed Hamza', 'وليد حمزة'), projectId: 'mivida', closedAt: d(-9, 13, 0), amount: 8_200_000 },
      { id: 'deal-t-2', name: L('Hala Sabry', 'هالة صبري'), projectId: 'eastown', closedAt: d(-24, 12, 0), amount: 6_900_000 },
      { id: 'deal-t-3', name: L('Ehab Gaber', 'إيهاب جابر'), projectId: 'villette', closedAt: d(-41, 12, 0), amount: 7_400_000 },
    ],
  },
};

export const q4 = { workingDaysLeft: 23, endsAt: '2026-12-31T00:00:00' };

/* ================================================================== Team leader dataset
 * Tarek Nabil leads Team Delta: 6 brokers (including himself), 114 active leads
 * (Mariam 24 · Hossam 27 · Yasmin 21 · Ali 18 · Nada 15 · Tarek 9), 26 stale, 5 unreplied
 * (2 of them hot), 3 in the unassigned pool, 9 won this month. Q4: 31 of 48 deals.
 */

const owned = (brokerId: string, l: Lead, extra: Partial<Lead> = {}): Lead => ({ ...l, assignedTo: brokerId, ...extra });

/* ------------------------------------------------------------------ Tarek's own leads ("My work") */

export const tarekLeads: Lead[] = [
  owned('user-tarek', lead({ id: 'lead-t-hazem', name: L('Hazem Fouad', 'حازم فؤاد'), gender: 'male', phone: '+201001119988', source: 'facebook', projectId: 'mivida', budget: [8 * M, 8 * M], stage: 3, score: 86, trend: [70, 72, 75, 78, 80, 83, 86], next: { kind: 'call', params: {} }, reasons: [{ code: 'opened_brochure', params: { projectId: 'mivida' } }, { code: 'fast_replies', params: { minutes: 3, times: 3 } }], createdAt: d(-5, 12, 0), lastInboundAt: d(0, 10, 54), lastActivityAt: d(0, 10, 54), waitingOn: 'broker', waiting: ['replied', d(0, 10, 54)], needsYouToday: true }), { firstReplyMin: 8 }),
  owned('user-tarek', lead({ id: 'lead-t-mai', name: L('Mai Tawfik', 'مي توفيق'), gender: 'female', phone: '+201112223344', source: 'portal', projectId: 'eastown', budget: [7_500_000, 7_500_000], stage: 2, score: 78, trend: flat(78, 70), next: { kind: 'follow_up', params: { since: d(0, 10, 19) } }, reasons: [{ code: 'waiting_on_you', params: { since: d(0, 10, 19) } }], createdAt: d(-3, 15, 0), lastInboundAt: d(0, 10, 19), lastActivityAt: d(0, 10, 19), waitingOn: 'broker', waiting: ['replied', d(0, 10, 19)], needsYouToday: true }), { firstReplyMin: 12 }),
  owned('user-tarek', lead({ id: 'lead-t-sherif', name: L('Sherif Kamel', 'شريف كامل'), gender: 'male', phone: '+201223334455', source: 'referral', projectId: 'villette', budget: [7 * M, 7 * M], stage: 4, score: 72, trend: flat(72, 66), next: { kind: 'confirm_visit', params: { at: d(2, 13, 0), projectId: 'villette' } }, reasons: [{ code: 'visit_booked_soon', params: { at: d(2, 13, 0) } }], createdAt: d(-12, 11, 0), lastInboundAt: d(-1, 18, 0), lastActivityAt: d(-1, 18, 0), waitingOn: 'scheduled', waiting: ['visit', d(2, 13, 0)], needsYouToday: true }), { firstReplyMin: 10 }),
  owned('user-tarek', lead({ id: 'lead-t-ingy', name: L('Ingy Samir', 'إنجي سمير'), gender: 'female', phone: '+201063334411', source: 'facebook', projectId: 'galleria', budget: [6 * M, 6 * M], stage: 1, score: 65, trend: [0, 0, 0, 0, 0, 60, 65], next: { kind: 'first_call', params: { source: 'facebook', since: d(0, 10, 54) } }, reasons: [{ code: 'new_no_reply', params: { source: 'facebook', since: d(0, 10, 54) } }], createdAt: d(0, 10, 54), lastInboundAt: d(0, 10, 54), lastActivityAt: d(0, 10, 54), waitingOn: 'broker', waiting: ['no_first_reply', d(0, 10, 54)], needsYouToday: true }), { firstReplyMin: null }),
  owned('user-tarek', lead({ id: 'lead-t-bassem', name: L('Bassem Ali', 'باسم علي'), gender: 'male', phone: '+201274445566', source: 'portal', projectId: 'taj-city', budget: [6_800_000, 6_800_000], stage: 2, score: 58, trend: flat(58, 55), next: { kind: 'follow_up', params: { since: d(-2, 13, 0) } }, reasons: [], createdAt: d(-9, 10, 0), lastInboundAt: d(-2, 12, 0), lastActivityAt: d(-2, 13, 0), waitingOn: 'lead', waiting: ['no_reply', d(-2, 13, 0)] }), { firstReplyMin: 15 }),
  owned('user-tarek', lead({ id: 'lead-t-rasha', name: L('Rasha Fahmy', 'رشا فهمي'), gender: 'female', phone: '+201005556677', source: 'referral', projectId: 'hyde-park', budget: [9 * M, 9 * M], stage: 5, score: 52, trend: flat(52, 60), next: { kind: 'follow_up', params: { since: d(-1, 16, 0) } }, reasons: [{ code: 'referral_warm' }], createdAt: d(-30, 10, 0), lastInboundAt: d(-1, 15, 0), lastActivityAt: d(-1, 16, 0), waitingOn: 'lead', waiting: ['no_reply', d(-1, 16, 0)] }), { firstReplyMin: 9 }),
  owned('user-tarek', lead({ id: 'lead-t-tamer', name: L('Tamer Wahby', 'تامر وهبي'), gender: 'male', phone: '+201156667788', source: 'facebook', projectId: 'stone-residence', budget: [5_500_000, 5_500_000], stage: 2, score: 44, trend: flat(44, 50), next: { kind: 'follow_up', params: { since: d(-3, 12, 0) } }, reasons: [], createdAt: d(-14, 10, 0), lastInboundAt: d(-3, 11, 0), lastActivityAt: d(-3, 12, 0), waitingOn: 'lead', waiting: ['no_reply', d(-3, 12, 0)] }), { firstReplyMin: 13 }),
  owned('user-tarek', lead({ id: 'lead-t-noha', name: L('Noha Saad', 'نهى سعد'), gender: 'female', phone: '+201067778899', source: 'facebook', projectId: 'azad', budget: [5 * M, 5 * M], stage: 1, score: 38, trend: [0, 0, 0, 34, 35, 37, 38], next: { kind: 'follow_up', params: { since: d(-2, 10, 0) } }, reasons: [], createdAt: d(-3, 9, 0), lastInboundAt: d(-2, 9, 30), lastActivityAt: d(-2, 10, 0), waitingOn: 'lead', waiting: ['no_reply', d(-2, 10, 0)] }), { firstReplyMin: 11 }),
  owned('user-tarek', lead({ id: 'lead-t-fady', name: L('Fady Mounir', 'فادي منير'), gender: 'male', phone: '+201218889900', source: 'whatsapp', projectId: 'o-west', budget: [5_500_000, 5_500_000], stage: 2, score: 29, trend: flat(29, 40), next: { kind: 're_engage', params: { since: d(-5, 12, 0) } }, reasons: [{ code: 'no_reply_days', params: { since: d(-5, 12, 0) } }], createdAt: d(-20, 10, 0), lastInboundAt: d(-5, 11, 0), lastActivityAt: d(-5, 12, 0), waitingOn: 'lead', waiting: ['no_reply', d(-5, 12, 0)] }), { firstReplyMin: 14 }),
];

const tarekMessages: Message[] = [
  msg({ id: 'm-t-hazem-1', leadId: 'lead-t-hazem', direction: 'out', sentAt: d(-1, 17, 0), body: 'أهلاً يا أستاذ حازم، بعتلك بروشور ميفيدا. تحب نتكلم في الفيلات ولا الشقق؟' }),
  msg({ id: 'm-t-hazem-2', leadId: 'lead-t-hazem', direction: 'in', sentAt: d(0, 10, 54), read: false, body: 'الفيلات أكتر. ممكن أعرف رينج الأسعار؟', intents: intents([{ code: 'payment_plan_question', confidence: 0.81 }]) }),
  msg({ id: 'm-t-mai-1', leadId: 'lead-t-mai', direction: 'in', sentAt: d(0, 10, 19), read: false, body: 'ممكن تبعتلي البروشور بتاع إيستاون؟', intents: intents([{ code: 'unit_interest', confidence: 0.78 }]) }),
  msg({ id: 'm-t-sherif-1', leadId: 'lead-t-sherif', direction: 'in', sentAt: d(-1, 18, 0), body: 'تمام، التلات الساعة واحدة مناسب', intents: intents([{ code: 'visit_request', confidence: 0.93 }]) }),
  msg({ id: 'm-t-ingy-1', leadId: 'lead-t-ingy', direction: 'in', sentAt: d(0, 10, 54), read: false, body: 'السلام عليكم، مهتمة بجاليريا مون فالي', intents: intents([], 'pending') }),
];

/* ------------------------------------------------------------------ The team */

export const brokers: Broker[] = [
  { id: 'user-mariam', name: L('Mariam Samir', 'مريم سمير'), gender: 'female', level: 'senior', isYou: false, capacity: 25, phone: '+201001110001', joinedAt: '2023-03-01T00:00:00', languages: L('Arabic and English', 'عربي وإنجليزي'), areas: L('New Cairo', 'القاهرة الجديدة'), needsCoaching: false },
  { id: 'user-hossam', name: L('Hossam Fathy', 'حسام فتحي'), gender: 'male', level: 'senior', isYou: false, capacity: 25, phone: '+201001110002', joinedAt: '2022-09-01T00:00:00', languages: L('Arabic and English', 'عربي وإنجليزي'), areas: L('New Cairo and Sheikh Zayed', 'القاهرة الجديدة والشيخ زايد'), needsCoaching: false },
  { id: 'user-yasmin', name: L('Yasmin Khaled', 'ياسمين خالد'), gender: 'female', level: 'broker', isYou: false, capacity: 25, phone: '+201001110003', joinedAt: '2024-11-01T00:00:00', languages: L('Arabic, English and French', 'عربي وإنجليزي وفرنساوي'), areas: L('New Cairo', 'القاهرة الجديدة'), needsCoaching: false },
  { id: 'user-ali', name: L('Ali Mostafa', 'علي مصطفى'), gender: 'male', level: 'junior', isYou: false, capacity: 25, phone: '+201001110004', joinedAt: '2026-06-01T00:00:00', languages: L('Arabic and English', 'عربي وإنجليزي'), areas: L('New Cairo and Mostakbal City', 'القاهرة الجديدة ومستقبل سيتي'), needsCoaching: true },
  { id: 'user-nada', name: L('Nada Hesham', 'ندى هشام'), gender: 'female', level: 'junior', isYou: false, capacity: 25, phone: '+201001110005', joinedAt: '2026-04-01T00:00:00', languages: L('Arabic and English', 'عربي وإنجليزي'), areas: L('New Cairo and 6th of October', 'القاهرة الجديدة وأكتوبر'), needsCoaching: false },
  { id: 'user-tarek', name: L('Tarek Nabil', 'طارق نبيل'), gender: 'male', level: 'team_leader', isYou: true, capacity: 12, phone: '+201001110006', joinedAt: '2021-02-01T00:00:00', languages: L('Arabic and English', 'عربي وإنجليزي'), areas: L('New Cairo', 'القاهرة الجديدة'), needsCoaching: false },
];

/** Numbers measured over the quarter (not derivable from today's leads alone). */
export const brokerMeasures: Record<string, { firstReplyMin: number; visitsToDeals: { deals: number; visits: number }; week: { calls: number; replies: number; visits: number; notes: number } }> = {
  'user-mariam': { firstReplyMin: 12, visitsToDeals: { deals: 5, visits: 11 }, week: { calls: 21, replies: 88, visits: 3, notes: 12 } },
  'user-hossam': { firstReplyMin: 9, visitsToDeals: { deals: 6, visits: 13 }, week: { calls: 24, replies: 95, visits: 4, notes: 10 } },
  'user-yasmin': { firstReplyMin: 14, visitsToDeals: { deals: 4, visits: 10 }, week: { calls: 17, replies: 70, visits: 3, notes: 8 } },
  'user-ali': { firstReplyMin: 26, visitsToDeals: { deals: 2, visits: 9 }, week: { calls: 14, replies: 61, visits: 2, notes: 9 } },
  'user-nada': { firstReplyMin: 31, visitsToDeals: { deals: 2, visits: 7 }, week: { calls: 11, replies: 44, visits: 1, notes: 5 } },
  'user-tarek': { firstReplyMin: 11, visitsToDeals: { deals: 3, visits: 6 }, week: { calls: 12, replies: 40, visits: 2, notes: 6 } },
};

export const teamMeasures = { firstReplyMin: 15, targetFirstReplyMin: 10, visitsToDeals: { deals: 4, visits: 10 }, staleDays: 4, hotWaitFlagMin: 40 };

/* ------------------------------------------------------------------ Team leads (generated, deterministic) */

function prng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MALE = [L('Mohamed', 'محمد'), L('Mahmoud', 'محمود'), L('Hassan', 'حسن'), L('Khaled', 'خالد'), L('Amr', 'عمرو'), L('Hany', 'هاني'), L('Wael', 'وائل'), L('Sameh', 'سامح'), L('Ashraf', 'أشرف'), L('Yasser', 'ياسر'), L('Adel', 'عادل'), L('Ramy', 'رامي'), L('Ziad', 'زياد'), L('Hesham', 'هشام'), L('Islam', 'إسلام'), L('Moataz', 'معتز')];
const FEMALE = [L('Sara', 'سارة'), L('Heba', 'هبة'), L('Rana', 'رنا'), L('Dalia', 'داليا'), L('Reem', 'ريم'), L('Aya', 'آية'), L('Lamia', 'لمياء'), L('Nermeen', 'نرمين'), L('Doaa', 'دعاء'), L('Shaimaa', 'شيماء'), L('Marwa', 'مروة'), L('Asmaa', 'أسماء'), L('Eman', 'إيمان'), L('Ghada', 'غادة')];
const LAST = [L('Ibrahim', 'إبراهيم'), L('Saleh', 'صالح'), L('Farouk', 'فاروق'), L('Helmy', 'حلمي'), L('Ragab', 'رجب'), L('Shawky', 'شوقي'), L('Sobhy', 'صبحي'), L('Hamdy', 'حمدي'), L('Yousry', 'يسري'), L('Osman', 'عثمان'), L('Naguib', 'نجيب'), L('Selim', 'سليم'), L('Badawy', 'بدوي'), L('Rizk', 'رزق'), L('Mekky', 'مكي'), L('Abdallah', 'عبدالله')];
const POOL_PROJECTS = ['mv-icity', 'sodic-east', 'taj-city', 'sarai', 'hyde-park', 'address-east', 'mivida', 'eastown', 'villette', 'galleria', 'la-vista-city', 'the-square', 'palm-hills-october', 'badya', 'o-west', 'sodic-west'];
const SOURCES: LeadSource[] = ['facebook', 'facebook', 'portal', 'referral', 'whatsapp'];

interface NamedLead {
  id: string;
  name: Localized;
  gender: Gender;
  projectId: string;
  budget: [number, number];
  stage: LeadStage;
  score: number;
  source: LeadSource;
  firstReplyMin: number | null;
  createdAt: string;
  lastActivityAt: string;
  summary?: Localized;
}

const phoneFor = (id: string) => `+2010${String(Math.abs(id.split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % 100_000_000).padStart(8, '0')}`;

const named = (n: NamedLead, brokerId: string): Lead => {
  const unreplied = n.firstReplyMin === null;
  return owned(
    brokerId,
    lead({
      id: n.id,
      name: n.name,
      gender: n.gender,
      phone: phoneFor(n.id),
      source: n.source,
      projectId: n.projectId,
      budget: n.budget,
      stage: n.stage,
      score: n.score,
      trend: flat(n.score, Math.max(20, n.score - 12)),
      next: unreplied ? { kind: 'first_call', params: { source: n.source, since: n.createdAt } } : { kind: 'follow_up', params: { since: n.lastActivityAt } },
      reasons: unreplied ? [{ code: 'new_no_reply', params: { source: n.source, since: n.createdAt } }] : [],
      createdAt: n.createdAt,
      lastInboundAt: n.lastActivityAt,
      lastActivityAt: n.lastActivityAt,
      waitingOn: unreplied ? 'broker' : 'lead',
      waiting: unreplied ? ['no_first_reply', n.createdAt] : ['no_reply', n.lastActivityAt],
    }),
    { firstReplyMin: n.firstReplyMin, summary: n.summary },
  );
};

const NAMED: Record<string, NamedLead[]> = {
  'user-nada': [
    { id: 'lead-sherine-l', name: L('Sherine Lotfy', 'شيرين لطفي'), gender: 'female', projectId: 'sodic-west', budget: [8 * M, 9 * M], stage: 1, score: 91, source: 'whatsapp', firstReplyMin: null, createdAt: d(0, 10, 37), lastActivityAt: d(0, 10, 37), summary: L('3 bedroom villa · cash or 5 year plan', 'فيلا ٣ غرف · كاش أو تقسيط ٥ سنين') },
    { id: 'lead-dina-f', name: L('Dina Fawzy', 'دينا فوزي'), gender: 'female', projectId: 'badya', budget: [5 * M, 6 * M], stage: 3, score: 84, source: 'whatsapp', firstReplyMin: null, createdAt: d(0, 10, 46), lastActivityAt: d(0, 10, 46) },
    { id: 'lead-nada-u3', name: L('Moataz Helmy', 'معتز حلمي'), gender: 'male', projectId: 'o-west', budget: [5 * M, 5 * M], stage: 1, score: 55, source: 'facebook', firstReplyMin: null, createdAt: d(0, 11, 5), lastActivityAt: d(0, 11, 5) },
  ],
  'user-ali': [
    { id: 'lead-karim-h', name: L('Karim Hassan', 'كريم حسن'), gender: 'male', projectId: 'mv-icity', budget: [6_500_000, 6_500_000], stage: 4, score: 88, source: 'portal', firstReplyMin: 4, createdAt: d(-6, 18, 30), lastActivityAt: d(0, 9, 12) },
    { id: 'lead-mostafa-e', name: L('Mostafa Ezzat', 'مصطفى عزت'), gender: 'male', projectId: 'hyde-park', budget: [12 * M, 12 * M], stage: 2, score: 74, source: 'whatsapp', firstReplyMin: 19, createdAt: d(-15, 10, 0), lastActivityAt: d(-5, 12, 0) },
    { id: 'lead-hany-r', name: L('Hany Rashad', 'هاني رشاد'), gender: 'male', projectId: 'mivida', budget: [8 * M, 8 * M], stage: 2, score: 47, source: 'facebook', firstReplyMin: 22, createdAt: d(-18, 10, 0), lastActivityAt: d(-8, 12, 0) },
    { id: 'lead-salma-n', name: L('Salma Nour', 'سلمى نور'), gender: 'female', projectId: 'taj-city', budget: [7 * M, 7 * M], stage: 2, score: 41, source: 'portal', firstReplyMin: 31, createdAt: d(-20, 10, 0), lastActivityAt: d(-10, 12, 0) },
  ],
  'user-hossam': [
    { id: 'lead-ahmed-g', name: L('Ahmed Gamal', 'أحمد جمال'), gender: 'male', projectId: 'zed-east', budget: [9_800_000, 9_800_000], stage: 5, score: 82, source: 'facebook', firstReplyMin: 6, createdAt: d(-25, 10, 0), lastActivityAt: d(-1, 17, 0) },
    { id: 'lead-rania-s', name: L('Rania Saber', 'رانيا صابر'), gender: 'female', projectId: 'palm-hills-october', budget: [7_200_000, 7_200_000], stage: 2, score: 80, source: 'whatsapp', firstReplyMin: 11, createdAt: d(-7, 10, 0), lastActivityAt: d(0, 8, 40) },
  ],
  'user-yasmin': [
    { id: 'lead-nourhan-a', name: L('Nourhan Adel', 'نورهان عادل'), gender: 'female', projectId: 'villette', budget: [4_800_000, 4_800_000], stage: 3, score: 69, source: 'facebook', firstReplyMin: 9, createdAt: d(-11, 10, 0), lastActivityAt: d(-2, 15, 0) },
  ],
};

/** Per broker: total active, how many stale (no touch for 4+ days), optional stage mix for the generated rest. */
const PLAN: { brokerId: string; total: number; stale: number; seed: number; stages?: LeadStage[] }[] = [
  { brokerId: 'user-hossam', total: 27, stale: 2, seed: 11 },
  { brokerId: 'user-yasmin', total: 21, stale: 4, seed: 23 },
  { brokerId: 'user-ali', total: 18, stale: 7, seed: 37, stages: [1, 1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 5, 5] },
  { brokerId: 'user-nada', total: 15, stale: 9, seed: 41 },
];

const DEMO_DAY = new Date(2026, 10, 29).getTime();
const isStaleIso = (iso: string) => Math.round((DEMO_DAY - new Date(iso.slice(0, 10) + 'T00:00:00').getTime()) / 86_400_000) >= 4;

function generate(brokerId: string, count: number, staleCount: number, seed: number, stages?: LeadStage[]): Lead[] {
  const rand = prng(seed);
  const pick = <T,>(list: T[]): T => list[Math.floor(rand() * list.length)] as T;
  const out: Lead[] = [];
  for (let i = 0; i < count; i++) {
    const female = rand() < 0.45;
    const first = female ? pick(FEMALE) : pick(MALE);
    const last = pick(LAST);
    const projectId = pick(POOL_PROJECTS);
    const project = projects.find((p) => p.id === projectId);
    const budget = Math.round(((project?.fromPrice ?? 6 * M) * (0.95 + rand() * 0.4)) / 100_000) * 100_000;
    const stale = i < staleCount;
    const daysAgo = stale ? 4 + Math.floor(rand() * 9) : Math.floor(rand() * 4);
    const touched = d(-daysAgo, 9 + Math.floor(rand() * 2), Math.floor(rand() * 60));
    const score = 22 + Math.floor(rand() * 57);
    const stage = (stages?.[i] ?? 1 + Math.floor(rand() * 5)) as LeadStage;
    out.push(
      owned(
        brokerId,
        lead({
          id: `lead-${brokerId.replace('user-', '')}-${i + 1}`,
          name: L(`${first.en} ${last.en}`, `${first.ar} ${last.ar}`),
          gender: female ? 'female' : 'male',
          phone: `+2011${String(Math.floor(rand() * 100_000_000)).padStart(8, '0')}`,
          source: pick(SOURCES),
          projectId,
          budget: [budget, budget],
          stage,
          score,
          trend: flat(score, Math.max(15, score - 10)),
          next: { kind: stale ? 're_engage' : 'follow_up', params: { since: touched } },
          reasons: [],
          createdAt: d(-daysAgo - 3 - Math.floor(rand() * 20), 9, 0),
          lastInboundAt: touched,
          lastActivityAt: touched,
          waitingOn: 'lead',
          waiting: ['no_reply', touched],
        }),
        { firstReplyMin: 5 + Math.floor(rand() * 25) },
      ),
    );
  }
  return out;
}

const teamGenerated: Lead[] = PLAN.flatMap(({ brokerId, total, stale, seed, stages }) => {
  const namedLeads = (NAMED[brokerId] ?? []).map((n) => named(n, brokerId));
  const namedStale = namedLeads.filter((l) => isStaleIso(l.lastActivityAt)).length;
  const rest = generate(brokerId, total - namedLeads.length, Math.max(0, stale - namedStale), seed, stages);
  // Ali's pipeline is worth EGP 132M in total (Figma): the last generated lead absorbs the difference.
  if (brokerId === 'user-ali') {
    // Figma: 4 of his 6 "Contacted" leads went quiet after getting prices without a visit date.
    [...namedLeads, ...rest]
      .filter((l) => l.stage === 2 && l.waiting.kind === 'no_reply')
      .slice(0, 4)
      .forEach((l) => {
        l.waiting = { kind: 'quiet_after_prices', since: l.waiting.since };
      });
    const sum = [...namedLeads, ...rest].reduce((s, l) => s + l.budget.max, 0);
    const lastLead = rest[rest.length - 1];
    if (lastLead) {
      const fixed = lastLead.budget.max + (132 * M - sum);
      lastLead.budget = { min: fixed, max: fixed };
    }
  }
  return [...namedLeads, ...rest];
});

/** Leads nobody owns yet (automatic assignment skipped them). */
const poolLeads: Lead[] = [
  named({ id: 'lead-omar-l', name: L('Omar Lashin', 'عمر لاشين'), gender: 'male', projectId: 'sodic-east', budget: [6 * M, 6 * M], stage: 1, score: 66, source: 'whatsapp', firstReplyMin: null, createdAt: d(0, 11, 7), lastActivityAt: d(0, 11, 7) }, ''),
  named({ id: 'lead-pool-2', name: L('Ghada Selim', 'غادة سليم'), gender: 'female', projectId: 'mv-chillout', budget: [5_200_000, 5_200_000], stage: 1, score: 58, source: 'facebook', firstReplyMin: null, createdAt: d(0, 9, 30), lastActivityAt: d(0, 9, 30) }, ''),
  named({ id: 'lead-pool-3', name: L('Islam Rizk', 'إسلام رزق'), gender: 'male', projectId: 'allegria', budget: [12 * M, 12 * M], stage: 1, score: 47, source: 'portal', firstReplyMin: null, createdAt: d(-1, 20, 15), lastActivityAt: d(-1, 20, 15) }, ''),
];

const WON: [string, string, Localized, string, number, string][] = [
  ['lead-won-1', 'user-mariam', L('Hany Saleh', 'هاني صالح'), 'palm-hills-october', 5_100_000, d(-11, 15, 0)],
  ['lead-won-2', 'user-hossam', L('Mona Ragab', 'منى رجب'), 'eastown', 6_700_000, d(-3, 13, 0)],
  ['lead-won-3', 'user-hossam', L('Samir Osman', 'سمير عثمان'), 'sodic-west', 7_900_000, d(-8, 12, 0)],
  ['lead-won-4', 'user-hossam', L('Lobna Fathy', 'لبنى فتحي'), 'the-square', 6_850_000, d(-19, 12, 0)],
  ['lead-won-5', 'user-yasmin', L('Dalia Mourad', 'داليا مراد'), 'villette', 7_000_000, d(-2, 16, 0)],
  ['lead-won-6', 'user-yasmin', L('Tarek Shawky', 'طارق شوقي'), 'galleria', 6_200_000, d(-14, 12, 0)],
  ['lead-won-7', 'user-ali', L('Nabil Farouk', 'نبيل فاروق'), 'azad', 4_900_000, d(-21, 12, 0)],
  ['lead-won-8', 'user-nada', L('Hoda Mekky', 'هدى مكي'), 'badya', 4_600_000, d(-16, 12, 0)],
  ['lead-won-9', 'user-tarek', L('Waleed Hamza', 'وليد حمزة'), 'mivida', 8_200_000, d(-9, 13, 0)],
];

/** Deals won this month (closed, not active). */
const wonLeads: Lead[] = WON.map(([id, brokerId, name, projectId, amount, closedAt]) =>
  owned(
    brokerId,
    lead({ id, name, gender: 'male', phone: phoneFor(id), source: 'referral', projectId, budget: [amount, amount], stage: 5, score: 95, trend: flat(95, 80), next: { kind: 'call' }, reasons: [], createdAt: d(-40, 10, 0), lastInboundAt: closedAt, lastActivityAt: closedAt, waitingOn: 'lead', waiting: ['no_reply', closedAt] }),
    { outcome: 'won', closedAt, firstReplyMin: 8, gender: id === 'lead-won-5' ? 'female' : 'male' },
  ),
);

/** Every lead the mock database knows about. "My work" shows only Tarek's. */
/** Mariam's leads come from the broker app; the team view also needs her first-reply times (average about 12 min). */
const MARIAM_FIRST_REPLY = [9, 14, 6, 18, 11, 12, 8, 16, 10, 13, 7, 15];
const withFirstReply = (l: Lead, i: number): Lead =>
  l.firstReplyMin !== undefined || l.waiting.kind === 'no_first_reply' ? l : { ...l, firstReplyMin: MARIAM_FIRST_REPLY[i % MARIAM_FIRST_REPLY.length] ?? 12 };

export const leads: Lead[] = [...mariamLeads.map(withFirstReply), ...tarekLeads, ...teamGenerated, ...poolLeads, ...wonLeads];

/* ------------------------------------------------------------------ Coaching */

const coachingMessages: Message[] = [
  msg({ id: 'm-karim-h-1', leadId: 'lead-karim-h', direction: 'in', sentAt: d(-3, 18, 41), body: 'مساء الخير، شفت إعلان ماونتن فيو آي سيتي. فيه شقق ٣ غرف لسه متاحة؟' }),
  msg({ id: 'm-karim-h-2', leadId: 'lead-karim-h', direction: 'out', sentAt: d(-3, 18, 44), body: 'مساء النور يا أستاذ كريم 🙏 أيوه متاح. دي الأسعار: ٣ غرف من ٦٫٥ مليون، مقدم ١٠٪ وتقسيط على ٨ سنين' }),
  msg({ id: 'm-karim-h-3', leadId: 'lead-karim-h', direction: 'in', sentAt: d(-3, 18, 52), body: 'تمام، هبص عليها وأرد عليك' }),
  msg({ id: 'm-karim-h-4', leadId: 'lead-karim-h', direction: 'out', sentAt: d(-3, 18, 53), body: 'تحت أمرك في أي وقت' }),
  msg({ id: 'm-dina-f-1', leadId: 'lead-dina-f', direction: 'in', sentAt: d(0, 10, 46), read: false, body: 'السلام عليكم، عايزة أعرف أسعار بادية وأقل مقدم كام؟' }),
  msg({ id: 'm-dalia-1', leadId: 'lead-won-5', direction: 'in', sentAt: d(-12, 12, 0), body: 'عندكم حاجة في فيليت تسليم قريب؟' }),
  msg({ id: 'm-dalia-2', leadId: 'lead-won-5', direction: 'out', sentAt: d(-12, 12, 6), body: 'أكيد يا مدام داليا. قبل الأسعار، الميزانية في حدود كام؟ ومحتاجة التسليم إمتى؟' }),
  msg({ id: 'm-dalia-3', leadId: 'lead-won-5', direction: 'in', sentAt: d(-12, 12, 20), body: 'حوالي ٧ مليون، والتسليم خلال سنتين' }),
  msg({ id: 'm-dalia-4', leadId: 'lead-won-5', direction: 'out', sentAt: d(-12, 12, 24), body: 'عندي وحدتين مناسبين. ينفع نعاين السبت ١١ ولا الأحد ٥؟' }),
  msg({ id: 'm-sherine-l-1', leadId: 'lead-sherine-l', direction: 'in', sentAt: d(0, 10, 37), read: false, body: 'مساء الخير، مهتمة بفيلا ٣ غرف في سوديك ويست. الأسعار كام؟' }),
];

export const messages: Message[] = [...mariamMessages, ...tarekMessages, ...coachingMessages];

export type CoachingReviewSeed = Omit<CoachingReview, 'messages'>;

export const coachingReviews: CoachingReviewSeed[] = [
  {
    id: 'rev-ali-karim',
    brokerId: 'user-ali',
    leadId: 'lead-karim-h',
    reason: 'prices_before_visit',
    status: 'to_review',
    comments: [
      { id: 'c-1', afterMessageId: 'm-karim-h-2', at: d(-1, 9, 0), text: L('Good speed, 3 min. But the price list went out before we knew budget or timing. Ask one question first.', 'سرعة حلوة، ٣ دقايق. بس قايمة الأسعار راحت قبل ما نعرف الميزانية أو التوقيت. اسأل سؤال واحد الأول.') },
      { id: 'c-2', afterMessageId: 'm-karim-h-4', at: d(-1, 9, 2), text: L('This is where it stalled. Offer two visit slots instead: "Saturday 11 or Sunday 5, which suits you?"', 'هنا الكلام وقف. اعرض ميعادين للمعاينة بدل كده: «السبت ١١ ولا الأحد ٥، أنهي أنسب ليك؟»') },
    ],
    points: [
      L('Qualify before pricing: budget, timing, cash or installments', 'أهّل العميل قبل الأسعار: الميزانية، التوقيت، كاش ولا تقسيط'),
      L('Close every reply with a concrete visit slot', 'اختم كل رد بميعاد معاينة محدد'),
      L('Follow up within 24 hours while the WhatsApp window is open', 'تابع خلال ٢٤ ساعة طول ما نافذة واتساب مفتوحة'),
    ],
    gapAfter: { messageId: 'm-karim-h-4', days: 3 },
    feedback: null,
    suggestedFeedback: L(
      'Fast reply, well done. Next time ask about budget and a visit day before sending the price list. Let us practise this on Thursday.',
      'رد سريع، برافو. المرة الجاية اسأل عن الميزانية ويوم المعاينة قبل ما تبعت قايمة الأسعار. هنتمرن على ده يوم الخميس.',
    ),
  },
  {
    id: 'rev-nada-dina',
    brokerId: 'user-nada',
    leadId: 'lead-dina-f',
    reason: 'slow_first_reply',
    status: 'to_review',
    comments: [],
    points: [
      L('Reply to hot leads within 10 minutes, even with a short holding message', 'رد على العملاء العاجلين في أقل من ١٠ دقايق، حتى لو برسالة قصيرة'),
      L('Use an approved template if you are in a meeting', 'استخدم قالب متوافق عليه لو إنت في اجتماع'),
      L('Ask one qualifying question in the first reply', 'اسأل سؤال تأهيل واحد في أول رد'),
    ],
    feedback: null,
  },
  {
    id: 'rev-yasmin-dalia',
    brokerId: 'user-yasmin',
    leadId: 'lead-won-5',
    reason: 'won_example',
    status: 'reviewed',
    comments: [{ id: 'c-3', afterMessageId: 'm-dalia-2', at: d(-10, 10, 0), text: L('Great: budget and timing before any price.', 'ممتاز: الميزانية والتوقيت قبل أي سعر.') }],
    points: [
      L('Budget and timing asked before any price', 'سألت عن الميزانية والتوقيت قبل أي سعر'),
      L('Two concrete visit slots offered', 'عرضت ميعادين محددين للمعاينة'),
      L('Visit booked within the same conversation', 'المعاينة اتحجزت في نفس المحادثة'),
    ],
    feedback: { rating: 'keep', message: 'Textbook first conversation. I will share it with the team as an example.', addToOneOnOne: false, status: 'sent', savedAt: d(-10, 10, 5) },
  },
];

export const copilotPatterns: CopilotPattern[] = [
  {
    brokerId: 'user-ali',
    confidence: 0.92,
    text: L(
      'In 5 of his last 7 stalled leads, Ali sent the price list before asking about budget or a visit date. Leads that got a visit date in the first 3 messages converted 3 times more often across the team.',
      'في ٥ من آخر ٧ عملاء وقفوا معاه، علي بعت قايمة الأسعار قبل ما يسأل عن الميزانية أو ميعاد المعاينة. العملاء اللي اتحددلهم ميعاد معاينة في أول ٣ رسايل اتقفلوا ٣ أضعاف على مستوى الفريق.',
    ),
    evidence: [
      { leadId: 'lead-mostafa-e', name: L('Mostafa Ezzat', 'مصطفى عزت'), projectId: 'hyde-park' },
      { leadId: 'lead-hany-r', name: L('Hany Rashad', 'هاني رشاد'), projectId: 'mivida' },
      { leadId: 'lead-salma-n', name: L('Salma Nour', 'سلمى نور'), projectId: 'taj-city' },
    ],
    reviewedAt: d(-3, 20, 0),
  },
];

export const oneOnOnes: OneOnOne[] = [
  {
    brokerId: 'user-ali',
    at: d(4, 14, 0),
    durationMin: 30,
    agenda: [
      { id: 'ag-1', text: L('Ask for a visit date before sending prices', 'اسأل على ميعاد معاينة قبل ما تبعت الأسعار'), done: false },
      { id: 'ag-2', text: L('Follow up on 7 stale leads, start with Hyde Park', 'تابع ٧ عملاء راكدين، ابدأ بهايد بارك'), done: false },
      { id: 'ag-3', text: L('Review Karim Hassan chat together', 'نراجع محادثة كريم حسن مع بعض'), done: false },
    ],
  },
];

export const coachingNotes: CoachingNote[] = [
  { id: 'cn-1', brokerId: 'user-ali', at: d(-3, 20, 0), text: L('Reviewed the Copilot tip about pricing before visit dates.', 'راجع نصيحة Copilot عن الأسعار قبل مواعيد المعاينة.') },
  { id: 'cn-2', brokerId: 'user-ali', at: d(-10, 14, 30), text: L('1:1: practised qualifying questions. Good progress on first reply speed.', 'جلسة فردية: اتمرنا على أسئلة التأهيل. تحسن في سرعة أول رد.') },
  { id: 'cn-3', brokerId: 'user-ali', at: d(-17, 14, 30), text: L('Shadowed Hossam on two visits in SODIC West.', 'حضر معاينتين مع حسام في سوديك ويست.') },
  { id: 'cn-4', brokerId: 'user-ali', at: d(-24, 14, 30), text: L('Set a goal: first reply under 15 minutes by mid December.', 'اتفقنا على هدف: أول رد أقل من ١٥ دقيقة قبل نص ديسمبر.') },
];

/* ------------------------------------------------------------------ Q4 targets */

export const targetSplit: TargetSplit = {
  quarter: L('Q4 2026', 'الربع الرابع ٢٠٢٦'),
  start: '2026-10-01T00:00:00',
  end: '2026-12-31T00:00:00',
  teamTarget: 48,
  salesValue: 360 * M,
  setBy: L('Ramy Fouad, Sales manager', 'رامي فؤاد، مدير المبيعات'),
  rows: [
    { brokerId: 'user-mariam', target: 12, closed: 7, projected: { min: 11, max: 12 } },
    { brokerId: 'user-hossam', target: 11, closed: 8, projected: { min: 12, max: 12 } },
    { brokerId: 'user-yasmin', target: 9, closed: 6, projected: { min: 8, max: 9 } },
    { brokerId: 'user-ali', target: 6, closed: 4, projected: { min: 5, max: 5 } },
    { brokerId: 'user-nada', target: 6, closed: 3, projected: { min: 4, max: 5 } },
    { brokerId: 'user-tarek', target: 4, closed: 3, projected: { min: 4, max: 4 } },
  ],
  savedAt: d(-5, 16, 0),
};

export const distributionToday = { auto: 14, manual: 1, skippedBrokerIds: ['user-hossam'] };
