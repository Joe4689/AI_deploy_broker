import type { Icon as PhosphorIcon } from '@phosphor-icons/react';
import { ClockIcon, PhoneIcon, PhoneIncomingIcon, PhoneOutgoingIcon, PhoneSlashIcon, PhoneXIcon, ProhibitIcon, SparkleIcon, ThumbsDownIcon, ThumbsUpIcon, CalendarPlusIcon, CheckIcon } from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { api } from '@/core/api';
import { now } from '@/core/logic/clock';
import { addDays, atTime, parse, toIso } from '@/core/logic/dates';
import { detectAvailability } from '@/core/logic/drafts';
import { STAGES, type CallOutcome, type LeadStage } from '@/core/types';
import { backAt, useOverlays } from '../../app/OverlayProvider';
import { Icon } from '../../components/primitives/Icon';
import { Text } from '../../components/primitives/Text';
import { Button } from '../../components/ui/Button';
import { Chip, SegmentedControl } from '../../components/ui/Controls';
import { Input, Select, TextArea } from '../../components/ui/Field';
import { Drawer } from '../../components/ui/Overlay';
import { useToast } from '../../components/ui/Toast';
import { keys, useLead, useLeads } from '../../data/hooks';
import { invalidate } from '../../hooks/useResource';
import { useLocale, useT } from '../../i18n/LocaleProvider';
import { nextVisitDate } from '../../lib/describe';

const OUTCOMES: { value: CallOutcome; icon: PhosphorIcon }[] = [
  { value: 'interested', icon: ThumbsUpIcon },
  { value: 'call_later', icon: ClockIcon },
  { value: 'not_interested', icon: ThumbsDownIcon },
  { value: 'no_answer', icon: PhoneXIcon },
  { value: 'busy', icon: PhoneSlashIcon },
  { value: 'wrong_number', icon: ProhibitIcon },
];

type FollowUp = 'visit' | 'tomorrow' | 'in3' | 'pick' | null;

function LogCallForm({ leadId, startedAt, awayMs, onDone }: { leadId: string | null; startedAt: string | null; awayMs: number | null; onDone: () => void }) {
  const t = useT();
  const { fmt, lang } = useLocale();
  const toast = useToast();
  const { openBookVisit } = useOverlays();
  const leads = useLeads();
  const [pickedLead, setPickedLead] = useState<string>(leadId ?? '');
  const lead = useLead(pickedLead || undefined);
  const estimate = awayMs ? Math.max(1, Math.round(awayMs / 1000)) : 0;
  const [minutes, setMinutes] = useState(String(Math.floor(estimate / 60)));
  const [seconds, setSeconds] = useState(String(estimate % 60));
  const [direction, setDirection] = useState<'outgoing' | 'incoming'>('outgoing');
  const [outcome, setOutcome] = useState<CallOutcome | null>(null);
  const [notes, setNotes] = useState('');
  const [followUp, setFollowUp] = useState<FollowUp>(null);
  const [pickDate, setPickDate] = useState('');
  const [stage, setStage] = useState<LeadStage | 0>(0);
  const [errors, setErrors] = useState<{ duration?: boolean; outcome?: boolean }>({});
  const [saving, setSaving] = useState(false);

  const current = now();
  const detected = useMemo(() => detectAvailability(notes) ?? (lead.data?.availability ? { weekday: lead.data.availability.weekday, afterHour: lead.data.availability.afterHour } : null), [notes, lead.data]);
  const visitDate = detected ? nextVisitDate(detected.weekday, detected.afterHour, current) : null;

  const effectiveStage: LeadStage | 0 = stage || (followUp === 'visit' && lead.data && lead.data.stage < 4 ? 4 : 0);

  const first = lead.data?.name[lang].split(' ')[0] ?? '';
  const totalSec = (Number(minutes) || 0) * 60 + (Number(seconds) || 0);
  const followUpAt = (): { at: string; kind: 'visit' | 'call' } | null => {
    if (followUp === 'visit' && visitDate) return { at: toIso(visitDate), kind: 'visit' };
    if (followUp === 'tomorrow') return { at: toIso(atTime(addDays(current, 1), 11)), kind: 'call' };
    if (followUp === 'in3') return { at: toIso(atTime(addDays(current, 3), 11)), kind: 'call' };
    if (followUp === 'pick' && pickDate) return { at: `${pickDate}T11:00:00`, kind: 'call' };
    return null;
  };

  const save = async () => {
    const noTalk = outcome === 'no_answer' || outcome === 'busy' || outcome === 'wrong_number';
    const nextErrors = { outcome: !outcome, duration: !noTalk && totalSec <= 0 };
    setErrors(nextErrors);
    if (nextErrors.outcome || nextErrors.duration || !lead.data || !outcome) return;
    setSaving(true);
    try {
      await api.calls.log({
        leadId: lead.data.id,
        startedAt: startedAt ?? toIso(current),
        durationSec: totalSec,
        direction,
        outcome,
        notes,
        nextFollowUp: followUpAt(),
        stageTo: effectiveStage ? effectiveStage : null,
      });
      invalidate(keys.leads, keys.lead(lead.data.id), keys.queue, keys.today, keys.calls(lead.data.id), 'agenda', 'visits');
      toast({ message: t('callLog.saved') });
      onDone();
      if (followUp === 'visit' && detected) openBookVisit({ leadId: lead.data.id, weekday: detected.weekday, hour: detected.afterHour });
    } finally {
      setSaving(false);
    }
  };

  const titleId = 'log-call-title';
  return (
    <Drawer
      open
      onClose={onDone}
      titleId={titleId}
      title={first ? t('callLog.title', { name: first }) : t('callLog.pickLead')}
      subtitle={
        <Text variant="caption5" tone="tertiary" className="inline-flex items-center gap-50">
          <Icon icon={PhoneIcon} size={14} tone="subtle" />
          {startedAt && awayMs !== null ? t('callLog.meta', { start: fmt.time(parse(startedAt)), back: fmt.time(backAt(startedAt, awayMs)) }) : t('callLog.metaManual')}
        </Text>
      }
      footer={
        <>
          <Text variant="caption5" tone="tertiary" className="flex-1">
            {t('callLog.footer')}
          </Text>
          <Button onClick={onDone}>{t('common.cancel')}</Button>
          <Button variant="primary" icon={CheckIcon} loading={saving} onClick={() => void save()}>
            {t('callLog.save')}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-300"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {!leadId ? (
          <Select label={t('callLog.pickLead')} value={pickedLead} onChange={(e) => setPickedLead(e.target.value)}>
            <option value="">—</option>
            {(leads.data ?? []).map((l) => (
              <option key={l.id} value={l.id}>
                {l.name[lang]}
              </option>
            ))}
          </Select>
        ) : null}
        <div className="grid grid-cols-1 gap-200 sm:grid-cols-2">
          <fieldset className="flex flex-col gap-50">
            <legend className="mb-50 text-title4 text-text-primary">{t('callLog.duration')}</legend>
            <div className="flex gap-75">
              <Input aria-label={t('callLog.minutes')} inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ''))} placeholder={t('callLog.minutes')} error={errors.duration ? ' ' : undefined} />
              <Input aria-label={t('callLog.seconds')} inputMode="numeric" value={seconds} onChange={(e) => setSeconds(e.target.value.replace(/\D/g, '').slice(0, 2))} placeholder={t('callLog.seconds')} error={errors.duration ? ' ' : undefined} />
            </div>
            <Text variant="caption5" tone={errors.duration ? 'error' : 'tertiary'}>
              {errors.duration ? t('callLog.durationError') : totalSec > 0 ? `${fmt.minSec(totalSec)} · ${t('callLog.durationHelp')}` : t('callLog.durationHelp')}
            </Text>
          </fieldset>
          <div className="flex flex-col gap-50">
            <Text variant="title4" as="span" id="direction-label">
              {t('callLog.direction')}
            </Text>
            <SegmentedControl
              label={t('callLog.direction')}
              value={direction}
              onChange={setDirection}
              options={[
                { value: 'outgoing', label: <><Icon icon={PhoneOutgoingIcon} size={16} tone="inherit" />{t('callLog.outgoing')}</> },
                { value: 'incoming', label: <><Icon icon={PhoneIncomingIcon} size={16} tone="inherit" />{t('callLog.incoming')}</> },
              ]}
            />
          </div>
        </div>
        <fieldset className="flex flex-col gap-75">
          <legend className="mb-50 text-title4 text-text-primary">{t('callLog.what')}</legend>
          <div className="flex flex-wrap gap-75">
            {OUTCOMES.map((o) => (
              <Chip key={o.value} variant="option" selected={outcome === o.value} onClick={() => setOutcome(o.value)} icon={<Icon icon={o.icon} size={16} tone="inherit" />}>
                {t(`callLog.outcome.${o.value}`)}
              </Chip>
            ))}
          </div>
          {errors.outcome ? (
            <Text variant="caption5" tone="error" role="alert">
              {t('callLog.outcomeError')}
            </Text>
          ) : null}
        </fieldset>
        <div className="flex flex-col gap-100">
          <TextArea label={t('callLog.notes')} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('callLog.notesPlaceholder')} dir="auto" />
          {detected && visitDate ? (
            <div className="anim-chip flex items-center gap-100 rounded-12 border border-ai-border bg-ai-surface px-200 py-100">
              <Icon icon={SparkleIcon} size={16} tone="ai" weight="fill" />
              <Text variant="body6" className="flex-1">
                {t('callLog.picked', { day: fmt.weekday(visitDate, 'long'), time: fmt.time(visitDate) })}
              </Text>
              <Button variant="tertiary" size="sm" icon={CalendarPlusIcon} onClick={() => setFollowUp('visit')}>
                {t('callLog.bookIt')}
              </Button>
            </div>
          ) : null}
        </div>
        <fieldset className="flex flex-col gap-75">
          <legend className="mb-50 text-title4 text-text-primary">{t('callLog.next')}</legend>
          <div className="flex flex-wrap gap-75">
            {visitDate ? (
              <Chip variant="option" selected={followUp === 'visit'} onClick={() => setFollowUp('visit')} icon={<Icon icon={SparkleIcon} size={14} tone="ai" weight="fill" />}>
                {t('callLog.nextVisit', { when: `${fmt.weekdayDayMonth(visitDate)}${lang === 'ar' ? '، ' : ', '}${fmt.time(visitDate)}` })}
              </Chip>
            ) : null}
            <Chip variant="option" selected={followUp === 'tomorrow'} onClick={() => setFollowUp('tomorrow')}>
              {t('callLog.tomorrowAt', { time: fmt.time(atTime(current, 11)) })}
            </Chip>
            <Chip variant="option" selected={followUp === 'in3'} onClick={() => setFollowUp('in3')}>
              {t('callLog.inDays', { days: fmt.count(3, 'day') })}
            </Chip>
            <Chip variant="option" selected={followUp === 'pick'} onClick={() => setFollowUp('pick')}>
              {t('callLog.pickDate')}
            </Chip>
          </div>
          {followUp === 'pick' ? <Input type="date" aria-label={t('callLog.pickDate')} value={pickDate} min={toIso(current).slice(0, 10)} onChange={(e) => setPickDate(e.target.value)} fieldClassName="max-w-card" /> : null}
        </fieldset>
        <Select label={t('callLog.moveStage')} value={effectiveStage} onChange={(e) => setStage(Number(e.target.value) as LeadStage | 0)}>
          <option value={0}>{t('callLog.keepStage')}</option>
          {STAGES.map((key, i) => (
            <option key={key} value={i + 1}>
              {t(`stage.${key}`)}
            </option>
          ))}
        </Select>
      </form>
    </Drawer>
  );
}

/** Opens automatically when the broker comes back from a call. Also opens from "Log a call". */
export function LogCallDrawer() {
  const { logCall, closeLogCall } = useOverlays();
  if (!logCall) return null;
  return <LogCallForm key={`${logCall.leadId}-${logCall.startedAt}`} leadId={logCall.leadId} startedAt={logCall.startedAt} awayMs={logCall.awayMs} onDone={closeLogCall} />;
}
