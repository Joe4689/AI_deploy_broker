// Demo only: invented WhatsApp chats on the seeded leads, run by scripts/demo.mjs after the seed.
// The client messages stay unread until someone presses Score leads.
import 'dotenv/config';
import {
  ActivityDirection,
  ActivityType,
  NoteTagStatus,
  NotificationType,
  Prisma,
  PrismaClient,
} from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

type From = 'client' | 'broker';
/** How long ago it was sent, who sent it, and the text. */
type DemoMessage = [ago: number, from: From, text: string];

const CHATS: Record<string, DemoMessage[]> = {
  // Ahmed Zaki: knows what he wants, answers fast and asks to visit
  clh1cairo0001000000000001: [
    [3 * HOUR, 'client', 'مساء الخير، بدور على شقة ٣ أوض في التجمع الخامس'],
    [170 * MINUTE, 'broker', 'أهلا يا فندم، ميزانية حضرتك في حدود كام؟'],
    [
      160 * MINUTE,
      'client',
      'في حدود ٧ مليون، والتقسيط بيبقى على كام سنة عندكم؟',
    ],
    [150 * MINUTE, 'broker', 'على ٨ سنين بمقدم ١٠٪'],
    [140 * MINUTE, 'client', 'حلو جدا، ينفع أعاين الشقة بكرة بعد العصر؟'],
  ],
  // Mona El-Sayed: likes the unit, pushes on the price, then complains that nobody answers
  clh1cairo0001000000000002: [
    [28 * HOUR, 'client', 'الدوبلكس اللي بعتيه امبارح سعره كام؟'],
    [27 * HOUR, 'broker', 'سعره ١١ مليون ونص يا فندم'],
    [25 * HOUR, 'client', 'غالي أوي عليا، آخر سعر كام لو دفعت كاش؟'],
    [
      3 * HOUR,
      'client',
      'بقالي يوم كامل مستنية ومحدش رد عليا، المعاملة دي مش كويسة خالص',
    ],
  ],
  // Hassan Mostafa: was keen, then postponed
  clh1cairo0001000000000003: [
    [7 * DAY, 'client', 'عايز أحدد معاد أعاين الفيلا اللي في الشيخ زايد'],
    [7 * DAY - 3 * HOUR, 'broker', 'تحت أمرك، يناسبك يوم السبت؟'],
    [2 * DAY, 'client', 'معلش هأجل موضوع الشراء ده لبعد الصيف إن شاء الله'],
  ],
  // Yasmine Farouk: writes in English
  clh1cairo0001000000000004: [
    [
      6 * HOUR,
      'client',
      'Hi, is the townhouse in New Cairo still available? My budget is around 11 million',
    ],
    [5 * HOUR, 'broker', 'Yes it is. Would you like the floor plan?'],
    [
      4.5 * HOUR,
      'client',
      'Yes please, and can you call me this evening to go over the details?',
    ],
  ],
  // Sherif Radwan: bought somewhere else
  clh1cairo0001000000000005: [
    [30 * HOUR, 'broker', 'صباح الخير يا فندم، وصلت لقرار في البنتهاوس؟'],
    [26 * HOUR, 'client', 'شكرا ليك، أنا خلاص مش مهتم، اشتريت في مكان تاني'],
  ],
  // Omar Abdelrahman: ready to pay
  clh1cairo0001000000000007: [
    [2 * HOUR, 'broker', 'إيه رأي حضرتك في التوين هاوس بعد المعاينة؟'],
    [
      100 * MINUTE,
      'client',
      'عجبني جدا وموافق عليه، عايز احجز وأدفع المقدم، أعمل إيه؟',
    ],
  ],
  // Tarek Ezzat: asked to be left alone
  clh1cairo0001000000000009: [
    [22 * HOUR, 'broker', 'مساء الخير، عندنا وحدات جديدة ممكن تعجب حضرتك'],
    [20 * HOUR, 'client', 'لو سمحت متكلمنيش تاني وشيلوا رقمي من عندكم'],
  ],
  // Nader Seif, the team leader's own client: short prices, a wish between the lines, and he has to ask at home
  clh1cairo0001000000000010: [
    [
      9 * HOUR,
      'client',
      'مين المطور؟ والإيجار ممكن يجيب عائد قد إيه في السنة؟',
    ],
    [8 * HOUR, 'broker', 'هبعت لحضرتك ملف كامل عن الشركة والعائد'],
    [
      7.5 * HOUR,
      'client',
      'ميزانيتي من ٥ لـ ٧، وعندي ٣ عيال وعايزهم يلعبوا قدامي في الجنينة، بس بلاش أكتوبر',
    ],
    [7 * HOUR, 'client', 'تمام، هاخد رأي مراتي الأول وأرد عليك'],
  ],
  // Youssef El-Masry: Arabic in Latin letters
  clh1cairo0001000000000011: [
    [5 * HOUR, 'client', '3ayez sha2a fel tagamo3, el se3r yebda2 mn kam?'],
  ],
  // Hazem Emam: the number is wrong
  clh1alex00001000000000001: [
    [8 * HOUR, 'client', 'الرقم ده غلط يا فندم، أنا مش حازم'],
  ],
  // Rania Alaa: comparing chalets
  clh1alex00001000000000002: [
    [5 * HOUR, 'client', 'عايزة شاليه أوضتين في الساحل بحد أقصى ٦ مليون'],
    [4 * HOUR, 'broker', 'عندنا اختيارين مناسبين، أبعت التفاصيل؟'],
    [3.5 * HOUR, 'client', 'أيوه ابعت، والمكان قريب من البحر؟'],
  ],
  // Heba Fawzy: the unit does not fit
  clh1alex00001000000000004: [
    [27 * HOUR, 'client', 'الشقة صغيرة عليا والمنطقة بعيدة عن شغلي'],
  ],
};

const TEAM_TAG = 'clh1demotag00000000000001';

/** A tag with an agent's own points, so the team leader has something to approve. */
const teamTag = {
  id: TEAM_TAG,
  teamId: 'team-cairo-prime',
  createdById: 'usr-cairo-broker-1',
  name: 'عميل قديم',
  description: 'اشترى مننا قبل كده وراجع يشتري تاني',
  points: 15,
  reason: 'العملاء القدام بيقرروا بسرعة',
  suggestedIntent: 'follow_up',
  status: NoteTagStatus.WAITING,
};

type DemoNote = Pick<
  Prisma.ActivityUncheckedCreateInput,
  'content' | 'readyTag' | 'noteTagId'
> & { ago: number };

/** What the agents heard outside the chat. */
const NOTES: Record<string, DemoNote> = {
  clh1cairo0001000000000001: {
    ago: 2 * HOUR,
    readyTag: 'MADE_AN_OFFER',
    content: 'كلمني وعرض ٦ مليون و٧٠٠',
  },
  clh1cairo0001000000000004: { ago: 4 * HOUR, noteTagId: TEAM_TAG },
};

async function main(): Promise<void> {
  const connectionString =
    process.env.DATABASE_ADMIN_URL ?? process.env.DATABASE_URL;
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });
  const now = Date.now();
  try {
    const leads = await prisma.lead.findMany({
      where: { id: { in: Object.keys(CHATS) } },
      select: { id: true, brokerageId: true, assignedToId: true },
    });
    const { brokerageId: tagBrokerageId, leaderId } =
      await prisma.team.findUniqueOrThrow({
        where: { id: teamTag.teamId },
      });
    await prisma.noteTag.create({
      data: { ...teamTag, brokerageId: tagBrokerageId },
    });
    if (leaderId) {
      await prisma.notification.create({
        data: {
          brokerageId: tagBrokerageId,
          userId: leaderId,
          type: NotificationType.NOTE_TAG_WAITING,
          title: 'A note tag waits for you',
          body: `Amr Hassan added "${teamTag.name}"`,
          entityId: teamTag.id,
          dedupeKey: `note-tag-waiting:${teamTag.id}`,
        },
      });
    }
    for (const { id: leadId, brokerageId, assignedToId } of leads) {
      const chat = CHATS[leadId];
      const activities = chat.map(
        ([ago, from, content], i): Prisma.ActivityCreateManyInput => ({
          id: `demo-chat-${leadId}-${i}`,
          brokerageId,
          leadId,
          userId: assignedToId!,
          type: ActivityType.WHATSAPP,
          direction:
            from === 'client'
              ? ActivityDirection.INBOUND
              : ActivityDirection.OUTBOUND,
          content,
          occurredAt: new Date(now - ago),
        }),
      );
      const note = NOTES[leadId];
      if (note) {
        const { ago, ...said } = note;
        activities.push({
          id: `demo-note-${leadId}`,
          brokerageId,
          leadId,
          userId: assignedToId!,
          type: ActivityType.NOTE,
          occurredAt: new Date(now - ago),
          ...said,
        });
      }
      await prisma.activity.createMany({ data: activities });
      const lastFromBroker = chat.findLast(([, from]) => from === 'broker');
      if (lastFromBroker) {
        await prisma.lead.update({
          where: { id: leadId },
          data: { lastContactedAt: new Date(now - lastFromBroker[0]) },
        });
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('Error while adding the demo chats:', error);
  process.exit(1);
});
