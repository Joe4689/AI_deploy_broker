import { ChartLineUpIcon, InfoIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/core/api';
import { parse } from '@/core/logic/dates';
import type { ScoringRun } from '@/core/types';
import { Icon } from '../../components/primitives/Icon';
import { Text } from '../../components/primitives/Text';
import { Button } from '../../components/ui/Button';
import { Card, ProgressBar } from '../../components/ui/Display';
import { useToast } from '../../components/ui/Toast';
import { keys, SCORING_PREFIXES, useLatestScoringRun } from '../../data/hooks';
import { invalidate, mutateCache } from '../../hooks/useResource';
import { useT } from '../../i18n/LocaleProvider';
import type { DescribeCtx } from '../../lib/describe';
import { useDescribe } from '../../lib/useDescribe';

const POLL_MS = 2000;
// Pressing again does not help until someone changes a setting
const NEEDS_FIXING = ['provider_key_rejected', 'provider_out_of_credit', 'provider_rejected_request', 'm1_token_rejected'];

function showRun(run: ScoringRun) {
  mutateCache<ScoringRun | null>(keys.scoringLatest, () => run);
}

function startErrorKey(error: unknown): string {
  if (error instanceof ApiError && error.code === 'AI_NOT_CONFIGURED') return 'scoring.notSetUp';
  if (error instanceof ApiError && error.status === 429) return 'scoring.tooOften';
  return 'scoring.startFailed';
}

/** Reads new client messages, then scores: a broker's own leads, or a team leader's whole team. */
export function ScoreLeadsButton() {
  const t = useT();
  const toast = useToast();
  const latest = useLatestScoringRun();
  const [starting, setStarting] = useState(false);
  const running = starting || latest.data?.status === 'running';

  const press = async () => {
    setStarting(true);
    try {
      const { run, alreadyRunning } = await api.scoring.start();
      showRun(run);
      if (alreadyRunning) toast({ tone: 'info', message: t('scoring.alreadyRunning') });
    } catch (error) {
      toast({ tone: 'error', message: t(startErrorKey(error)) });
    } finally {
      setStarting(false);
    }
  };

  return (
    <Button variant="primary" icon={ChartLineUpIcon} loading={running} onClick={() => void press()}>
      {t(running ? 'scoring.running' : 'scoring.button')}
    </Button>
  );
}

/** What the user should know about a finished run, the most important first. */
function runNotices({ t, fmt }: DescribeCtx, run: ScoringRun): string[] {
  const { failed, waiting } = run.messages;
  const notices: string[] = [];
  if (run.status === 'failed') notices.push(t('scoring.stopped'));
  else if (run.error && NEEDS_FIXING.includes(run.error)) notices.push(t(run.error === 'provider_out_of_credit' ? 'scoring.outOfCredit' : 'scoring.needsAttention', { code: run.error }));
  else if (failed > 0) notices.push(t(run.error ? 'scoring.unread' : 'scoring.unreadable', { n: fmt.number(failed) }));
  if (waiting > 0) notices.push(t('scoring.waiting', { n: fmt.number(waiting) }));
  if (run.usedWordList) notices.push(t('scoring.wordList'));
  return notices;
}

/** Progress of the run in progress, or the result of the last one. Survives a page reload. */
export function ScoringStatus() {
  const ctx = useDescribe();
  const { t, fmt } = ctx;
  const { data: run } = useLatestScoringRun();
  const running = run?.status === 'running';

  useEffect(() => {
    if (run?.status !== 'running') return;
    const timer = window.setTimeout(() => {
      // After a failed request the same run is shown again, which starts the next try
      void api.scoring.get(run.id).then(showRun, () => showRun({ ...run }));
    }, POLL_MS);
    return () => window.clearTimeout(timer);
  }, [run]);

  const wasRunning = useRef(false);
  useEffect(() => {
    if (wasRunning.current && !running) invalidate(...SCORING_PREFIXES);
    wasRunning.current = running;
  }, [running]);

  if (run === undefined) return null;
  if (run === null) {
    return (
      <Text variant="body6" tone="secondary" className="inline-flex items-center gap-50">
        <Icon icon={InfoIcon} size={16} tone="secondary" />
        {t('scoring.never')}
      </Text>
    );
  }

  if (running) {
    const { messages, leads } = run;
    const reading = leads.scored === 0 && messages.read < messages.total;
    const [done, total] = reading ? [messages.read, messages.total] : [leads.scored, leads.total];
    const text = t(reading ? 'scoring.reading' : 'scoring.scoring', { done: fmt.number(done), total: fmt.number(total) });
    return (
      <Card as="div" className="flex flex-col gap-100 px-200 py-100">
        <Text variant="body5" role="status">
          {text}
        </Text>
        <ProgressBar value={done} max={total} label={text} />
      </Card>
    );
  }

  const notices = runNotices(ctx, run);
  return (
    <div role="status" className="flex flex-col gap-50">
      <Text variant="body6" tone="secondary">
        {t('scoring.done', {
          ago: fmt.relative(parse(run.finishedAt ?? run.startedAt), ctx.now),
          leads: fmt.number(run.leads.scored),
          messages: fmt.number(run.messages.read),
        })}
      </Text>
      {notices.map((notice) => (
        <span key={notice} className="flex items-start gap-50">
          <Icon icon={WarningCircleIcon} size={16} tone="warning" className="mt-25" />
          <Text variant="body6" tone="warning">
            {notice}
          </Text>
        </span>
      ))}
    </div>
  );
}
