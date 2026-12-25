import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { resources } from '@/core/i18n';
import { brand } from '@/core/theme/brand';
import type { Lang } from '@/core/types';

/** i18next over the shared core resources. Every visible string goes through t(). */
export function initI18n(lang: Lang) {
  void i18next.use(initReactI18next).init({
    resources: { en: { translation: resources.en }, ar: { translation: resources.ar } },
    lng: lang,
    fallbackLng: 'en',
    interpolation: { escapeValue: false, defaultVariables: { assistant: brand.assistantName[lang] } },
    returnNull: false,
    react: { useSuspense: false },
  });
  return i18next;
}

export { i18next };
