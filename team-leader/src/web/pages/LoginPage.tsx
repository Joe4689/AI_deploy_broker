import { GlobeIcon, MoonIcon, SignInIcon, SparkleIcon, SunIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { ApiError } from '@/core/api';
import { brand } from '@/core/theme/brand';
import { useAuth } from '../app/AuthProvider';
import { Icon } from '../components/primitives/Icon';
import { Text } from '../components/primitives/Text';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Display';
import { Input } from '../components/ui/Field';
import { IconButton } from '../components/ui/IconButton';
import { useLocale, useT } from '../i18n/LocaleProvider';
import { useTheme } from '../theme/ThemeProvider';

export function LoginPage() {
  const t = useT();
  const { lang, setLang } = useLocale();
  const { mode, setPreference } = useTheme();
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const next: typeof fieldErrors = {};
    if (!email.trim()) next.email = t('auth.emailRequired');
    if (!password) next.password = t('auth.passwordRequired');
    setFieldErrors(next);
    setFormError(null);
    if (next.email || next.password) return;

    setBusy(true);
    try {
      await signIn(email.trim(), password);
    } catch (error) {
      // 400 = the backend rejected the input shape (e.g. a too-short password): still a wrong login
      if (error instanceof ApiError && (error.status === 401 || error.status === 400)) {
        setFormError(t('auth.invalidCredentials'));
      } else {
        setFormError(t('auth.genericError'));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-surface-primary px-200 py-300">
      <header className="mx-auto flex w-full max-w-modal items-center justify-between gap-100">
        <span className="flex items-center gap-100">
          <span className="inline-flex size-avatar-sm items-center justify-center rounded-8 bg-action-primary">
            <Icon icon={SparkleIcon} size={18} tone="inverted" weight="fill" />
          </span>
          <Text variant="title1">{brand.name}</Text>
        </span>
        <div className="flex items-center gap-75">
          <Button
            size="sm"
            variant="tertiary"
            icon={GlobeIcon}
            onClick={() => setLang(lang === 'en' ? 'ar' : 'en')}
          >
            {t('auth.toggleLang')}
          </Button>
          <IconButton
            icon={mode === 'dark' ? SunIcon : MoonIcon}
            label={mode === 'dark' ? t('auth.toggleThemeLight') : t('auth.toggleThemeDark')}
            variant="outline"
            onClick={() => setPreference(mode === 'dark' ? 'light' : 'dark')}
          />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-modal flex-1 flex-col justify-center py-400">
        <Card className="flex flex-col gap-300 p-400">
          <div className="flex flex-col gap-50">
            <Text as="h1" variant="heading4">
              {t('auth.title')}
            </Text>
            <Text as="p" variant="body6" tone="secondary">
              {t('auth.subtitle')}
            </Text>
          </div>

          {formError ? (
            <div role="alert" className="flex items-start gap-75 rounded-8 bg-surface-error-subtle px-200 py-100">
              <Icon icon={WarningCircleIcon} size={18} tone="error" className="mt-25 shrink-0" />
              <Text variant="body6" tone="error">
                {formError}
              </Text>
            </div>
          ) : null}

          <form
            noValidate
            className="flex flex-col gap-200"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <Input
              label={t('auth.email')}
              type="email"
              autoComplete="email"
              dir="ltr"
              className="text-start"
              placeholder={t('auth.emailPlaceholder')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={fieldErrors.email}
            />
            <Input
              label={t('auth.password')}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={fieldErrors.password}
            />
            <Button type="submit" variant="primary" full icon={SignInIcon} loading={busy}>
              {t('auth.submit')}
            </Button>
          </form>
        </Card>
      </main>
    </div>
  );
}
