import { useState } from 'react';
import { api } from '@/core/api';
import type { NoteTag, TagReview } from '@/core/types';
import { Text } from '../../components/primitives/Text';
import { Button } from '../../components/ui/Button';
import { Card, Tag } from '../../components/ui/Display';
import { Modal } from '../../components/ui/Overlay';
import { useToast } from '../../components/ui/Toast';
import { keys, useNoteTags } from '../../data/hooks';
import { invalidate } from '../../hooks/useResource';
import { useT } from '../../i18n/LocaleProvider';
import { signedPoints } from '../../lib/describe';
import { isOwnPoints, isValidPoints, type Meaning } from '../../lib/tagMeaning';
import { useDescribe } from '../../lib/useDescribe';
import { TagMeaning } from './TagMeaning';

function ChangeTagDialog({ tag, limit, busy, onSave, onClose }: { tag: NoteTag; limit: number; busy: boolean; onSave: (review: TagReview) => void; onClose: () => void }) {
  const t = useT();
  const [meaning, setMeaning] = useState<Meaning>(tag.ownPoints === null ? { intent: tag.intent } : { points: String(tag.ownPoints) });
  // No meaning is stored as 0 points of its own
  const change = isOwnPoints(meaning) ? { points: Number(meaning.points) } : meaning.intent ? { intent: meaning.intent } : { points: 0 };
  return (
    <Modal
      open
      onClose={onClose}
      titleId="change-tag-title"
      title={t('noteTag.changeTitle', { name: tag.name })}
      subtitle={tag.description}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" loading={busy} disabled={isOwnPoints(meaning) && !isValidPoints(meaning.points, limit)} onClick={() => onSave({ status: 'active', ...change })}>
            {t(tag.status === 'active' ? 'common.save' : 'noteTag.saveApprove')}
          </Button>
        </>
      }
    >
      <TagMeaning value={meaning} limit={limit} onChange={setMeaning} />
    </Modal>
  );
}

function TagRow({ tag, canManage, limit }: { tag: NoteTag; canManage: boolean; limit: number }) {
  const t = useT();
  const ctx = useDescribe();
  const toast = useToast();
  const [isChanging, setIsChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  const isWaiting = tag.status === 'waiting';

  const run = async (work: Promise<unknown>, message: string) => {
    setBusy(true);
    try {
      await work;
      setIsChanging(false);
      toast({ message, body: t('noteTag.savedNext') });
      invalidate(keys.noteTags);
    } catch {
      toast({ tone: 'error', message: t('errors.saveFailed') });
    } finally {
      setBusy(false);
    }
  };
  const review = (next: TagReview) => void run(api.noteTags.review(tag.id, next), t(next.status === 'active' ? 'noteTag.approved' : 'noteTag.rejected'));

  return (
    <li aria-label={tag.name} className="flex flex-col gap-75 py-100">
      <div className="flex flex-wrap items-center gap-75">
        <Text variant="title4" dir="auto">
          {tag.name}
        </Text>
        {tag.status === 'active' ? (
          <Text variant="title4" className="tabular">
            {signedPoints(ctx, tag.points)}
          </Text>
        ) : (
          <Tag tone={isWaiting ? 'warning' : 'neutral'}>{t(`noteTag.status.${tag.status}`)}</Tag>
        )}
        {tag.status === 'active' && tag.intent ? (
          <Text variant="caption5" tone="tertiary">
            {t('noteTag.countsAsValue', { label: t(`intent.${tag.intent}`) })}
          </Text>
        ) : null}
      </div>
      <Text variant="body6" tone="secondary" dir="auto" className="text-start">
        {tag.description}
      </Text>
      {isWaiting && tag.ownPoints !== null ? (
        <Text variant="body6">
          {t('noteTag.asks', { name: tag.createdBy?.[ctx.lang] ?? '', points: signedPoints(ctx, tag.ownPoints), reason: tag.reason ?? '' })}{' '}
          {tag.closestIntent ? t('noteTag.closest', { label: t(`intent.${tag.closestIntent}`), points: signedPoints(ctx, tag.closestPoints ?? 0) }) : ''}
        </Text>
      ) : null}
      {canManage ? (
        <div className="flex flex-wrap gap-75">
          {isWaiting ? (
            <>
              <Button size="sm" variant="primary" disabled={busy} onClick={() => review({ status: 'active' })}>
                {t('noteTag.approve')}
              </Button>
              <Button size="sm" disabled={busy} onClick={() => review({ status: 'rejected' })}>
                {t('noteTag.reject')}
              </Button>
            </>
          ) : null}
          <Button size="sm" variant="tertiary" disabled={busy} onClick={() => setIsChanging(true)}>
            {t('noteTag.change')}
          </Button>
          {isWaiting ? null : (
            <Button size="sm" variant="tertiary" disabled={busy} onClick={() => void run(api.noteTags.remove(tag.id), t('noteTag.removed'))}>
              {t('noteTag.remove')}
            </Button>
          )}
        </div>
      ) : null}
      {isChanging ? <ChangeTagDialog tag={tag} limit={limit} busy={busy} onSave={review} onClose={() => setIsChanging(false)} /> : null}
    </li>
  );
}

/** The tags that the team wrote for its notes. The team leader approves, changes and removes them. */
export function NoteTagsCard() {
  const t = useT();
  const ctx = useDescribe();
  const { data: tags } = useNoteTags();
  if (!tags) return null;
  const order = ['waiting', 'active', 'rejected'];
  const custom = [...tags.custom].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  return (
    <Card aria-labelledby="team-tags" className="flex flex-col gap-100">
      <Text as="h2" id="team-tags" variant="title2">
        {t('noteTag.teamTitle')}
      </Text>
      <Text variant="caption5" tone="tertiary">
        {t('noteTag.teamBody', { limit: ctx.fmt.number(tags.limit) })}
      </Text>
      {custom.length ? (
        <ul className="flex flex-col divide-y divide-border-primary">
          {custom.map((tag) => (
            <TagRow key={tag.id} tag={tag} canManage={tags.canManage} limit={tags.limit} />
          ))}
        </ul>
      ) : (
        <Text variant="body6" tone="secondary">
          {t('noteTag.teamEmpty')}
        </Text>
      )}
    </Card>
  );
}
