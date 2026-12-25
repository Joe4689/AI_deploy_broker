import { ChatCircleIcon, InfoIcon, LockSimpleIcon, NotePencilIcon, PaperPlaneRightIcon, PencilSimpleIcon, PhoneIcon, SparkleIcon, ArrowRightIcon } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import { useMatches, useNavigate } from 'react-router';
import { api } from '@/core/api';
import { brand } from '@/core/theme/brand';
import type { CopilotAnswer, CopilotBlock, CopilotScreen, Lead } from '@/core/types';
import { useOverlays } from '../../app/OverlayProvider';
import { LeadScoreBadge } from '../../components/ai/AI';
import { MessageText } from '../../components/chat/Bubbles';
import { Icon } from '../../components/primitives/Icon';
import { Text } from '../../components/primitives/Text';
import { Button } from '../../components/ui/Button';
import { Avatar, Tag } from '../../components/ui/Display';
import { Drawer } from '../../components/ui/Overlay';
import { useLeads, useProjects, useQueue, useTeamAllLeads, useTemplates } from '../../data/hooks';
import { usePreferences } from '../../app/PreferencesProvider';
import { useReducedMotion } from '../../hooks/misc';
import { useLocale, useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';

interface Turn {
  id: string;
  question: string;
  answer: CopilotAnswer | null;
  error: boolean;
}

const screenLabel: Record<CopilotScreen, string> = {
  today: 'nav.today',
  leads: 'nav.leads',
  workspace: 'nav.workspace',
  chats: 'nav.chats',
  agenda: 'nav.agenda',
  properties: 'nav.properties',
  matches: 'nav.matches',
  performance: 'nav.performance',
  settings: 'nav.settings',
  team: 'team.nav.myTeam',
};

/** Reveals text progressively for a streaming feel (instant with reduced motion). */
function Streamed({ text }: { text: string }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (reduced) return;
    const step = Math.max(2, Math.ceil(text.length / 40));
    const id = window.setInterval(() => {
      setShown((s) => {
        if (s + step >= text.length) {
          window.clearInterval(id);
          return text.length;
        }
        return s + step;
      });
    }, 16);
    return () => window.clearInterval(id);
  }, [text, reduced]);
  return (
    <Text as="p" variant="body6" dir="auto" className="text-start">
      {text.slice(0, reduced ? text.length : shown)}
    </Text>
  );
}

function Block({ block, leads, onAsk, onClose }: { block: CopilotBlock; leads: Lead[]; onAsk: (q: string) => void; onClose: () => void }) {
  const t = useT();
  const { lang } = useLocale();
  const navigate = useNavigate();
  const projects = useProjects();
  const templates = useTemplates();
  const { insertDraft, startCall } = useOverlays();

  if (block.type === 'text') return <Streamed text={block.text} />;

  if (block.type === 'leads') {
    return (
      <ul className="flex flex-col gap-75">
        {block.rows.map((row) => {
          const lead = leads.find((l) => l.id === row.leadId);
          if (!lead) return null;
          return (
            <li key={row.leadId} className="anim-chip flex items-center gap-100 rounded-12 border border-border-primary bg-surface-primary px-100 py-100">
              <Avatar name={lead.name[lang]} size="md" />
              <div className="flex min-w-0 flex-1 flex-col gap-25">
                <span className="flex flex-wrap items-center gap-75">
                  <Text variant="title4">{lead.name[lang]}</Text>
                  <LeadScoreBadge score={lead.score} />
                </span>
                <Text variant="caption5" tone="tertiary" truncate>
                  {row.line}
                </Text>
              </div>
              {row.action === 'draft' ? (
                <Button size="sm" onClick={() => onAsk(t('copilot.chips.draft', { name: lead.name[lang].split(' ')[0] }))}>
                  {t('copilot.draftFollowUp')}
                </Button>
              ) : row.action === 'open_chat' ? (
                <Button
                  size="sm"
                  icon={ChatCircleIcon}
                  onClick={() => {
                    onClose();
                    navigate(`/chats/${lead.id}`);
                  }}
                >
                  {t('copilot.openChat')}
                </Button>
              ) : (
                <Button size="sm" icon={PhoneIcon} onClick={() => startCall(lead.id, lead.phone)}>
                  {t('copilot.callLead')}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  if (block.type === 'units') {
    return (
      <ul className="flex flex-col gap-75">
        {block.rows.map((row) => (
          <li key={row.unitId} className="anim-chip flex items-center gap-100 rounded-12 border border-border-primary bg-surface-primary px-100 py-100">
            <Text variant="body5" className="flex-1">
              {row.line}
            </Text>
            <Button
              size="sm"
              variant="tertiary"
              icon={ArrowRightIcon}
              iconDirectional
              onClick={() => {
                onClose();
                navigate('/properties');
              }}
            >
              {projects[row.projectId]?.name[lang] ?? t('common.details')}
            </Button>
          </li>
        ))}
      </ul>
    );
  }

  const templateName = block.templateId ? templates.data?.find((x) => x.id === block.templateId)?.name[lang] : null;
  const insert = () => {
    insertDraft(block.leadId, block.body);
    onClose();
    navigate(`/chats/${block.leadId}`);
  };
  return (
    <div className="anim-chip flex flex-col gap-100">
      <div className="flex flex-col gap-75 rounded-12 bg-chat-bubble-out px-200 py-100">
        <span className="inline-flex items-center gap-50">
          <Icon icon={NotePencilIcon} size={14} tone="secondary" />
          <Text variant="caption4" tone="secondary">
            {templateName ? t('copilot.templateHeader', { name: templateName }) : t('copilot.freeHeader')}
          </Text>
        </span>
        <MessageText>{block.body}</MessageText>
      </div>
      <div className="flex items-center gap-75">
        <Button variant="primary" size="sm" icon={ArrowRightIcon} iconDirectional onClick={insert}>
          {t('copilot.insert')}
        </Button>
        <Button size="sm" icon={PencilSimpleIcon} onClick={insert}>
          {t('common.edit')}
        </Button>
      </div>
      <Text variant="caption5" tone="tertiary" className="inline-flex items-center gap-50">
        <Icon icon={LockSimpleIcon} size={14} tone="subtle" />
        {t('copilot.neverSends')}
      </Text>
    </div>
  );
}

/** Copilot panel (Ctrl/Cmd + K). Knows the current screen. Answers are action cards. */
export function CopilotPanel({ screen }: { screen: CopilotScreen }) {
  const t = useT();
  const { lang, fmt } = useLocale();
  const { copilotOpen, closeCopilot } = useOverlays();
  const matches = useMatches();
  const leads = useLeads();
  const { user } = usePreferences();
  const isLeader = user.role === 'team_leader';
  const teamLeads = useTeamAllLeads(isLeader);
  const queue = useQueue();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const leadId = matches.map((m) => m.params.leadId).find(Boolean);
  const contextLead = leadId ? leads.data?.find((l) => l.id === leadId) : queue.data?.[0];

  const ask = (question: string) => {
    const q = question.trim();
    if (!q || busy) return;
    const id = `turn-${turns.length + 1}`;
    setTurns((list) => [...list, { id, question: q, answer: null, error: false }]);
    setInput('');
    setBusy(true);
    api.copilot
      .ask({ text: q, lang, context: { screen, leadId } })
      .then((answer) => setTurns((list) => list.map((turn) => (turn.id === id ? { ...turn, answer } : turn))))
      .catch(() => setTurns((list) => list.map((turn) => (turn.id === id ? { ...turn, error: true } : turn))))
      .finally(() => setBusy(false));
  };

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [turns]);

  const first = contextLead?.name[lang].split(' ')[0] ?? '';
  const chips = [
    ...(isLeader ? [t('team.copilot.chip')] : []),
    ...(first && screen !== 'team' ? [t('copilot.chips.summarize', { name: first })] : []),
    t('copilot.chips.first'),
    t('copilot.chips.search', { beds: fmt.number(3), area: t('area.new_cairo'), price: fmt.price(7_000_000) }),
    t('copilot.chips.cold'),
  ];

  return (
    <Drawer
      open={copilotOpen}
      onClose={closeCopilot}
      titleId="copilot-title"
      width="panel"
      title={
        <span className="inline-flex items-center gap-75">
          <Icon icon={SparkleIcon} size={20} tone="ai" weight="duotone" />
          <span>{brand.assistantName[lang]}</span>
          <Tag tone="ai">{t('copilot.lookingAt', { screen: t(screenLabel[screen]) })}</Tag>
        </span>
      }
      footer={
        <div className="flex w-full flex-col gap-100">
          <div className="flex flex-wrap gap-50">
            {chips.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => ask(chip)}
                className="inline-flex items-center gap-50 rounded-full border border-ai-border bg-ai-surface px-75 py-25 text-caption4 text-ai-primary hover:bg-ai-surface-strong"
              >
                <Icon icon={SparkleIcon} size={14} tone="ai" weight="fill" />
                {chip}
              </button>
            ))}
          </div>
          <form
            className="flex items-center gap-75 rounded-full border border-border-primary bg-surface-secondary-subtle ps-200 pe-50 py-50 focus-within:border-ai-primary"
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
          >
            <label htmlFor="copilot-input" className="sr-only">
              {t('copilot.input')}
            </label>
            <input
              id="copilot-input"
              dir="auto"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t('copilot.input')}
              className="min-w-0 flex-1 bg-transparent text-start text-body6 text-text-primary placeholder:text-text-tertiary focus:outline-none"
            />
            <button type="submit" aria-label={t('copilot.send')} disabled={!input.trim() || busy} className="inline-flex size-avatar-sm items-center justify-center rounded-full bg-ai-primary disabled:opacity-50">
              <Icon icon={PaperPlaneRightIcon} size={16} tone="inverted" weight="fill" className="rtl:-scale-x-100" />
            </button>
          </form>
        </div>
      }
    >
      <div ref={scroller} className="flex flex-col gap-300" aria-live="polite">
        {turns.length === 0 ? (
          <Text as="p" variant="body6" tone="secondary">
            {t('copilot.intro')}
          </Text>
        ) : null}
        {turns.map((turn) => (
          <div key={turn.id} className="flex flex-col gap-100">
            <div className="flex justify-end">
              <Text as="p" variant="body5" dir="auto" className="max-w-[85%] rounded-12 bg-surface-secondary-subtle px-100 py-75 text-start">
                {turn.question}
              </Text>
            </div>
            {turn.error ? (
              <Text variant="body6" tone="error">
                {t('copilot.error')}
              </Text>
            ) : turn.answer ? (
              <div className="flex flex-col gap-100">
                {turn.answer.blocks.map((block, i) => (
                  <Block key={i} block={block} leads={teamLeads.data ?? leads.data ?? []} onAsk={ask} onClose={closeCopilot} />
                ))}
                {turn.answer.sources ? (
                  <Text variant="caption5" tone="tertiary" className="inline-flex items-center gap-50">
                    <Icon icon={InfoIcon} size={14} tone="subtle" />
                    {turn.answer.sources}
                  </Text>
                ) : null}
              </div>
            ) : (
              <div role="status" className={cn('flex items-center gap-75')}>
                <span className="shimmer-ai block h-100 w-1/2 rounded-4" />
                <Text variant="caption5" tone="ai">
                  {t('copilot.thinking')}
                </Text>
              </div>
            )}
          </div>
        ))}
      </div>
    </Drawer>
  );
}
