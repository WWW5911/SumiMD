import { t } from './i18n';
import { previewOf, type StyleTemplate } from './style';

/**
 * Task 88: reading settings — the page's half. The host keeps them (data\settings.json) and sends them when the page
 * is ready and with ⋯ > Settings… (then with the installed fonts, which the page can't list offline). Each change
 * applies live (the caller keeps the reading place) and goes back to the host to be remembered; Appearance is the
 * host's to apply (WebView2's preferred colour scheme), the rest are CSS variables on <html>.
 * Personal overrides: the style template (Task 86, `style`) sets the defaults these win over.
 */
export interface Reading {
  body: string; // font family; '' = the theme's
  cjk: string; // Chinese / Japanese font: after the body font in the stack
  code: string;
  size: number; // px, document text only (page zoom is separate)
  leading: number;
  para: number; // em between blocks
  measure: number; // rem, the reading column
  appearance: 'follow' | 'light' | 'dark';
  // Detailed settings (collapsed in the dialog)
  tracking: number; // em, letter spacing of the document's text
  indent: boolean; // first-line indent of paragraphs
  justify: boolean;
  heading: string; // heading font; '' = the theme's
  codeSize: number; // em, code blocks and inline code
  tab: 2 | 4 | 8;
  ligatures: boolean; // in code
  imgMax: number; // %, of the column
  underline: 'always' | 'hover';
  autospace: boolean; // CJK–Latin spacing and punctuation trimming (Task 49)
  motion: boolean; // panel animations and gliding jumps (reduced motion still wins)
  style: string; // the style template's id (Task 86); '' = Default
  width: 'full' | 'column'; // Task 87: text across the content area, or the centred column (--measure)
  editing: boolean; // Task 91: Settings > Editing (off: SuzuriMD never writes the file)
}
export interface SettingsMessage { type: 'settings'; settings: Reading; fonts?: string[]; open?: boolean; styles?: { file: string; text: string }[]; assoc?: boolean }

export const READING_DEFAULTS: Reading = {
  body: '', cjk: '', code: '', size: 18, leading: 1.72, para: 0.9, measure: 40, appearance: 'follow',
  tracking: 0, indent: false, justify: false, heading: '', codeSize: 0.84, tab: 8, ligatures: false, imgMax: 100, underline: 'always', autospace: true, motion: true, style: '', width: 'full', editing: false,
};
const RANGES = { size: [12, 28, 1], leading: [1.4, 2, 0.02], para: [0.3, 2, 0.1], measure: [30, 60, 1], tracking: [-0.05, 0.15, 0.01], codeSize: [0.7, 1.1, 0.02], imgMax: [30, 100, 5] } as const;
const BOOLS = ['indent', 'justify', 'ligatures', 'autospace', 'motion', 'editing'] as const;
const TABS = [2, 4, 8] as const;
const APPEARANCES = ['follow', 'light', 'dark'] as const;
// The theme's stacks without their Chinese fallback (tokens.css): a chosen body / code font goes in front, the CJK
// font (or the theme's) after it. ponytail: a body font that has CJK glyphs of its own wins over the CJK font
// (stack order); an @font-face unicode-range alias if both must hold — local() wants exact face names.
const READ = '"Sitka Text", "Iowan Old Style", Charter, Georgia';
const MONO = '"Cascadia Code", "Cascadia Mono", Consolas';

/** A font name as CSS can quote it: no quotes, backslashes or control characters. */
const fontName = (v: unknown): string => (typeof v === 'string' ? v.replace(/["\\\u0000-\u001f]/g, '').trim().slice(0, 100) : '');
const num = (v: unknown, key: keyof typeof RANGES): number => {
  const [lo, hi] = RANGES[key];
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : READING_DEFAULTS[key];
};

export function parseReading(v: unknown): Reading {
  const r = (v ?? {}) as Record<string, unknown>;
  return {
    body: fontName(r.body), cjk: fontName(r.cjk), code: fontName(r.code),
    size: num(r.size, 'size'), leading: num(r.leading, 'leading'), para: num(r.para, 'para'), measure: num(r.measure, 'measure'),
    appearance: APPEARANCES.includes(r.appearance as never) ? (r.appearance as Reading['appearance']) : 'follow',
    tracking: num(r.tracking, 'tracking'), heading: fontName(r.heading), codeSize: num(r.codeSize, 'codeSize'), imgMax: num(r.imgMax, 'imgMax'),
    tab: TABS.includes(r.tab as never) ? (r.tab as Reading['tab']) : 8,
    underline: r.underline === 'hover' ? 'hover' : 'always', style: fontName(r.style), width: r.width === 'column' ? 'column' : 'full',
    ...(Object.fromEntries(BOOLS.map((k) => [k, typeof r[k] === 'boolean' ? r[k] : READING_DEFAULTS[k]])) as Pick<Reading, (typeof BOOLS)[number]>),
  };
}

/** Animations wanted? Not under Windows' reduced motion, nor with Settings > Animations off (html.no-motion). */
export function still(doc: Document = document): boolean {
  return doc.documentElement.classList.contains('no-motion') || !!doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

export function parseSettingsMessage(m: Record<string, unknown>): SettingsMessage {
  const fonts = Array.isArray(m.fonts) ? m.fonts.map(fontName).filter(Boolean) : undefined;
  const styles = Array.isArray(m.styles)
    ? m.styles.filter((f) => typeof f?.file === 'string' && typeof f?.text === 'string' && f.text.length <= 65536).slice(0, 50).map((f) => ({ file: fontName(f.file), text: f.text as string }))
    : undefined;
  return { type: 'settings', settings: parseReading(m.settings), ...(fonts ? { fonts } : {}), ...(m.open === true ? { open: true } : {}), ...(styles ? { styles } : {}), ...(typeof m.assoc === 'boolean' ? { assoc: m.assoc } : {}) };
}

/** Put the settings on the page: CSS variables on <html>; a default removes its override. */
export function applyReading(r: Reading, doc: Document = document): void {
  const s = doc.documentElement.style;
  const set = (name: string, value: string | null) => (value === null ? s.removeProperty(name) : s.setProperty(name, value));
  const cjk = r.cjk ? `"${r.cjk}"` : '"Microsoft JhengHei"';
  set('--font-read', r.body || r.cjk ? `${r.body ? `"${r.body}", ` : ''}${READ}, ${cjk}, serif` : null);
  set('--font-mono', r.code || r.cjk ? `${r.code ? `"${r.code}", ` : ''}${MONO}, ${r.cjk ? cjk : '"Microsoft JhengHei UI"'}, monospace` : null);
  set('--text', r.size !== READING_DEFAULTS.size ? `${r.size}px` : null);
  set('--leading', r.leading !== READING_DEFAULTS.leading ? String(r.leading) : null);
  set('--para', r.para !== READING_DEFAULTS.para ? `${r.para}em` : null);
  set('--measure', r.measure !== READING_DEFAULTS.measure ? `${r.measure}rem` : null);
  set('--tracking', r.tracking ? `${r.tracking}em` : null);
  set('--font-heading', r.heading ? `"${r.heading}", var(--font-display)` : null);
  set('--code-size', r.codeSize !== READING_DEFAULTS.codeSize ? `${r.codeSize}em` : null);
  set('--tab', r.tab !== READING_DEFAULTS.tab ? String(r.tab) : null);
  set('--img-max', r.imgMax !== READING_DEFAULTS.imgMax ? `${r.imgMax}%` : null);
  const c = doc.documentElement.classList;
  c.toggle('read-indent', r.indent);
  c.toggle('read-justify', r.justify);
  c.toggle('read-ligatures', r.ligatures);
  c.toggle('links-hover', r.underline === 'hover');
  c.toggle('no-autospace', !r.autospace);
  c.toggle('no-motion', !r.motion);
  c.toggle('width-full', r.width === 'full'); // screen only (styles.css): exports keep their page layout
}

const VARS = ['--font-read', '--font-mono', '--text', '--leading', '--para', '--measure', '--tracking', '--font-heading', '--code-size', '--tab', '--img-max'];
const CLASSES = ['read-indent', 'read-justify', 'read-ligatures', 'links-hover', 'no-autospace'];

/** Export ▸ HTML: the settings as attributes for the exported page's <html> (the stylesheets come along already). */
export function readingAttrs(doc: Document = document): string {
  const s = doc.documentElement.style;
  const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const style = VARS.filter((v) => s.getPropertyValue(v)).map((v) => `${v}: ${s.getPropertyValue(v)}`).join('; ');
  const cls = CLASSES.filter((c) => doc.documentElement.classList.contains(c)).join(' ');
  return (style ? ` style="${esc(style)}"` : '') + (cls ? ` class="${cls}"` : '');
}

const h = <K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = Object.assign(doc.createElement(tag), props);
  e.append(...kids);
  return e;
};

/**
 * ⋯ > Settings…: each control applies as it moves (`change` gets the new settings); ↺ resets one, Reset all every
 * one. Close (or Esc) keeps what's shown — there is nothing to confirm, every change is already applied.
 * `styles`: the style templates to pick from (Task 86), each shown with its paper, ink and accent.
 * `files`: whether Markdown files open with SuzuriMD (Task 89; absent when the Store's package owns that).
 */
export function showSettings(r: Reading, fonts: string[], change: (r: Reading) => void, doc: Document = document,
  styles: StyleTemplate[] = [], openStyles?: () => void,
  files?: { on: boolean; set: (on: boolean) => void; defaults: () => void }): HTMLDialogElement {
  doc.querySelector('dialog.settings')?.remove();
  let cur = { ...r };
  const form = h(doc, 'form', { method: 'dialog' });
  const inputs = new Map<keyof Reading, HTMLInputElement | HTMLSelectElement>();
  const outputs = new Map<keyof Reading, HTMLOutputElement>();
  const reset = (key: keyof Reading, label: string) => {
    const b = h(doc, 'button', { type: 'button', className: 'reset', textContent: '↺', title: t('Reset to default') });
    b.setAttribute('aria-label', `${t('Reset to default')}: ${label}`);
    b.addEventListener('click', () => update({ [key]: READING_DEFAULTS[key] }));
    return b;
  };
  const row = (key: keyof Reading, label: string, control: HTMLInputElement | HTMLSelectElement | HTMLElement, out?: HTMLOutputElement) => {
    if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement) {
      control.name = key;
      control.id = `set-${key}`;
      inputs.set(key, control);
    } else control.setAttribute('aria-label', label); // a radio group
    if (out) outputs.set(key, out);
    const l = control.id ? h(doc, 'label', { className: 'row-label', htmlFor: control.id }, label) : h(doc, 'span', { className: 'row-label' }, label);
    return h(doc, 'div', { className: 'row' }, l, h(doc, 'span', { className: 'set-control' }, control, ...(out ? [out] : [])), reset(key, label));
  };
  const fontSelect = (key: 'body' | 'cjk' | 'code' | 'heading', theme: string) => {
    const sel = h(doc, 'select', {});
    sel.append(h(doc, 'option', { value: '' }, t('Default ({font})', { font: theme })));
    const value = cur[key];
    if (value && fonts.length && !fonts.includes(value)) sel.append(h(doc, 'option', { value }, t('{font} (not installed)', { font: value })));
    for (const f of fonts) {
      const o = h(doc, 'option', { value: f }, f);
      o.style.fontFamily = `"${f}"`; // the name in its own face, where the list draws it
      sel.append(o);
    }
    return sel;
  };
  const range = (key: keyof typeof RANGES) => {
    const [min, max, step] = RANGES[key];
    return h(doc, 'input', { type: 'range', min: String(min), max: String(max), step: String(step) });
  };
  const seg = (name: keyof Reading, values: readonly (string | number)[], labels: string[]) =>
    h(doc, 'div', { className: 'seg', role: 'radiogroup' }, ...values.map((v, i) =>
      h(doc, 'label', {}, h(doc, 'input', { type: 'radio', name, value: String(v) }), h(doc, 'span', {}, labels[i]))));
  const radios = seg('appearance', APPEARANCES, [t('Follow Windows'), t('Light'), t('Dark')]);
  radios.setAttribute('aria-label', t('Appearance'));
  const check = () => h(doc, 'input', { type: 'checkbox' });
  const dark = !!doc.defaultView?.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const looks = h(doc, 'div', { className: 'set-styles', role: 'radiogroup' }, ...styles.map((s) => {
    const p = previewOf(s, dark);
    const swatch = h(doc, 'span', { className: 'set-swatch' }, 'Aa');
    swatch.setAttribute('aria-hidden', 'true');
    swatch.style.cssText = `background:${p.bg};color:${p.fg};font-family:${p.font};border-bottom-color:${p.accent}`;
    return h(doc, 'label', {}, h(doc, 'input', { type: 'radio', name: 'style', value: s.id }), swatch, h(doc, 'span', {}, s.id.endsWith('.json') ? s.name : t(s.name)));
  }));
  looks.setAttribute('aria-label', t('Style'));
  const folder = h(doc, 'button', { type: 'button', className: 'set-folder' }, t('Open styles folder'));
  folder.addEventListener('click', () => openStyles?.());
  const detailed = h(doc, 'details', { className: 'set-detailed' }, h(doc, 'summary', {}, t('Detailed settings')),
    row('tracking', t('Letter spacing'), range('tracking'), h(doc, 'output', {})),
    row('indent', t('First-line indent'), check()),
    row('justify', t('Justified text'), check()),
    row('heading', t('Heading font'), fontSelect('heading', 'Segoe UI Variable')),
    row('codeSize', t('Code size'), range('codeSize'), h(doc, 'output', {})),
    row('tab', t('Tab width'), seg('tab', TABS, ['2', '4', '8'])),
    row('ligatures', t('Ligatures in code'), check()),
    row('imgMax', t('Image width'), range('imgMax'), h(doc, 'output', {})),
    row('underline', t('Link underline'), seg('underline', ['always', 'hover'], [t('Always'), t('On hover')])),
    row('autospace', t('Space between Chinese / Japanese and Latin'), check()),
    row('motion', t('Animations'), check()));
  // Task 89: the file types — read from the registry by the host, applied at once; the default is Windows' to set.
  function filesRow(f: NonNullable<typeof files>) {
    const box = h(doc, 'input', { type: 'checkbox', id: 'set-files', checked: f.on });
    box.addEventListener('change', () => f.set(box.checked));
    const apps = h(doc, 'button', { type: 'button', className: 'set-default-apps' }, t('Default apps…'));
    apps.addEventListener('click', () => f.defaults());
    return h(doc, 'div', { className: 'row set-files' },
      h(doc, 'label', { className: 'row-label', htmlFor: 'set-files' }, t('Files')),
      h(doc, 'span', { className: 'set-control' }, box,
        h(doc, 'label', { htmlFor: 'set-files', className: 'set-files-label' }, t('Open Markdown files with SuzuriMD')), apps),
      h(doc, 'span', {}),
      h(doc, 'p', { className: 'hint set-files-hint' }, t('Adds SuzuriMD to “Open with” for .md, .markdown, .mdown and .mkd. To open them with SuzuriMD by double-click, choose it in Windows’ Default apps.')));
  }
  const missing = h(doc, 'p', { className: 'hint set-missing' });
  const sample = h(doc, 'p', { className: 'set-sample' }, 'SuzuriMD 眉批 — The quick brown fox, 永和九年，岁在癸丑。', h(doc, 'code', {}, ' const x = 1;'));
  form.append(
    h(doc, 'h2', {}, t('Settings')),
    ...(styles.length ? [h(doc, 'div', { className: 'row set-style-row' }, h(doc, 'span', { className: 'row-label' }, t('Style')),
      h(doc, 'span', { className: 'set-control' }, looks, ...(openStyles ? [folder] : [])), reset('style', t('Style')))] : []),
    row('body', t('Font'), fontSelect('body', 'Sitka Text')),
    row('cjk', t('Chinese / Japanese font'), fontSelect('cjk', 'Microsoft JhengHei')),
    row('code', t('Code font'), fontSelect('code', 'Cascadia Code')),
    missing,
    row('size', t('Text size'), range('size'), h(doc, 'output', {})),
    row('leading', t('Line spacing'), range('leading'), h(doc, 'output', {})),
    row('para', t('Paragraph spacing'), range('para'), h(doc, 'output', {})),
    row('width', t('Text width'), seg('width', ['full', 'column'], [t('Full width'), t('Column')])),
    row('measure', t('Column width'), range('measure'), h(doc, 'output', {})),
    h(doc, 'div', { className: 'row' }, h(doc, 'span', { className: 'row-label' }, t('Appearance')), radios, reset('appearance', t('Appearance'))),
    sample,
    ...(files ? [filesRow(files)] : []),
    row('editing', t('Editing'), check()),
    h(doc, 'p', { className: 'hint set-editing-hint' }, t('Off: SuzuriMD never changes your files. On: double-click a paragraph, or press F2, to edit it; Ctrl+S saves.')),
    detailed,
  );
  const all = h(doc, 'button', { type: 'button' }, t('Reset all'));
  all.addEventListener('click', () => update({ ...READING_DEFAULTS, editing: cur.editing })); // Task 92: a reading reset, not a permission change
  const close = h(doc, 'button', { type: 'submit', value: 'close', className: 'primary' }, t('Close'));
  form.append(h(doc, 'div', { className: 'actions' }, all, close));

  const show = () => {
    for (const [key, el] of inputs) {
      if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = cur[key] === true;
      else el.value = String(cur[key]);
    }
    for (const radio of form.querySelectorAll<HTMLInputElement>('input[type="radio"]')) radio.checked = radio.value === String(cur[radio.name as keyof Reading]);
    const fmt: Partial<Record<keyof Reading, string>> = {
      size: `${cur.size} px`, leading: cur.leading.toFixed(2), para: `${cur.para.toFixed(1)} em`, measure: t('{n} characters', { n: Math.round((cur.measure * 16) / (cur.size * 0.53)) }),
      tracking: `${cur.tracking.toFixed(2)} em`, codeSize: `${Math.round(cur.codeSize * 100)} %`, imgMax: `${cur.imgMax} %`,
    };
    for (const [key, out] of outputs) out.textContent = fmt[key] ?? '';
    const gone = (['body', 'cjk', 'code', 'heading'] as const).map((k) => cur[k]).filter((f) => f && fonts.length && !fonts.includes(f));
    missing.textContent = gone.length ? t('{font} isn’t installed: the default is used.', { font: gone.join(', ') }) : '';
    missing.hidden = !gone.length;
    sample.style.fontFamily = 'var(--font-read)';
    (inputs.get('measure') as HTMLInputElement).disabled = cur.width === 'full'; // the column's width matters in Column only
  };
  const update = (patch: Partial<Reading>) => {
    cur = parseReading({ ...cur, ...patch });
    show();
    change(cur);
  };
  form.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    if (!el.name) return; // not a reading setting (the file types switch)
    const key = el.name as keyof Reading;
    const value = el.type === 'checkbox' ? el.checked : typeof READING_DEFAULTS[key] === 'number' ? Number(el.value) : el.value;
    update({ [key]: value });
  });
  show();

  const dialog = h(doc, 'dialog', { className: 'export settings' }, form);
  dialog.setAttribute('aria-label', t('Settings'));
  dialog.addEventListener('close', () => dialog.remove());
  doc.body.append(dialog);
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
  (form.querySelector<HTMLInputElement>('input[name="style"]:checked') ?? inputs.get('body'))?.focus();
  return dialog;
}
