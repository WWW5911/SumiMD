import { renderDiagrams } from './core/render/diagram';
import { parseBlocks, renderBlocks } from './core';
import type { Block } from './core/blocks';
import { commonBlocks } from './core/patch';
import { markWords } from './worddiff';
import { t } from './i18n';

/**
 * Task 71: old and new side by side — the compared text (baseline / chosen version) rendered on the left, the
 * document on the right, one row per pair of blocks (an empty cell where one side has nothing), so both columns
 * scroll together. Changed pairs get word marks on both sides (the left's are its removed words). A read-only layer
 * over the document; Esc, the Close button or switching tabs leaves it.
 */

const strip = (el: Element) => {
  for (const e of el.querySelectorAll('[id]')) e.removeAttribute('id'); // no duplicate anchors
  el.removeAttribute('data-block-id');
  el.classList.remove('review-changed', 'review-added', 'review-moved', 'review-seen', 'rv-fold-hidden', 'md-changed');
  return el;
};

/** The rows: [left block | null, right block | null, kind]. */
export function rowsOf(old: Block[], now: Block[]): Array<[number | null, number | null, 'same' | 'changed' | 'added' | 'removed']> {
  const rows: Array<[number | null, number | null, 'same' | 'changed' | 'added' | 'removed']> = [];
  let pi = 0, pj = 0;
  for (const [i, j] of [...commonBlocks(old.map((b) => b.key), now.map((b) => b.key)), [old.length, now.length] as [number, number]]) {
    const o = i - pi, n = j - pj;
    for (let k = 0; k < Math.max(o, n); k++) {
      const l = k < o ? pi + k : null, r = k < n ? pj + k : null;
      rows.push([l, r, l === null ? 'added' : r === null ? 'removed' : 'changed']);
    }
    if (i < old.length) rows.push([i, j, 'same']);
    pi = i + 1;
    pj = j + 1;
  }
  return rows;
}

export function closeSideBySide(doc: Document = document): void {
  doc.querySelector('.sbs')?.remove();
  doc.body.classList.remove('with-sbs');
}

/** Open (or rebuild) the side-by-side layer for a document compared with `baseline`. */
export function openSideBySide(baseline: string, markdown: string, title: string, base: string | undefined, doc: Document = document): HTMLElement {
  closeSideBySide(doc);
  const old = parseBlocks(baseline), now = parseBlocks(markdown);
  const left = [...renderBlocks(old, 'fast', base).children].map(strip);
  const right = [...renderBlocks(now, 'fast', base).children].map(strip);
  const box = doc.createElement('div');
  box.className = 'sbs';
  box.setAttribute('role', 'region');
  box.setAttribute('aria-label', t('Side by side: {title}', { title }));
  const head = doc.createElement('div');
  head.className = 'sbs-head';
  const was = doc.createElement('span');
  was.textContent = title;
  const is = doc.createElement('span');
  is.textContent = t('Now');
  const close = doc.createElement('button');
  close.type = 'button';
  close.className = 'sbs-close';
  close.textContent = t('Close');
  close.title = t('Back to the document (Esc)');
  close.addEventListener('click', () => closeSideBySide(doc));
  head.append(was, is, close);
  const grid = doc.createElement('div');
  grid.className = 'sbs-grid';
  for (const [l, r, kind] of rowsOf(old, now)) {
    const row = doc.createElement('div');
    row.className = `sbs-row sbs-${kind}`;
    const cell = (el: Element | undefined, side: string) => {
      const c = doc.createElement('div');
      c.className = `sbs-cell sbs-${side}`;
      if (el) c.append(el);
      return c;
    };
    const a = l === null ? undefined : left[l], b = r === null ? undefined : right[r];
    if (kind === 'changed' && a && b && !b.querySelector('.code-block')) { // code: compared as blocks here (Task 64's line marks paint document-wide)
      const aCopy = a.cloneNode(true) as Element;
      markWords(a.cloneNode(true) as Element, b); // right: its new words (ins), the old ones struck (del, hidden here)
      markWords(b.cloneNode(true) as Element, aCopy); // left: the words that went (ins, shown as removed here)
      row.append(cell(aCopy, 'left'), cell(b, 'right'));
    } else row.append(cell(a, 'left'), cell(b, 'right'));
    grid.append(row);
  }
  box.append(head, grid);
  doc.body.append(box);
  doc.body.classList.add('with-sbs');
  close.focus();
  void renderDiagrams(box); // Task 82: the old and the new diagram, side by side
  return box;
}

export function bindSideBySide(doc: Document = document): void {
  doc.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && doc.querySelector('.sbs')) { e.preventDefault(); closeSideBySide(doc); }
  });
}
