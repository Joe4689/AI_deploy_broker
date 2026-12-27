import { ArrowLeftIcon, ChatsCircleIcon, FunnelIcon, MagnifyingGlassIcon, MicrophoneIcon, PhoneIcon, UserIcon } from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { isSameDay, parse } from '@/core/logic/dates';
import { bucketOf } from '@/core/logic/leads';
import type { ConversationSummary, Lead } from '@/core/types';
import { useOverlays } from '../app/OverlayProvider';
import { LeadScoreBadge } from '../components/ai/AI';
import { BucketDot } from '../components/lead/Lead';
import { DirIcon, Icon } from '../components/primitives/Icon';
import { Text } from '../components/primitives/Text';
import { Button } from '../components/ui/Button';
import { Chip } from '../components/ui/Controls';
import { Avatar, EmptyState, ErrorState, Skeleton } from '../components/ui/Display';
import { Drawer } from '../components/ui/Overlay';
import { AIPanel } from '../features/workspace/AIPanel';
import { LeadThread } from '../features/thread/LeadThread';
import { useInbox, useInboxSearch, useLead, useLeads } from '../data/hooks';
import { useSettled } from '../hooks/misc';
import { useT } from '../i18n/LocaleProvider';
import { cn } from '../lib/cn';
import { projectName } from '../lib/describe';
import { useDescribe } from '../lib/useDescribe';

type Filter = 'all' | 'unread' | 'hot' | 'waiting';

function InboxRow({ row, lead, active }: { row: ConversationSummary; lead: Lead; active: boolean }) {
  const t = useT();
  const ctx = useDescribe();
  const sent = parse(row.last.sentAt);
  const time = isSameDay(sent, ctx.now) ? ctx.fmt.time(sent) : Math.abs(ctx.now.getTime() - sent.getTime()) < 2 * 86_400_000 ? t('common.yesterday') : ctx.fmt.weekday(sent);
  const bucket = bucketOf(lead);
  const preview =
    row.last.kind === 'voice' ? null : row.last.kind === 'property' ? t('workspace.activity.units', { count: ctx.fmt.number(1) }) : row.last.direction === 'out' ? t('chat.you', { text: row.last.body }) : row.last.body;
  return (
    <li>
      <Link
        to={`/chats/${lead.id}`}
        aria-current={active ? 'page' : undefined}
        className={cn('flex items-start gap-100 px-200 py-100 transition-colors duration-150', active ? 'bg-surface-primary-selected' : 'hover:bg-surface-primary-hover')}
      >
        <Avatar name={lead.name[ctx.lang]} size="md" />
        <div className="flex min-w-0 flex-1 flex-col gap-25">
          <span className="flex items-center gap-50">
            <Text variant={row.unread ? 'body4' : 'title4'} truncate>
              {lead.name[ctx.lang]}
            </Text>
            <BucketDot bucket={bucket} label={bucket ? t(`bucket.${bucket}`) : ''} />
            <span className="flex-1" />
            <Text variant="caption5" tone={row.unread ? 'link' : 'tertiary'} className="shrink-0">
              {time}
            </Text>
          </span>
          <span className="flex items-center gap-75">
            {row.last.kind === 'voice' ? (
              <span className="flex min-w-0 flex-1 items-center gap-50">
                <Icon icon={MicrophoneIcon} size={14} tone="subtle" label={t('chat.voice.label', { duration: ctx.fmt.clock(row.last.voice?.durationSec ?? 0) })} />
                <Text variant="caption2" tone="secondary">
                  {ctx.fmt.clock(row.last.voice?.durationSec ?? 0)}
                </Text>
                {row.transcribing ? <span role="status" aria-label={t('chat.voice.transcribing')} className="shimmer-ai ms-auto block h-75 w-700 rounded-full" /> : null}
              </span>
            ) : (
              <Text variant="caption2" tone="secondary" dir="auto" truncate className="min-w-0 flex-1 text-start">
                {preview}
              </Text>
            )}
            {row.unread ? (
              <span aria-label={t('chats.unreadCount', { count: row.unread, n: ctx.fmt.number(row.unread) })} className="inline-flex min-w-300 justify-center rounded-full bg-action-primary px-50 text-caption3 text-text-inverted">
                {ctx.fmt.number(row.unread)}
              </span>
            ) : null}
          </span>
        </div>
      </Link>
    </li>
  );
}

function ThreadHeader({ lead, onProfile }: { lead: Lead; onProfile: () => void }) {
  const t = useT();
  const ctx = useDescribe();
  const { startCall } = useOverlays();
  const navigate = useNavigate();
  return (
    <div className="flex flex-wrap items-center gap-100 border-b border-border-primary px-300 py-100">
      <button type="button" onClick={() => navigate('/chats')} aria-label={t('chats.back')} className="rounded-full p-50 hover:bg-surface-primary-hover lg:hidden">
        <DirIcon icon={ArrowLeftIcon} size={20} />
      </button>
      <Avatar name={lead.name[ctx.lang]} size="md" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-75">
          <Link to={`/leads/${lead.id}`} className="text-title4 text-text-primary hover:underline">
            {lead.name[ctx.lang]}
          </Link>
          <LeadScoreBadge score={lead.score} />
        </span>
        <Text variant="caption5" tone="tertiary" truncate>
          {t('chats.budgetLine', { project: projectName(ctx, lead.projectId), budget: ctx.fmt.priceRange(lead.budget.min, lead.budget.max) })}
        </Text>
      </div>
      <Button size="sm" icon={UserIcon} onClick={onProfile}>
        {t('workspace.profile')}
      </Button>
      <Button size="sm" variant="primary" icon={PhoneIcon} onClick={() => startCall(lead.id, lead.phone)}>
        {t('common.call')}
      </Button>
    </div>
  );
}

export function ChatsPage() {
  const { leadId } = useParams();
  const t = useT();
  const ctx = useDescribe();
  const inbox = useInbox();
  const leads = useLeads();
  const lead = useLead(leadId);
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const asked = useSettled(q.trim());
  const search = useInboxSearch(asked);
  const [profileOpen, setProfileOpen] = useState(false);

  const rows = useMemo(() => {
    const byId = new Map((leads.data ?? []).map((l) => [l.id, l]));
    // Until the server answers, the names and last messages already here are searched
    const found = q && asked === q.trim() ? search.data : undefined;
    return (found ?? inbox.data ?? [])
      .map((row) => ({ row, lead: byId.get(row.leadId) }))
      .filter((x): x is { row: ConversationSummary; lead: Lead } => Boolean(x.lead))
      .filter(({ row, lead: l }) => {
        if (filter === 'unread' && !row.unread) return false;
        if (filter === 'hot' && bucketOf(l) !== 'hot') return false;
        if (filter === 'waiting' && l.waitingOn !== 'broker') return false;
        if (q && !found && !`${l.name.en} ${l.name.ar} ${row.last.body}`.toLowerCase().includes(q.toLowerCase())) return false;
        return true;
      });
  }, [inbox.data, search.data, leads.data, filter, q, asked]);
  const unreadCount = (inbox.data ?? []).filter((r) => r.unread).length;

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-300 lg:h-[88vh] lg:flex-none lg:grid-rows-[minmax(0,1fr)] lg:grid-cols-[var(--spacing-inbox)_minmax(0,1fr)]">
      <section aria-labelledby="chats-title" className={cn('flex min-h-0 flex-col overflow-hidden rounded-16 border border-border-primary bg-surface-secondary', leadId && 'hidden lg:flex')}>
        <div className="flex flex-col gap-100 px-200 pt-200 pb-100">
          <div className="flex items-center gap-75">
            <Text as="h1" id="chats-title" variant="title1" className="flex-1">
              {t('chats.title')}
            </Text>
            <Button variant="tertiary" size="sm" icon={FunnelIcon} disabled title={t('common.notAvailable')}>
              {t('chats.filterButton')}
            </Button>
          </div>
          <label className="flex items-center gap-75 rounded-8 bg-surface-secondary-subtle px-100 py-75 focus-within:outline-2 focus-within:outline-surface-inverted">
            <Icon icon={MagnifyingGlassIcon} size={16} tone="subtle" />
            <span className="sr-only">{t('chats.search')}</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('chats.search')} className="min-w-0 flex-1 bg-transparent text-body6 text-text-primary placeholder:text-text-tertiary focus:outline-none" />
          </label>
          <div className="flex flex-wrap gap-50" role="group" aria-label={t('leads.filter.quick')}>
            <Chip selected={filter === 'all'} onClick={() => setFilter('all')}>
              {t('chats.all')}
            </Chip>
            <Chip selected={filter === 'unread'} onClick={() => setFilter('unread')}>
              {t('chats.unread', { count: ctx.fmt.number(unreadCount) })}
            </Chip>
            <Chip selected={filter === 'hot'} onClick={() => setFilter('hot')}>
              {t('chats.hot')}
            </Chip>
            <Chip selected={filter === 'waiting'} onClick={() => setFilter('waiting')}>
              {t('chats.waiting')}
            </Chip>
          </div>
        </div>
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
          {inbox.loading ? (
            <div className="flex flex-col gap-100 p-200">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-700" />
              ))}
            </div>
          ) : inbox.error ? (
            <ErrorState bare onRetry={inbox.reload} />
          ) : rows.length === 0 ? (
            <Text as="p" variant="body6" tone="secondary" className="p-200">
              {t('chats.noResults')}
            </Text>
          ) : (
            <ul>
              {rows.map(({ row, lead: l }) => (
                <InboxRow key={row.leadId} row={row} lead={l} active={l.id === leadId} />
              ))}
            </ul>
          )}
        </div>
      </section>
      <div className={cn('flex min-h-chart min-w-0 flex-col', !leadId && 'hidden lg:flex')}>
        {leadId && lead.data ? (
          <>
            <LeadThread lead={lead.data} header={<ThreadHeader lead={lead.data} onProfile={() => setProfileOpen(true)} />} />
            <Drawer open={profileOpen} onClose={() => setProfileOpen(false)} titleId="profile-title" title={t('workspace.profile')} width="panel" className="bg-surface-primary">
              <AIPanel lead={lead.data} />
            </Drawer>
          </>
        ) : leadId && lead.error ? (
          <ErrorState onRetry={lead.reload} />
        ) : leadId ? (
          <Skeleton className="h-full rounded-16" />
        ) : (
          <EmptyState icon={ChatsCircleIcon} tone="subtle" title={t('chats.pick')} body={t('chats.pickBody')} className="flex h-full items-center justify-center" />
        )}
      </div>
    </div>
  );
}
