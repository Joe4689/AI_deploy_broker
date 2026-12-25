import { useMemo } from 'react';
import { useProjects } from '../data/hooks';
import { useNow } from '../hooks/misc';
import { useLocale, useT } from '../i18n/LocaleProvider';
import type { DescribeCtx } from './describe';

export function useDescribe(): DescribeCtx {
  const t = useT();
  const { fmt, lang } = useLocale();
  const now = useNow();
  const projects = useProjects();
  return useMemo(() => ({ t, fmt, lang, now, projects }), [t, fmt, lang, now, projects]);
}
