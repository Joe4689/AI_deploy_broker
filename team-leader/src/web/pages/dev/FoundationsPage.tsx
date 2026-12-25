import { ArrowRightIcon, CalendarBlankIcon, CaretRightIcon, PaperPlaneRightIcon, PhoneIcon, SparkleIcon } from '@phosphor-icons/react';
import { createFormatter } from '@/core/format';
import { tokens, type ThemeMode } from '@/core/theme/tokens';
import { radius, space, text, type TextVariant } from '@/core/theme/scale';
import { Ltr } from '../../components/primitives/Bidi';
import { Icon } from '../../components/primitives/Icon';
import { Text } from '../../components/primitives/Text';
import { Card, PageHeader } from '../../components/ui/Display';
import { useT } from '../../i18n/LocaleProvider';
import { cn } from '../../lib/cn';

const kebab = (v: string) => v.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

function Swatches({ mode }: { mode: ThemeMode }) {
  return (
    <div className="flex flex-col gap-200">
      {Object.entries(tokens[mode]).map(([group, entries]) => (
        <div key={group} className="flex flex-col gap-75">
          <Text variant="caption3" tone="secondary">
            {group}
          </Text>
          <div className="grid grid-cols-2 gap-75 sm:grid-cols-3">
            {Object.entries(entries).map(([key, value]) => (
              <div key={key} className="flex items-center gap-75">
                <span className="size-avatar-sm shrink-0 rounded-8 border border-border-primary" style={{ background: `var(--${group}-${kebab(key)})` }} />
                <span className="flex min-w-0 flex-col">
                  <Text variant="caption4" truncate>
                    {group}.{key}
                  </Text>
                  <Text variant="caption5" tone="tertiary">
                    <Ltr>{String(value)}</Ltr>
                  </Text>
                </span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Specimen({ dir, lang }: { dir: 'ltr' | 'rtl'; lang: 'en' | 'ar' }) {
  const sample = lang === 'ar' ? 'صباح الخير يا مريم' : 'Good morning, Mariam';
  return (
    <div dir={dir} lang={lang} className="flex flex-col gap-75">
      {(Object.keys(text) as TextVariant[]).map((v) => (
        <div key={v} className="flex items-baseline gap-100">
          <Text variant="caption5" tone="tertiary" className="w-label-col shrink-0">
            {v}
          </Text>
          <Text variant={v} truncate>
            {sample}
          </Text>
        </div>
      ))}
    </div>
  );
}

/** Dev screen: tokens in both modes, scales, type in both directions, bidi and number checks. */
export function FoundationsPage() {
  const t = useT();
  const en = createFormatter({ lang: 'en', numerals: 'latn', priceStyle: 'short' });
  const ar = createFormatter({ lang: 'ar', numerals: 'arab', priceStyle: 'words' });
  const date = new Date(2026, 10, 29, 10, 42);
  return (
    <>
      <PageHeader title={t('settings.devFoundations')} subtitle="src/core/theme · tokens.ts · scale.ts · palette.ts · brand.ts" />
      <div className="grid grid-cols-1 gap-300 xl:grid-cols-2">
        {(['light', 'dark'] as ThemeMode[]).map((mode) => (
          <section key={mode} data-theme={mode} className="rounded-16 border border-border-primary bg-surface-primary p-300 text-text-primary">
            <Text as="h2" variant="heading6" className="mb-200">
              {mode}
            </Text>
            <Swatches mode={mode} />
          </section>
        ))}
      </div>
      <Card className="flex flex-col gap-200">
        <Text as="h2" variant="heading6">
          spacing · radius
        </Text>
        <div className="flex flex-col gap-50">
          {Object.entries(space).map(([k, v]) => (
            <div key={k} className="flex items-center gap-100">
              <Text variant="caption5" tone="tertiary" className="w-label-col">
                spacing/{k} · {v}
              </Text>
              <span className="h-100 rounded-2 bg-action-primary" style={{ width: v }} />
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-200">
          {Object.entries(radius).map(([k, v]) => (
            <div key={k} className="flex flex-col items-center gap-50">
              <span className="size-control border-2 border-action-primary bg-surface-info-subtle" style={{ borderRadius: v }} />
              <Text variant="caption5" tone="tertiary">
                radius/{k}
              </Text>
            </div>
          ))}
        </div>
      </Card>
      <div className="grid grid-cols-1 gap-300 xl:grid-cols-2">
        <Card>
          <Specimen dir="ltr" lang="en" />
        </Card>
        <Card>
          <Specimen dir="rtl" lang="ar" />
        </Card>
      </div>
      <div className="grid grid-cols-1 gap-300 xl:grid-cols-2">
        {(['ltr', 'rtl'] as const).map((dir) => (
          <Card key={dir} className="flex flex-col gap-100">
            <div dir={dir} className="flex flex-col gap-100">
              <Text variant="title3">{dir === 'rtl' ? 'اتجاه من اليمين للشمال' : 'Left to right'}</Text>
              <span className="flex items-center gap-100">
                <Icon icon={PhoneIcon} tone="default" />
                <Icon icon={CalendarBlankIcon} tone="default" />
                <span className="inline-flex gap-100">
                  {[CaretRightIcon, ArrowRightIcon, PaperPlaneRightIcon].map((glyph, i) => (
                    <Icon key={i} icon={glyph} tone="info" className={cn(dir === 'rtl' && '-scale-x-100')} />
                  ))}
                </span>
                <Icon icon={SparkleIcon} tone="ai" weight="duotone" />
              </span>
              <Text as="p" variant="body3">
                {dir === 'rtl' ? (
                  <>
                    رقم العميل <Ltr>+20 100 123 4567</Ltr> وميزانيته <bdi>{ar.priceRange(6_000_000, 7_000_000)}</bdi>
                  </>
                ) : (
                  <>
                    Lead phone <Ltr>+20 100 123 4567</Ltr>, budget <bdi>{en.priceRange(6_000_000, 7_000_000)}</bdi>
                  </>
                )}
              </Text>
              <Text as="p" variant="body3" dir="auto" className="text-start">
                el se3r 3aly shwaya, fe 7aga a2al men keda?
              </Text>
              <div className="h-75 w-full overflow-hidden rounded-full bg-surface-secondary-subtle">
                <div className="h-full w-2/3 rounded-full bg-action-primary" />
              </div>
            </div>
          </Card>
        ))}
      </div>
      <Card className="flex flex-col gap-100">
        <Text as="h2" variant="heading6">
          formatNumber · formatPrice · formatTime · formatRelative
        </Text>
        <table className="w-full">
          <tbody>
            {[
              ['number', en.number(1279), ar.number(1279)],
              ['decimal', en.number(6.4, 1), ar.number(6.4, 1)],
              ['price short', en.price(6_400_000), createFormatter({ lang: 'ar', numerals: 'arab', priceStyle: 'short' }).price(6_400_000)],
              ['price words', createFormatter({ lang: 'en', numerals: 'latn', priceStyle: 'words' }).price(6_400_000), ar.price(6_400_000)],
              ['range', en.priceRange(6_000_000, 7_000_000), ar.priceRange(6_000_000, 7_000_000)],
              ['time', en.time(date), ar.time(date)],
              ['date', en.longDate(date), ar.longDate(date)],
              ['relative', en.relative(new Date(2026, 10, 29, 10, 30), date), ar.relative(new Date(2026, 10, 29, 10, 30), date)],
              ['duration', en.duration(3 * 3_600_000), ar.duration(3 * 3_600_000)],
              ['min/sec', en.minSec(400), ar.minSec(400)],
              ['percent', en.percent(0.94), ar.percent(0.94)],
              ['area', en.area(165), ar.area(165)],
            ].map(([k, a, b]) => (
              <tr key={k} className="border-b border-border-primary last:border-0">
                <td className="py-50 text-caption5 text-text-tertiary">{k}</td>
                <td className="py-50 text-body6">
                  <bdi>{a}</bdi>
                </td>
                <td className="py-50 text-body6" dir="rtl" lang="ar">
                  {b}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
