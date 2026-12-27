import { ArrowCounterClockwiseIcon, PlusIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { api } from '@/core/api';
import { parse } from '@/core/logic/dates';
import type { Lead, LeadNote, NoteTagRef } from '@/core/types';
import { Icon } from '../../components/primitives/Icon';
import { Text } from '../../components/primitives/Text';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Controls';
import { Tag } from '../../components/ui/Display';
import { TextArea } from '../../components/ui/Field';
import { useToast } from '../../components/ui/Toast';
import { keys, useNoteTags } from '../../data/hooks';
import { invalidate } from '../../hooks/useResource';
import { useT } from '../../i18n/LocaleProvider';
import { signedPoints } from '../../lib/describe';
import { useDescribe } from '../../lib/useDescribe';
import { NewTagDialog } from './NewTagDialog';

function NoteItem({ lead, note }: { lead: Lead; note: LeadNote }) {
  const t = useT();
  const ctx = useDescribe();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const { tag, undone } = note;
  const undo = async () => {
    setBusy(true);
    try {
      await api.leads.undoNote(lead.id, note.id);
      toast({ message: t('noteTag.undoneToast'), body: t('noteTag.savedNext') });
      invalidate(keys.lead(lead.id));
    } catch {
      toast({ tone: 'error', message: t('errors.saveFailed') });
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="flex flex-col gap-50 rounded-12 bg-surface-primary px-200 py-100">
      {tag ? (
        <span className="flex flex-wrap items-center gap-75">
          <Tag tone={undone || tag.status !== 'active' ? 'neutral' : 'ai'}>{tag.code ? t(`noteTag.ready.${tag.code}`) : tag.name}</Tag>
          {undone ? (
            <Text variant="caption5" tone="tertiary">
              {t('noteTag.undone')}
            </Text>
          ) : tag.status !== 'active' ? (
            <Text variant="caption5" tone="tertiary">
              {t(`noteTag.status.${tag.status}`)}
            </Text>
          ) : null}
        </span>
      ) : null}
      {note.text ? (
        <Text as="p" variant="body6" dir="auto" className="text-start">
          {note.text}
        </Text>
      ) : null}
      <span className="flex items-center justify-between gap-100">
        <Text variant="caption5" tone="tertiary">
          {note.by ? `${note.by[ctx.lang]} · ` : ''}
          {ctx.fmt.weekdayDayMonth(parse(note.createdAt))}
        </Text>
        {tag && !undone ? (
          <Button size="sm" variant="tertiary" icon={ArrowCounterClockwiseIcon} loading={busy} onClick={() => void undo()}>
            {t('noteTag.undo')}
          </Button>
        ) : null}
      </span>
    </li>
  );
}

/** The notes of a lead. A tag says what a note means for the score. */
export function NotesPanel({ lead }: { lead: Lead }) {
  const t = useT();
  const ctx = useDescribe();
  const toast = useToast();
  const { data: tags } = useNoteTags();
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<NoteTagRef | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const canSave = Boolean(text.trim()) || picked !== null;

  const save = async () => {
    setBusy(true);
    try {
      await api.leads.addNote(lead.id, text.trim(), picked ?? undefined);
      toast({ message: t('workspace.noteSaved'), body: picked ? t('noteTag.savedNext') : undefined });
      setText('');
      setPicked(null);
      invalidate(keys.lead(lead.id));
    } catch {
      toast({ tone: 'error', message: t('errors.saveFailed') });
    } finally {
      setBusy(false);
    }
  };

  const options: { key: string; label: string; ref: NoteTagRef }[] = tags
    ? [
        ...tags.ready.map(({ code, points }) => ({ key: code, label: `${t(`noteTag.ready.${code}`)} ${signedPoints(ctx, points)}`, ref: { readyTag: code } })),
        ...tags.custom
          .filter(({ status }) => status !== 'rejected')
          .map(({ id, name, points, status }) => ({ key: id, label: `${name} ${status === 'waiting' ? `· ${t('noteTag.status.waiting')}` : signedPoints(ctx, points)}`, ref: { noteTagId: id } })),
      ]
    : [];
  const pickedKey = picked && ('readyTag' in picked ? picked.readyTag : picked.noteTagId);

  return (
    <div className="flex flex-col gap-200 px-300 py-300">
      <TextArea label={t('workspace.addNote')} rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('workspace.notePlaceholder')} dir="auto" />
      {tags ? (
        <div role="group" aria-labelledby="note-tags" className="flex flex-col gap-75">
          <Text id="note-tags" variant="title4">
            {t('noteTag.question')}
          </Text>
          <div className="flex flex-wrap gap-75">
            <Chip variant="option" selected={!picked} onClick={() => setPicked(null)}>
              {t('noteTag.none')}
            </Chip>
            {options.map(({ key, label, ref }) => (
              <Chip key={key} variant="option" selected={key === pickedKey} onClick={() => setPicked(ref)}>
                {label}
              </Chip>
            ))}
            {tags.canCreate ? (
              <Chip icon={<Icon icon={PlusIcon} size={14} tone="secondary" />} onClick={() => setIsAdding(true)}>
                {t('noteTag.add')}
              </Chip>
            ) : null}
          </div>
          <Text variant="caption5" tone="tertiary">
            {t('noteTag.help', { limit: ctx.fmt.number(tags.limit) })}
          </Text>
        </div>
      ) : null}
      <Button variant="primary" size="sm" className="self-end" loading={busy} onClick={() => void save()} disabled={!canSave}>
        {t('common.save')}
      </Button>
      {lead.notes.length === 0 ? (
        <Text variant="body6" tone="secondary">
          {t('workspace.notesEmpty')}
        </Text>
      ) : (
        <ul className="flex flex-col gap-100">
          {lead.notes.map((note) => (
            <NoteItem key={note.id} lead={lead} note={note} />
          ))}
        </ul>
      )}
      {isAdding && tags ? (
        <NewTagDialog
          tags={tags}
          onClose={() => setIsAdding(false)}
          onPick={(tag) => {
            setPicked(tag);
            setIsAdding(false);
          }}
        />
      ) : null}
    </div>
  );
}
