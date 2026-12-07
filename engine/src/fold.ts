/**
 * Task 68: "Only changes" — in a long document with a few edits, fold every run of unchanged blocks into a
 * "⋯ 42 unchanged blocks" marker (a button that opens it), keeping one block of context each side of a change and the
 * heading of its section. Nothing is removed: folded blocks only get `rv-fold-hidden` (display: none); find, outline
 * and link jumps open the fold they need (revealBlock); print and every export show the whole document.
 */

import { t, tn } from './i18n';

const blocksOf = (root: Element) => [...root.children].filter((c) => c.classList.contains('md-block')) as HTMLElement[];

/** Remove every fold (the mode off, a new review). */
export function clearFolds(root: Element): void {
  for (const f of root.querySelectorAll(':scope > .rv-fold')) f.remove();
  for (const b of root.querySelectorAll(':scope > .rv-fold-hidden')) b.classList.remove('rv-fold-hidden');
  root.classList.remove('rv-only');
}

/** Open the fold a block is in (find / outline / links need it on screen). */
export function revealBlock(el: Element | null | undefined): void {
  const block = el?.closest('.md-block');
  if (!block?.classList.contains('rv-fold-hidden')) return;
  let marker: Element | null = block.previousElementSibling;
  while (marker && !marker.classList.contains('rv-fold')) marker = marker.previousElementSibling;
  if (marker) (marker as HTMLElement).click();
  else block.classList.remove('rv-fold-hidden');
}

/** Fold the unchanged runs of `root` (its review marks say what changed). Returns how many blocks were folded. */
export function foldUnchanged(root: Element, doc: Document = document): number {
  clearFolds(root);
  const blocks = blocksOf(root);
  const at = new Set<number>();
  blocks.forEach((b, i) => { if (b.matches('.review-changed, .review-added, .review-moved')) at.add(i); });
  for (const g of root.querySelectorAll(':scope > .review-deleted, :scope > .review-moved-from')) { // a removal / move sits before the block after it
    let next = g.nextElementSibling;
    while (next && !next.classList.contains('md-block')) next = next.nextElementSibling;
    at.add(next ? blocks.indexOf(next as HTMLElement) : blocks.length - 1);
  }
  if (!at.size) return 0;
  const keep = new Set<number>();
  for (const i of at) {
    for (const k of [i - 1, i, i + 1]) if (k >= 0 && k < blocks.length) keep.add(k);
    for (let k = i; k >= 0; k--) if (blocks[k].classList.contains('md-heading')) { keep.add(k); break; } // its section
  }
  let folded = 0;
  for (let i = 0; i < blocks.length;) {
    if (keep.has(i)) { i++; continue; }
    const run: HTMLElement[] = [];
    while (i < blocks.length && !keep.has(i)) run.push(blocks[i++]);
    for (const b of run) b.classList.add('rv-fold-hidden');
    const marker = doc.createElement('button');
    marker.type = 'button';
    marker.className = 'rv-fold';
    marker.textContent = tn(run.length, '⋯ {n} unchanged block', '⋯ {n} unchanged blocks');
    marker.title = t('Show them');
    marker.addEventListener('click', () => { for (const b of run) b.classList.remove('rv-fold-hidden'); marker.remove(); });
    run[0].before(marker);
    folded += run.length;
  }
  root.classList.add('rv-only');
  return folded;
}
