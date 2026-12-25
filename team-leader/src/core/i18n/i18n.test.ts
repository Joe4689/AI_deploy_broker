import { describe, expect, it } from 'vitest';
import { translate } from './index';
import { ar } from './locales/ar';
import { en } from './locales/en';

type Tree = { [key: string]: string | Tree };
const SUFFIX = /_(male|female|zero|one|two|few|many|other)$/;

function baseKeys(tree: Tree, prefix = ''): Set<string> {
  const out = new Set<string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = `${prefix}${key.replace(SUFFIX, '').replace(SUFFIX, '')}`;
    if (typeof value === 'string') out.add(path);
    else for (const k of baseKeys(value, `${path}.`)) out.add(k);
  }
  return out;
}

describe('translations', () => {
  it('has an Arabic string for every English key', () => {
    const enKeys = baseKeys(en as unknown as Tree);
    const arKeys = baseKeys(ar as unknown as Tree);
    const missing = [...enKeys].filter((k) => !arKeys.has(k));
    expect(missing).toEqual([]);
  });

  it('uses the masculine form for male brokers and plural forms in Arabic', () => {
    expect(translate('ar', 'common.callNow')).toBe('اتصلي دلوقتي');
    expect(translate('ar', 'common.callNow', { broker: 'male' })).toBe('اتصل دلوقتي');
    expect(translate('ar', 'agenda.items', { count: 2 })).toBe('مهمتين');
    expect(translate('ar', 'agenda.items', { count: 3, n: '٣' })).toBe('٣ مهام');
  });
});
