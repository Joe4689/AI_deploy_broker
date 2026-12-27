import { CheckCircleIcon, NotePencilIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { createFormatter, ltr } from '@/core/format';
import type { Gender, Lang, Numerals, PriceStyle, ThemePreference } from '@/core/types';
import { usePreferences } from '../app/PreferencesProvider';
import { Ltr } from '../components/primitives/Bidi';
import { Icon } from '../components/primitives/Icon';
import { Text } from '../components/primitives/Text';
import { LinkButton } from '../components/ui/Button';
import { SegmentedControl, Toggle } from '../components/ui/Controls';
import { Card, ErrorState, PageHeader, Skeleton, Tag } from '../components/ui/Display';
import { useToast } from '../components/ui/Toast';
import { useWhatsApp } from '../data/hooks';
import { invalidate } from '../hooks/useResource';
import { useLocale, useT } from '../i18n/LocaleProvider';
import { useTheme } from '../theme/ThemeProvider';

function Setting({ label, help, children, id }: { label: string; help?: string; children: React.ReactNode; id: string }) {
  return (
    <div className="flex flex-col gap-75">
      <Text as="h3" id={id} variant="title4">
        {label}
      </Text>
      {children}
      {help ? (
        <Text variant="caption5" tone="tertiary">
          {help}
        </Text>
      ) : null}
    </div>
  );
}

export function SettingsPage() {
  const t = useT();
  const { lang, fmt } = useLocale();
  const toast = useToast();
  const { settings, update } = usePreferences();
  const { preference, setPreference } = useTheme();
  const whatsapp = useWhatsApp();
  const saved = () => toast({ message: t('settings.saved') });
  const sample = (style: PriceStyle) => createFormatter({ lang, numerals: settings.numerals[lang], priceStyle: style }).price(6_400_000);

  return (
    <>
      <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />
      <div className="grid grid-cols-1 items-start gap-300 lg:grid-cols-2">
        <div className="flex flex-col gap-300">
          <Card aria-labelledby="lang-title" className="flex flex-col gap-200">
            <Text as="h2" id="lang-title" variant="title2">
              {t('settings.langRegion')}
            </Text>
            <Setting id="set-lang" label={t('settings.appLanguage')} help={t('settings.langHelp')}>
              <SegmentedControl<Lang>
                label={t('settings.appLanguage')}
                value={lang}
                onChange={(language) => {
                  update({ language });
                  saved();
                }}
                options={[
                  { value: 'en', label: t('settings.english'), lang: 'en' },
                  { value: 'ar', label: t('settings.arabic'), lang: 'ar' },
                ]}
              />
            </Setting>
            <Setting id="set-numbers" label={t('settings.numbers')} help={t('settings.numbersHelp')}>
              <SegmentedControl<Numerals>
                label={t('settings.numbers')}
                value={settings.numerals[lang]}
                onChange={(n) => {
                  update({ numerals: { [lang]: n } });
                  saved();
                }}
                options={[
                  { value: 'latn', label: <Ltr>1 2 3</Ltr> },
                  { value: 'arab', label: <bdi lang="ar">١ ٢ ٣</bdi> },
                ]}
              />
            </Setting>
            <Setting id="set-prices" label={t('settings.prices')}>
              <SegmentedControl<PriceStyle>
                label={t('settings.prices')}
                value={settings.priceStyle[lang]}
                onChange={(p) => {
                  update({ priceStyle: { [lang]: p } });
                  saved();
                }}
                options={[
                  { value: 'short', label: <bdi>{sample('short')}</bdi> },
                  { value: 'words', label: <bdi>{sample('words')}</bdi> },
                ]}
              />
            </Setting>
          </Card>
          <Card aria-labelledby="look-title" className="flex flex-col gap-200">
            <Text as="h2" id="look-title" variant="title2">
              {t('settings.appearance')}
            </Text>
            <Setting id="set-theme" label={t('settings.theme')}>
              <SegmentedControl<ThemePreference>
                label={t('settings.theme')}
                value={preference}
                onChange={(theme) => {
                  setPreference(theme);
                  saved();
                }}
                options={[
                  { value: 'light', label: t('settings.light') },
                  { value: 'dark', label: t('settings.dark') },
                  { value: 'system', label: t('settings.system') },
                ]}
              />
            </Setting>
            <Setting id="set-address" label={t('settings.addressAs')} help={t('settings.addressHelp')}>
              <SegmentedControl<Gender>
                label={t('settings.addressAs')}
                value={settings.addressAs}
                onChange={(addressAs) => {
                  update({ addressAs });
                  invalidate('copilot');
                  saved();
                }}
                options={[
                  { value: 'female', label: t('settings.female') },
                  { value: 'male', label: t('settings.male') },
                ]}
              />
            </Setting>
          </Card>
        </div>
        <div className="flex flex-col gap-300">
          <Card aria-labelledby="points-title" className="flex flex-col items-start gap-100">
            <Text as="h2" id="points-title" variant="title2">
              {t('points.title')}
            </Text>
            <Text variant="body6" tone="secondary">
              {t('points.subtitleLink')}
            </Text>
            <LinkButton to="/points" size="sm">
              {t('points.open')}
            </LinkButton>
          </Card>
          <Card aria-labelledby="notif-title" className="flex flex-col gap-200">
            <Text as="h2" id="notif-title" variant="title2">
              {t('settings.notifications')}
            </Text>
            <Toggle checked={settings.notifications.hotLead} onChange={(v) => { update({ notifications: { hotLead: v } }); saved(); }} label={t('settings.notif.hot')} helper={t('settings.notif.hotHelp')} />
            <hr className="border-border-primary" />
            <Toggle checked={settings.notifications.newLead} onChange={(v) => { update({ notifications: { newLead: v } }); saved(); }} label={t('settings.notif.newLead')} helper={t('settings.notif.newLeadHelp')} />
            <hr className="border-border-primary" />
            <Toggle checked={settings.notifications.visitReminders} onChange={(v) => { update({ notifications: { visitReminders: v } }); saved(); }} label={t('settings.notif.visits')} helper={t('settings.notif.visitsHelp')} />
            <hr className="border-border-primary" />
            <Toggle
              checked={settings.notifications.quietHours}
              onChange={(v) => { update({ notifications: { quietHours: v } }); saved(); }}
              label={t('settings.notif.quiet', { from: fmt.time(new Date(2026, 0, 1, 23)), to: fmt.time(new Date(2026, 0, 1, 8)) })}
              helper={t('settings.notif.quietHelp')}
            />
          </Card>
          <Card aria-labelledby="wa-title" className="flex flex-col gap-200">
            <Text as="h2" id="wa-title" variant="title2">
              {t('settings.whatsapp')}
            </Text>
            {whatsapp.error ? (
              <ErrorState bare onRetry={whatsapp.reload} />
            ) : !whatsapp.data ? (
              <Skeleton className="h-800" />
            ) : !whatsapp.data.connected ? (
              <div className="flex flex-col gap-100">
                <div className="flex items-center gap-75 rounded-8 bg-surface-warning-subtle px-200 py-100">
                  <Icon icon={WarningCircleIcon} size={18} tone="warning" />
                  <Text variant="body5" tone="warning">
                    {t('settings.notConnected')}
                  </Text>
                </div>
                <Text variant="body6" tone="secondary">
                  {t('settings.noTemplates')}
                </Text>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-75 rounded-8 bg-surface-success-subtle px-200 py-100">
                  <Icon icon={CheckCircleIcon} size={18} tone="success" />
                  <Text variant="body5" tone="success">
                    {t('settings.connected', { phone: ltr(fmt.phone(whatsapp.data.phone)) })}
                  </Text>
                </div>
                <Text variant="body6" tone="secondary">
                  {t('settings.templatesHelp', { hours: fmt.number(24) })}
                </Text>
                <ul className="flex flex-col divide-y divide-border-primary">
                  {whatsapp.data.templates.map((tpl) => (
                    <li key={tpl.id} className="flex items-center gap-100 py-100">
                      <Icon icon={NotePencilIcon} size={18} tone="secondary" />
                      <Text variant="body5" className="flex-1">
                        {tpl.name[lang]}
                      </Text>
                      <Tag tone={tpl.status === 'approved' ? 'success' : 'neutral'}>{tpl.status === 'approved' ? t('settings.approved') : t('settings.pending')}</Tag>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
