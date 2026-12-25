import type { Gender, Lang } from '../types';
import { brand } from '../theme/brand';
import { ar } from './locales/ar';
import { en } from './locales/en';

export const resources = { en, ar } as const;

type Tree = { [key: string]: string | Tree };

function lookup(tree: Tree, path: string): string | Tree | undefined {
  let node: string | Tree | undefined = tree;
  for (const part of path.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined;
    node = node[part];
  }
  return node;
}

export interface TranslateOptions {
  /** Broker gender for `_male` variants. */
  broker?: Gender;
  /** A number selects the plural form; a string is only interpolated. */
  count?: number | string;
  [key: string]: string | number | undefined;
}

/**
 * Minimal translator for core code (mock Copilot answers, drafts). The web app uses i18next
 * with the same resources and rules: `_male` context, plural suffixes, `{{var}}` interpolation.
 */
export function translate(lang: Lang, key: string, options: TranslateOptions = {}): string {
  const tree = resources[lang] as unknown as Tree;
  const candidates: string[] = [];
  const plural = typeof options.count === 'number' ?new Intl.PluralRules(lang === 'ar' ? 'ar-EG' : 'en-US').select(options.count) : null;
  if (options.broker) {
    if (plural) candidates.push(`${key}_${options.broker}_${plural}`);
    candidates.push(`${key}_${options.broker}`);
  }
  if (plural) candidates.push(`${key}_${plural}`, `${key}_other`);
  candidates.push(key);
  let template: string | undefined;
  for (const candidate of candidates) {
    const value = lookup(tree, candidate);
    if (typeof value === 'string') {
      template = value;
      break;
    }
  }
  if (template === undefined) return key;
  const vars: Record<string, string | number | undefined> = { assistant: brand.assistantName[lang], ...options };
  return template.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(vars[name] ?? ''));
}
