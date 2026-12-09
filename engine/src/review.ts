import { still } from './reading';
import { postEvent } from './bridge';
import { parseBlocks, renderBlocks } from './core';
import type { Block } from './core/blocks';
import { commonBlocks } from './core/patch';
import { clearWords, markWords } from './worddiff';
import { clearFolds } from './fold';
import { lineAt } from './editor';
import { N_, t } from './i18n';

/**
 * "Changes since last read" (Task 42). The host keeps, per file, the source the reader last saw (on this machine
 * only) and sends it with the document when it differs. Here the same block diff as live reload (commonBlocks)
 * marks what's new and what changed, and shows what was removed as collapsed ghosts — struck through, never part of
 * find, copy or any export. A bar at the top sums it up; "Mark as read" makes the current version the baseline.
 *
 * Review elements are never .md-block children of their own: the root's blocks stay exactly the document's
 * (live reload clears the review, patches, and reviews again).
 */
export interface ReviewSummary { changed: number; added: number; removed: number; moved: number }

/** Task 74: the marks, by shape (colour is never the only signal). Also on the shortcuts sheet. */
export const LEGEND = N_('Bar with + : new · bar with a dashed frame: changed · − in the margin: removed · double bar with ↷ : moved · underlined: added words · struck: removed words');

/**
 * Task 97: what puts one change back as it was in the compared text — edits on the current text. A change is undone
 * with its whole stretch between unchanged blocks (gaps included, so the bytes come back exactly), or, where blocks
 * were replaced one for one, its block alone; a move takes the stretch it left with it.
 */
export interface Undo { start: number; end: number; text: string }
export const undoOf = new WeakMap<Element, Undo[]>();
export const applyUndo = (markdown: string, edits: Undo[]): string =>
  [...edits].sort((a, b) => b.start - a.start).reduce((m, e) => m.slice(0, e.start) + e.text + m.slice(e.end), markdown);

export const REVIEW_UI = '.review-bar, .review-deleted, .review-moved-from, .review-added-mark'; // not content: find, copy, exports skip it

export function clearReview(root: Element): void {
  clearWords(root); // Task 63
  clearFolds(root); // Task 68
  root.classList.remove('rv-hide-del');
  for (const e of root.querySelectorAll(':scope > .review-bar, :scope > .review-deleted, :scope > .review-moved-from, :scope > .review-added-mark')) e.remove();
  for (const e of root.querySelectorAll(':scope > .review-added, :scope > .review-changed, :scope > .review-moved')) {
    if (e.classList.contains('review-moved')) e.removeAttribute('title'); // "Moved from …" (in whatever language)
    e.classList.remove('review-added', 'review-changed', 'review-moved', 'review-seen');
    e.removeAttribute('data-review-key');
    e.removeAttribute('data-review-old');
    e.removeAttribute('data-review-lines');
  }
}

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, k) => from + k);
const textOf = (b: Block) => b.tokens.filter((t) => t.type === 'inline').map((t) => t.content).join(' ');
const wordsOf = (b: Block) => new Set(textOf(b).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);

/** The heading of the section block `i` is in (its text), or ''. */
function sectionOf(blocks: Block[], i: number): string {
  for (let k = i; k >= 0; k--) if (blocks[k].type === 'heading') return textOf(blocks[k]);
  return '';
}

/**
 * Task 69: blocks that moved — an unmatched old block whose exact text reappears among the unmatched new ones, or (for
 * a removal and an addition in different places) whose words mostly do (Jaccard ≥ 0.6, at least 4 words: moved and
 * edited). Returns new index → old index.
 */
export function findMoves(old: Block[], current: Block[], gaps: Array<{ o: number[]; n: number[] }>): Map<number, number> {
  const moves = new Map<number, number>();
  const used = new Set<number>();
  const byKey = new Map<string, number[]>();
  const gapOfOld = new Map<number, number>();
  gaps.forEach((g, gi) => g.o.forEach((o) => { gapOfOld.set(o, gi); byKey.set(old[o].key, [...(byKey.get(old[o].key) ?? []), o]); }));
  gaps.forEach((g, gi) => {
    for (const n of g.n) {
      const o = (byKey.get(current[n].key) ?? []).find((x) => !used.has(x) && gapOfOld.get(x) !== gi);
      if (o !== undefined) { moves.set(n, o); used.add(o); }
    }
  });
  // Candidates: what a gap has over and above a block-for-block replacement — every block of a pure removal / addition,
  // and the extra ones of a mixed gap (the agent's checkpoint: an edited list plus a paragraph moved in beside it).
  const spare = (mine: number[], theirs: number[], isUsed: (x: number) => boolean) => mine.filter((x) => !isUsed(x)).slice(theirs.filter((y) => !moves.has(y) && !used.has(y)).length);
  const removals = gaps.flatMap((g) => spare(g.o, g.n, (o) => used.has(o))).filter((o) => old[o].type !== 'heading');
  const additions = gaps.flatMap((g) => spare(g.n, g.o, (n) => moves.has(n))).filter((n) => current[n].type !== 'heading');
  for (const n of additions) {
    const w = wordsOf(current[n]);
    if (w.size < 4) continue;
    let best = -1, score = 0.6;
    for (const o of removals) {
      if (used.has(o) || old[o].type !== current[n].type) continue;
      const v = wordsOf(old[o]);
      const inter = [...w].filter((x) => v.has(x)).length;
      const j = inter / (w.size + v.size - inter);
      if (j >= score) { score = j; best = o; }
    }
    if (best >= 0) { moves.set(n, best); used.add(best); }
  }
  return moves;
}

/** Bring a block into view (a moved-from marker's click). */
function goToEl(el: Element | undefined): void {
  if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' });
  (el as HTMLElement).tabIndex = -1;
  (el as HTMLElement).focus({ preventScroll: true });
}

export function applyReview(root: Element, current: Block[], baseline: string, path: string, base?: string,
  on: { read?: () => void; list?: () => void; since?: string; only?: { on: boolean; toggle: () => void }; sideBySide?: () => void; undoAll?: () => void } = {}): ReviewSummary {
  const start = performance.now();
  clearReview(root);
  const old = parseBlocks(baseline);
  const pairs = commonBlocks(old.map((b) => b.key), current.map((b) => b.key));
  const els = [...root.children]; // = current blocks, in order
  const doc = root.ownerDocument;
  const sum: ReviewSummary = { changed: 0, added: 0, removed: 0, moved: 0 };
  const gaps: Array<{ o: number[]; n: number[] }> = [];
  {
    let pi = 0, pj = 0;
    for (const [i, j] of [...pairs, [old.length, current.length] as [number, number]]) {
      gaps.push({ o: range(pi, i), n: range(pj, j) });
      pi = i + 1;
      pj = j + 1;
    }
  }
  const moves = findMoves(old, current, gaps); // Task 69: new index -> old index
  // Task 97: each gap's stretch (between the unchanged blocks around it); gaps a move links are undone together.
  const stretch = gaps.map((_, g) => ({
    start: g > 0 ? current[pairs[g - 1][1]].sourceEnd : 0, end: g < pairs.length ? current[pairs[g][1]].sourceStart : Infinity,
    text: baseline.slice(g > 0 ? old[pairs[g - 1][0]].sourceEnd : 0, g < pairs.length ? old[pairs[g][0]].sourceStart : baseline.length),
  }));
  const group = gaps.map((_, g) => g);
  const top = (g: number): number => (group[g] === g ? g : (group[g] = top(group[g])));
  const gapOf = (side: 'o' | 'n', x: number) => gaps.findIndex((g) => g[side].includes(x));
  for (const [n, o] of moves) group[top(gapOf('n', n))] = top(gapOf('o', o));
  const undoGap = (g: number) => stretch.filter((_, h) => top(h) === top(g));
  const undoable = (el: Element | undefined, edits: Undo[]) => { if (el) undoOf.set(el, edits); };
  // Task 72: the old source and its lines, kept on the marks for "Copy changes".
  const srcOf = (bs: Block[]) => bs.map((b) => baseline.slice(b.sourceStart, b.sourceEnd)).join('\n\n');
  const linesOf = (bs: Block[]) => {
    const a = lineAt(baseline, bs[0].sourceStart), z = lineAt(baseline, bs[bs.length - 1].sourceEnd);
    return a === z ? `${a}` : `${a}-${z}`; // numbers only: report.ts words them in the current language
  };
  const keepOld = (el: Element | undefined, bs: Block[]) => {
    if (!el || !bs.length) return;
    el.setAttribute('data-review-old', srcOf(bs));
    el.setAttribute('data-review-lines', linesOf(bs));
  };
  const movedOld = new Set(moves.values());
  let pi = 0;
  let pj = 0;
  let gi = -1;
  for (const [i, j] of [...pairs, [old.length, current.length] as [number, number]]) {
    gi++;
    const solo = undoGap(gi).length === 1 && !range(pj, j).some((k) => moves.has(k)) && !range(pi, i).some((k) => movedOld.has(k));
    const gone = old.slice(pi, i).filter((_, k) => !movedOld.has(pi + k));
    const fresh = range(pj, j).filter((k) => !moves.has(k));
    const replaced = gone.length > 0 && fresh.length > 0;
    for (let k = pj; k < j; k++) {
      const from = moves.get(k);
      if (from !== undefined) { // Task 69: moved here (perhaps edited on the way)
        undoable(els[k], undoGap(gi));
        els[k]?.classList.add('review-moved');
        els[k]?.setAttribute('data-review-key', current[k].key);
        const where = sectionOf(old, from);
        els[k]?.setAttribute('title', where ? t('Moved from \u201C{where}\u201D', { where }) : t('Moved from further away'));
        if (old[from].key !== current[k].key) markWords(renderBlocks([old[from]], 'fast', base).children[0], els[k]);
        keepOld(els[k], [old[from]]);
        sum.moved++;
        continue;
      }
      els[k]?.classList.add(replaced ? 'review-changed' : 'review-added');
      if (!replaced && els[k]) { // Task 74: the "+" beside a new block (a sibling: the block clips what it draws outside itself)
        const plus = doc.createElement('span');
        plus.className = 'review-added-mark';
        plus.setAttribute('aria-hidden', 'true');
        root.insertBefore(plus, els[k]);
      }
      undoable(els[k], undoGap(gi));
      els[k]?.setAttribute('data-review-key', current[k].key); // Task 66: what "seen" remembers (content-based: a re-edit is new)
    }
    if (replaced) sum.changed += fresh.length;
    else sum.added += fresh.length;
    if (replaced) { // block for block: each its own old text; otherwise the first new block carries the group's
      if (gone.length === fresh.length) fresh.forEach((k, x) => keepOld(els[k], [gone[x]]));
      if (solo && gone.length === fresh.length) fresh.forEach((k, x) => { // one for one: each block on its own
        if (!current[k].derived && !gone[x].derived) undoable(els[k], [{ start: current[k].sourceStart, end: current[k].sourceEnd, text: baseline.slice(gone[x].sourceStart, gone[x].sourceEnd) }]);
      });
      else keepOld(els[fresh[0]], gone);
    }
    // Where a moved block used to be: a margin marker that goes to where it is now.
    for (let k = pi; k < i; k++) {
      if (!movedOld.has(k)) continue;
      const to = [...moves.entries()].find(([, o]) => o === k)![0];
      const marker = doc.createElement('button');
      marker.type = 'button';
      marker.className = 'review-moved-from';
      const where = sectionOf(current, to);
      marker.title = where ? t('Moved to \u201C{where}\u201D', { where }) : t('Moved');
      marker.setAttribute('aria-label', marker.title);
      marker.addEventListener('click', () => goToEl(els[to]));
      root.insertBefore(marker, els[pj] ?? null);
    }
    // Task 63: a replacement block for block gets its words marked; then the old text needs no ghost of its own.
    let inline = false;
    if (replaced && gone.length === fresh.length) {
      const olds = [...renderBlocks(gone, 'fast', base).children];
      inline = olds.map((o, k) => markWords(o, els[fresh[k]])).every(Boolean);
    }
    if (gone.length && !inline) {
      if (!replaced) sum.removed += gone.length; // a replacement is one change (its old text shown, not counted twice)
      const ghost = doc.createElement('details');
      ghost.className = 'review-deleted';
      const label = doc.createElement('summary'); // a "−" marker in the margin; the words for screen readers
      label.title = replaced ? t('Earlier text (replaced)') : gone.length === 1 ? t('Removed') : t('Removed · {n} blocks', { n: gone.length });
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
      ghost.setAttribute('aria-label', t('Removed since you last read'));
      ghost.setAttribute('data-review-key', `-${gone.map((b) => b.key).join(' ')}`);
      keepOld(ghost, gone);
      undoable(ghost, undoGap(gi));
      ghost.append(label, body);
      root.insertBefore(ghost, els[fresh[0] ?? j] ?? els[pj] ?? null); // before what replaced it (or where it was)
    }
    pi = i + 1;
    pj = j + 1;
  }
  // The pill is fixed (no layout) and last, so the first block stays :first-of-type and indexes stay put.
  if (sum.changed + sum.added + sum.removed + sum.moved) root.append(bar(doc, sum, path, () => { clearReview(root); on.read?.(); }, on.list, root, on.since, on.only, on.sideBySide, on.undoAll));
  performance.measure('mdv:review', { start });
  return sum;
}

function bar(doc: Document, s: ReviewSummary, path: string, read: () => void, list?: () => void, root?: Element, since = t('Since you last read'),
  only?: { on: boolean; toggle: () => void }, sideBySide?: () => void, undoAll?: () => void): HTMLElement {
  const el = doc.createElement('div');
  el.className = 'review-bar';
  el.setAttribute('role', 'status');
  const parts = [s.changed && t('{n} changed', { n: s.changed }), s.added && t('{n} new', { n: s.added }), s.removed && t('{n} removed', { n: s.removed }), s.moved && t('{n} moved', { n: s.moved })].filter(Boolean);
  const text = doc.createElement('span');
  text.textContent = `${since} · ${parts.join(' · ')}`; // Task 65: or since the write before, or since version n
  text.title = t(LEGEND); // Task 74: what each mark means, by shape
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'review-mark-read'; // Task 85: the "All changes seen" notice presses it
  button.textContent = t('Mark as read');
  button.title = t('I\u2019ve read this: next time, changes are shown from this version'); // Task 61: says what happens
  button.addEventListener('click', () => { read(); postEvent('review-read', path); });
  el.append(text);
  if (list) {
    const show = doc.createElement('button');
    show.type = 'button';
    show.className = 'review-list';
    show.textContent = t('Changes');
    show.title = t('List the changes (F7 / Shift+F7 to step through them)');
    show.addEventListener('click', list);
    el.append(show);
  }
  if (sideBySide) { // Task 71: the compared text and the document in two columns
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'review-sbs';
    b.textContent = t('Side by side');
    b.title = t('Old and new in two columns (Esc to come back)');
    b.addEventListener('click', sideBySide);
    el.append(b);
  }
  if (only) { // Task 68: fold what didn't change
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'review-only';
    b.textContent = t('Only changes');
    b.title = t('Fold the unchanged parts away (Ctrl+Shift+H)');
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
      hide.textContent = on ? t('Show removed words') : t('Hide removed words');
      hide.setAttribute('aria-pressed', String(on));
    };
    hide.title = t('Struck words are what the agent took out; hide them to read the new text alone');
    hide.addEventListener('click', () => { root.classList.toggle('rv-hide-del'); paint(); });
    paint();
    el.append(hide);
  }
  if (undoAll) { // Task 97: only with Settings > Editing on
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'review-undo-all';
    b.textContent = t('Undo all');
    b.title = t('Put the whole file back as it was in the compared version');
    b.addEventListener('click', undoAll);
    el.append(b);
  }
  el.append(button);
  return el;
}
