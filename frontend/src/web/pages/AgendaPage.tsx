import type { Icon as PhosphorIcon } from '@phosphor-icons/react';
import { ArrowRightIcon, CaretLeftIcon, CaretRightIcon, CheckSquareIcon, ListChecksIcon, MapPinIcon, PhoneIcon, PlusIcon, SparkleIcon, WarningCircleIcon, WhatsappLogoIcon, CalendarBlankIcon } from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { api } from '@/core/api';
import { now as clockNow } from '@/core/logic/clock';
import { addDays, atTime, isSameDay, isWeekend, parse, startOfDay, startOfWeek, toIso } from '@/core/logic/dates';
import type { AgendaItem, AgendaSuggestion, Lead } from '@/core/types';
import { useOverlays } from '../app/OverlayProvider';
import { Icon, type IconTone } from '../components/primitives/Icon';
import { Text } from '../components/primitives/Text';
import { Button } from '../components/ui/Button';
import { Checkbox } from '../components/ui/Controls';
import { Card, EmptyState, ErrorState, PageHeader, Skeleton } from '../components/ui/Display';
import { Input, Select } from '../components/ui/Field';
import { DayStrip } from '../components/ui/Navigation';
import { Modal } from '../components/ui/Overlay';
import { useToast } from '../components/ui/Toast';
import { keys, useAgendaDay, useAgendaRange, useLeads, useOverdue, useSuggestions, useUnits, useVisitsRange } from '../data/hooks';
import { useReducedMotion } from '../hooks/misc';
import { invalidate } from '../hooks/useResource';
import { pron, useT } from '../i18n/LocaleProvider';
import { cn } from '../lib/cn';
import { agendaTitle, nextVisitDate, projectName, type DescribeCtx } from '../lib/describe';
import { useDescribe } from '../lib/useDescribe';

const channelIcon: Record<AgendaItem['channel'], { icon: PhosphorIcon; tone: IconTone; bg: string }> = {
  phone: { icon: PhoneIcon, tone: 'info', bg: 'bg-surface-info-subtle' },
  whatsapp: { icon: WhatsappLogoIcon, tone: 'secondary', bg: 'bg-surface-secondary-subtle' },
  visit: { icon: MapPinIcon, tone: 'success', bg: 'bg-surface-success-subtle' },
  task: { icon: ListChecksIcon, tone: 'secondary', bg: 'bg-surface-secondary-subtle' },
};

function ItemAction({ item, lead }: { item: AgendaItem; lead: Lead | undefined }) {
  const t = useT();
  const navigate = useNavigate();
  const { startCall } = useOverlays();
  if (!lead) return null;
  if (item.kind === 'send_units') return <Button size="sm" icon={ArrowRightIcon} iconDirectional onClick={() => navigate(`/leads/${lead.id}/matches`)}>{t('agenda.openMatches')}</Button>;
  if (item.kind === 'visit') return <Button size="sm" icon={ArrowRightIcon} iconDirectional onClick={() => navigate(`/leads/${lead.id}`)}>{t('common.details')}</Button>;
  if (item.channel === 'whatsapp') return <Button size="sm" icon={WhatsappLogoIcon} onClick={() => navigate(`/chats/${lead.id}`)}>{t('common.message')}</Button>;
  return (
    <Button size="sm" variant={item.kind === 'call' && isSameDay(parse(item.dueAt), clockNow()) ? 'primary' : 'secondary'} icon={PhoneIcon} onClick={() => startCall(lead.id, lead.phone)}>
      {t('common.call')}
    </Button>
  );
}

function AgendaRow({ item, lead, ctx, overdue, onToggle }: { item: AgendaItem; lead: Lead | undefined; ctx: DescribeCtx; overdue?: boolean; onToggle: (item: AgendaItem, done: boolean) => void }) {
  const t = useT();
  const reduced = useReducedMotion();
  const [leaving, setLeaving] = useState(false);
  const title = agendaTitle(ctx, item, lead?.name[ctx.lang]);
  const due = parse(item.dueAt);
  const dueLabel = overdue
    ? isSameDay(due, addDays(ctx.now, -1))
      ? t('agenda.dueYesterday')
      : t('agenda.dueDay', { day: ctx.fmt.weekday(due) })
    : ctx.fmt.time(due);
  const ch = channelIcon[item.channel];
  return (
    <li
      onTransitionEnd={(e) => {
        if (leaving && e.target === e.currentTarget) onToggle(item, !item.done);
      }}
      className={cn('flex items-center gap-100 border-t border-border-primary py-100 transition-[opacity,transform] duration-250 ease-brand', leaving && (reduced ? 'opacity-0' : 'translate-y-50 opacity-0'))}
    >
      <Checkbox checked={item.done || leaving} onChange={() => setLeaving(true)} label={t(item.done ? 'agenda.markUndone' : 'agenda.markDone', { title })} hideLabel />
      <Text variant="caption4" tone={overdue ? 'warning' : 'secondary'} className="w-label-col shrink-0">
        {dueLabel}
      </Text>
      <span className={cn('inline-flex size-avatar-sm shrink-0 items-center justify-center rounded-8', ch.bg)}>
        <Icon icon={ch.icon} size={16} tone={ch.tone} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <Text variant="title4" className={cn(item.done && 'line-through')} tone={item.done ? 'tertiary' : 'primary'}>
          {title}
        </Text>
        <Text variant="caption5" tone="tertiary" truncate>
          {item.context[ctx.lang]}
        </Text>
      </span>
      {item.done ? null : <ItemAction item={item} lead={lead} />}
    </li>
  );
}

function Group({ title, count, icon, children, tone }: { title: string; count: string; icon?: PhosphorIcon; children: React.ReactNode; tone?: 'warning' }) {
  return (
    <Card className="flex flex-col gap-100 pb-100">
      <span className="flex items-center gap-75">
        {icon ? <Icon icon={icon} size={18} tone={tone ?? 'secondary'} /> : null}
        <Text as="h2" variant="title3" tone={tone ?? 'primary'}>
          {title}
        </Text>
        <Text variant="caption4" tone="tertiary">
          {count}
        </Text>
      </span>
      <ul>{children}</ul>
    </Card>
  );
}

function SuggestionCard({ s, lead, ctx }: { s: AgendaSuggestion; lead: Lead | undefined; ctx: DescribeCtx }) {
  const t = useT();
  const { openBookVisit } = useOverlays();
  const toast = useToast();
  if (!lead) return null;
  const name = lead.name[ctx.lang].split(' ')[0] ?? '';
  const dismiss = () => void api.agenda.dismissSuggestion(s.id).then(() => invalidate(keys.suggestions));
  const text =
    s.kind === 'call_before'
      ? t('agenda.suggestion.call_before', { name: lead.name[ctx.lang], wait: ctx.fmt.duration(ctx.now.getTime() - parse(lead.waiting.since).getTime()), time: ctx.fmt.time(atTime(ctx.now, Number(s.params.hour))) })
      : t(`agenda.suggestion.book_free_slot.${pron(lead.gender)}`, { name, day: ctx.fmt.weekday(nextVisitDate(Number(s.params.weekday), Number(s.params.hour), ctx.now), 'long'), time: ctx.fmt.number(Number(s.params.hour) > 12 ? Number(s.params.hour) - 12 : Number(s.params.hour)) });
  return (
    <div className="flex flex-col gap-100 rounded-12 bg-surface-secondary p-200">
      <Text as="p" variant="body6">
        {text}
      </Text>
      <span className="flex items-center gap-75">
        {s.kind === 'call_before' ? (
          <Button
            size="sm"
            onClick={() => {
              const item = `a-${lead.id.replace('lead-', '')}`;
              void api.agenda
                .reschedule(item, toIso(clockNow()))
                .catch(() => undefined)
                .then(() => api.agenda.dismissSuggestion(s.id))
                .then(() => {
                  invalidate('agenda');
                  toast({ message: t('common.savedTraining') });
                });
            }}
          >
            {t('agenda.moveToNow')}
          </Button>
        ) : (
          <Button size="sm" onClick={() => openBookVisit({ leadId: lead.id, weekday: Number(s.params.weekday), hour: Number(s.params.hour) })}>
            {t('common.bookVisit')}
          </Button>
        )}
        <Button size="sm" variant="tertiary" onClick={dismiss}>
          {t('common.dismiss')}
        </Button>
      </span>
    </div>
  );
}

function AddTaskModal({ onClose, day }: { onClose: () => void; day: Date }) {
  const t = useT();
  const ctx = useDescribe();
  const toast = useToast();
  const leads = useLeads();
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('12:00');
  const [leadId, setLeadId] = useState('');
  const [error, setError] = useState(false);
  const save = () => {
    if (!title.trim()) {
      setError(true);
      return;
    }
    const [h, m] = time.split(':').map(Number);
    void api.agenda.create({ title: title.trim(), dueAt: toIso(atTime(day, h ?? 12, m ?? 0)), leadId: leadId || null }).then(() => {
      invalidate('agenda');
      toast({ message: t('agenda.add.added') });
      onClose();
    });
  };
  return (
    <Modal
      open
      onClose={onClose}
      titleId="add-task-title"
      title={t('agenda.add.title')}
      subtitle={ctx.fmt.longDate(day)}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" icon={PlusIcon} onClick={save}>
            {t('agenda.add.save')}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-200"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Input label={t('agenda.add.what')} value={title} onChange={(e) => setTitle(e.target.value)} error={error ? t('agenda.add.whatError') : undefined} dir="auto" />
        <Input label={t('agenda.add.when')} type="time" value={time} onChange={(e) => setTime(e.target.value)} fieldClassName="max-w-card" />
        <Select label={`${t('agenda.add.lead')} (${t('common.optional')})`} value={leadId} onChange={(e) => setLeadId(e.target.value)}>
          <option value="">{t('agenda.add.noLead')}</option>
          {(leads.data ?? []).map((l) => (
            <option key={l.id} value={l.id}>
              {l.name[ctx.lang]}
            </option>
          ))}
        </Select>
        <button type="submit" className="sr-only">
          {t('agenda.add.save')}
        </button>
      </form>
    </Modal>
  );
}

export function AgendaPage() {
  const t = useT();
  const ctx = useDescribe();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const today = startOfDay(ctx.now);
  const selected = params.get('date') ? startOfDay(new Date(`${params.get('date')}T00:00:00`)) : today;
  const isToday = isSameDay(selected, today);
  const weekStart = startOfWeek(selected);
  const week = useAgendaRange(weekStart, 7);
  const day = useAgendaDay(selected);
  const tomorrow = useAgendaDay(addDays(selected, 1));
  const overdue = useOverdue(today);
  const suggestions = useSuggestions();
  const visits = useVisitsRange(startOfWeek(today), 7);
  const leads = useLeads();
  const units = useUnits();
  const leadOf = (id: string | null) => leads.data?.find((l) => l.id === id);

  const go = (d: Date) => {
    const next = new URLSearchParams(params);
    if (isSameDay(d, today)) next.delete('date');
    else next.set('date', toIso(d).slice(0, 10));
    setParams(next, { replace: true });
  };

  const toggle = (item: AgendaItem, done: boolean) => {
    void api.agenda.toggle(item.id, done).then(() => {
      invalidate('agenda');
      if (done)
        toast({
          message: t('agenda.doneToast'),
          action: { label: t('common.undo'), onClick: () => void api.agenda.toggle(item.id, false).then(() => invalidate('agenda')) },
        });
    });
  };

  const days = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = addDays(weekStart, i);
        const count = (week.data ?? []).filter((x) => isSameDay(parse(x.dueAt), d)).length;
        return { date: d, muted: isWeekend(d), sub: isWeekend(d) && count === 0 ? t('common.weekend') : t('agenda.items', { count, n: ctx.fmt.number(count) }) };
      }),
    [weekStart, week.data, t, ctx.fmt],
  );

  const open = (day.data ?? []).filter((i) => !i.done);
  const done = (day.data ?? []).filter((i) => i.done);
  const tomorrowItems = (tomorrow.data ?? []).filter((i) => !i.done);
  const bookedVisits = (visits.data ?? []).filter((v) => v.status !== 'done');

  return (
    <>
      <PageHeader
        title={t('agenda.title')}
        subtitle={t('agenda.subtitle', { date: ctx.fmt.longDate(selected) })}
        actions={
          <>
            <Button size="sm" icon={CaretLeftIcon} iconDirectional onClick={() => go(addDays(selected, -1))}>
              {t('agenda.prevDay')}
            </Button>
            <Button size="sm" onClick={() => go(today)} disabled={isToday}>
              {t('common.today')}
            </Button>
            <Button size="sm" trailingIcon={CaretRightIcon} onClick={() => go(addDays(selected, 1))}>
              {t('agenda.nextDay')}
            </Button>
            <Button icon={PlusIcon} onClick={() => setAdding(true)}>
              {t('agenda.addTask')}
            </Button>
          </>
        }
      />
      <DayStrip label={t('agenda.title')} days={days} selected={selected} onSelect={go} size="lg" dark />
      <div className="grid grid-cols-1 gap-300 xl:grid-cols-[minmax(0,1fr)_var(--spacing-panel)]">
        <div className="flex min-w-0 flex-col gap-300">
          {day.error ? (
            <ErrorState onRetry={day.reload} />
          ) : day.loading ? (
            <Skeleton className="h-chart rounded-16" />
          ) : (
            <>
              {isToday && overdue.data?.length ? (
                <Group title={t('agenda.overdue')} count={ctx.fmt.number(overdue.data.length)} icon={WarningCircleIcon} tone="warning">
                  {overdue.data.map((item) => (
                    <AgendaRow key={item.id} item={item} lead={leadOf(item.leadId)} ctx={ctx} overdue onToggle={toggle} />
                  ))}
                </Group>
              ) : null}
              {open.length === 0 && done.length === 0 ? (
                <EmptyState icon={CalendarBlankIcon} tone="subtle" title={t('agenda.empty')} body={t('agenda.emptyBody')} actions={<Button icon={PlusIcon} onClick={() => setAdding(true)}>{t('agenda.addTask')}</Button>} />
              ) : (
                <Group title={isToday ? t('common.today') : ctx.fmt.longDate(selected)} count={ctx.fmt.number(open.length)}>
                  {open.map((item) => (
                    <AgendaRow key={item.id} item={item} lead={leadOf(item.leadId)} ctx={ctx} onToggle={toggle} />
                  ))}
                </Group>
              )}
              {isToday && tomorrowItems.length ? (
                <Group title={t('agenda.tomorrow', { date: ctx.fmt.weekdayDayMonth(addDays(selected, 1)) })} count={ctx.fmt.number(tomorrowItems.length)}>
                  {tomorrowItems.map((item) => (
                    <AgendaRow key={item.id} item={item} lead={leadOf(item.leadId)} ctx={ctx} onToggle={toggle} />
                  ))}
                </Group>
              ) : null}
              {done.length ? (
                <Group title={t('agenda.doneGroup')} count={ctx.fmt.number(done.length)} icon={CheckSquareIcon}>
                  {done.map((item) => (
                    <AgendaRow key={item.id} item={item} lead={leadOf(item.leadId)} ctx={ctx} onToggle={toggle} />
                  ))}
                </Group>
              ) : null}
            </>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-300">
          {suggestions.data?.length ? (
            <section aria-labelledby="suggests-title" className="flex flex-col gap-100 rounded-16 border border-ai-border bg-ai-surface p-300">
              <span className="flex items-center gap-75">
                <Icon icon={SparkleIcon} size={18} tone="ai" weight="fill" />
                <Text as="h2" id="suggests-title" variant="title3" tone="ai">
                  {t('agenda.suggests')}
                </Text>
              </span>
              {suggestions.data.map((s) => (
                <SuggestionCard key={s.id} s={s} lead={leadOf(s.leadId)} ctx={ctx} />
              ))}
            </section>
          ) : null}
          <Card aria-labelledby="visits-week" className="flex flex-col gap-200">
            <Text as="h2" id="visits-week" variant="title3">
              {t('agenda.visitsWeek')}
            </Text>
            {visits.error ? (
              <ErrorState bare onRetry={visits.reload} />
            ) : bookedVisits.length === 0 ? (
              <Text variant="body6" tone="secondary">
                {t('agenda.noVisits')}
              </Text>
            ) : (
              <ul className="flex flex-col gap-200">
                {bookedVisits.map((v) => {
                  const lead = leadOf(v.leadId);
                  const at = parse(v.startsAt);
                  const unit = units.data?.find((u) => u.id === v.unitId);
                  const unitProject = projectName(ctx, unit?.projectId ?? lead?.projectId);
                  return (
                    <li key={v.id} className="flex items-center gap-100">
                      <span className={cn('inline-flex shrink-0 flex-col items-center rounded-8 px-100 py-50', v.status === 'booked' ? 'bg-surface-success-subtle' : 'bg-ai-surface-strong')}>
                        <Text variant="caption3" tone={v.status === 'booked' ? 'success' : 'ai'}>
                          {ctx.fmt.weekday(at)} {ctx.fmt.number(at.getDate())}
                        </Text>
                      </span>
                      <span className="flex min-w-0 flex-col">
                        <Text variant="title4">
                          {lead?.name[ctx.lang]} · {unitProject}
                        </Text>
                        <Text variant="caption5" tone={v.status === 'booked' ? 'tertiary' : 'ai'}>
                          {v.status === 'booked' ? t('agenda.visitLine', { time: ctx.fmt.time(at) }) : t('agenda.notBooked', { time: ctx.fmt.time(at) })}
                        </Text>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>
      {adding ? <AddTaskModal day={selected} onClose={() => setAdding(false)} /> : null}
    </>
  );
}
