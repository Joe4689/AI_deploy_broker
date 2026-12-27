import { ArrowCounterClockwiseIcon, CheckIcon, InfoIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { api, RulesChangedError } from '@/core/api';
import { ltr } from '@/core/format';
import { parse } from '@/core/logic/dates';
import type { DetailGroup, IntentCode, ScoringPoints, ScoringRules } from '@/core/types';
import { Icon } from '../components/primitives/Icon';
import { Text } from '../components/primitives/Text';
import { Button } from '../components/ui/Button';
import { Card, ErrorState, PageHeader, Skeleton } from '../components/ui/Display';
import { Input } from '../components/ui/Field';
import { useToast } from '../components/ui/Toast';
import { keys, useScoringRules } from '../data/hooks';
import { NoteTagsCard } from '../features/notes/NoteTagsCard';
import { invalidate } from '../hooks/useResource';
import { useT } from '../i18n/LocaleProvider';
import { signedPoints } from '../lib/describe';
import { useDescribe } from '../lib/useDescribe';

const LIMIT = 50;

/** One editable number. `text` in the form is what the user typed, which may not be a number yet. */
interface PointsField {
  key: string;
  label: string;
  thesis: number;
  min: number;
}

type Form = Record<string, string>;

const DETAILS: DetailGroup[] = ['budget', 'place', 'propertyType', 'size'];

const toForm = (points: ScoringPoints): Form =>
  Object.fromEntries(
    Object.entries({
      ...points.intents,
      ...Object.fromEntries(DETAILS.map((group) => [`detail_${group}`, points.details[group]])),
      detailsMax: points.detailsMax,
      fastReply: points.fastReply,
    }).map(([key, value]) => [key, String(value)]),
  );

const toPoints = (form: Form, shape: ScoringPoints): ScoringPoints => ({
  intents: Object.fromEntries(Object.keys(shape.intents).map((intent) => [intent, Number(form[intent])])),
  details: Object.fromEntries(DETAILS.map((group) => [group, Number(form[`detail_${group}`])])) as Record<DetailGroup, number>,
  detailsMax: Number(form.detailsMax),
  fastReply: Number(form.fastReply),
});

function isValid(text: string | undefined, min: number): boolean {
  return text !== undefined && /^[-+]?\d+$/.test(text.trim()) && Number(text) >= min && Number(text) <= LIMIT;
}

function PointsEditor({ rules }: { rules: ScoringRules }) {
  const t = useT();
  const ctx = useDescribe();
  const toast = useToast();
  const [form, setForm] = useState<Form>(() => toForm(rules.points));
  const [busy, setBusy] = useState(false);
  const { thesisPoints, canEdit } = rules;

  const intents = Object.entries(thesisPoints.intents) as [IntentCode, number][];
  const intentFields = (sign: 1 | -1 | 0): PointsField[] =>
    intents.filter(([, points]) => Math.sign(points) === sign).map(([intent, points]) => ({ key: intent, label: t(`intent.${intent}`), thesis: points, min: -LIMIT }));
  const groups: { id: string; fields: PointsField[] }[] = [
    { id: 'interest', fields: intentFields(1) },
    { id: 'rejection', fields: intentFields(-1) },
    {
      id: 'details',
      fields: [
        ...DETAILS.map((group) => ({ key: `detail_${group}`, label: t(`reason.detail_${group}`), thesis: thesisPoints.details[group], min: 0 })),
        { key: 'detailsMax', label: t('points.detailsMax'), thesis: thesisPoints.detailsMax, min: 0 },
        { key: 'fastReply', label: t('reason.fast_reply'), thesis: thesisPoints.fastReply, min: 0 },
      ],
    },
    { id: 'neutral', fields: intentFields(0) },
  ];
  const fields = groups.flatMap((group) => group.fields);
  const saved = toForm(rules.points);
  const isDirty = fields.some(({ key }) => form[key] !== saved[key]);
  const isThesis = fields.every(({ key, thesis }) => Number(form[key]) === thesis);
  const canSave = isDirty && fields.every(({ key, min }) => isValid(form[key], min));

  const save = async () => {
    setBusy(true);
    try {
      await api.scoring.saveRules(rules.version, toPoints(form, thesisPoints));
      toast({ message: t('points.saved'), body: t('points.savedNext') });
      invalidate(keys.scoringRules);
    } catch (error) {
      const changed = error instanceof RulesChangedError;
      toast({ tone: 'error', message: t(changed ? 'points.changedByOther' : 'errors.saveFailed') });
      if (changed) invalidate(keys.scoringRules);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Text variant="body6" tone="secondary" className="inline-flex items-start gap-50">
        <Icon icon={InfoIcon} size={16} tone="secondary" className="mt-25" />
        {t('points.info')}
      </Text>
      <div className="grid grid-cols-1 items-start gap-300 lg:grid-cols-2">
        {groups.map(({ id, fields: groupFields }) => (
          <Card key={id} aria-labelledby={`points-${id}`} className="flex flex-col gap-100">
            <Text as="h2" id={`points-${id}`} variant="title2">
              {t(`points.group.${id}.title`)}
            </Text>
            <Text variant="caption5" tone="tertiary">
              {t(`points.group.${id}.body`)}
            </Text>
            <ul className="flex flex-col divide-y divide-border-primary">
              {groupFields.map(({ key, label, thesis, min }) => {
                const text = form[key] ?? '';
                return (
                  <li key={key} className="flex items-center gap-100 py-75">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <Text variant="body5">{label}</Text>
                      {Number(text) !== thesis ? (
                        <Text variant="caption5" tone="tertiary">
                          {t('points.thesis', { points: signedPoints(ctx, thesis) })}
                        </Text>
                      ) : null}
                    </span>
                    {canEdit ? (
                      <Input
                        type="number"
                        inputMode="numeric"
                        min={min}
                        max={LIMIT}
                        step={1}
                        dir="ltr"
                        aria-label={label}
                        value={text}
                        onChange={(e) => setForm((current) => ({ ...current, [key]: e.target.value }))}
                        error={isValid(text, min) ? undefined : t('points.range', { min: ltr(ctx.fmt.number(min)), max: ctx.fmt.number(LIMIT) })}
                        fieldClassName="w-label-col"
                      />
                    ) : (
                      <Text variant="title4" className="tabular">
                        {signedPoints(ctx, Number(text))}
                      </Text>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        ))}
      </div>
      {canEdit ? (
        <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-100 bg-surface-primary py-100">
          <Button variant="tertiary" icon={ArrowCounterClockwiseIcon} disabled={isThesis} onClick={() => setForm(toForm(thesisPoints))}>
            {t('points.useThesis')}
          </Button>
          <Button disabled={!isDirty} onClick={() => setForm(saved)}>
            {t('points.undo')}
          </Button>
          <Button variant="primary" icon={CheckIcon} loading={busy} disabled={!canSave} onClick={() => void save()}>
            {t('points.save')}
          </Button>
        </div>
      ) : null}
    </>
  );
}

/** The points behind the scores. A team leader edits their team's, a broker can only read them. */
export function ScorePointsPage() {
  const t = useT();
  const ctx = useDescribe();
  const { data: rules, error, reload } = useScoringRules();
  const subtitle = !rules
    ? undefined
    : rules.savedAt
      ? t('points.savedBy', { name: rules.savedBy?.[ctx.lang] ?? '', date: ctx.fmt.dayMonth(parse(rules.savedAt)), time: ctx.fmt.time(parse(rules.savedAt)), version: ctx.fmt.number(rules.version) })
      : t('points.thesisInUse');
  return (
    <>
      <PageHeader title={t('points.title')} subtitle={subtitle} />
      {error ? (
        <ErrorState onRetry={reload} />
      ) : !rules ? (
        <div className="grid grid-cols-1 gap-300 lg:grid-cols-2">
          <Skeleton className="h-chart rounded-16" />
          <Skeleton className="h-chart rounded-16" />
        </div>
      ) : (
        <PointsEditor key={rules.version} rules={rules} />
      )}
      <NoteTagsCard />
    </>
  );
}
