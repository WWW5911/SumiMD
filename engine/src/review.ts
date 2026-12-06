import { postEvent } from './bridge';
import { parseBlocks, renderBlocks } from './core';
import type { Block } from './core/blocks';
import { commonBlocks } from './core/patch';
import { clearWords, markWords } from './worddiff';
import { clearFolds } from './fold';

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
  clearWords(root); // Task 63
  clearFolds(root); // Task 68
  root.classList.remove('rv-hide-del');
  for (const e of root.querySelectorAll(':scope > .review-bar, :scope > .review-deleted')) e.remove();
  for (const e of root.querySelectorAll(':scope > .review-added, :scope > .review-changed')) {
    e.classList.remove('review-added', 'review-changed', 'review-seen');
    e.removeAttribute('data-review-key');
  }
}

export function applyReview(root: Element, current: Block[], baseline: string, path: string, base?: string,
  on: { read?: () => void; list?: () => void; since?: string; only?: { on: boolean; toggle: () => void } } = {}): ReviewSummary {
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
    for (let k = pj; k < j; k++) {
      els[k]?.classList.add(replaced ? 'review-changed' : 'review-added');
      els[k]?.setAttribute('data-review-key', current[k].key); // Task 66: what "seen" remembers (content-based: a re-edit is new)
    }
    if (replaced) sum.changed += j - pj;
    else sum.added += j - pj;
    // Task 63: a replacement block for block gets its words marked; then the old text needs no ghost of its own.
    let inline = false;
    if (replaced && gone.length === j - pj) {
      const olds = [...renderBlocks(gone, 'fast', base).children];
      inline = olds.map((o, k) => markWords(o, els[pj + k])).every(Boolean);
    }
    if (gone.length && !inline) {
      if (!replaced) sum.removed += gone.length; // a replacement is one change (its old text shown, not counted twice)
      const ghost = doc.createElement('details');
      ghost.className = 'review-deleted';
      const label = doc.createElement('summary'); // a "−" marker in the margin; the words for screen readers
      label.title = replaced ? 'Earlier text (replaced)' : gone.length === 1 ? 'Removed' : `Removed · ${gone.length} blocks`;
      const words = doc.createElement('span');
      words.className = 'review-label';
      words.textContent = label.title;
      label.append(words);
      const body = renderBlocks(gone, 'fast', base);
      body.className = 'review-old';
      for (const e of body.querySelectorAll('[id]')) e.removeAttribute('id'); // no duplicate anchors
      for (const w of body.children) { w.classList.replace('md-block', 'ghost-block'); w.removeAttribute('data-block-id'); } // not the document's blocks
      // Old headings are text now: nothing that asks for "the document's h1" (titles, exports) may find a ghost.
      for (const h of body.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
        const p = doc.createElement('p');
        p.className = `ghost-heading ghost-${h.tagName.toLowerCase()}`;
        p.append(...h.childNodes);
        h.replaceWith(p);
      }
      ghost.setAttribute('aria-label', 'Removed since you last read');
      ghost.setAttribute('data-review-key', `-${gone.map((b) => b.key).join(' ')}`);
      ghost.append(label, body);
      root.insertBefore(ghost, els[pj] ?? null); // before what replaced it (or where it was)
    }
    pi = i + 1;
    pj = j + 1;
  }
  // The pill is fixed (no layout) and last, so the first block stays :first-of-type and indexes stay put.
  if (sum.changed + sum.added + sum.removed) root.append(bar(doc, sum, path, () => { clearReview(root); on.read?.(); }, on.list, root, on.since, on.only));
  performance.measure('mdv:review', { start });
  return sum;
}

function bar(doc: Document, s: ReviewSummary, path: string, read: () => void, list?: () => void, root?: Element, since = 'Since you last read',
  only?: { on: boolean; toggle: () => void }): HTMLElement {
  const el = doc.createElement('div');
  el.className = 'review-bar';
  el.setAttribute('role', 'status');
  const parts = [s.changed && `${s.changed} changed`, s.added && `${s.added} new`, s.removed && `${s.removed} removed`].filter(Boolean);
  const text = doc.createElement('span');
  text.textContent = `${since} · ${parts.join(' · ')}`; // Task 65: or since the write before, or since version n
  const button = doc.createElement('button');
  button.type = 'button';
  button.textContent = 'Mark as read';
  button.title = 'I\u2019ve read this: next time, changes are shown from this version'; // Task 61: says what happens
  button.addEventListener('click', () => { read(); postEvent('review-read', path); });
  el.append(text);
  if (list) {
    const show = doc.createElement('button');
    show.type = 'button';
    show.className = 'review-list';
    show.textContent = 'Changes';
    show.title = 'List the changes (F7 / Shift+F7 to step through them)';
    show.addEventListener('click', list);
    el.append(show);
  }
  if (only) { // Task 68: fold what didn't change
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'review-only';
    b.textContent = 'Only changes';
    b.title = 'Fold the unchanged parts away (Ctrl+Shift+H)';
    b.setAttribute('aria-pressed', String(only.on));
    b.addEventListener('click', () => only.toggle());
    el.append(b);
  }
  if (root?.querySelector('.rv-del')) { // Task 63: the struck old words can be hidden to read the new text alone
    const hide = doc.createElement('button');
    hide.type = 'button';
    hide.className = 'review-words';
    const paint = () => {
      const on = root.classList.contains('rv-hide-del');
      hide.textContent = on ? 'Show removed words' : 'Hide removed words';
      hide.setAttribute('aria-pressed', String(on));
    };
    hide.title = 'Struck words are what the agent took out; hide them to read the new text alone';
    hide.addEventListener('click', () => { root.classList.toggle('rv-hide-del'); paint(); });
    paint();
    el.append(hide);
  }
  el.append(button);
  return el;
}
