import { ClockIcon, LockSimpleIcon, MicrophoneIcon, NotePencilIcon, PaperclipIcon, PaperPlaneRightIcon, SparkleIcon } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import { api, isMockApi, ReplyWindowClosedError, type DraftReply } from '@/core/api';
import { fillTemplate } from '@/core/logic/drafts';
import type { ReplyWindow } from '@/core/logic/replyWindow';
import type { Lead, Project, Template } from '@/core/types';
import { keys } from '../../data/hooks';
import { invalidate } from '../../hooks/useResource';
import { useLocale, useT } from '../../i18n/LocaleProvider';
import { usePreferences } from '../../app/PreferencesProvider';
import { cn } from '../../lib/cn';
import { Icon, DirIcon } from '../primitives/Icon';
import { Text } from '../primitives/Text';
import { Button } from '../ui/Button';
import { Select } from '../ui/Field';
import { IconButton } from '../ui/IconButton';
import { MenuItem, Popover } from '../ui/Popover';
import { useToast } from '../ui/Toast';
import { MessageText } from './Bubbles';

/* ------------------------------------------------------------------ Reply window bar */

export function ReplyWindowBar({ window: w }: { window: ReplyWindow }) {
  const t = useT();
  const { fmt } = useLocale();
  if (w.open) {
    return (
      <div className="flex items-center gap-50">
        <Icon icon={ClockIcon} size={14} tone="subtle" />
        <Text variant="caption5" tone="tertiary">
          {t('chat.window.open', { left: fmt.duration(w.remainingMs, 'hour') })}
        </Text>
      </div>
    );
  }
  const ago = w.closedAgoMs === null ? null : fmt.relative(new Date(0), new Date(w.closedAgoMs));
  return (
    <div className="flex items-start gap-75 rounded-8 bg-surface-warning-subtle px-100 py-75">
      <Icon icon={LockSimpleIcon} size={16} tone="warning" className="mt-25" />
      <Text variant="caption2" tone="warning">
        {ago ? t('chat.window.closed', { ago }) : t('chat.window.never')}
      </Text>
    </div>
  );
}

/* ------------------------------------------------------------------ Copilot draft */

export function CopilotDraft({ draft, templateName, onUse, onDismiss }: { draft: DraftReply; templateName?: string; onUse: () => void; onDismiss: () => void }) {
  const t = useT();
  return (
    <div className="anim-chip flex flex-col gap-75 rounded-12 border border-ai-border bg-ai-surface px-200 py-100">
      <div className="flex items-center gap-75">
        <Icon icon={SparkleIcon} size={14} tone="ai" weight="fill" />
        <Text variant="caption3" tone="ai" className="flex-1">
          {draft.mode === 'template' && templateName ? t('chat.composer.fromTemplate', { name: templateName }) : t('chat.composer.suggested')}
        </Text>
        <Button variant="tertiary" size="sm" onClick={onDismiss}>
          {t('common.dismiss')}
        </Button>
        {draft.mode === 'free' ? (
          <button type="button" onClick={onUse} className="rounded-8 bg-ai-primary px-100 py-50 text-button-sm text-ai-on-primary hover:opacity-90">
            {t('chat.composer.useReply')}
          </button>
        ) : null}
      </div>
      <MessageText className="text-body6">{draft.body}</MessageText>
    </div>
  );
}

/* ------------------------------------------------------------------ Composer */

interface ComposerProps {
  lead: Lead;
  project: Project | undefined;
  window: ReplyWindow;
  templates: Template[];
  draft: DraftReply | null | undefined;
  /** Text Copilot asked to insert (from the Copilot panel). Never sent automatically. */
  inserted?: string | null;
}

export function Composer({ lead, project, window: w, templates, draft, inserted }: ComposerProps) {
  const t = useT();
  const { lang } = useLocale();
  const toast = useToast();
  const { settings } = usePreferences();
  const [text, setText] = useState(inserted ?? '');
  const [sending, setSending] = useState(false);
  const [draftDismissed, setDraftDismissed] = useState(false);
  const approved = templates.filter((tpl) => tpl.status === 'approved');
  const [pickedTemplate, setTemplateId] = useState<string | null>(null);
  const templateId = pickedTemplate ?? draft?.templateId ?? approved[0]?.id ?? '';
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (inserted) input.current?.focus();
  }, [inserted]);

  const fill = (tpl: Template) => (project ? fillTemplate(tpl, lead, project, settings.addressAs) : tpl.body);
  const done = () => {
    invalidate(keys.messages(lead.id), keys.inbox, keys.lead(lead.id), keys.leads, keys.queue, keys.today);
    toast({ message: isMockApi ? t('chat.composer.sent') : t('chat.composer.saved') });
  };

  const sendText = async () => {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    try {
      await api.messages.send(lead.id, { kind: 'text', body });
      setText('');
      done();
    } catch (error) {
      toast({ tone: 'error', message: error instanceof ReplyWindowClosedError ? t('chat.window.closed', { ago: '' }) : t('chat.composer.failed') });
    } finally {
      setSending(false);
    }
  };

  const sendTemplate = async () => {
    const tpl = approved.find((x) => x.id === templateId);
    if (!tpl) return;
    setSending(true);
    try {
      await api.messages.send(lead.id, { kind: 'template', templateId: tpl.id, body: fill(tpl) });
      done();
    } catch {
      toast({ tone: 'error', message: t('chat.composer.failed') });
    } finally {
      setSending(false);
    }
  };

  const showDraft = draft && !draftDismissed && (w.open ? draft.mode === 'free' : draft.mode === 'template');
  const draftTemplateName = draft?.templateId ? templates.find((x) => x.id === draft.templateId)?.name[lang] : undefined;
  const allowFreeText = w.open || (!isMockApi && approved.length === 0);

  return (
    <div className="flex flex-col gap-100 border-t border-border-primary px-300 py-200">
      {isMockApi ? (
        <ReplyWindowBar window={w} />
      ) : (
        <Text variant="caption5" tone="tertiary">
          {t('chat.composer.notSent')}
        </Text>
      )}
      {showDraft && draft ? (
        <CopilotDraft
          draft={draft}
          templateName={draftTemplateName}
          onDismiss={() => setDraftDismissed(true)}
          onUse={() => {
            setText(draft.body);
            setDraftDismissed(true);
            requestAnimationFrame(() => input.current?.focus());
          }}
        />
      ) : null}
      {allowFreeText ? (
        <form
          className="flex items-end gap-100"
          onSubmit={(e) => {
            e.preventDefault();
            void sendText();
          }}
        >
          <Popover
            role="menu"
            placement="top"
            label={t('chat.composer.templates')}
            trigger={(props) => (
              <Button {...props} icon={NotePencilIcon}>
                {t('chat.composer.templates')}
              </Button>
            )}
          >
            {(close) =>
              approved.map((tpl) => (
                <MenuItem
                  key={tpl.id}
                  onSelect={() => {
                    close();
                    setText(fill(tpl));
                    input.current?.focus();
                  }}
                >
                  {tpl.name[lang]}
                </MenuItem>
              ))
            }
          </Popover>
          <IconButton icon={PaperclipIcon} label={t('chat.composer.attach')} tooltip={t('common.notAvailable')} aria-disabled="true" onClick={() => toast({ tone: 'info', message: t('common.notAvailable') })} />
          <label className="sr-only" htmlFor={`composer-${lead.id}`}>
            {t('chat.composer.placeholder')}
          </label>
          <textarea
            id={`composer-${lead.id}`}
            ref={input}
            rows={1}
            dir="auto"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendText();
              }
            }}
            placeholder={t('chat.composer.placeholder')}
            className="max-h-chart min-h-control flex-1 resize-none rounded-full border border-transparent bg-surface-secondary-subtle px-200 py-75 text-start text-body6 text-text-primary placeholder:text-text-tertiary focus:border-border-action-primary focus:outline-none"
          />
          <span className="relative inline-flex size-control">
            <span className={cn('absolute inset-0 transition-all duration-150 ease-brand', text.trim() ? 'pointer-events-none scale-75 opacity-0' : 'scale-100 opacity-100')}>
              <IconButton icon={MicrophoneIcon} label={t('chat.composer.record')} tooltip={t('common.notAvailable')} tabIndex={text.trim() ? -1 : 0} onClick={() => toast({ tone: 'info', message: t('common.notAvailable') })} />
            </span>
            <span className={cn('absolute inset-0 transition-all duration-150 ease-brand', text.trim() ? 'scale-100 opacity-100' : 'pointer-events-none scale-75 opacity-0')}>
              <button
                type="submit"
                aria-label={t('chat.composer.send')}
                disabled={sending}
                tabIndex={text.trim() ? 0 : -1}
                className="inline-flex size-control items-center justify-center rounded-full bg-action-primary hover:bg-action-primary-hover disabled:bg-action-primary-disabled"
              >
                <DirIcon icon={PaperPlaneRightIcon} size={20} tone="inverted" weight="fill" />
              </button>
            </span>
          </span>
        </form>
      ) : (
        <div className="flex flex-wrap items-end gap-100">
          <Select
            label={t('chat.composer.chooseTemplate')}
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value)}
            fieldClassName="min-w-0 flex-1"
            leading={<Icon icon={NotePencilIcon} size={16} tone="secondary" />}
          >
            {approved.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.name[lang]}
              </option>
            ))}
          </Select>
          <Button variant="primary" icon={PaperPlaneRightIcon} iconDirectional loading={sending} onClick={() => void sendTemplate()}>
            {t('chat.composer.sendTemplate')}
          </Button>
        </div>
      )}
    </div>
  );
}
