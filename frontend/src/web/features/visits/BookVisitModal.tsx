import { BuildingsIcon, CalendarCheckIcon, MapPinIcon, PencilSimpleIcon, UserIcon, WhatsappLogoIcon, BedIcon, TagIcon } from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { api } from '@/core/api';
import { now } from '@/core/logic/clock';
import { addDays, atTime, parse, startOfDay, startOfWeek, toIso } from '@/core/logic/dates';
import { fillTemplate, visitConfirmation, visitTemplateVars } from '@/core/logic/drafts';
import { replyWindow } from '@/core/logic/replyWindow';
import type { MeetingPoint } from '@/core/types';
import { usePreferences } from '../../app/PreferencesProvider';
import { useOverlays, type BookVisitState } from '../../app/OverlayProvider';
import { MessageText } from '../../components/chat/Bubbles';
import { Bidi, Ltr } from '../../components/primitives/Bidi';
import { Icon } from '../../components/primitives/Icon';
import { Text } from '../../components/primitives/Text';
import { Button } from '../../components/ui/Button';
import { Chip, Toggle } from '../../components/ui/Controls';
import { Avatar } from '../../components/ui/Display';
import { Select, TextArea } from '../../components/ui/Field';
import { DayStrip } from '../../components/ui/Navigation';
import { Modal } from '../../components/ui/Overlay';
import { useToast } from '../../components/ui/Toast';
import { Fact } from '../../components/lead/Lead';
import { keys, useLead, useMatches, useProjects, useTemplates, useUnits } from '../../data/hooks';
import { invalidate } from '../../hooks/useResource';
import { pron, useLocale, useT } from '../../i18n/LocaleProvider';

const TIMES: [number, number][] = [
  [11, 0],
  [13, 0],
  [16, 0],
  [17, 30],
];

function BookVisitForm({ state, onClose }: { state: BookVisitState; onClose: () => void }) {
  const t = useT();
  const { fmt, lang } = useLocale();
  const toast = useToast();
  const { settings } = usePreferences();
  const lead = useLead(state.leadId);
  const matches = useMatches(state.leadId);
  const units = useUnits();
  const projects = useProjects();
  const templates = useTemplates();
  const current = now();
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(startOfDay(current), i + 1)), [current]);

  const availability = lead.data?.availability;
  const preferredWeekday = state.weekday ?? availability?.weekday ?? 4;
  const [day, setDay] = useState<Date>(() => days.find((d) => d.getDay() === preferredWeekday) ?? days[0] ?? current);
  const preferredHour = state.hour ?? availability?.afterHour ?? 16;
  const [time, setTime] = useState<[number, number] | null>(() => TIMES.find(([h]) => h === preferredHour) ?? null);
  const [meeting, setMeeting] = useState<MeetingPoint>('sales_office');
  const firstMatch = matches.data?.matches[0]?.unit.id;
  const [unitId, setUnitId] = useState<string | undefined>(state.unitId);
  const selectedUnitId = unitId ?? firstMatch ?? units.data?.find((u) => u.projectId === lead.data?.projectId)?.id;
  const unit = units.data?.find((u) => u.id === selectedUnitId);
  const project = unit ? projects[unit.projectId] : lead.data ? projects[lead.data.projectId] : undefined;
  const [sendConfirmation, setSendConfirmation] = useState(true);
  const [addAgenda, setAddAgenda] = useState(true);
  const [editing, setEditing] = useState(false);
  const [customBody, setCustomBody] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [timeError, setTimeError] = useState(false);

  if (!lead.data) return null;
  const l = lead.data;
  const window = replyWindow(l.lastInboundAt, current);
  const startsAt = time ? atTime(day, time[0], time[1]) : null;
  const template = templates.data?.find((x) => x.id === 'tpl-visit');
  const generated =
    startsAt && project
      ? window.open
        ? visitConfirmation(l, project, startsAt, meeting)
        : template
          ? fillTemplate(template, l, project, settings.addressAs, visitTemplateVars(startsAt))
          : ''
      : '';
  const body = customBody ?? generated;
  const unitOptions = [...(matches.data?.matches.map((m) => m.unit) ?? []), ...(units.data ?? []).filter((u) => u.projectId === l.projectId)].filter((u, i, arr) => arr.findIndex((x) => x.id === u.id) === i);

  const confirm = async () => {
    if (!startsAt || !unit) {
      setTimeError(true);
      return;
    }
    setSaving(true);
    try {
      await api.visits.book({ leadId: l.id, unitId: unit.id, startsAt: toIso(startsAt), meetingPoint: meeting, sendConfirmation, confirmationBody: body, addToAgenda: addAgenda });
      invalidate(keys.leads, keys.lead(l.id), keys.queue, keys.today, keys.messages(l.id), keys.inbox, 'agenda', 'visits');
      toast({ message: t('visit.booked', { when: `${fmt.weekdayDayMonth(startsAt)} · ${fmt.time(startsAt)}` }) });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      titleId="book-visit-title"
      title={t('visit.title')}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" icon={CalendarCheckIcon} loading={saving} onClick={() => void confirm()}>
            {sendConfirmation ? t('visit.confirm') : t('visit.confirmOnly')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-300">
        <div className="grid grid-cols-1 gap-100 sm:grid-cols-2">
          <div className="flex items-center gap-100 rounded-12 bg-surface-primary p-100">
            <Avatar name={l.name[lang]} size="sm" />
            <div className="flex min-w-0 flex-col">
              <Text variant="title4" truncate>
                {l.name[lang]}
              </Text>
              <Text variant="caption5" tone="tertiary">
                <Ltr>{fmt.phone(l.phone)}</Ltr>
              </Text>
            </div>
          </div>
          <div className="flex items-center gap-100 rounded-12 bg-surface-primary p-100">
            <Icon icon={BuildingsIcon} size={20} tone="default" />
            <div className="flex min-w-0 flex-1 flex-col gap-25">
              <Text variant="title4" truncate>
                {project?.name[lang] ?? '—'}
              </Text>
              {unit ? (
                <span className="flex items-center gap-75">
                  <Fact icon={BedIcon} label={t('fact.bedrooms')} size="sm">
                    {fmt.number(unit.bedrooms)}
                  </Fact>
                  <Fact icon={TagIcon} label={t('fact.price')} size="sm">
                    <Bidi>{fmt.price(unit.price)}</Bidi>
                  </Fact>
                </span>
              ) : null}
            </div>
            <Button variant="tertiary" size="sm" aria-expanded={changing} onClick={() => setChanging((c) => !c)}>
              {t('visit.change')}
            </Button>
          </div>
        </div>
        {changing ? (
          <Select
            label={t('visit.pickUnit')}
            value={selectedUnitId}
            onChange={(e) => {
              setUnitId(e.target.value);
              setCustomBody(null);
              setChanging(false);
            }}
          >
            {unitOptions.map((u) => (
              <option key={u.id} value={u.id}>
                {projects[u.projectId]?.name[lang]} · {fmt.number(u.bedrooms)} · {fmt.price(u.price)}
              </option>
            ))}
          </Select>
        ) : null}
        <div className="flex flex-col gap-75">
          <Text variant="title4" as="h3">
            {t('visit.date')}
          </Text>
          <DayStrip
            label={t('visit.date')}
            days={days.map((d) => ({ date: d, muted: d.getDay() === 5 || d.getDay() === 6 }))}
            selected={day}
            onSelect={(d) => {
              setDay(d);
              setCustomBody(null);
            }}
          />
        </div>
        <div className="flex flex-col gap-75">
          <Text variant="title4" as="h3" id="visit-time">
            {t('visit.time')}
          </Text>
          <div role="radiogroup" aria-labelledby="visit-time" className="flex flex-wrap gap-75">
            {TIMES.map(([h, m]) => (
              <Chip
                key={`${h}:${m}`}
                variant="option"
                selected={time?.[0] === h && time[1] === m}
                onClick={() => {
                  setTime([h, m]);
                  setTimeError(false);
                  setCustomBody(null);
                }}
              >
                {fmt.time(atTime(day, h, m))}
              </Chip>
            ))}
          </div>
          {timeError ? (
            <Text variant="caption5" tone="error" role="alert">
              {t('visit.pickTime')}
            </Text>
          ) : availability ? (
            <Text variant="caption5" tone="tertiary">
              {t(`visit.free.${pron(l.gender)}`, {
                day: fmt.weekday(addDays(startOfWeek(current), availability.weekday), 'long'),
                time: fmt.time(atTime(day, availability.afterHour)),
                date: fmt.dayMonth(parse(availability.fromCallAt)),
              })}
            </Text>
          ) : null}
        </div>
        <div className="flex flex-col gap-75">
          <Text variant="title4" as="h3" id="visit-meeting">
            {t('visit.meeting')}
          </Text>
          <div role="radiogroup" aria-labelledby="visit-meeting" className="flex flex-wrap gap-75">
            <Chip variant="option" selected={meeting === 'sales_office'} onClick={() => { setMeeting('sales_office'); setCustomBody(null); }} icon={<Icon icon={MapPinIcon} size={16} tone="inherit" />}>
              {t('visit.salesOffice')}
            </Chip>
            <Chip variant="option" selected={meeting === 'pick_up'} onClick={() => { setMeeting('pick_up'); setCustomBody(null); }} icon={<Icon icon={UserIcon} size={16} tone="inherit" />}>
              {t(`visit.pickUp.${pron(l.gender)}`)}
            </Chip>
          </div>
        </div>
        {sendConfirmation ? (
          <div className="flex flex-col gap-75 rounded-12 bg-chat-bubble-out px-200 py-100">
            <div className="flex items-center gap-75">
              <Icon icon={WhatsappLogoIcon} size={16} tone="secondary" />
              <Text variant="caption5" tone="secondary" className="flex-1">
                {window.open ? t('visit.confirmOpen', { name: l.name[lang].split(' ')[0] }) : t('visit.confirmClosed', { name: l.name[lang].split(' ')[0], template: template?.name[lang] ?? '' })}
              </Text>
              {window.open ? (
                <Button variant="tertiary" size="sm" icon={PencilSimpleIcon} aria-pressed={editing} onClick={() => setEditing((e) => !e)}>
                  {t('common.edit')}
                </Button>
              ) : null}
            </div>
            {editing && window.open ? (
              <TextArea aria-label={t('common.edit')} rows={4} dir="auto" value={body} onChange={(e) => setCustomBody(e.target.value)} />
            ) : body ? (
              <MessageText>{body}</MessageText>
            ) : (
              <Text variant="caption5" tone="tertiary">
                {t('visit.pickTime')}
              </Text>
            )}
          </div>
        ) : null}
        <div className="flex flex-col gap-200">
          <Toggle checked={sendConfirmation} onChange={setSendConfirmation} label={t('visit.sendConfirmation')} />
          <Toggle checked={addAgenda} onChange={setAddAgenda} label={t('visit.addAgenda')} />
        </div>
      </div>
    </Modal>
  );
}

export function BookVisitModal() {
  const { bookVisit, closeBookVisit } = useOverlays();
  if (!bookVisit) return null;
  return <BookVisitForm key={`${bookVisit.leadId}-${bookVisit.unitId ?? ''}-${bookVisit.weekday ?? ''}`} state={bookVisit} onClose={closeBookVisit} />;
}
