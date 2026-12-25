/**
 * Proves the "no hardcoded values" rule (spec §10) by grepping the source:
 * colors, spacing, font sizes, physical left/right, the product name and visible strings.
 * Run with `npm run check:hardcoded`. Exits 1 when something is found.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const src = join(root, 'src');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const files = walk(src).filter((f) => /\.(ts|tsx)$/.test(f) && !f.includes(`${sep}test${sep}`) && !/\.test\.tsx?$/.test(f));
const rel = (f: string) => relative(root, f).split(sep).join('/');

interface Rule {
  name: string;
  pattern: RegExp;
  skip?: (file: string) => boolean;
}

const isDev = (f: string) => f.includes('/pages/dev/');
const rules: Rule[] = [
  // Colors live only in the palette.
  { name: 'hex color', pattern: /#[0-9a-fA-F]{3,8}\b(?!['"]\s*:)/, skip: (f) => f.endsWith('core/theme/palette.ts') },
  { name: 'rgb() color', pattern: /\brgba?\(/, skip: (f) => f.endsWith('core/theme/palette.ts') },
  // Spacing and font sizes come from the scales (arbitrary px values are not allowed).
  { name: 'arbitrary px value', pattern: /-\[\d+(\.\d+)?px\]/ },
  { name: 'arbitrary font size', pattern: /\btext-\[\d/ },
  { name: 'loose font weight', pattern: /\bfont-(thin|light|normal|medium|semibold|bold|extrabold|black)\b/ },
  // Logical properties only (left/right live in the .center-x helper in index.css).
  { name: 'physical left/right utility', pattern: /\b(ml|mr|pl|pr|left|right|rounded-[lr]|border-[lr]|text-left|text-right)-?\d*\b(?=[\s'"`])/, skip: (f) => isDev(f) || f.includes('/i18n/locales/') },
  // The product name comes from brand.ts.
  { name: 'brand name literal', pattern: /BrokerIQ/, skip: (f) => f.endsWith('core/theme/brand.ts') || f.includes('/mocks/') || f.endsWith('core/mocks/db.ts') },
  // Visible English text in JSX must go through t() (dev screens are developer-facing).
  { name: 'JSX text literal', pattern: />\s*[A-Za-z][A-Za-z ,.'!?-]{2,}\s*</, skip: (f) => isDev(f) || !f.endsWith('.tsx') },
  { name: 'JSX text line', pattern: /^\s*[A-Z][a-z]+( [A-Za-z',]+)+[.!?]?$/, skip: (f) => isDev(f) || !f.endsWith('.tsx') },
];

let problems = 0;
for (const file of files) {
  const path = rel(file);
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return;
    for (const rule of rules) {
      if (rule.skip?.(path)) continue;
      if (rule.pattern.test(line)) {
        problems += 1;
        console.log(`${path}:${i + 1}  ${rule.name}  ${trimmed.slice(0, 120)}`);
      }
    }
  });
}

if (problems > 0) {
  console.log(`\n${problems} hardcoded value(s) found.`);
  process.exit(1);
}
console.log(`check-hardcoded: ${files.length} files clean (colors, spacing, font sizes, left/right, brand name, JSX strings).`);
