import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react';
import { useLocale, useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';
import { Text } from '../primitives/Text';
import { Button } from './Button';

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  const t = useT();
  const { fmt } = useLocale();
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <nav aria-label={t('leads.pages')} className="flex flex-wrap items-center gap-100">
      <Text variant="caption2" tone="secondary" className="flex-1">
        {t('leads.pagination', { from: fmt.number(from), to: fmt.number(to), total: fmt.number(total) })}
      </Text>
      <Button size="sm" icon={CaretLeftIcon} iconDirectional disabled={page <= 1} onClick={() => onPage(page - 1)}>
        {t('common.previous')}
      </Button>
      <Button size="sm" icon={CaretRightIcon} iconDirectional disabled={page >= pages} onClick={() => onPage(page + 1)}>
        {t('common.next')}
      </Button>
    </nav>
  );
}

export interface DayOption {
  date: Date;
  muted?: boolean;
  sub?: string;
  disabled?: boolean;
}

/** Day strip (DatePicker): weekday + date. Weekend days are muted. */
export function DayStrip({ days, selected, onSelect, label, size = 'md', dark }: { days: DayOption[]; selected: Date | null; onSelect: (date: Date) => void; label: string; size?: 'md' | 'lg'; dark?: boolean }) {
  const { fmt } = useLocale();
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-7 gap-75">
      {days.map((day) => {
        const isSelected = selected !== null && day.date.toDateString() === selected.toDateString();
        return (
          <button
            key={day.date.toISOString()}
            type="button"
            role="radio"
            aria-checked={isSelected}
            disabled={day.disabled}
            onClick={() => onSelect(day.date)}
            className={cn(
              'flex min-w-0 flex-col items-center gap-25 rounded-12 border transition-colors duration-200 ease-brand disabled:cursor-not-allowed disabled:opacity-50',
              size === 'lg' ? 'px-75 py-100' : 'px-50 py-75',
              isSelected
                ? dark
                  ? 'border-surface-inverted bg-surface-inverted text-text-inverted'
                  : 'border-action-primary bg-action-primary text-text-inverted'
                : 'border-border-primary bg-surface-secondary hover:bg-surface-primary-hover',
            )}
          >
            <Text variant="caption5" tone={isSelected ? 'inverted' : day.muted ? 'tertiary' : 'secondary'}>
              {fmt.weekday(day.date)}
            </Text>
            <Text variant={size === 'lg' ? 'body1' : 'heading6'} tone={isSelected ? 'inverted' : day.muted ? 'tertiary' : 'primary'}>
              {fmt.number(day.date.getDate())}
            </Text>
            {day.sub ? (
              <Text variant="caption5" tone={isSelected ? 'inverted' : 'tertiary'} truncate className="max-w-full">
                {day.sub}
              </Text>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
