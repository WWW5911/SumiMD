import { t } from './i18n';

/**
 * Task 86: style templates. A template is a set of design-token values (tokens.css) — `tokens` for both schemes,
 * `light` and `dark` for one — applied as one <style> after tokens.css, so Settings (Task 88, inline on <html>) still
 * win over it. The built-ins live here; own templates are JSON files in data\styles\ that the host reads and sends as
 * text. Only whitelisted variables with a plain value (a colour, a font list, a number, a length) get through — never
 * raw CSS — so a template can't fetch, inject markup or hide the review; then the guard rails check contrast.
 * Windows High Contrast (forced colours) overrides any template by itself; templates can't touch motion.
 */
export type Tokens = Record<string, string>;
export interface StyleTemplate { id: string; name: string; tokens: Tokens; light: Tokens; dark: Tokens }
export interface StyleFile { file: string; text: string }

const FONTS = ['--font-read', '--font-display', '--font-ui', '--font-mono'];
const SIZES: Record<string, [string, number, number]> = { '--text': ['px', 12, 28], '--leading': ['', 1.2, 2.4], '--measure': ['rem', 20, 80], '--radius': ['px', 0, 16] };
const COLORS = ['--bg', '--surface', '--fg', '--muted', '--rule', '--code-bg', '--accent', '--mark', '--find', '--find-line', '--find-current', '--find-current-fg', '--changed',
  '--alert-note', '--alert-tip', '--alert-important', '--alert-warning', '--alert-caution',
  '--syn-keyword', '--syn-string', '--syn-number', '--syn-comment', '--syn-type', '--syn-def', '--syn-property', '--syn-meta', '--syn-invalid'];

const FAMILY = String.raw`(?:"[^"\\<>;{}()]{1,80}"|[A-Za-z][A-Za-z0-9 -]{0,60})`;
const FONT_LIST = new RegExp(String.raw`^\s*${FAMILY}\s*(?:,\s*${FAMILY}\s*){0,9}$`);
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB = /^rgba?\(\s*\d{1,3}(?:\s*,\s*|\s+)\d{1,3}(?:\s*,\s*|\s+)\d{1,3}(?:\s*[,/]\s*(?:0|1|0?\.\d+|\d{1,3}%))?\s*\)$/i;

/** A whitelisted variable's value, or null: unknown names, url(), expression(), @import, markup… are all dropped. */
export function cleanToken(name: string, value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  if (FONTS.includes(name)) return FONT_LIST.test(v) ? v : null;
  if (COLORS.includes(name)) return HEX.test(v) || RGB.test(v) ? v : null;
  const size = SIZES[name];
  if (size) {
    const m = new RegExp(`^(\\d+(?:\\.\\d+)?)${size[0]}$`).exec(v);
    return m && +m[1] >= size[1] && +m[1] <= size[2] ? v : null;
  }
  return null;
}

const cleanSet = (o: unknown): Tokens => {
  const out: Tokens = {};
  if (o && typeof o === 'object' && !Array.isArray(o))
    for (const [k, v] of Object.entries(o)) {
      const c = cleanToken(k, v);
      if (c !== null) out[k] = c;
    }
  return out;
};

// The guarded tokens' own values (tokens.css; tests/style.test.ts keeps them in step).
export const BASE: Record<'light' | 'dark', Tokens> = {
  light: { '--bg': '#fbfaf7', '--fg': '#1f1d1a', '--muted': '#625d55', '--accent': '#0b6b61', '--alert-note': '#0b6b61', '--alert-tip': '#2d6b31', '--alert-caution': '#b3361b' },
  dark: { '--bg': '#141517', '--fg': '#e8e4dc', '--muted': '#a39d92', '--accent': '#5cc8b8', '--alert-note': '#5cc8b8', '--alert-tip': '#7fc77f', '--alert-caution': '#f08a6c' },
};

/** [r, g, b, a] of a hex or rgb() colour. */
function rgba(c: string): [number, number, number, number] | null {
  if (HEX.test(c)) {
    let h = c.slice(1);
    if (h.length <= 4) h = [...h].map((x) => x + x).join('');
    const n = h.match(/../g)!.map((x) => parseInt(x, 16));
    return [n[0], n[1], n[2], n.length > 3 ? n[3] / 255 : 1];
  }
  const m = /\((.*)\)/.exec(c);
  if (!m) return null;
  const p = m[1].split(/[\s,/]+/).filter(Boolean);
  const a = p[3] === undefined ? 1 : p[3].endsWith('%') ? parseFloat(p[3]) / 100 : +p[3];
  return [+p[0], +p[1], +p[2], a];
}
const luminance = ([r, g, b]: number[]) => {
  const f = (x: number) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
export function contrast(a: string, b: string): number {
  const x = rgba(a), y = rgba(b);
  if (!x || !y) return 0;
  const [l1, l2] = [luminance(x), luminance(y)].sort((p, q) => q - p);
  return (l1 + 0.05) / (l2 + 0.05);
}

/**
 * The guard rails, per scheme: text, muted text and links meet WCAG AA (4.5:1) on the paper; the review marks
 * (added / moved / removed, Task 74) stay visible (3:1, WCAG's non-text contrast), opaque, and apart from each other.
 * Returns what's wrong, or null.
 */
export function guard(tpl: Pick<StyleTemplate, 'tokens' | 'light' | 'dark'>): string | null {
  for (const scheme of ['light', 'dark'] as const) {
    const v = { ...BASE[scheme], ...pick(tpl.tokens), ...pick(tpl[scheme]) };
    const where = scheme === 'light' ? t('Light') : t('Dark');
    for (const [k, what] of [['--fg', t('text')], ['--muted', t('muted text')], ['--accent', t('links')]] as const)
      if (contrast(v[k], v['--bg']) < 4.5) return t('{what} doesn’t stand out enough from the paper ({scheme})', { what, scheme: where });
    const marks = ['--alert-tip', '--alert-note', '--alert-caution'].map((k) => rgba(v[k]));
    if (marks.some((m, i) => !m || m[3] < 1 || contrast(v[['--alert-tip', '--alert-note', '--alert-caution'][i]], v['--bg']) < 3)
      || marks.some((m, i) => marks.some((n, j) => j > i && Math.hypot(m![0] - n![0], m![1] - n![1], m![2] - n![2]) < 40)))
      return t('the review marks would be hard to tell apart ({scheme})', { scheme: where });
  }
  return null;
}
const pick = (o: Tokens): Tokens => Object.fromEntries(Object.entries(o).filter(([k]) => k in BASE.light));

/** An own template from its file: the template, or why it was skipped. */
export function parseTemplate(f: StyleFile): StyleTemplate | string {
  let j: unknown;
  try { j = JSON.parse(f.text); } catch { return t('not valid JSON'); }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return t('not valid JSON');
  const o = j as Record<string, unknown>;
  const name = (typeof o.name === 'string' ? o.name : f.file.replace(/\.json$/i, '')).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 60) || f.file;
  const tpl: StyleTemplate = { id: f.file, name, tokens: cleanSet(o.tokens), light: cleanSet(o.light), dark: cleanSet(o.dark) };
  return guard(tpl) ?? tpl;
}

const SANS = '"Segoe UI Variable Text", "Segoe UI", system-ui, "Microsoft JhengHei UI", sans-serif';
export const BUILT_IN: StyleTemplate[] = [
  { id: '', name: 'Default', tokens: {}, light: {}, dark: {} },
  { // The brand's ink, paper and vermilion (Task 80), serif headings.
    id: 'sumi', name: 'Sumi',
    tokens: { '--font-display': '"Sumi Wordmark", "Source Serif 4", "Sitka Heading", Georgia, "Microsoft JhengHei", serif' },
    light: { '--bg': '#f7f3ea', '--surface': '#efe9dc', '--fg': '#1b1a17', '--muted': '#5f5a50', '--rule': '#ddd5c4', '--code-bg': '#eee8db', '--accent': '#b3341d', '--alert-caution': '#9c2f12' },
    dark: { '--bg': '#161412', '--surface': '#201d1a', '--fg': '#ece6d8', '--muted': '#a8a092', '--rule': '#332f2a', '--code-bg': '#1e1b18', '--accent': '#e2664d', '--alert-caution': '#f29a80' },
  },
  { // Sans, white paper, code colours like GitHub's.
    id: 'github', name: 'GitHub',
    tokens: { '--font-read': SANS, '--font-display': SANS, '--font-mono': '"Cascadia Mono", Consolas, "Microsoft JhengHei UI", monospace', '--text': '16px', '--leading': '1.5', '--measure': '52rem' },
    light: { '--bg': '#ffffff', '--surface': '#f6f8fa', '--fg': '#1f2328', '--muted': '#59636e', '--rule': '#d1d9e0', '--code-bg': '#f6f8fa', '--accent': '#0969da',
      '--alert-note': '#0969da', '--alert-tip': '#1a7f37', '--alert-important': '#8250df', '--alert-warning': '#9a6700', '--alert-caution': '#d1242f',
      '--syn-keyword': '#cf222e', '--syn-string': '#0a3069', '--syn-number': '#0550ae', '--syn-comment': '#59636e', '--syn-type': '#953800', '--syn-def': '#8250df', '--syn-property': '#0550ae', '--syn-meta': '#59636e' },
    dark: { '--bg': '#0d1117', '--surface': '#151b23', '--fg': '#f0f6fc', '--muted': '#9198a1', '--rule': '#3d444d', '--code-bg': '#151b23', '--accent': '#4493f8',
      '--alert-note': '#4493f8', '--alert-tip': '#3fb950', '--alert-important': '#ab7df8', '--alert-warning': '#d29922', '--alert-caution': '#f85149',
      '--syn-keyword': '#ff7b72', '--syn-string': '#a5d6ff', '--syn-number': '#79c0ff', '--syn-comment': '#9198a1', '--syn-type': '#ffa657', '--syn-def': '#d2a8ff', '--syn-property': '#79c0ff', '--syn-meta': '#9198a1' },
  },
  { // A book page: serif throughout, more leading, a narrower column, cream paper.
    id: 'book', name: 'Book',
    tokens: { '--font-display': '"Sitka Heading", "Sitka Text", Georgia, "Microsoft JhengHei", serif', '--text': '19px', '--leading': '1.9', '--measure': '34rem' },
    light: { '--bg': '#f8f3e6', '--surface': '#f0e9d8', '--fg': '#2b2620', '--muted': '#665d51', '--rule': '#e0d6c0', '--code-bg': '#efe8d6', '--accent': '#8c4a26' },
    dark: { '--bg': '#1a1814', '--surface': '#23201b', '--fg': '#e8e0cf', '--muted': '#a59c8a', '--rule': '#34302a', '--code-bg': '#211e19', '--accent': '#d9a273' },
  },
];

const decls = (o: Tokens) => Object.entries(o).map(([k, v]) => `${k}: ${v};`).join(' ');
/** The template as CSS: light values for light screens and print (print is paper-light, as tokens.css). */
export const styleCss = (tpl: StyleTemplate): string =>
  `:root { ${decls(tpl.tokens)} }\n@media not screen and (prefers-color-scheme: dark) { :root { ${decls(tpl.light)} } }\n@media screen and (prefers-color-scheme: dark) { :root { ${decls(tpl.dark)} } }`;

/** Own templates read; the broken ones named. */
export function loadTemplates(files: StyleFile[]): { list: StyleTemplate[]; broken: string[] } {
  const list = [...BUILT_IN], broken: string[] = [];
  for (const f of files) {
    const r = parseTemplate(f);
    if (typeof r === 'string') broken.push(`${f.file}: ${r}`);
    else list.push(r);
  }
  return { list, broken };
}

/** Put a template on the page (an unknown id → Default). */
export function applyStyle(list: StyleTemplate[], id: string, doc: Document = document): StyleTemplate {
  const tpl = list.find((s) => s.id === id) ?? BUILT_IN[0];
  let el = doc.getElementById('mdv-style');
  if (!el) {
    el = doc.createElement('style');
    el.id = 'mdv-style';
    doc.head.append(el); // after the stylesheets: same specificity, later wins
  }
  el.textContent = tpl.id ? styleCss(tpl) : '';
  doc.documentElement.dataset.style = tpl.id || 'default';
  return tpl;
}

/** A template's look in the Settings list: paper, ink, accent and body font, in the scheme on screen. */
export function previewOf(tpl: StyleTemplate, dark: boolean): { bg: string; fg: string; accent: string; font: string } {
  const v = { ...BASE[dark ? 'dark' : 'light'], ...tpl.tokens, ...tpl[dark ? 'dark' : 'light'] };
  return { bg: v['--bg'], fg: v['--fg'], accent: v['--accent'], font: tpl.tokens['--font-read'] ?? 'var(--font-read)' };
}

/** The first family of a font list ("Segoe UI" from '"Segoe UI", sans-serif'), for Word. */
export const firstFamily = (list: string | undefined): string => (list ?? '').split(',')[0].replace(/"/g, '').trim();
