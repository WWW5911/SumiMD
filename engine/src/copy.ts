import { postEvent } from './bridge';
import type { Block } from './core/blocks';
import { t } from './i18n';

/**
 * Copy in the formats a Markdown reader actually wants (Task 17):
 *  * Ctrl+C          — browser default, except formulas become their TeX (`$…$`, `$$…$$`) in the plain
 *                      text instead of KaTeX's duplicated glyph soup;
 *  * Markdown        — the ORIGINAL source of every block the selection touches (block source ranges);
 *  * HTML            — the selection's markup, formulas as MathML (renders without KaTeX's CSS);
 *  * TeX             — the formula under the cursor (or the selection's formulas).
 * TeX comes from KaTeX's <annotation> (the input string verbatim). ponytail: a formula inside a
 * raw-HTML block was sanitized and has no annotation, so it copies as text — add the source if asked.
 */

export type CopyFormat = 'markdown' | 'html' | 'tex';

export interface Doc {
  markdown: string;
  blocks: Block[];
  root: HTMLElement;
}

const FORMULA = '.katex-display, .katex, .mdv-math'; // .mdv-math: the strict (MathJax) channel

/** The formula element (display wrapper if any) containing `n`, or null. */
const formulaOf = (n: Node | null): Element | null => {
  const el = n instanceof Element ? n : n?.parentElement;
  const strict = el?.closest('.mdv-math');
  if (strict) return strict;
  const k = el?.closest('.katex');
  return k ? (k.parentElement?.closest('.katex-display') ?? k) : null;
};

const isDisplay = (f: Element) => f.classList.contains('katex-display') || f.hasAttribute('data-display');

export function texOf(formula: Element): string | null {
  if (formula.classList.contains('mdv-math')) {
    const t = formula.getAttribute('data-tex');
    return t == null ? null : isDisplay(formula) ? `$$\n${t.trim()}\n$$` : `$${t}$`;
  }
  const tex = formula.querySelector('annotation[encoding="application/x-tex"]')?.textContent;
  if (tex == null) return null;
  return formula.classList.contains('katex-display') ? `$$\n${tex.trim()}\n$$` : `$${tex}$`;
}

/** A copy of `range` widened so it never cuts a formula in half. */
function wholeFormulas(range: Range): Range {
  const r = range.cloneRange();
  const s = formulaOf(r.startContainer);
  const e = formulaOf(r.endContainer);
  if (s) r.setStartBefore(s);
  if (e) r.setEndAfter(e);
  return r;
}

/** Original Markdown of the blocks the range touches: one slice of the source, gaps included. */
export function markdownOf(range: Range, doc: Doc): string {
  const span = blockSpan(range, doc);
  return span ? doc.markdown.slice(doc.blocks[span[0]].sourceStart, doc.blocks[span[1]].sourceEnd) : '';
}

/** The first and last (non-derived) blocks a range touches, as indexes into doc.blocks; null if none. */
export function blockSpan(range: Range, doc: Doc): [number, number] | null {
  const index = (n: Node) => {
    // A top-level block of this document (not a removed-block ghost, Task 42), by its id — not by DOM position:
    // the root may also hold the review bar and ghosts.
    let el = (n instanceof Element ? n : n.parentElement)?.closest('[data-block-id]');
    while (el && el.parentElement !== doc.root) el = el.parentElement?.closest('[data-block-id]') ?? null;
    const id = (el as HTMLElement | null)?.dataset.blockId;
    return id ? doc.blocks.findIndex((b) => b.id === id) : -1;
  };
  let first = index(range.startContainer);
  let last = index(range.endContainer);
  if (first < 0 || last < 0) return null;
  // Derived blocks (the footnotes section) have no range of their own: stop at the last real one.
  while (last >= first && doc.blocks[last].derived) last--;
  while (first <= last && doc.blocks[first].derived) first++;
  return first > last ? null : [first, last];
}

/** The selection's HTML: block wrappers unwrapped, formulas as MathML. */
export function htmlOf(range: Range): string {
  const box = document.createElement('div');
  box.append(wholeFormulas(range).cloneContents());
  box.querySelectorAll('.code-head, .review-bar, .review-deleted, .review-moved-from, .review-added-mark, .rv-del, .rv-fold').forEach((h) => h.remove()); // UI, not content
  box.querySelectorAll('ins.rv-ins').forEach((i) => i.replaceWith(...i.childNodes));
  for (const f of box.querySelectorAll(FORMULA)) {
    if (!box.contains(f)) continue; // inner .katex of an already replaced display
    const math = f.querySelector('math') ?? f.querySelector('svg'); // KaTeX's MathML, or MathJax's SVG
    if (math) f.replaceWith(math);
  }
  for (const w of box.querySelectorAll('[data-block-id]')) w.replaceWith(...w.childNodes);
  return box.innerHTML;
}

/** Plain text of the selection with formulas as TeX (what Ctrl+C puts in text/plain). */
export function plainOf(range: Range): string {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:-99999px;top:0;white-space:pre-wrap'; // innerText needs layout
  box.append(wholeFormulas(range).cloneContents());
  box.querySelectorAll('.code-head, .review-bar, .review-deleted, .rv-del').forEach((h) => h.remove()); // UI, not content
  for (const f of box.querySelectorAll(FORMULA)) {
    if (!box.contains(f)) continue;
    const tex = texOf(f);
    if (tex != null) f.replaceWith(isDisplay(f) ? `\n${tex}\n` : tex);
  }
  document.body.append(box);
  const text = box.innerText || box.textContent || '';
  box.remove();
  return text;
}

/** What to copy for `format`; `target` is where the context menu was opened. Empty = nothing. */
export function copyText(format: CopyFormat, doc: Doc | undefined, target: Node | null): string {
  const sel = getSelection();
  const range = sel && sel.rangeCount && !sel.isCollapsed ? sel.getRangeAt(0) : null;
  if (format === 'tex') {
    const f = formulaOf(target) ?? (range ? formulaOf(range.startContainer) : null);
    if (f) return texOf(f) ?? '';
    if (!range) return '';
    const box = document.createElement('div');
    box.append(wholeFormulas(range).cloneContents());
    return [...box.querySelectorAll(FORMULA)].filter((x) => !x.parentElement?.closest('.katex-display'))
      .map(texOf).filter((t): t is string => t != null).join('\n');
  }
  if (!range || !doc) return '';
  return format === 'markdown' ? markdownOf(range, doc) : htmlOf(range);
}

/**
 * Ctrl+C with formulas → TeX in text/plain (HTML kept as the browser would give it), and
 * remember the context-menu target for the host's "Copy TeX".
 */
export function bindCopy(doc: Document = document): { target(): Node | null } {
  let target: Node | null = null;
  // Code blocks' Copy button (core/render/code.ts): the code as written, via the host's clipboard.
  doc.addEventListener('click', (e) => {
    const btn = (e.target as Element | null)?.closest?.('.code-copy');
    const code = btn?.closest('.code-block')?.querySelector('pre code');
    if (!btn || !code) return;
    const plain = code.cloneNode(true) as Element;
    for (const d of plain.querySelectorAll('.rv-del')) d.remove(); // Task 64: never the struck old lines
    postEvent('copy-text', plain.textContent ?? '');
    btn.textContent = t('Copied');
    btn.classList.add('done');
    setTimeout(() => {
      btn.textContent = t('Copy');
      btn.classList.remove('done');
    }, 1200);
  });
  doc.addEventListener('contextmenu', (e) => (target = e.target as Node), true);
  doc.addEventListener('copy', (e) => {
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    const box = document.createElement('div');
    box.append(range.cloneContents());
    if (!formulaOf(range.startContainer) && !formulaOf(range.endContainer) && !box.querySelector('.katex')) return;
    e.preventDefault();
    e.clipboardData?.setData('text/plain', plainOf(range));
    e.clipboardData?.setData('text/html', htmlOf(range));
  });
  return { target: () => target };
}
