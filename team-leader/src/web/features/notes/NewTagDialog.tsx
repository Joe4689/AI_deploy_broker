import { useState } from 'react';
import { api, TagExistsError } from '@/core/api';
import type { NoteTag, NoteTagRef, NoteTags, TagMatch } from '@/core/types';
import { Text } from '../../components/primitives/Text';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Controls';
import { Input, TextArea } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Overlay';
import { useToast } from '../../components/ui/Toast';
import { keys } from '../../data/hooks';
import { invalidate } from '../../hooks/useResource';
import { useT } from '../../i18n/LocaleProvider';
import { isOwnPoints, isValidPoints, type Meaning } from '../../lib/tagMeaning';
import { TagMeaning } from './TagMeaning';

const NAME_MAX = 40;
const TEXT_MAX = 200;

/** Writes a tag of the team in two steps: what it says, then what it counts as. */
export function NewTagDialog({ tags, onClose, onPick }: { tags: NoteTags; onClose: () => void; onPick: (tag: NoteTagRef) => void }) {
  const t = useT();
  const toast = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [match, setMatch] = useState<TagMatch | null>(null);
  const [meaning, setMeaning] = useState<Meaning>({ intent: null });
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [exists, setExists] = useState(false);

  const isOwn = isOwnPoints(meaning);
  const canCheck = Boolean(name.trim() && description.trim());
  const canSave = canCheck && (!isOwn || (isValidPoints(meaning.points, tags.limit) && Boolean(reason.trim())));

  const run = async (work: Promise<unknown>) => {
    setBusy(true);
    try {
      await work;
    } catch (error) {
      if (error instanceof TagExistsError) {
        setExists(true);
        setMatch(null);
      } else {
        toast({ tone: 'error', message: t('errors.saveFailed') });
      }
    } finally {
      setBusy(false);
    }
  };

  const check = async () => {
    const found = await api.noteTags.match({ name: name.trim(), description: description.trim() });
    setMatch(found);
    setMeaning({ intent: found.sure ? found.intent : null });
  };

  const save = async () => {
    const tag = await api.noteTags.create({
      name: name.trim(),
      description: description.trim(),
      ...(isOwn ? { points: Number(meaning.points), reason: reason.trim() } : meaning.intent ? { intent: meaning.intent } : {}),
      ...(match?.intent ? { suggestedIntent: match.intent } : {}),
    });
    invalidate(keys.noteTags);
    toast({ message: t(tag.status === 'waiting' ? 'noteTag.savedWaiting' : 'noteTag.saved') });
    onPick({ noteTagId: tag.id });
  };

  const similar: { key: string; label: string; ref: NoteTagRef }[] = match
    ? [
        ...(match.similarReady ? [{ key: match.similarReady, label: t(`noteTag.ready.${match.similarReady}`), ref: { readyTag: match.similarReady } }] : []),
        ...match.similar.map(({ id, name: label }: NoteTag) => ({ key: id, label, ref: { noteTagId: id } })),
      ]
    : [];

  return (
    <Modal
      open
      onClose={onClose}
      titleId="new-tag-title"
      title={t('noteTag.newTitle')}
      footer={
        match ? (
          <>
            <Button onClick={() => setMatch(null)}>{t('common.back')}</Button>
            <Button variant="primary" loading={busy} disabled={!canSave} onClick={() => void run(save())}>
              {t(isOwn && !tags.canManage ? 'noteTag.sendForApproval' : 'noteTag.save')}
            </Button>
          </>
        ) : (
          <>
            <Button onClick={onClose}>{t('common.cancel')}</Button>
            <Button variant="primary" loading={busy} disabled={!canCheck} onClick={() => void run(check())}>
              {t('common.next')}
            </Button>
          </>
        )
      }
    >
      {match ? (
        <div className="flex flex-col gap-200">
          {similar.length ? (
            <div className="flex flex-col gap-75">
              <Text variant="body6" tone="secondary">
                {t('noteTag.similar')}
              </Text>
              <div className="flex flex-wrap gap-75">
                {similar.map(({ key, label, ref }) => (
                  <Chip key={key} variant="option" onClick={() => onPick(ref)}>
                    {label}
                  </Chip>
                ))}
              </div>
            </div>
          ) : null}
          <Text variant="body6" tone={match.sure ? 'ai' : 'secondary'}>
            {t(match.sure ? 'noteTag.matched' : match.available ? 'noteTag.unsure' : 'noteTag.aiOff')}
          </Text>
          <TagMeaning value={meaning} limit={tags.limit} onChange={setMeaning} />
          {isOwn ? (
            <>
              <Input label={t('noteTag.reason')} value={reason} maxLength={TEXT_MAX} onChange={(e) => setReason(e.target.value)} dir="auto" />
              {tags.canManage ? null : (
                <Text variant="caption5" tone="tertiary">
                  {t('noteTag.approvalHelp')}
                </Text>
              )}
            </>
          ) : null}
        </div>
      ) : (
        <form
          className="flex flex-col gap-200"
          onSubmit={(e) => {
            e.preventDefault();
            if (canCheck) void run(check());
          }}
        >
          <Input
            label={t('noteTag.name')}
            value={name}
            maxLength={NAME_MAX}
            onChange={(e) => {
              setName(e.target.value);
              setExists(false);
            }}
            error={exists ? t('noteTag.exists') : undefined}
            placeholder={t('noteTag.namePlaceholder')}
            dir="auto"
          />
          <TextArea
            label={t('noteTag.description')}
            helper={t('noteTag.privacy')}
            rows={2}
            value={description}
            maxLength={TEXT_MAX}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t('noteTag.descriptionPlaceholder')}
            dir="auto"
          />
        </form>
      )}
    </Modal>
  );
}
