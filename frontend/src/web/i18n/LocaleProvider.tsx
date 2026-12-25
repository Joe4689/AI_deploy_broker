import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { createFormatter, type Formatter } from '@/core/format';
import { brand } from '@/core/theme/brand';
import type { Gender, Lang } from '@/core/types';
import { usePreferences } from '../app/PreferencesProvider';
import { i18next } from './i18n';

export type Dir = 'ltr' | 'rtl';
type Vars = Record<string, unknown>;

interface LocaleValue {
  lang: Lang;
  dir: Dir;
  isRtl: boolean;
  /** Broker addressing gender (Arabic `_male` forms). */
  gender: Gender;
  fmt: Formatter;
  setLang: (lang: Lang) => void;
}

const LocaleContext = createContext<LocaleValue | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const { settings, update } = usePreferences();
  const lang = settings.language;
  const dir: Dir = lang === 'ar' ? 'rtl' : 'ltr';

  // Web: switch language, `dir` and `lang` on <html> live. Native would use I18nManager + a reload.
  useEffect(() => {
    if (i18next.language !== lang) void i18next.changeLanguage(lang);
    const root = document.documentElement;
    root.lang = lang === 'ar' ? 'ar-EG' : 'en';
    root.dir = dir;
  }, [lang, dir]);

  const fmt = useMemo(() => createFormatter({ lang, numerals: settings.numerals[lang], priceStyle: settings.priceStyle[lang] }), [lang, settings.numerals, settings.priceStyle]);

  const value = useMemo<LocaleValue>(
    () => ({ lang, dir, isRtl: dir === 'rtl', gender: settings.addressAs, fmt, setLang: (language) => update({ language }) }),
    [lang, dir, settings.addressAs, fmt, update],
  );
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useLocale(): LocaleValue {
  const value = useContext(LocaleContext);
  if (!value) throw new Error('useLocale must be used inside LocaleProvider');
  return value;
}

/**
 * t() bound to the broker's addressing gender. Arabic keys with a `_male` variant switch
 * automatically; English has none and falls back to the base key.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useT() {
  const { t } = useTranslation();
  const { gender, lang } = useLocale();
  return useCallback(
    (key: string, vars: Vars = {}) => t(key, { ...(gender === 'male' ? { context: 'male' } : {}), assistant: brand.assistantName[lang], ...vars }),
    [t, gender, lang],
  );
}

export type TFn = ReturnType<typeof useT>;

/** Key suffix for lead pronouns: "What he's looking for" vs "What she's looking for". */
// eslint-disable-next-line react-refresh/only-export-components
export const pron = (gender: Gender) => (gender === 'female' ? 'her' : 'him');
