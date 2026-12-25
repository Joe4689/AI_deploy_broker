import { toIso } from '../logic/dates';
import type {
  AIResult,
  AgendaItem,
  AgendaSuggestion,
  Bucket,
  CallLog,
  CurrentUser,
  Gender,
  Intent,
  Lead,
  LeadScore,
  LeadSource,
  LeadStage,
  Localized,
  Message,
  NextAction,
  Notification,
  PerformanceMetrics,
  Project,
  Reaction,
  Reason,
  SlotKey,
  SlotValue,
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
  value: { score, bucket: bucketOf(score), trend, nextAction },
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

export const leads: Lead[] = [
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

export const messages: Message[] = [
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
  { id: 'visit-mona', leadId: 'lead-mona', unitId: 'u-se-3bd', startsAt: d(1, 16, 0), meetingPoint: 'sales_office', status: 'booked' },
  { id: 'visit-laila', leadId: 'lead-laila', unitId: 'u-se-3bd', startsAt: d(3, 13, 0), meetingPoint: 'sales_office', status: 'booked' },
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

export const agenda: AgendaItem[] = [
  item('a-salma', 'follow_up', 'whatsapp', 'lead-salma', d(-1, 13, 30), L('No reply for 4 days · Zed East, EGP 12M', 'مفيش رد من ٤ أيام · زد إيست، ١٢ مليون')),
  item('a-omar', 'call_back', 'phone', 'lead-omar', d(-2, 12, 0), L('Asked for a call after the weekend · Hyde Park', 'طلب مكالمة بعد الإجازة · هايد بارك')),
  item('a-standup', 'task', 'task', null, d(0, 9, 0), L('Team Delta · weekly targets', 'فريق دلتا · تارجت الأسبوع'), true, 'Team stand-up'),
  item('a-ahmed', 'call', 'phone', 'lead-ahmed', d(0, 11, 0), L('Payment plan · offer Thursday 4 PM visit', 'خطة السداد · اعرضي معاينة الخميس ٤ م')),
  item('a-karim', 'send_units', 'whatsapp', 'lead-karim', d(0, 16, 0), L('3 matches in Palm Hills October', '٣ وحدات مناسبة في بالم هيلز أكتوبر')),
  item('a-nour', 'first_call', 'phone', 'lead-nour', d(0, 18, 0), L('New from Facebook · Hyde Park, EGP 8M', 'جديد من فيسبوك · هايد بارك، ٨ مليون')),
  item('a-hossam', 'call', 'phone', 'lead-hossam', d(1, 11, 0), L('Negotiating · send the final offer', 'تفاوض · ابعتي العرض النهائي')),
  item('a-mona-confirm', 'confirm_visit', 'whatsapp', 'lead-mona', d(1, 12, 0), L('Send location and parking note', 'ابعتي اللوكيشن وملاحظة الركنة')),
  item('a-heba', 'follow_up', 'whatsapp', 'lead-heba', d(1, 14, 0), L('Galleria Moon Valley · send prices', 'جاليريا مون فالي · ابعتي الأسعار')),
  item('a-mona-visit', 'visit', 'visit', 'lead-mona', d(1, 16, 0), L('SODIC East sales office · New Cairo', 'مكتب مبيعات سوديك إيست · التجمع')),
  item('a-amr', 'follow_up', 'whatsapp', 'lead-amr', d(2, 12, 0), L('The Address East · payment plan', 'ذا أدريس إيست · خطة السداد')),
  item('a-tarek', 'call', 'phone', 'lead-tarek', d(2, 15, 0), L('Sarai · final price', 'سراي · السعر النهائي')),
  item('a-laila-confirm', 'confirm_visit', 'whatsapp', 'lead-laila', d(3, 10, 0), L('Confirm Mivida visit', 'أكّدي معاينة ميفيدا')),
  item('a-laila-visit', 'visit', 'visit', 'lead-laila', d(3, 13, 0), L('SODIC East sales office · New Cairo', 'مكتب مبيعات سوديك إيست · التجمع')),
  item('a-mahmoud', 'follow_up', 'whatsapp', 'lead-mahmoud', d(3, 16, 0), L('Hyde Park · counter offer', 'هايد بارك · عرض مضاد')),
  item('a-sameh', 'follow_up', 'whatsapp', 'lead-sameh', d(4, 11, 0), L('Stone Residence · brochure', 'ستون ريزيدنس · البروشور')),
  item('a-khaled', 'call', 'phone', 'lead-khaled', d(4, 14, 0), L('La Vista City · first call', 'لافيستا سيتي · أول مكالمة')),
  item('a-sherine', 'follow_up', 'whatsapp', 'lead-sherine', d(6, 12, 0), L('Allegria · villa options', 'أليجريا · اختيارات فيلات')),
];

export const agendaSuggestions: AgendaSuggestion[] = [
  { id: 's-nour', kind: 'call_before', leadId: 'lead-nour', params: { hour: 18 } },
  { id: 's-ahmed', kind: 'book_free_slot', leadId: 'lead-ahmed', params: { weekday: 4, hour: 16 } },
];

/* ------------------------------------------------------------------ User, settings, templates */

export const user: CurrentUser = {
  id: 'user-mariam',
  name: L('Mariam Samir', 'مريم سمير'),
  gender: 'female',
  role: 'broker',
  title: L('Senior broker', 'بروكر أول'),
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

export const whatsapp: Omit<WhatsAppStatus, 'templates'> = { connected: true, phone: '+201005550101' };

export const defaultSettings = (language: 'en' | 'ar'): UserSettings => ({
  language,
  numerals: { en: 'latn', ar: 'arab' },
  priceStyle: { en: 'short', ar: 'words' },
  theme: 'system',
  addressAs: user.gender,
  notifications: { hotLead: true, newLead: true, visitReminders: true, quietHours: false },
});

export const notifications: Notification[] = [
  { id: 'n-youssef-hot', kind: 'hot_lead', leadId: 'lead-youssef', at: d(0, 10, 44), read: false, params: { score: 83, projectId: 'zed-east', minutes: 10 } },
  { id: 'n-nour-new', kind: 'new_lead', leadId: 'lead-nour', at: d(0, 11, 1), read: false },
  { id: 'n-mona-visit', kind: 'visit_reminder', leadId: 'lead-mona', at: d(0, 8, 0), read: true },
];

/* ------------------------------------------------------------------ Metrics (M5) */

export const teamNumbers = { firstReplyMin: 15, newToVisitDays: 7.4, teamDone: 31, teamTotal: 48 };

export const performance: PerformanceMetrics = {
  asOf: d(0, 9, 40),
  weekStart: d(-7),
  weekEnd: d(-1),
  firstReply: { youMin: 12, teamMin: 15, targetMin: 10 },
  followUpGap: { youDays: 2.4, targetDays: 2 },
  stale: { count: 3, days: 4, leadIds: ['lead-salma', 'lead-omar', 'lead-dina'] },
  newToVisit: { youDays: 6.1, teamDays: 7.4 },
  firstReplyByDay: [
    { date: d(-7), minutes: 14 },
    { date: d(-6), minutes: 11 },
    { date: d(-5), minutes: 9 },
    { date: d(-4), minutes: 16 },
    { date: d(-3), minutes: 12 },
    { date: d(-2), minutes: null },
    { date: d(-1), minutes: 10 },
  ],
  calls: {
    total: 23,
    avgSec: 252,
    reachedPct: 0.7,
    byOutcome: [
      { outcome: 'interested', count: 8 },
      { outcome: 'call_later', count: 5 },
      { outcome: 'no_answer', count: 7 },
      { outcome: 'not_interested', count: 3 },
    ],
  },
  tips: {
    quietNoVisit: { quiet: 4, noVisit: 3 },
    slowReplies: { count: 2, afterHour: 20 },
    stale: { leadIds: ['lead-salma', 'lead-omar', 'lead-dina'], minDays: 4, maxDays: 11 },
  },
  deals: {
    done: 7,
    total: 12,
    recent: [
      { id: 'deal-hany', name: L('Hany Saleh', 'هاني صالح'), projectId: 'palm-hills-october', closedAt: d(-11, 15, 0), amount: 5_100_000 },
      { id: 'deal-rana', name: L('Rana Fathy', 'رنا فتحي'), projectId: 'sodic-west', closedAt: d(-20, 13, 0), amount: 7_900_000 },
      { id: 'deal-sherif', name: L('Sherif Gamal', 'شريف جمال'), projectId: 'mv-icity', closedAt: d(-27, 12, 0), amount: 6_200_000 },
      { id: 'deal-4', name: L('Mai Hassan', 'مي حسن'), projectId: 'eastown', closedAt: d(-36, 12, 0), amount: 6_700_000 },
      { id: 'deal-5', name: L('Ayman Farid', 'أيمن فريد'), projectId: 'azad', closedAt: d(-44, 12, 0), amount: 4_900_000 },
      { id: 'deal-6', name: L('Noha Galal', 'نهى جلال'), projectId: 'badya', closedAt: d(-51, 12, 0), amount: 4_600_000 },
      { id: 'deal-7', name: L('Fady Wagdy', 'فادي وجدي'), projectId: 'o-west', closedAt: d(-57, 12, 0), amount: 5_400_000 },
    ],
  },
};

export const q4 = { workingDaysLeft: 23, endsAt: '2026-12-31T00:00:00' };
