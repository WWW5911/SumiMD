import { postEvent } from './bridge';
import { t, tn } from './i18n';
import { readingAttrs } from './reading';

/**
 * Export ▸ PDF (Task 30a), the page's half:
 *  - the settings dialog (native <dialog>: modal, focus-trapped, Esc closes; Enter exports with what's shown, which
 *    is what was remembered) → 'export-pdf' with the settings; the host validates, asks where, and prints;
 *  - preparing the page for the PDF and undoing it: a table of contents (H1–H3, links to the headings) before the
 *    first block, the title Chromium's header uses, and — for "current theme" in dark mode — the dark tokens frozen
 *    inline (print CSS is paper-light otherwise).
 * Images the preview isn't showing aren't printed (print CSS hides the placeholders); the dialog lists them, and
 * "Include…" goes through the same trust step as the placeholder (Task 30).
 */
export interface PdfSettings {
  paper: 'A4' | 'Letter' | 'Legal' | 'B5';
  margins: 'default' | 'narrow' | 'none' | 'custom';
  customMm: number;
  header: boolean;
  headerText: string;
  footer: boolean;
  footerText: string;
  toc: boolean;
  theme: 'light' | 'follow';
}
export interface ExportDialog { type: 'export-dialog'; format: 'pdf'; settings: PdfSettings }
/** shot: Export ▸ PNG — the page as it looks (current theme), without the app's chrome, every block rendered. */
export interface ExportPrepare { type: 'export-prepare'; toc: boolean; theme: 'light' | 'follow'; shot?: boolean }
export interface ExportDone { type: 'export-done' }
export interface ExportHtml { type: 'export-html' }
export interface ExportDocx { type: 'export-docx' }
export type ExportMessage = ExportDialog | ExportPrepare | ExportDone | ExportHtml | ExportDocx;

const DEFAULTS: PdfSettings = { paper: 'A4', margins: 'default', customMm: 15, header: false, headerText: '{title}', footer: true, footerText: '{page} / {total}', toc: false, theme: 'light' };
const PAPERS = ['A4', 'Letter', 'Legal', 'B5'] as const;
const MARGINS = ['default', 'narrow', 'none', 'custom'] as const;

export function parseExportMessage(m: Record<string, unknown>): ExportMessage | null {
  if (m.type === 'export-done') return { type: 'export-done' };
  if (m.type === 'export-html') return { type: 'export-html' };
  if (m.type === 'export-docx') return { type: 'export-docx' };
  if (m.type === 'export-prepare') return { type: 'export-prepare', toc: m.toc === true, theme: m.theme === 'follow' ? 'follow' : 'light', ...(m.shot === true ? { shot: true } : {}) };
  if (m.type !== 'export-dialog' || m.format !== 'pdf') return null;
  const s = (m.settings ?? {}) as Partial<PdfSettings>;
  return {
    type: 'export-dialog', format: 'pdf', settings: {
      paper: PAPERS.includes(s.paper as never) ? s.paper! : DEFAULTS.paper,
      margins: MARGINS.includes(s.margins as never) ? s.margins! : DEFAULTS.margins,
      customMm: typeof s.customMm === 'number' ? s.customMm : DEFAULTS.customMm,
      header: s.header === true, headerText: typeof s.headerText === 'string' ? s.headerText : DEFAULTS.headerText,
      footer: s.footer !== false, footerText: typeof s.footerText === 'string' ? s.footerText : DEFAULTS.footerText,
      toc: s.toc === true, theme: s.theme === 'follow' ? 'follow' : 'light',
    },
  };
}

const h = <K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = Object.assign(doc.createElement(tag), props);
  e.append(...kids);
  return e;
};

/** The settings dialog. Returns it (open); submitting posts 'export-pdf' with the chosen settings. */
export function showExportDialog(s: PdfSettings, doc: Document = document): HTMLDialogElement {
  doc.querySelector('dialog.export')?.remove();
  const radios = (name: string, values: readonly string[], labels: string[], current: string) =>
    h(doc, 'div', { className: 'seg', role: 'radiogroup' }, ...values.map((v, i) => {
      const input = h(doc, 'input', { type: 'radio', name, value: v, checked: v === current });
      return h(doc, 'label', {}, input, h(doc, 'span', {}, labels[i]));
    }));
  const row = (label: string, ...control: Node[]) => h(doc, 'div', { className: 'row' }, h(doc, 'span', { className: 'row-label' }, label), ...control);
  const check = (name: string, label: string, on: boolean) => h(doc, 'label', { className: 'check' }, h(doc, 'input', { type: 'checkbox', name, checked: on }), label);
  const text = (name: string, value: string) => h(doc, 'input', { type: 'text', name, value, spellcheck: false });

  const custom = h(doc, 'input', { type: 'number', name: 'customMm', min: '0', max: '50', step: '0.5', value: String(s.customMm) });
  custom.setAttribute('aria-label', t('Custom margin in millimetres'));
  const form = h(doc, 'form', { method: 'dialog' });
  form.append(
    h(doc, 'h2', {}, t('Export PDF')),
    row(t('Paper'), radios('paper', PAPERS, ['A4', 'Letter', 'Legal', 'B5'], s.paper)), // paper names: as printed on the box
    row(t('Margins'), radios('margins', MARGINS, [t('Default'), t('Narrow'), t('None'), t('Custom')], s.margins), h(doc, 'span', { className: 'mm' }, custom, 'mm')),
    row(t('Header'), check('header', '', s.header), text('headerText', s.headerText)),
    row(t('Footer'), check('footer', '', s.footer), text('footerText', s.footerText)),
    h(doc, 'p', { className: 'hint' }, '{title}  {page}  {total}  {date}'),
    row(t('Contents'), check('toc', t('Table of contents (H1–H3)'), s.toc)),
    row(t('Theme'), radios('theme', ['light', 'follow'], [t('Light'), t('Current theme')], s.theme)),
  );
  // Images the preview isn't showing: not in the PDF unless the user includes them (same trust step).
  const blocked = [...doc.querySelectorAll('#doc .img-blocked')].filter((b) => b.querySelector('button'));
  if (blocked.length) {
    const list = h(doc, 'ul', { className: 'blocked' }, ...blocked.map((b) => {
      const path = b.querySelector('code')?.textContent ?? '';
      const include = h(doc, 'button', { type: 'button' }, t('Include…'));
      include.addEventListener('click', () => postEvent('image-trust', path));
      return h(doc, 'li', {}, h(doc, 'code', {}, path), include);
    }));
    form.append(h(doc, 'div', { className: 'row blocked-row' },
      h(doc, 'span', { className: 'row-label' }, tn(blocked.length, '{n} image not included', '{n} images not included')), list));
  }
  const exportBtn = h(doc, 'button', { type: 'submit', value: 'export', className: 'primary' }, t('Export'));
  const cancel = h(doc, 'button', { type: 'submit', value: 'cancel' }, t('Cancel'));
  cancel.formNoValidate = true;
  form.append(h(doc, 'div', { className: 'actions' }, cancel, exportBtn));

  const sync = () => { custom.disabled = (form.elements.namedItem('margins') as RadioNodeList).value !== 'custom'; };
  form.addEventListener('change', sync);
  sync();

  const dialog = h(doc, 'dialog', { className: 'export' }, form);
  dialog.setAttribute('aria-label', t('Export PDF'));
  dialog.addEventListener('close', () => {
    if (dialog.returnValue === 'export') postEvent('export-pdf', JSON.stringify(readSettings(form)));
    dialog.remove();
  });
  doc.body.append(dialog);
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
  exportBtn.focus(); // Enter = export with the remembered settings
  return dialog;
}

export function readSettings(form: HTMLFormElement): PdfSettings {
  const f = new FormData(form);
  const on = (n: string) => f.get(n) === 'on';
  return {
    paper: String(f.get('paper')) as PdfSettings['paper'],
    margins: String(f.get('margins')) as PdfSettings['margins'],
    customMm: Number((form.elements.namedItem('customMm') as HTMLInputElement).value) || 0,
    header: on('header'), headerText: String(f.get('headerText') ?? ''),
    footer: on('footer'), footerText: String(f.get('footerText') ?? ''),
    toc: on('toc'), theme: String(f.get('theme')) === 'follow' ? 'follow' : 'light',
  };
}

let undo: (() => void)[] = [];

/** Get the active document ready for Page.printToPDF; 'export-ready' when it is. */
export function prepareExport(m: ExportPrepare, root: Element | null, path: string, doc: Document = document): void {
  finishExport(doc);
  if (m.shot) {
    // The screen, as is, minus the app: no tabs / find / panels / spine; nothing skipped by content-visibility.
    const html = doc.documentElement;
    html.classList.add('export-shot');
    const y = scrollY;
    undo.push(() => { html.classList.remove('export-shot'); scrollTo(0, y); });
    postEvent('export-ready', 'shot');
    return;
  }
  if (root && m.toc) {
    const heads = [...root.querySelectorAll<HTMLElement>(':scope > .md-heading > :is(h1, h2, h3)[id]')];
    if (heads.length) {
      const toc = h(doc, 'nav', { className: 'export-toc' }, h(doc, 'h2', {}, 'Contents'),
        h(doc, 'ol', {}, ...heads.map((x) => h(doc, 'li', { className: `l${x.tagName[1]}` }, h(doc, 'a', { href: `#${x.id}` }, x.textContent ?? '')))));
      root.prepend(toc);
      undo.push(() => toc.remove());
    }
  }
  // Chromium's header {title}: the document's H1, else its file name.
  const title = doc.title;
  doc.title = root?.querySelector('h1')?.textContent?.trim() || path.split(/[\\/]/).pop() || title;
  undo.push(() => { doc.title = title; });
  const dark = m.theme === 'follow' && !!matchMedia?.('(prefers-color-scheme: dark)').matches;
  if (dark) freezeTokens(doc);
  postEvent('export-ready', dark ? 'dark' : 'light'); // the host's header / footer colour follows
}

/** The dark tokens as they are on screen, written inline on <html> so print uses them too. */
function freezeTokens(doc: Document): void {
  const names = new Set<string>();
  const walk = (rules: CSSRuleList) => {
    for (const r of rules) {
      if (r instanceof CSSStyleRule && r.selectorText === ':root') for (const n of r.style) if (n.startsWith('--')) names.add(n);
      if ('cssRules' in r) walk((r as CSSGroupingRule).cssRules);
    }
  };
  for (const sheet of doc.styleSheets) try { walk(sheet.cssRules); } catch { /* cross-origin: none here */ }
  const html = doc.documentElement;
  const cs = getComputedStyle(html);
  const values = [...names].map((n) => [n, cs.getPropertyValue(n)] as const);
  for (const [n, v] of values) html.style.setProperty(n, v);
  html.classList.add('export-dark');
  // The page margins too (else a white frame round a dark page): @page can't see :root's variables, so the value.
  const page = doc.createElement('style');
  page.textContent = `@page { background-color: ${cs.getPropertyValue('--bg').trim()}; }`;
  doc.head.append(page);
  undo.push(() => { for (const [n] of values) html.style.removeProperty(n); html.classList.remove('export-dark'); page.remove(); });
}

export function finishExport(_doc: Document = document): void {
  for (const f of undo.reverse()) f();
  undo = [];
}

/**
 * Export ▸ HTML (Task 30b): one self-contained page — the rendered document (already sanitized), the engine's CSS,
 * no script, a CSP that allows nothing from outside. The host then inlines images (same decision as the preview)
 * and fonts as data: URIs. UI chrome and refused images are left out; heading anchors and footnote links still work.
 */
export async function standaloneHtml(root: Element, title: string, doc: Document = document): Promise<string> {
  const clone = root.cloneNode(true) as Element;
  // Not the reader's content: code Copy buttons, placeholders (and the images they stand for), an export TOC.
  for (const e of clone.querySelectorAll('.code-copy, .img-blocked, img[hidden], .export-toc, .review-bar, .review-deleted, .rv-del')) e.remove();
  for (const i of clone.querySelectorAll('ins.rv-ins')) i.replaceWith(...i.childNodes); // Task 63: word marks aren't content
  for (const e of clone.querySelectorAll('.rv-fold, .review-moved-from, .review-added-mark')) e.remove(); // Task 68 / 69: an export is the whole document
  for (const e of clone.querySelectorAll('[data-review-old], [data-review-lines], [data-review-key]')) { // Task 72: review data isn't content
    e.removeAttribute('data-review-old');
    e.removeAttribute('data-review-lines');
    e.removeAttribute('data-review-key');
  }
  for (const e of clone.querySelectorAll('.rv-fold-hidden')) e.classList.remove('rv-fold-hidden');
  for (const e of clone.querySelectorAll('.md-block')) e.classList.remove('changed', 'md-changed', 'review-added', 'review-changed');
  clone.classList.remove('enter', 'switch');

  // Fonts actually in use (KaTeX has ~20 faces; most documents load a few).
  const used = new Set<string>();
  doc.fonts?.forEach((f) => { if (f.status === 'loaded') used.add(f.family.replace(/["']/g, '')); });
  // The stylesheets' own text, not re-serialized rules: Chromium serializes a shorthand holding var()
  // ("font: var(--text)/var(--leading) …") as empty longhands, which lost the body font (measured in Edge).
  let css = '';
  for (const sheet of doc.styleSheets) {
    const base = sheet.href ?? doc.baseURI;
    let text = '';
    if (sheet.href) {
      try { text = await (await fetch(sheet.href)).text(); } catch { continue; } // same origin (the app's assets)
    } else text = sheet.ownerNode?.textContent ?? '';
    text = text.replace(/@font-face\s*\{[^}]*\}/g, (face) => {
      const family = /font-family:\s*([^;}]+)/.exec(face)?.[1].replace(/["']/g, '').trim() ?? '';
      return used.has(family) ? face : '';
    });
    // Same-origin url(...) → an app path the host inlines ("/assets/x.woff2"); anything else dropped.
    css += text.replace(/url\((["']?)([^)"']+)\1\)/g, (all, _q, u: string) => {
      if (u.startsWith('data:')) return all;
      try {
        const abs = new URL(u, base);
        return abs.origin === doc.location?.origin ? `url("${abs.pathname}")` : 'none';
      } catch {
        return 'none';
      }
    }) + '\n';
  }
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  return '<!DOCTYPE html>\n<html lang="' + esc(doc.documentElement.lang || 'en') + '"' + readingAttrs(doc) + '><head><meta charset="utf-8">' // Task 88: Settings come along
    + '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; font-src data:">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="generator" content="SuzuriMD">'
    + `<title>${esc(title)}</title><style>\n${css.replace(/</g, '\\3c ')}</style></head>` // "<" only occurs in CSS strings / comments, where \3c is the same
    + `<body><div id="doc">${clone.outerHTML}</div></body></html>\n`;
}
