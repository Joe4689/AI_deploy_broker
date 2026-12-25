import { useState, type ReactNode } from 'react';
import { useInView } from '../../hooks/misc';
import { useLocale, useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';
import { Text } from '../primitives/Text';
import { Button } from '../ui/Button';
import { Card } from '../ui/Display';

/** Chart card: heading states the question, period and "as of" time. Every chart has a table view. */
export function ChartCard({
  title,
  subtitle,
  table,
  children,
  icon,
  id,
  className,
}: {
  title: ReactNode;
  subtitle: ReactNode;
  table: { columns: string[]; rows: (string | number)[][] };
  children: ReactNode;
  icon?: ReactNode;
  id: string;
  className?: string;
}) {
  const t = useT();
  const [asTable, setAsTable] = useState(false);
  return (
    <Card aria-labelledby={id} className={cn('flex flex-col gap-200', className)}>
      <div className="flex items-end gap-75">
        {icon}
        <div className="flex min-w-0 flex-1 flex-col gap-25">
          <Text as="h2" id={id} variant="title2">
            {title}
          </Text>
          <Text variant="caption5" tone="tertiary">
            {subtitle}
          </Text>
        </div>
        <Button variant="tertiary" size="sm" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}>
          {asTable ? t('common.viewAsChart') : t('common.viewAsTable')}
        </Button>
      </div>
      {asTable ? (
        <table className="w-full text-start">
          <thead>
            <tr className="border-b border-border-primary">
              {table.columns.map((c) => (
                <th key={c} scope="col" className="py-75 text-start text-caption3 text-text-secondary">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, i) => (
              <tr key={i} className="border-b border-border-primary last:border-0">
                {row.map((cell, j) => (
                  <td key={j} className={cn('py-75 text-body6', j === 0 ? 'text-text-secondary' : 'text-text-primary')}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        children
      )}
    </Card>
  );
}

/** Horizontal bars from the start edge, axis from 0, value printed after each bar. */
export function HBarChart({ data, max, labelWidth = 'w-label-col', ariaLabel }: { data: { label: string; value: number; display: string }[]; max?: number; labelWidth?: string; ariaLabel: string }) {
  const [ref, seen] = useInView<HTMLDivElement>();
  const top = max ?? Math.max(1, ...data.map((d) => d.value));
  return (
    <div ref={ref} role="img" aria-label={ariaLabel} className="flex flex-col gap-100">
      {data.map((d) => (
        <div key={d.label} className="flex items-center gap-100">
          <Text variant="body6" tone="secondary" className={cn('shrink-0', labelWidth)}>
            {d.label}
          </Text>
          <div className="flex min-w-0 flex-1 items-center gap-100">
            <div
              className="h-bar20 rounded-4 bg-surface-info transition-[width] duration-600 ease-brand motion-reduce:transition-none"
              style={{ width: seen ? `${(d.value / top) * 85}%` : '0%' }}
            />
            <Text variant="body4" className="tabular whitespace-nowrap">
              {d.display}
            </Text>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Vertical bars with a target line. Mirrors in RTL (first day on the right, axis on the right).
 * Bars under target use the success color.
 */
export function VBarChart({
  data,
  max,
  target,
  ticks,
  ariaLabel,
}: {
  data: { label: string; value: number | null; display: string; emptyLabel?: string }[];
  max: number;
  target: number;
  ticks: { value: number; label: string }[];
  ariaLabel: string;
}) {
  const { isRtl } = useLocale();
  const [ref, seen] = useInView<HTMLDivElement>();
  const W = 560;
  const H = 160;
  const axisW = 44;
  const top = 16;
  const plotW = W - axisW;
  const y = (v: number) => top + (H - top) * (1 - v / max);
  const order = isRtl ? [...data].reverse() : data;
  const slot = plotW / order.length;
  const barW = Math.min(36, slot * 0.5);
  const plotX = isRtl ? 0 : axisW;
  const axisX = isRtl ? plotW + 8 : axisW - 8;
  return (
    <div ref={ref} className="w-full">
      <svg viewBox={`0 0 ${W} ${H + 28}`} role="img" aria-label={ariaLabel} className="block h-auto w-full overflow-visible">
        {ticks.map((tick) => (
          <g key={tick.value}>
            <text x={axisX} y={y(tick.value) + 4} textAnchor={isRtl ? 'start' : 'end'} className="fill-text-tertiary text-caption5">
              {tick.label}
            </text>
          </g>
        ))}
        {order.map((d, i) => {
          const cx = plotX + slot * i + slot / 2;
          if (d.value === null) {
            return (
              <g key={d.label}>
                <text x={cx} y={y(target / 2)} textAnchor="middle" className="fill-text-tertiary text-caption5">
                  {d.emptyLabel}
                </text>
                <text x={cx} y={H + 20} textAnchor="middle" className="fill-text-secondary text-caption4">
                  {d.label}
                </text>
              </g>
            );
          }
          const h = seen ? H - y(d.value) : 0;
          const under = d.value <= target;
          return (
            <g key={d.label}>
              <rect x={cx - barW / 2} y={H - h} width={barW} height={h} rx={4} className={cn(under ? 'fill-surface-success' : 'fill-surface-info', 'transition-all duration-600 ease-brand motion-reduce:transition-none')} />
              <text x={cx} y={y(d.value) - 6} textAnchor="middle" className={cn('text-caption3', under ? 'fill-text-success' : 'fill-text-primary')}>
                {d.display}
              </text>
              <text x={cx} y={H + 20} textAnchor="middle" className="fill-text-secondary text-caption4">
                {d.label}
              </text>
            </g>
          );
        })}
        <line x1={plotX} x2={plotX + plotW} y1={y(target)} y2={y(target)} strokeWidth={1.5} className="stroke-action-warning" />
        <line x1={plotX} x2={plotX + plotW} y1={H} y2={H} strokeWidth={1} className="stroke-border-primary" />
      </svg>
    </div>
  );
}
