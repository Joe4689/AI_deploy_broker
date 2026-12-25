import { BuildingsIcon, CalendarCheckIcon, CaretRightIcon, CheckIcon, ClockIcon, MicrophoneIcon, PhoneIcon, TimerIcon, WhatsappLogoIcon, ArrowRightIcon, CheckCircleIcon, HourglassMediumIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '@/core/api';
import { parse } from '@/core/logic/dates';
import type { Lead } from '@/core/types';
import { useOverlays } from '../../app/OverlayProvider';
import { LeadScoreBadge, ReasonChip, SuggestedStep } from '../../components/ai/AI';
import { MessageText } from '../../components/chat/Bubbles';
import { Fact, Facts } from '../../components/lead/Lead';
import { sourceIcon } from '../../components/lead/leadUtils';
import { DirIcon, Icon } from '../../components/primitives/Icon';
import { Text } from '../../components/primitives/Text';
import { Button, LinkButton } from '../../components/ui/Button';
import { Avatar, Card, EmptyState, ErrorState, SkeletonCard } from '../../components/ui/Display';
import { MenuItem, Popover } from '../../components/ui/Popover';
import { useToast } from '../../components/ui/Toast';
import { keys, useMessages, useQueue } from '../../data/hooks';
import { useReducedMotion } from '../../hooks/misc';
import { invalidate } from '../../hooks/useResource';
import { useLocale, useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';
import { leadName, nextActionText, projectName, reasonText } from '../../lib/describe';
import { useDescribe } from '../../lib/useDescribe';
import { getMockMode, isMockApi } from '@/core/api';

function LastMessage({ lead }: { lead: Lead }) {
  const t = useT();
  const { fmt } = useLocale();
  const { data } = useMessages(lead.id);
  const last = data?.filter((m) => m.direction === 'in' && m.kind !== 'system').at(-1);
  if (!last) return null;
  const isVoice = last.kind === 'voice';
  const text = isVoice ? last.transcript?.value : last.body;
  if (!text) return null;
  return (
    <div className="flex flex-col gap-50 rounded-12 bg-surface-primary px-200 py-100">
      <MessageText>{text}</MessageText>
      <span className="flex items-center gap-50">
        <Icon icon={isVoice ? MicrophoneIcon : WhatsappLogoIcon} size={14} tone="subtle" />
        <Text variant="caption5" tone="tertiary">
          {isVoice ? t('today.nextUp.voiceMeta', { time: fmt.time(parse(last.sentAt)) }) : t('today.nextUp.textMeta', { time: fmt.time(parse(last.sentAt)) })}
        </Text>
      </span>
    </div>
  );
}

function NextUpCard({ lead, onResolved }: { lead: Lead; onResolved: (lead: Lead, kind: 'done' | 'snooze' | 'skip', reason?: string) => void }) {
  const t = useT();
  const ctx = useDescribe();
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const { startCall, openBookVisit } = useOverlays();
  const [leaving, setLeaving] = useState<null | { kind: 'done' | 'snooze' | 'skip'; reason?: string }>(null);
  const score = lead.score.value;
  const lastIn = lead.lastInboundAt;

  const leave = (kind: 'done' | 'snooze' | 'skip', reason?: string) => setLeaving({ kind, reason });

  return (
    <div
      onTransitionEnd={(e) => {
        if (leaving && e.target === e.currentTarget) onResolved(lead, leaving.kind, leaving.reason);
      }}
      className={cn(
        'flex w-full flex-col items-center transition-[transform,opacity] duration-300 ease-brand',
        leaving && (reduced ? 'opacity-0' : 'translate-x-900 opacity-0 rtl:-translate-x-900'),
      )}
    >
      <Card as="article" aria-label={leadName(ctx, lead)} className="anim-card-rise flex w-full flex-col gap-200">
        <div className="flex items-center gap-200">
          <Avatar name={leadName(ctx, lead)} size="lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-25">
            <Link to={`/leads/${lead.id}`} className="w-fit text-title1 text-text-primary hover:underline">
              {leadName(ctx, lead)}
            </Link>
            <Facts>
              <Fact icon={BuildingsIcon} label={t('fact.project')}>
                {projectName(ctx, lead.projectId)}
              </Fact>
              <Fact icon={sourceIcon[lead.source]} label={t('fact.source')}>
                {t(`source.${lead.source}`)}
              </Fact>
              {lastIn ? (
                <Fact icon={ClockIcon} label={t('fact.time')}>
                  {t('today.nextUp.replied', { ago: ctx.fmt.relative(parse(lastIn), ctx.now) })}
                </Fact>
              ) : null}
            </Facts>
          </div>
          <LeadScoreBadge score={lead.score} />
        </div>
        <LastMessage lead={lead} />
        {lead.score.reasons?.length ? (
          <div className="flex flex-col gap-100">
            <Text variant="caption3" tone="secondary">
              {t('today.nextUp.whyNow')}
            </Text>
            <div className="flex flex-wrap gap-75">
              {lead.score.reasons.slice(0, 3).map((r) => (
                <ReasonChip key={r.code}>{reasonText(ctx, r)}</ReasonChip>
              ))}
            </div>
          </div>
        ) : null}
        {score ? <SuggestedStep>{nextActionText(ctx, score.nextAction)}</SuggestedStep> : null}
        <div className="flex flex-wrap items-center gap-75">
          <Button variant="primary" icon={PhoneIcon} onClick={() => startCall(lead.id, lead.phone)}>
            {t('common.callNow')}
          </Button>
          <Button icon={WhatsappLogoIcon} onClick={() => navigate(`/chats/${lead.id}`)}>
            {t('common.whatsapp')}
          </Button>
          <Button icon={CalendarCheckIcon} onClick={() => openBookVisit({ leadId: lead.id })}>
            {t('common.bookVisit')}
          </Button>
          <span className="flex-1" />
          <Button variant="tertiary" icon={ClockIcon} onClick={() => leave('snooze')}>
            {t('today.nextUp.snooze')}
          </Button>
          <Popover
            role="menu"
            align="end"
            placement="top"
            label={t('today.nextUp.doneMenu')}
            trigger={(props) => (
              <Button {...props} variant="tertiary" icon={CheckIcon}>
                {t('today.nextUp.done')}
              </Button>
            )}
          >
            {(close) => (
              <>
                <MenuItem icon={<Icon icon={CheckCircleIcon} size={16} tone="success" />} onSelect={() => { close(); leave('done'); }}>
                  {t('today.nextUp.doneHandled')}
                </MenuItem>
                <MenuItem onSelect={() => { close(); leave('skip', 'not_now'); }}>{t('today.nextUp.skipTime')}</MenuItem>
                <MenuItem onSelect={() => { close(); leave('skip', 'wrong_suggestion'); }}>{t('today.nextUp.skipWrong')}</MenuItem>
              </>
            )}
          </Popover>
        </div>
      </Card>
      <div aria-hidden="true" className="h-75 w-[96%] rounded-b-12 border border-t-0 border-border-primary bg-surface-secondary" />
    </div>
  );
}

function UpNextRow({ lead }: { lead: Lead }) {
  const ctx = useDescribe();
  const action = lead.score.value?.nextAction;
  const warn = action?.kind === 'first_call';
  return (
    <li className="relative flex items-center gap-100 rounded-8 py-100 hover:bg-surface-primary-hover">
      <Avatar name={leadName(ctx, lead)} size="md" />
      <div className="flex min-w-0 flex-1 flex-col gap-25">
        {/* The name link stretches over the row; the score badge stays its own button above it. */}
        <Link to={`/leads/${lead.id}`} className="w-fit text-title4 text-text-primary after:absolute after:inset-0 after:content-['']">
          {leadName(ctx, lead)}
        </Link>
        <span className="flex items-center gap-50">
          {warn ? <Icon icon={TimerIcon} size={14} tone="warning" /> : null}
          <Text variant="caption5" tone={warn ? 'warning' : 'secondary'} truncate>
            {action ? nextActionText(ctx, action) : ctx.fmt.relative(parse(lead.lastActivityAt), ctx.now)}
          </Text>
        </span>
      </div>
      <span className="relative z-10">
        <LeadScoreBadge score={lead.score} />
      </span>
      <DirIcon icon={CaretRightIcon} size={18} tone="subtle" />
    </li>
  );
}

/** Next up stack: one lead at a time, ranked by score. Done/Snooze animates the card away. */
export function NextUpSection() {
  const t = useT();
  const { fmt, lang } = useLocale();
  const toast = useToast();
  const queue = useQueue();
  const [hidden, setHidden] = useState<string[]>([]);
  const list = (queue.data ?? []).filter((l) => !hidden.includes(l.id));
  const current = list[0];
  const aiOff = !isMockApi || getMockMode() === 'ai-off';

  const onResolved = (lead: Lead, kind: 'done' | 'snooze' | 'skip', reason?: string) => {
    setHidden((h) => [...h, lead.id]);
    const run = kind === 'snooze' ? api.leads.snooze(lead.id, 60) : api.leads.resolve(lead.id, kind === 'done' ? 'done' : 'skip', reason);
    void run.then(() => {
      invalidate(keys.today);
      toast({
        message: kind === 'snooze' ? t('today.nextUp.snoozed', { name: lead.name[lang] }) : kind === 'skip' ? t('today.nextUp.skipped') : t('today.nextUp.doneToast', { name: lead.name[lang] }),
        action: {
          label: t('common.undo'),
          onClick: () =>
            void api.leads.restore(lead.id).then(() => {
              setHidden((h) => h.filter((id) => id !== lead.id));
              invalidate(keys.queue, keys.today);
            }),
        },
      });
    });
  };

  return (
    <section aria-labelledby="next-up-title" className="flex flex-col gap-300">
      <div className="flex items-end gap-75">
        <div className="flex min-w-0 flex-1 flex-col gap-25">
          <Text as="h2" id="next-up-title" variant="heading6">
            {t('today.nextUp.title')}
          </Text>
          {list.length ? (
            <Text variant="caption5" tone="tertiary">
              {t(aiOff ? 'today.nextUp.subtitleNoAi' : 'today.nextUp.subtitle', { index: fmt.number(1), total: fmt.number(list.length) })}
            </Text>
          ) : null}
        </div>
        <LinkButton to="/leads?quick=waiting" variant="tertiary" size="sm" icon={ArrowRightIcon} iconDirectional>
          {t('today.nextUp.openQueue')}
        </LinkButton>
      </div>
      {queue.loading ? (
        <SkeletonCard />
      ) : queue.error ? (
        <ErrorState
          title={t('today.error.title')}
          body={t('today.error.body')}
          onRetry={queue.reload}
          extra={
            <LinkButton to="/leads" size="sm">
              {t('today.error.openLeads')}
            </LinkButton>
          }
        />
      ) : current ? (
        <>
          <NextUpCard key={current.id} lead={current} onResolved={onResolved} />
          {list.length > 1 ? (
            <Card className="px-300 py-75">
              <Text as="h3" variant="caption3" tone="secondary" className="sr-only">
                {t('today.nextUp.upNext')}
              </Text>
              <ul className="flex flex-col divide-y divide-border-primary">
                {list.slice(1, 4).map((lead) => (
                  <UpNextRow key={lead.id} lead={lead} />
                ))}
              </ul>
            </Card>
          ) : null}
        </>
      ) : (
        <EmptyState
          icon={CheckCircleIcon}
          title={t('today.empty.title')}
          body={t('today.empty.body')}
          actions={
            <LinkButton to="/leads?quick=cold" size="sm" icon={HourglassMediumIcon}>
              {t('today.empty.action')}
            </LinkButton>
          }
        />
      )}
    </section>
  );
}
