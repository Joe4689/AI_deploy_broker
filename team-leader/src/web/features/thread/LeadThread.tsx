import { NotePencilIcon, PhoneIcon, PhoneIncomingIcon, PhoneOutgoingIcon, BuildingsIcon, UserPlusIcon, CalendarCheckIcon, ChatTextIcon, SparkleIcon } from '@phosphor-icons/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api, isMockApi, toAreaKey, type AiSuggestionItem } from '@/core/api';
import { isSameDay, ms, parse } from '@/core/logic/dates';
import { replyWindow } from '@/core/logic/replyWindow';
import type { Lead, Message } from '@/core/types';
import { useOverlays } from '../../app/OverlayProvider';
import { AIUpdateLine, Bubble, IntentChips, MessageText, PropertyMessage, TimeMeta, VoiceNote } from '../../components/chat/Bubbles';
import { Composer } from '../../components/chat/Composer';
import { Icon } from '../../components/primitives/Icon';
import { Text } from '../../components/primitives/Text';
import { Button } from '../../components/ui/Button';
import { ErrorState, Skeleton, Tag } from '../../components/ui/Display';
import { TextArea } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Overlay';
import { TabPanel, Tabs } from '../../components/ui/Tabs';
import { useToast } from '../../components/ui/Toast';
import { keys, useCalls, useDraftReply, useLeadAiSuggestions, useMatches, useMessages, useProjects, useTemplates, useUnits } from '../../data/hooks';
import { useNow } from '../../hooks/misc';
import { invalidate } from '../../hooks/useResource';
import { useLocale, useT } from '../../i18n/LocaleProvider';
import { useDescribe } from '../../lib/useDescribe';

type Tab = 'conversation' | 'activity' | 'calls' | 'notes';

function DatePill({ date }: { date: Date }) {
  const t = useT();
  const { fmt } = useLocale();
  const now = useNow(60_000);
  const label = isSameDay(date, now) ? t('common.today') : isSameDay(date, new Date(now.getTime() - 86_400_000)) ? t('common.yesterday') : fmt.weekdayDayMonth(date);
  return (
    <div className="flex justify-center">
      <Text variant="caption4" tone="secondary" className="rounded-full bg-surface-secondary px-100 py-25">
        {label}
      </Text>
    </div>
  );
}

function Conversation({ lead }: { lead: Lead }) {
  const t = useT();
  const toast = useToast();
  const ctx = useDescribe();
  const messages = useMessages(lead.id);
  const aiSuggestions = useLeadAiSuggestions(lead.id);
  const matches = useMatches(lead.id);
  const units = useUnits();
  const projects = useProjects();
  const templates = useTemplates();
  const draft = useDraftReply(lead.id);
  const { pendingInsert } = useOverlays();
  const scroller = useRef<HTMLDivElement>(null);
  const pollTimer = useRef<number | null>(null);
  const now = useNow();
  const window = replyWindow(lead.lastInboundAt, now);

  const [logOpen, setLogOpen] = useState(false);
  const [clientBody, setClientBody] = useState('');
  const [logBusy, setLogBusy] = useState(false);
  const [suggestionBusy, setSuggestionBusy] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (pollTimer.current !== null) globalThis.clearTimeout(pollTimer.current);
    };
  }, []);

  useEffect(() => {
    if (messages.data?.some((m) => m.direction === 'in' && !m.read)) {
      void api.messages.markRead(lead.id).then(() => invalidate(keys.inbox));
    }
  }, [messages.data, lead.id]);

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.data?.length]);

  const groups = useMemo(() => {
    const out: { day: Date; items: Message[] }[] = [];
    for (const m of messages.data ?? []) {
      const day = parse(m.sentAt);
      const last = out[out.length - 1];
      if (last && isSameDay(last.day, day)) last.items.push(m);
      else out.push({ day, items: [m] });
    }
    return out;
  }, [messages.data]);

  const retry = (m: Message) => void api.messages.retry(m.id).then(() => invalidate(keys.messages(lead.id)));

  const submitInbound = async () => {
    const body = clientBody.trim();
    if (!body || logBusy) return;
    setLogBusy(true);
    try {
      await api.messages.logInbound(lead.id, body);
      setClientBody('');
      setLogOpen(false);
      toast({ message: t('chat.logClientSaved') });
      invalidate(keys.messages(lead.id), keys.aiSuggestions(lead.id), keys.lead(lead.id), keys.leads, keys.inbox);
      if (!isMockApi) {
        if (pollTimer.current !== null) globalThis.clearTimeout(pollTimer.current);
        pollTimer.current = globalThis.setTimeout(() => {
          invalidate(keys.messages(lead.id), keys.aiSuggestions(lead.id));
        }, 1500);
      }
    } catch {
      toast({ message: t('errors.saveFailed') });
    } finally {
      setLogBusy(false);
    }
  };

  const applySuggestion = async (analysisId: string, fields: ('propertyType' | 'preferredAreas' | 'budgetMax')[]) => {
    if (suggestionBusy) return;
    setSuggestionBusy(analysisId);
    try {
      await api.messages.applyAiSuggestion(lead.id, analysisId, fields);
      toast({ message: t('chat.aiSuggestions.applied') });
      invalidate(keys.lead(lead.id), keys.leads, keys.matches(lead.id), keys.messages(lead.id), keys.aiSuggestions(lead.id));
    } catch {
      toast({ message: t('errors.saveFailed') });
    } finally {
      setSuggestionBusy(null);
    }
  };

  const dismissSuggestion = async (analysisId: string) => {
    if (suggestionBusy) return;
    setSuggestionBusy(analysisId);
    try {
      await api.messages.dismissAiSuggestion(lead.id, analysisId);
      toast({ message: t('chat.aiSuggestions.dismissed') });
      invalidate(keys.aiSuggestions(lead.id));
    } catch {
      toast({ message: t('errors.saveFailed') });
    } finally {
      setSuggestionBusy(null);
    }
  };

  const pendingSuggestions = aiSuggestions.data ?? [];
  // Show what will be written to the lead, in the reader's language
  const suggestionValue = (f: AiSuggestionItem['suggestions'][number]): string => {
    if (f.field === 'budgetMax' && typeof f.value === 'number') return ctx.fmt.price(f.value);
    if (f.field === 'propertyType') return t(`unitType.${String(f.value).toLowerCase()}`, { defaultValue: String(f.value) });
    const area = toAreaKey(String(f.value));
    return area ? t(`area.${area}`) : String(f.value);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-end border-b border-border-primary bg-surface-secondary px-200 py-75">
        <Button variant="secondary" size="sm" icon={ChatTextIcon} onClick={() => setLogOpen(true)}>
          {t('chat.logClientMessage')}
        </Button>
      </div>
      <div ref={scroller} className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-200 overflow-y-auto bg-surface-primary px-300 py-300" aria-live="polite">
        {messages.loading ? (
          <div className="flex flex-col gap-200">
            <Skeleton className="h-800 w-2/3" />
            <Skeleton className="ms-auto h-700 w-1/2" />
            <Skeleton className="h-800 w-2/3" />
          </div>
        ) : messages.error ? (
          <ErrorState bare onRetry={messages.reload} />
        ) : (
          groups.map((group) => (
            <div key={group.day.toDateString()} className="flex flex-col gap-200">
              <DatePill date={group.day} />
              {group.items.map((m) => {
                if (m.kind === 'system') return <AIUpdateLine key={m.id} message={m} lead={lead} ctx={ctx} />;
                if (m.kind === 'property' && m.property) {
                  const unit = units.data?.find((u) => u.id === m.property?.unitId);
                  const project = unit ? projects[unit.projectId] : undefined;
                  if (!unit || !project) return null;
                  const match = [...(matches.data?.matches ?? []), ...(matches.data?.excluded ?? [])].find((x) => x.unit.id === unit.id);
                  return (
                    <div key={m.id} className="flex flex-col items-end gap-50">
                      <div className="flex w-full justify-end">
                        <div className="w-full max-w-modal rounded-16 rounded-se-4 bg-chat-bubble-out p-100">
                          <PropertyMessage unit={unit} project={project} lead={lead} match={match} />
                        </div>
                      </div>
                      <span className="flex items-center gap-50">
                        <TimeMeta message={m} onRetry={() => retry(m)} />
                      </span>
                    </div>
                  );
                }
                return (
                  <div key={m.id} className={m.direction === 'in' ? 'flex flex-col items-start gap-75' : 'flex flex-col items-end gap-75'}>
                    <Bubble direction={m.direction} meta={<TimeMeta message={m} onRetry={() => retry(m)} />}>
                      {m.kind === 'template' ? (
                        <Text variant="caption4" tone="secondary" className="inline-flex items-center gap-50">
                          <Icon icon={NotePencilIcon} size={14} tone="subtle" />
                          {templates.data?.find((x) => x.id === m.template?.templateId)?.name[ctx.lang]}
                        </Text>
                      ) : null}
                      {m.kind === 'voice' ? <VoiceNote message={m} ctx={ctx} /> : <MessageText>{m.body}</MessageText>}
                    </Bubble>
                    <IntentChips message={m} ctx={ctx} />
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>
      {pendingSuggestions.length > 0 ? (
        <div className="flex max-h-40 flex-col gap-100 overflow-y-auto border-t border-border-primary bg-surface-secondary px-200 py-150">
          {pendingSuggestions.map((s) => (
            <div key={s.analysisId} className="flex flex-wrap items-center justify-between gap-100 rounded-12 border border-ai-primary bg-ai-surface p-150">
              <div className="flex min-w-0 flex-1 flex-col gap-50">
                <div className="flex flex-wrap items-center gap-75">
                  <Tag tone="ai" icon={<Icon icon={SparkleIcon} size={14} tone="ai" />}>
                    {t('chat.aiSuggestions.title')}
                  </Tag>
                  {s.needsReview ? <Tag tone="warning">{t('chat.aiSuggestions.needsReview')}</Tag> : null}
                </div>
                {s.messageExcerpt ? (
                  <Text variant="caption5" tone="secondary" className="truncate" dir="auto">
                    {s.messageExcerpt}
                  </Text>
                ) : null}
                <div className="flex flex-wrap gap-75">
                  {s.suggestions.map((f) => (
                    <Tag key={f.field} tone="neutral">
                      {t(`chat.aiSuggestions.field.${f.field}`)} · {suggestionValue(f)}
                    </Tag>
                  ))}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-75">
                <Button variant="tertiary" size="sm" disabled={suggestionBusy === s.analysisId} onClick={() => void dismissSuggestion(s.analysisId)}>
                  {t('common.dismiss')}
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={suggestionBusy === s.analysisId || s.suggestions.length === 0}
                  onClick={() => void applySuggestion(s.analysisId, s.suggestions.map((f) => f.field))}
                >
                  {t('chat.aiSuggestions.apply')}
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
      <Composer
        key={`${lead.id}-${pendingInsert && pendingInsert.leadId === lead.id ? pendingInsert.nonce : 0}`}
        lead={lead}
        project={projects[lead.projectId]}
        window={window}
        templates={templates.data ?? []}
        draft={draft.data}
        inserted={pendingInsert && pendingInsert.leadId === lead.id ? pendingInsert.body : null}
      />
      <Modal
        open={logOpen}
        onClose={() => !logBusy && setLogOpen(false)}
        titleId={`log-client-${lead.id}`}
        title={t('chat.logClientTitle')}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setLogOpen(false)} disabled={logBusy}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" size="sm" onClick={() => void submitInbound()} disabled={!clientBody.trim() || logBusy}>
              {t('chat.logClientSave')}
            </Button>
          </>
        }
      >
        <TextArea
          label={t('chat.logClientMessage')}
          rows={4}
          value={clientBody}
          onChange={(e) => setClientBody(e.target.value)}
          placeholder={t('chat.logClientPlaceholder')}
          dir="auto"
        />
      </Modal>
    </div>
  );
}

function ActivityPanel({ lead }: { lead: Lead }) {
  const t = useT();
  const ctx = useDescribe();
  const calls = useCalls(lead.id);
  const messages = useMessages(lead.id);
  const units = useUnits();
  const events = [
    { at: lead.createdAt, icon: UserPlusIcon, text: t('workspace.activity.created', { source: t(`source.${lead.source}`) }) },
    ...(calls.data ?? []).map((c) => ({ at: c.startedAt, icon: PhoneIcon, text: t('workspace.activity.call', { outcome: t(`callLog.outcome.${c.outcome}`), duration: c.durationSec ? ctx.fmt.minSec(c.durationSec) : '—' }) })),
    ...(messages.data ?? [])
      .filter((m) => m.kind === 'property')
      .map((m) => {
        const unit = units.data?.find((u) => u.id === m.property?.unitId);
        return { at: m.sentAt, icon: BuildingsIcon, text: `${t('workspace.activity.units', { count: ctx.fmt.number(1) })} · ${unit ? (ctx.projects[unit.projectId]?.name[ctx.lang] ?? '') : ''}` };
      }),
    ...(lead.waitingOn === 'scheduled' ? [{ at: lead.waiting.since, icon: CalendarCheckIcon, text: t('workspace.activity.visit', { when: ctx.fmt.dayTime(parse(lead.waiting.since)) }) }] : []),
  ].sort((a, b) => ms(b.at) - ms(a.at));
  return (
    <ol className="flex flex-col gap-200 px-300 py-300">
      {events.map((e, i) => (
        <li key={i} className="flex items-start gap-100">
          <span className="inline-flex size-avatar-sm shrink-0 items-center justify-center rounded-full bg-surface-secondary-subtle">
            <Icon icon={e.icon} size={16} tone="secondary" />
          </span>
          <span className="flex flex-col">
            <Text variant="body5">{e.text}</Text>
            <Text variant="caption5" tone="tertiary">
              {ctx.fmt.weekdayDayMonth(parse(e.at))} · {ctx.fmt.time(parse(e.at))}
            </Text>
          </span>
        </li>
      ))}
    </ol>
  );
}

function CallsPanel({ lead }: { lead: Lead }) {
  const t = useT();
  const ctx = useDescribe();
  const calls = useCalls(lead.id);
  if (calls.error) return <ErrorState bare onRetry={calls.reload} />;
  if (!calls.data?.length)
    return (
      <Text as="p" variant="body6" tone="secondary" className="px-300 py-300">
        {t('workspace.callsEmpty')}
      </Text>
    );
  return (
    <ul className="flex flex-col divide-y divide-border-primary px-300">
      {calls.data.map((c) => (
        <li key={c.id} className="flex items-start gap-100 py-200">
          <Icon icon={c.direction === 'outgoing' ? PhoneOutgoingIcon : PhoneIncomingIcon} size={18} tone="secondary" label={t(`callLog.${c.direction}`)} />
          <div className="flex min-w-0 flex-1 flex-col gap-25">
            <Text variant="title4">
              {t(`callLog.outcome.${c.outcome}`)} · {c.durationSec ? ctx.fmt.minSec(c.durationSec) : '—'}
            </Text>
            {c.notes ? (
              <Text variant="body6" tone="secondary" dir="auto">
                {c.notes}
              </Text>
            ) : null}
          </div>
          <Text variant="caption5" tone="tertiary">
            {ctx.fmt.weekdayDayMonth(parse(c.startedAt))}
          </Text>
        </li>
      ))}
    </ul>
  );
}

function NotesPanel({ lead }: { lead: Lead }) {
  const t = useT();
  const ctx = useDescribe();
  const toast = useToast();
  const [text, setText] = useState('');
  const save = () => {
    if (!text.trim()) return;
    void api.leads.addNote(lead.id, text.trim()).then(() => {
      setText('');
      toast({ message: t('workspace.noteSaved') });
      invalidate(keys.lead(lead.id));
    });
  };
  return (
    <div className="flex flex-col gap-200 px-300 py-300">
      <TextArea label={t('workspace.addNote')} rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('workspace.notePlaceholder')} dir="auto" />
      <Button variant="primary" size="sm" className="self-end" onClick={save} disabled={!text.trim()}>
        {t('common.save')}
      </Button>
      {lead.notes.length === 0 ? (
        <Text variant="body6" tone="secondary">
          {t('workspace.notesEmpty')}
        </Text>
      ) : (
        <ul className="flex flex-col gap-100">
          {lead.notes.map((n) => (
            <li key={n.id} className="rounded-12 bg-surface-primary px-200 py-100">
              <Text as="p" variant="body6" dir="auto" className="text-start">
                {n.text}
              </Text>
              <Text variant="caption5" tone="tertiary">
                {ctx.fmt.weekdayDayMonth(parse(n.createdAt))}
              </Text>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Conversation-first thread shared by the Lead workspace (03) and Chats (04). Tab lives in the URL. */
export function LeadThread({ lead, header }: { lead: Lead; header?: React.ReactNode }) {
  const t = useT();
  const { fmt } = useLocale();
  const calls = useCalls(lead.id);
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab | null) ?? 'conversation';
  const setTab = (next: Tab) => {
    const p = new URLSearchParams(params);
    if (next === 'conversation') p.delete('tab');
    else p.set('tab', next);
    setParams(p, { replace: true });
  };
  return (
    <section aria-label={lead.name.en} className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-16 border border-border-primary bg-surface-secondary">
      {header}
      <Tabs
        idPrefix={`thread-${lead.id}`}
        label={t('workspace.tabs.conversation')}
        value={tab}
        onChange={setTab}
        className="px-300"
        tabs={[
          { value: 'conversation', label: t('workspace.tabs.conversation') },
          { value: 'activity', label: t('workspace.tabs.activity') },
          { value: 'calls', label: t('workspace.tabs.calls', { count: fmt.number(calls.data?.length ?? 0) }) },
          { value: 'notes', label: t('workspace.tabs.notes') },
        ]}
      />
      <TabPanel idPrefix={`thread-${lead.id}`} value={tab} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {tab === 'conversation' ? <Conversation lead={lead} /> : tab === 'activity' ? <ActivityPanel lead={lead} /> : tab === 'calls' ? <CallsPanel lead={lead} /> : <NotesPanel lead={lead} />}
      </TabPanel>
    </section>
  );
}

