import { t } from './i18n';

/**
 * Task 88: reading settings — the page's half. The host keeps them (data\settings.json) and sends them when the page
 * is ready and with ⋯ > Settings… (then with the installed fonts, which the page can't list offline). Each change
 * applies live (the caller keeps the reading place) and goes back to the host to be remembered; Appearance is the
 * host's to apply (WebView2's preferred colour scheme), the rest are CSS variables on <html>.
 * Personal overrides: a style template (Task 86) will set the defaults these win over.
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
}
export interface SettingsMessage { type: 'settings'; settings: Reading; fonts?: string[]; open?: boolean }

export const READING_DEFAULTS: Reading = { body: '', cjk: '', code: '', size: 18, leading: 1.72, para: 0.9, measure: 40, appearance: 'follow' };
const RANGES = { size: [12, 28, 1], leading: [1.4, 2, 0.02], para: [0.3, 2, 0.1], measure: [30, 60, 1] } as const;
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
  };
}

export function parseSettingsMessage(m: Record<string, unknown>): SettingsMessage {
  const fonts = Array.isArray(m.fonts) ? m.fonts.map(fontName).filter(Boolean) : undefined;
  return { type: 'settings', settings: parseReading(m.settings), ...(fonts ? { fonts } : {}), ...(m.open === true ? { open: true } : {}) };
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
}

const h = <K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = Object.assign(doc.createElement(tag), props);
  e.append(...kids);
  return e;
};

/**
 * ⋯ > Settings…: each control applies as it moves (`change` gets the new settings); ↺ resets one, Reset all every
 * one. Close (or Esc) keeps what's shown — there is nothing to confirm, every change is already applied.
 */
export function showSettings(r: Reading, fonts: string[], change: (r: Reading) => void, doc: Document = document): HTMLDialogElement {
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
  const row = (key: keyof Reading, label: string, control: HTMLInputElement | HTMLSelectElement, out?: HTMLOutputElement) => {
    control.name = key;
    control.id = `set-${key}`;
    inputs.set(key, control);
    if (out) outputs.set(key, out);
    const l = h(doc, 'label', { className: 'row-label', htmlFor: control.id }, label);
    return h(doc, 'div', { className: 'row' }, l, h(doc, 'span', { className: 'set-control' }, control, ...(out ? [out] : [])), reset(key, label));
  };
  const fontSelect = (key: 'body' | 'cjk' | 'code', theme: string) => {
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
  const radios = h(doc, 'div', { className: 'seg', role: 'radiogroup' }, ...APPEARANCES.map((v, i) =>
    h(doc, 'label', {}, h(doc, 'input', { type: 'radio', name: 'appearance', value: v }), h(doc, 'span', {}, [t('Follow Windows'), t('Light'), t('Dark')][i]))));
  radios.setAttribute('aria-label', t('Appearance'));
  const missing = h(doc, 'p', { className: 'hint set-missing' });
  const sample = h(doc, 'p', { className: 'set-sample' }, 'Sumi 眉批 — The quick brown fox, 永和九年，岁在癸丑。', h(doc, 'code', {}, ' const x = 1;'));
  form.append(
    h(doc, 'h2', {}, t('Settings')),
    row('body', t('Font'), fontSelect('body', 'Sitka Text')),
    row('cjk', t('Chinese / Japanese font'), fontSelect('cjk', 'Microsoft JhengHei')),
    row('code', t('Code font'), fontSelect('code', 'Cascadia Code')),
    missing,
    row('size', t('Text size'), range('size'), h(doc, 'output', {})),
    row('leading', t('Line spacing'), range('leading'), h(doc, 'output', {})),
    row('para', t('Paragraph spacing'), range('para'), h(doc, 'output', {})),
    row('measure', t('Text width'), range('measure'), h(doc, 'output', {})),
    h(doc, 'div', { className: 'row' }, h(doc, 'span', { className: 'row-label' }, t('Appearance')), radios, reset('appearance', t('Appearance'))),
    sample,
  );
  const all = h(doc, 'button', { type: 'button' }, t('Reset all'));
  all.addEventListener('click', () => update({ ...READING_DEFAULTS }));
  const close = h(doc, 'button', { type: 'submit', value: 'close', className: 'primary' }, t('Close'));
  form.append(h(doc, 'div', { className: 'actions' }, all, close));

  const show = () => {
    for (const [key, el] of inputs) el.value = String(cur[key]);
    for (const radio of form.querySelectorAll<HTMLInputElement>('input[name="appearance"]')) radio.checked = radio.value === cur.appearance;
    const fmt: Partial<Record<keyof Reading, string>> = { size: `${cur.size} px`, leading: cur.leading.toFixed(2), para: `${cur.para.toFixed(1)} em`, measure: t('{n} characters', { n: Math.round((cur.measure * 16) / (cur.size * 0.53)) }) };
    for (const [key, out] of outputs) out.textContent = fmt[key] ?? '';
    const gone = (['body', 'cjk', 'code'] as const).map((k) => cur[k]).filter((f) => f && fonts.length && !fonts.includes(f));
    missing.textContent = gone.length ? t('{font} isn’t installed: the default is used.', { font: gone.join(', ') }) : '';
    missing.hidden = !gone.length;
    sample.style.fontFamily = 'var(--font-read)';
  };
  const update = (patch: Partial<Reading>) => {
    cur = parseReading({ ...cur, ...patch });
    show();
    change(cur);
  };
  form.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    const key = el.name as keyof Reading;
    update({ [key]: el.type === 'range' ? Number(el.value) : el.value });
  });
  show();

  const dialog = h(doc, 'dialog', { className: 'export settings' }, form);
  dialog.setAttribute('aria-label', t('Settings'));
  dialog.addEventListener('close', () => dialog.remove());
  doc.body.append(dialog);
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
  inputs.get('body')?.focus();
  return dialog;
}
