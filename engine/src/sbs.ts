import type { Change } from './changes';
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
  current = null;
  doc.querySelector('.sbs')?.remove();
  doc.body.classList.remove('with-sbs');
}

/** Task 84: the change list's entries for this view (changes.ts builds them; side by side says where a click goes). */
export type ChangeList = (jump: (c: Change) => void) => HTMLElement;
const LIST_KEY = 'mdv.sbs.list';
/** The open view's change list: rebuilt when a tick changes (main.ts), stepped with F7 / Shift+F7. */
let current: { box: HTMLElement; list?: ChangeList; rowFor: (c: Change) => HTMLElement | undefined } | null = null;

/** Bring a row to the top of the view (both columns: they're one grid) and flash it. */
function show(box: HTMLElement, row: HTMLElement): void {
  const head = box.querySelector<HTMLElement>('.sbs-head')?.offsetHeight ?? 0;
  const top = () => row.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - head - 8;
  const win = box.ownerDocument.defaultView;
  const smooth = !win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  box.scrollTo?.({ top: top(), behavior: smooth ? 'smooth' : 'auto' });
  // Blocks off screen are laid out lazily (content-visibility): their heights were estimates, so land exactly once
  // the glide ends (as Task 79's jumps do).
  const land = () => { box.removeEventListener('scrollend', land); const t = top(); if (Math.abs(t - box.scrollTop) > 2) box.scrollTo?.({ top: t }); };
  box.addEventListener('scrollend', land);
  win?.setTimeout(() => box.removeEventListener('scrollend', land), 1500);
  row.classList.remove('change-flash');
  void row.offsetWidth;
  row.classList.add('change-flash');
}

/** Fill (or refill) the panel: the document's changes, each jumping to its row; ones with no row are shown, inert. */
export function refreshSideList(doc: Document = document): void {
  if (!current?.list) return;
  const { box, list, rowFor } = current;
  const panel = box.querySelector<HTMLElement>('.sbs-changes');
  if (!panel) return;
  const scroll = panel.scrollTop;
  const ul = list((c) => { const row = rowFor(c); if (row) show(box, row); });
  for (const b of ul.querySelectorAll<HTMLButtonElement>('button.change')) {
    const row = rowFor({ key: b.dataset.key ?? '' } as Change);
    if (row) row.dataset.change = b.dataset.key ?? '';
    else b.setAttribute('aria-disabled', 'true');
  }
  panel.querySelector('ul')?.remove();
  panel.append(ul);
  panel.scrollTop = scroll;
  const h = panel.querySelector('h2');
  if (h) h.textContent = t('Changes · {n}', { n: ul.querySelectorAll('button.change').length });
  void doc;
}

/** F7 / Shift+F7 inside the view: the next / previous change's row below / above the top of the view. */
function step(dir: 1 | -1): boolean {
  if (!current) return false;
  const { box } = current;
  const rows = [...box.querySelectorAll<HTMLElement>('.sbs-row[data-change]')];
  if (!rows.length) return true;
  const head = (box.querySelector<HTMLElement>('.sbs-head')?.getBoundingClientRect().bottom ?? 0) + 12;
  const tops = rows.map((r) => r.getBoundingClientRect().top);
  let i = dir > 0 ? tops.findIndex((t) => t > head + 4) : -1;
  if (dir < 0) for (let k = tops.length - 1; k >= 0 && i < 0; k--) if (tops[k] < head - 4) i = k;
  show(box, rows[i >= 0 ? i : dir > 0 ? 0 : rows.length - 1]);
  return true;
}

/** Open (or rebuild) the side-by-side layer for a document compared with `baseline`. */
export function openSideBySide(baseline: string, markdown: string, title: string, base: string | undefined, doc: Document = document, list?: ChangeList): HTMLElement {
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
  const byNow = new Map<string, HTMLElement>(), byOld = new Map<string, HTMLElement>();
  for (const [l, r, kind] of rowsOf(old, now)) {
    const row = doc.createElement('div');
    row.className = `sbs-row sbs-${kind}`;
    if (kind !== 'same') { // Task 84: which change this row shows (content keys, as review.ts gives them)
      if (r !== null && !byNow.has(now[r].key)) byNow.set(now[r].key, row);
      if (l !== null && !byOld.has(old[l].key)) byOld.set(old[l].key, row);
    }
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
  // Task 84: the change list at the side — the document's entries (same order, counts and ticks), each to its row.
  // A removal's key is "-" + the removed blocks' keys; a moved block shows here as added at its new place.
  // Block keys are the blocks' source text (spaces and all): a removal's key starts with its first removed block's.
  const rowFor = (c: Change): HTMLElement | undefined => {
    if (!c.key.startsWith('-')) return byNow.get(c.key);
    let best: [string, HTMLElement] | undefined;
    for (const [k, row] of byOld) if ((c.key === `-${k}` || c.key.startsWith(`-${k} `)) && (!best || k.length > best[0].length)) best = [k, row];
    return best?.[1];
  };
  if (list) {
    const panel = doc.createElement('nav');
    panel.className = 'sbs-changes';
    panel.setAttribute('aria-label', t('Changes'));
    const h = doc.createElement('h2');
    panel.append(h);
    const toggle = doc.createElement('button');
    toggle.type = 'button';
    toggle.className = 'sbs-list-toggle';
    toggle.textContent = t('Changes');
    toggle.title = t('Show or hide the list of changes (F7 / Shift+F7 step through them)');
    const hidden = () => box.classList.contains('sbs-list-off');
    if (localStorage.getItem(LIST_KEY) === '0' || doc.documentElement.classList.contains('narrow')) box.classList.add('sbs-list-off');
    toggle.setAttribute('aria-pressed', String(!hidden()));
    toggle.addEventListener('click', () => {
      box.classList.toggle('sbs-list-off');
      toggle.setAttribute('aria-pressed', String(!hidden()));
      if (!doc.documentElement.classList.contains('narrow')) localStorage.setItem(LIST_KEY, hidden() ? '0' : '1');
    });
    head.insertBefore(toggle, close);
    box.append(panel);
    box.classList.add('sbs-with-list');
  }
  current = { box, list, rowFor };
  refreshSideList(doc);
  box.addEventListener('scroll', () => { // the current change: the last one whose row has reached the top
    const panel = box.querySelector('.sbs-changes');
    if (!panel) return;
    const line = (box.querySelector<HTMLElement>('.sbs-head')?.getBoundingClientRect().bottom ?? 0) + 16;
    let at = '';
    for (const r of box.querySelectorAll<HTMLElement>('.sbs-row[data-change]')) if (r.getBoundingClientRect().top <= line) at = r.dataset.change ?? '';
    for (const b of panel.querySelectorAll<HTMLElement>('button.change')) b.classList.toggle('current', !!at && b.dataset.key === at);
  }, { passive: true });
  doc.body.append(box);
  doc.body.classList.add('with-sbs');
  close.focus();
  void renderDiagrams(box); // Task 82: the old and the new diagram, side by side
  return box;
}

export function bindSideBySide(doc: Document = document): void {
  // Task 84: F7 / Shift+F7 step through the comparison while it's open (before the document's own F7 handler).
  doc.addEventListener('keydown', (e) => {
    if (e.key !== 'F7' || e.ctrlKey || e.altKey || e.metaKey || !doc.querySelector('.sbs')) return;
    if (step(e.shiftKey ? -1 : 1)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  doc.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && doc.querySelector('.sbs')) { e.preventDefault(); closeSideBySide(doc); }
  });
}
