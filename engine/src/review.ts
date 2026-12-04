import { postEvent } from './bridge';
import { parseBlocks, renderBlocks } from './core';
import type { Block } from './core/blocks';
import { commonBlocks } from './core/patch';

/**
 * "Changes since last read" (Task 42). The host keeps, per file, the source the reader last saw (on this machine
 * only) and sends it with the document when it differs. Here the same block diff as live reload (commonBlocks)
 * marks what's new and what changed, and shows what was removed as collapsed ghosts — struck through, never part of
 * find, copy or any export. A bar at the top sums it up; "Mark as read" makes the current version the baseline.
 *
 * Review elements are never .md-block children of their own: the root's blocks stay exactly the document's
 * (live reload clears the review, patches, and reviews again).
 */
export interface ReviewSummary { changed: number; added: number; removed: number }

export const REVIEW_UI = '.review-bar, .review-deleted'; // not content: find, copy, exports skip it

export function clearReview(root: Element): void {
  for (const e of root.querySelectorAll(':scope > .review-bar, :scope > .review-deleted')) e.remove();
  for (const e of root.querySelectorAll(':scope > .review-added, :scope > .review-changed')) e.classList.remove('review-added', 'review-changed');
}

export function applyReview(root: Element, current: Block[], baseline: string, path: string, base?: string, onRead?: () => void): ReviewSummary {
  const start = performance.now();
  clearReview(root);
  const old = parseBlocks(baseline);
  const pairs = commonBlocks(old.map((b) => b.key), current.map((b) => b.key));
  const els = [...root.children]; // = current blocks, in order
  const doc = root.ownerDocument;
  const sum: ReviewSummary = { changed: 0, added: 0, removed: 0 };
  let pi = 0;
  let pj = 0;
  for (const [i, j] of [...pairs, [old.length, current.length] as [number, number]]) {
    const gone = old.slice(pi, i);
    const replaced = gone.length > 0 && j > pj;
    for (let k = pj; k < j; k++) els[k]?.classList.add(replaced ? 'review-changed' : 'review-added');
    if (replaced) sum.changed += j - pj;
    else sum.added += j - pj;
    if (gone.length) {
      sum.removed += gone.length;
      const ghost = doc.createElement('details');
      ghost.className = 'review-deleted';
      const label = doc.createElement('summary');
      label.textContent = gone.length === 1 ? 'Removed' : `Removed · ${gone.length} blocks`;
      const body = renderBlocks(gone, 'fast', base);
      body.className = 'review-old';
      for (const e of body.querySelectorAll('[id]')) e.removeAttribute('id'); // no duplicate anchors
      ghost.setAttribute('aria-label', 'Removed since you last read');
      ghost.append(label, body);
      root.insertBefore(ghost, els[pj] ?? null); // before what replaced it (or where it was)
    }
    pi = i + 1;
    pj = j + 1;
  }
  if (sum.changed + sum.added + sum.removed) root.prepend(bar(doc, sum, path, () => { clearReview(root); onRead?.(); }));
  performance.measure('mdv:review', { start });
  return sum;
}

function bar(doc: Document, s: ReviewSummary, path: string, read: () => void): HTMLElement {
  const el = doc.createElement('div');
  el.className = 'review-bar';
  el.setAttribute('role', 'status');
  const parts = [s.changed && `${s.changed} changed`, s.added && `${s.added} new`, s.removed && `${s.removed} removed`].filter(Boolean);
  const text = doc.createElement('span');
  text.textContent = `Since you last read · ${parts.join(' · ')}`;
  const button = doc.createElement('button');
  button.type = 'button';
  button.textContent = 'Mark as read';
  button.addEventListener('click', () => { read(); postEvent('review-read', path); });
  el.append(text, button);
  return el;
}
