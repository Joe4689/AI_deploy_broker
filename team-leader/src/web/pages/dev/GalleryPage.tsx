import { BedIcon, BellIcon, DotsThreeIcon, MicrophoneIcon, PaperclipIcon, PaperPlaneRightIcon, PhoneIcon, PlusIcon, RulerIcon, WarningCircleIcon, XIcon, CheckCircleIcon } from '@phosphor-icons/react';
import { useState, type ReactNode } from 'react';
import type { ThemeMode } from '@/core/theme/tokens';
import type { AIResult, LeadScore, Message } from '@/core/types';
import { AIChip, Confidence, LeadScoreBadge, ReasonChip, SuggestedStep } from '../../components/ai/AI';
import { Bubble, MessageStatusView, MessageText, VoiceNote } from '../../components/chat/Bubbles';
import { CopilotDraft, ReplyWindowBar } from '../../components/chat/Composer';
import { HBarChart } from '../../components/charts/Charts';
import { Fact, Facts, StageProgress, StageTag, TurnIcon } from '../../components/lead/Lead';
import { Text } from '../../components/primitives/Text';
import { Button } from '../../components/ui/Button';
import { Checkbox, Chip, SegmentedControl, Toggle } from '../../components/ui/Controls';
import { Avatar, Card, EmptyState, ErrorState, PageHeader, Skeleton, SkeletonCard, Tag } from '../../components/ui/Display';
import { Input, Select } from '../../components/ui/Field';
import { IconButton } from '../../components/ui/IconButton';
import { DayStrip } from '../../components/ui/Navigation';
import { Drawer, Modal } from '../../components/ui/Overlay';
import { Tabs } from '../../components/ui/Tabs';
import { useToast } from '../../components/ui/Toast';
import { useLocale, useT } from '../../i18n/LocaleProvider';
import { useDescribe } from '../../lib/useDescribe';

const score = (s: number, bucket: LeadScore['bucket']): AIResult<LeadScore> => ({
  status: 'ready',
  value: { score: s, bucket, trend: [s], nextAction: { kind: 'call' } },
  reasons: [{ code: 'fast_replies', params: { minutes: 2, times: 4 } }, { code: 'budget_fits_units', params: { count: 2 } }],
  modelVersion: 'demo',
});

const voice = (status: AIResult<string>['status'], confidence?: number): Message => ({
  id: `g-${status}`,
  leadId: 'lead-ahmed',
  direction: 'in',
  kind: 'voice',
  body: '',
  sentAt: '2026-11-29T10:51:00',
  status: 'delivered',
  read: true,
  voice: { durationSec: 24, waveform: Array.from({ length: 28 }, (_, i) => 0.3 + Math.abs(Math.sin(i)) * 0.7), noisy: status === 'unavailable' },
  transcript: { status, value: status === 'ready' || status === 'low_confidence' ? 'بص أنا في حدود ٦ لـ ٧ مليون، ولو ينفع نعاين الأسبوع ده يبقى تمام' : null, confidence, modelVersion: 'demo' },
});

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-100">
      <Text as="h2" variant="caption3" tone="secondary">
        {title}
      </Text>
      <div className="flex flex-wrap items-start gap-100">{children}</div>
    </section>
  );
}

/** Dev screen: every component variant. Switch theme and direction for the whole frame. */
export function GalleryPage() {
  const t = useT();
  const { isRtl } = useLocale();
  const ctx = useDescribe();
  const toast = useToast();
  const [mode, setMode] = useState<ThemeMode>('light');
  const [dir, setDir] = useState<'ltr' | 'rtl'>(isRtl ? 'rtl' : 'ltr');
  const [tab, setTab] = useState('a');
  const [toggle, setToggle] = useState(true);
  const [check, setCheck] = useState(true);
  const [seg, setSeg] = useState('one');
  const [modal, setModal] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [day, setDay] = useState(new Date(2026, 11, 3));

  return (
    <>
      <PageHeader
        title={t('settings.devGallery')}
        actions={
          <>
            <SegmentedControl label="theme" value={mode} onChange={setMode} options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
            <SegmentedControl label="direction" value={dir} onChange={setDir} options={[{ value: 'ltr', label: 'LTR' }, { value: 'rtl', label: 'RTL' }]} />
          </>
        }
      />
      <div data-theme={mode} dir={dir} className="flex flex-col gap-300 rounded-16 border border-border-primary bg-surface-primary p-300 text-text-primary">
        <Section title="Button · type × size × state">
          {(['primary', 'secondary', 'tertiary', 'error', 'warning'] as const).map((v) => (
            <Button key={v} variant={v} icon={PhoneIcon}>
              {v}
            </Button>
          ))}
          <Button size="sm" variant="primary">
            sm
          </Button>
          <Button variant="primary" disabled>
            disabled
          </Button>
          <Button variant="secondary" disabled>
            disabled
          </Button>
          <Button variant="primary" loading>
            loading
          </Button>
          <Button icon={PaperPlaneRightIcon} iconDirectional>
            directional
          </Button>
        </Section>
        <Section title="IconButton · bell, more, close, mic, paperclip, send">
          <IconButton icon={BellIcon} label="Notifications" variant="outline" />
          <IconButton icon={DotsThreeIcon} label="More" variant="outline" shape="square" />
          <IconButton icon={XIcon} label="Close" />
          <IconButton icon={MicrophoneIcon} label="Record" />
          <IconButton icon={PaperclipIcon} label="Attach" />
          <IconButton icon={PaperPlaneRightIcon} label="Send" variant="primary" directional />
          <IconButton icon={PlusIcon} label="Disabled" variant="outline" disabled />
        </Section>
        <Section title="Chip · filter / option">
          <Chip selected>All 24</Chip>
          <Chip>Hot 6</Chip>
          <Chip variant="option" selected icon={<CheckCircleIcon size={16} aria-hidden />}>
            Interested
          </Chip>
          <Chip variant="option">Busy</Chip>
          <Chip disabled>Disabled</Chip>
        </Section>
        <Section title="Chip/AI · high, low, pending, correction menu">
          <AIChip label="Visit request" />
          <AIChip label="Delivery 2028" confidence="low" />
          <AIChip label="" pending />
          <AIChip
            label="Price objection (click)"
            corrections={[
              { label: t('intent.correctTo', { label: t('intent.visit_request') }), payload: { target: 'intent', messageId: 'm-ahmed-6', intent: 'price_objection', correctTo: 'visit_request' } },
              { label: t('intent.notIntent'), payload: { target: 'intent', messageId: 'm-ahmed-6', intent: 'price_objection', correctTo: null } },
            ]}
          />
          <ReasonChip reason={{ code: 'budget_fits_units', params: { count: 2 } }} />
          <ReasonChip reason={{ code: 'intent', params: { intent: 'price_objection' }, points: -5 }} />
        </Section>
        <Section title="Badge/LeadScore · hot, warm, cold, pending, unavailable">
          <LeadScoreBadge score={score(92, 'hot')} />
          <LeadScoreBadge score={score(67, 'warm')} />
          <LeadScoreBadge score={score(31, 'cold')} />
          <LeadScoreBadge score={{ status: 'pending', value: null, modelVersion: 'demo' }} />
          <LeadScoreBadge score={{ status: 'unavailable', value: null, modelVersion: 'demo' }} />
          {(['not_scored', 'no_messages', 'needs_review', 'do_not_contact'] as const).map((note) => (
            <LeadScoreBadge key={note} score={{ status: 'ready', value: null, note, modelVersion: 'demo' }} />
          ))}
        </Section>
        <Section title="Confidence · Tag/Stage · StageProgress · Turn">
          <Confidence value={0.95} />
          <Confidence value={0.82} />
          <Confidence value={0.6} />
          {([1, 2, 3, 4, 5] as const).map((s) => (
            <StageTag key={s} stage={s} />
          ))}
          <StageProgress step={3} />
          <TurnIcon turn="yours" />
          <TurnIcon turn="yoursLate" />
          <TurnIcon turn="lead" />
          <TurnIcon turn="scheduled" />
          <TurnIcon turn="noFirstReply" />
          <Tag tone="success">Approved</Tag>
          <Tag tone="ai">AI</Tag>
        </Section>
        <Section title="Fact · Avatar">
          <Facts>
            <Fact icon={BedIcon} label="Bedrooms">3</Fact>
            <Fact icon={RulerIcon} label="Area" size="sm">
              165 m²
            </Fact>
          </Facts>
          <Avatar name="Mariam Samir" size="sm" />
          <Avatar name="Ahmed Hassan" size="md" />
          <Avatar name="أحمد حسن" size="lg" />
        </Section>
        <Section title="Input · Select · Toggle · Checkbox · Segmented · Tabs">
          <Input label="Default" placeholder="Write…" fieldClassName="w-card" />
          <Input label="Filled" defaultValue="Ahmed Hassan" fieldClassName="w-card" />
          <Input label="Error" defaultValue="0100" error={t('newLead.phoneError')} fieldClassName="w-card" />
          <Input label="Disabled" disabled defaultValue="Disabled" fieldClassName="w-card" />
          <Select label="Select" fieldClassName="w-card">
            <option>Visit confirmation</option>
          </Select>
          <div className="flex w-card flex-col gap-100">
            <Toggle checked={toggle} onChange={setToggle} label="Toggle" helper="Helper text" />
            <Toggle checked={false} onChange={() => undefined} label="Disabled" disabled />
            <Checkbox checked={check} onChange={setCheck} label="Checkbox" />
            <SegmentedControl label="seg" value={seg} onChange={setSeg} options={[{ value: 'one', label: 'One' }, { value: 'two', label: 'Two' }, { value: 'three', label: 'Three' }]} />
          </div>
          <Tabs idPrefix="gallery" label="tabs" value={tab} onChange={setTab} tabs={[{ value: 'a', label: 'Conversation' }, { value: 'b', label: 'Activity' }, { value: 'c', label: 'Calls 3' }]} />
        </Section>
        <Section title="DatePicker (day strip)">
          <div className="w-full max-w-modal">
            <DayStrip label="Date" days={Array.from({ length: 7 }, (_, i) => ({ date: new Date(2026, 10, 30 + i), muted: i >= 4 && i <= 5 }))} selected={day} onSelect={setDay} />
          </div>
        </Section>
        <Section title="Toast · Modal · Drawer · Tooltip (hover icon buttons)">
          <Button onClick={() => toast({ message: t('common.savedTraining') })}>Toast</Button>
          <Button onClick={() => toast({ tone: 'hot', message: 'Youssef Ramy is now hot · 83', action: { label: t('common.call'), onClick: () => undefined } })}>Hot-lead toast</Button>
          <Button onClick={() => setModal(true)}>Modal</Button>
          <Button onClick={() => setDrawer(true)}>Drawer</Button>
        </Section>
        <Section title="Skeleton · Empty · Error">
          <Skeleton className="h-500 w-card" />
          <SkeletonCard className="w-card" />
          <EmptyState icon={CheckCircleIcon} title={t('today.empty.title')} body={t('today.empty.body')} className="w-card" />
          <ErrorState onRetry={() => undefined} className="w-card" />
        </Section>
        <Section title="MessageBubble · status · voice states">
          <div className="flex w-full max-w-modal flex-col gap-100">
            <Bubble direction="in" meta={<Text variant="caption5" tone="tertiary">10:42 AM</Text>}>
              <MessageText>السلام عليكم، شفت إعلان ماونتن فيو آي سيتي.</MessageText>
            </Bubble>
            <Bubble direction="out" meta={<MessageStatusView message={{ ...voice('ready'), direction: 'out', status: 'read' }} />}>
              <MessageText>el se3r 3aly shwaya, fe 7aga a2al men keda?</MessageText>
            </Bubble>
            <div className="flex flex-wrap gap-200">
              {(['sent', 'delivered', 'read', 'failed'] as const).map((s) => (
                <span key={s} className="inline-flex items-center gap-50">
                  <MessageStatusView message={{ ...voice('ready'), direction: 'out', status: s }} />
                  {s !== 'failed' ? <Text variant="caption5">{t(`chat.status.${s}`)}</Text> : null}
                </span>
              ))}
            </div>
            {(
              [
                ['pending', undefined],
                ['ready', 0.92],
                ['low_confidence', 0.62],
                ['unavailable', undefined],
              ] as const
            ).map(([s, c]) => (
              <Bubble key={s} direction="in" meta={<Text variant="caption5" tone="tertiary">10:51 AM</Text>}>
                <VoiceNote message={voice(s, c)} ctx={ctx} />
              </Bubble>
            ))}
          </div>
        </Section>
        <Section title="ReplyWindowBar · CopilotDraft · SuggestedStep">
          <div className="flex w-full max-w-modal flex-col gap-100">
            <ReplyWindowBar window={{ open: true, remainingMs: 22 * 3_600_000, closesAt: 0 }} />
            <ReplyWindowBar window={{ open: false, closedAgoMs: 3 * 86_400_000 }} />
            <CopilotDraft draft={{ body: 'عندك حق يا أحمد. في سوديك إيست شقة ٣ أوض بـ ٥٫٩ مليون.', mode: 'free' }} onUse={() => undefined} onDismiss={() => undefined} />
            <SuggestedStep>Call now and offer a Thursday 4:00 PM visit to Mountain View iCity</SuggestedStep>
          </div>
        </Section>
        <Section title="Chart · horizontal bar">
          <Card className="w-full max-w-modal">
            <HBarChart ariaLabel="demo" data={[{ label: 'New', value: 6, display: '6' }, { label: 'Contacted', value: 7, display: '7' }, { label: 'Qualified', value: 5, display: '5' }]} />
          </Card>
        </Section>
        <Section title="Warning text">
          <span className="inline-flex items-center gap-50 rounded-8 bg-surface-warning-subtle px-100 py-75">
            <WarningCircleIcon size={16} aria-hidden className="text-icon-warning" />
            <Text variant="caption2" tone="warning">
              {t('chat.voice.failed')}
            </Text>
          </span>
        </Section>
      </div>
      <Modal open={modal} onClose={() => setModal(false)} titleId="g-modal" title="Modal" footer={<Button variant="primary" onClick={() => setModal(false)}>{t('common.close')}</Button>}>
        <Text>Scale .96 → 1 and fade, 200 ms. Esc closes and focus returns to the trigger.</Text>
      </Modal>
      <Drawer open={drawer} onClose={() => setDrawer(false)} titleId="g-drawer" title="Drawer">
        <Text>Slides from the end edge with a scrim fade, 300 ms.</Text>
      </Drawer>
    </>
  );
}
