import { useState } from 'react';
import { ltr } from '@/core/format';
import type { IntentCode } from '@/core/types';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/Field';
import { useScoringRules } from '../../data/hooks';
import { useT } from '../../i18n/LocaleProvider';
import { signedPoints } from '../../lib/describe';
import { isOwnPoints, isValidPoints, type Meaning } from '../../lib/tagMeaning';
import { useDescribe } from '../../lib/useDescribe';

export function TagMeaning({ value, limit, onChange }: { value: Meaning; limit: number; onChange: (next: Meaning) => void }) {
  const t = useT();
  const ctx = useDescribe();
  const { data: rules } = useScoringRules();
  const [touched, setTouched] = useState(false);
  const intents = Object.entries(rules?.points.intents ?? {}) as [IntentCode, number][];
  const counted = intents.filter(([, points]) => points !== 0).sort(([, a], [, b]) => b - a);
  const range = t('noteTag.range', { min: ltr(ctx.fmt.number(-limit)), max: ctx.fmt.number(limit) });
  const capped = (points: number) => signedPoints(ctx, Math.max(-limit, Math.min(limit, points)));

  if (isOwnPoints(value)) {
    return (
      <div className="flex flex-col gap-75">
        <Input
          label={t('noteTag.ownPoints')}
          helper={range}
          error={touched && !isValidPoints(value.points, limit) ? range : undefined}
          type="number"
          min={-limit}
          max={limit}
          step={1}
          dir="ltr"
          value={value.points}
          onBlur={() => setTouched(true)}
          onChange={(e) => onChange({ points: e.target.value })}
        />
        <Button size="sm" variant="tertiary" className="self-start" onClick={() => onChange({ intent: null })}>
          {t('noteTag.useMeaning')}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-75">
      <Select label={t('noteTag.countsAs')} value={value.intent ?? ''} onChange={(e) => onChange({ intent: (e.target.value || null) as IntentCode | null })}>
        <option value="">{t('noteTag.noMeaning')}</option>
        {counted.map(([intent, points]) => (
          <option key={intent} value={intent}>
            {`${t(`intent.${intent}`)} · ${capped(points)}`}
          </option>
        ))}
      </Select>
      <Button size="sm" variant="tertiary" className="self-start" onClick={() => onChange({ points: '' })}>
        {t('noteTag.setOwn')}
      </Button>
    </div>
  );
}
