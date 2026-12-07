/**
 * Task 63: inside a block the agent rewrote, mark the words — not the whole block. The old block is rendered
 * (detached), both sides are tokenised from their rendered text (CJK per character; a formula, inline code, an image
 * or an embed is one token), an LCS finds what was kept, and the new block gets `ins.rv-ins` around inserted runs
 * and `del.rv-del` (the old words, struck) where words were taken out. Lists diff item by item, tables cell by cell.
 *
 * When most of a block changed (more than half its tokens), it isn't marked word by word (confetti): the caller keeps
 * the block-level mark. Marks are review elements — clearWords() removes them, and find, copy and every export skip
 * `.rv-del` (and unwrap / ignore `.rv-ins`).
 */

import { highlighting } from './core/render/code';
import { t, tn } from './i18n';

const ATOMIC = '.katex, .katex-display, .mdv-math, mjx-container, code, img, .wiki-embed, .img-missing, .img-blocked, input';
const SKIP = '.rv-del, .katex-mathml, mjx-assistive-mml, .code-head';
const TOKEN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Bopomofo}\p{Script=Hangul}]|[\p{L}\p{N}_'’]+|\s+|[^\s\p{L}\p{N}]/gu;
const MAX_TOKENS = 3000;

interface Tok { key: string; node: Text | Element; start: number; end: number; atomic: boolean }

/** Words, CJK characters, punctuation and atomic elements; whitespace isn't a token (it'd match everywhere and
 *  split runs), it stays between tokens in the text. */
function tokens(root: Element): Tok[] {
  const out: Tok[] = [];
  const walk = (n: Node) => {
    for (const c of [...n.childNodes]) {
      if (c.nodeType === 3) {
        const t = c as Text;
        for (const m of t.data.matchAll(TOKEN)) {
          if (/^\s+$/.test(m[0])) continue;
          out.push({ key: m[0], node: t, start: m.index!, end: m.index! + m[0].length, atomic: false });
        }
      } else if (c.nodeType === 1) {
        const e = c as Element;
        if (e.matches(SKIP)) continue;
        if (e.matches(ATOMIC)) {
          const id = e.getAttribute('data-tex') ?? e.querySelector('annotation')?.textContent ?? e.getAttribute('src') ?? e.textContent ?? '';
          out.push({ key: `\u0000${e.tagName}:${id}`, node: e, start: 0, end: 0, atomic: true });
        } else walk(e);
      }
    }
  };
  walk(root);
  return out;
}

/** Kept pairs [oldIndex, newIndex] of the longest common subsequence (classic DP; inputs are capped). */
function lcs(a: string[], b: string[]): Array<[number, number]> {
  const n = a.length, m = b.length;
  const w = m + 1;
  const t = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    t[i * w + j] = a[i] === b[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  const out: Array<[number, number]> = [];
  for (let i = 0, j = 0; i < n && j < m;) {
    if (a[i] === b[j]) { out.push([i, j]); i++; j++; }
    else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) i++;
    else j++;
  }
  return out;
}

/** The old words of a deleted run, as they read (the spaces between them kept). */
function delOf(doc: Document, toks: Tok[]): HTMLElement {
  const d = doc.createElement('del');
  d.className = 'rv-del';
  d.setAttribute('aria-label', t('removed'));
  toks.forEach((t, k) => {
    if (t.atomic) d.append((t.node as Element).cloneNode(true));
    else d.append((t.node as Text).data.slice(t.start, t.end));
    const next = toks[k + 1];
    if (!next) return;
    if (!t.atomic && next.node === t.node) d.append((t.node as Text).data.slice(t.end, next.start));
    else d.append(' ');
  });
  return d;
}

/**
 * Mark the words of `now` (in the document) that differ from `was` (a detached rendering of the old block).
 * Returns false — and changes nothing — when the block isn't a fit (too big, or mostly rewritten).
 */
export function markText(was: Element, now: Element): boolean {
  const a = tokens(was), b = tokens(now);
  if (a.length > MAX_TOKENS || b.length > MAX_TOKENS || a.length * b.length > 1_500_000) return false; // ponytail: O(n·m) LCS, capped
  const kept = lcs(a.map((t) => t.key), b.map((t) => t.key));
  const changed = a.length + b.length - 2 * kept.length;
  if (!changed) return true; // only whitespace moved: nothing to mark
  if (changed * 2 > a.length + b.length && a.length + b.length > 8) return false; // a short cell / heading: show old → new anyway
  const doc = now.ownerDocument;
  const keptB = new Set(kept.map(([, j]) => j));
  // Deleted runs, by the new token they sit before: the start of the gap (b.length = at the end).
  const dels = new Map<number, Tok[]>();
  let pi = 0, pj = 0;
  for (const [i, j] of [...kept, [a.length, b.length] as [number, number]]) {
    if (i > pi) dels.set(pj, a.slice(pi, i));
    pi = i + 1;
    pj = j + 1;
  }
  // Inserted runs: consecutive new tokens in one text node (an atomic element is a run of its own).
  const runs = new Map<number, number>(); // from -> to
  for (let k = 0; k < b.length; k++) {
    if (keptB.has(k)) continue;
    let e = k;
    while (!b[k].atomic && e + 1 < b.length && !keptB.has(e + 1) && !b[e + 1].atomic && b[e + 1].node === b[k].node) e++;
    runs.set(k, e);
    k = e;
  }
  const wrapped = new Map<number, HTMLElement>();
  // Back to front: a text node keeps its leading part when split, so lower offsets stay valid.
  for (let k = b.length; k >= 0; k--) {
    const to = runs.get(k);
    if (to !== undefined) {
      const tok = b[k];
      const ins = doc.createElement('ins');
      ins.className = 'rv-ins';
      ins.setAttribute('aria-label', t('added'));
      if (tok.atomic) { tok.node.before(ins); ins.append(tok.node); }
      else {
        const mid = (tok.node as Text).splitText(tok.start);
        mid.splitText(b[to].end - tok.start);
        mid.before(ins);
        ins.append(mid);
      }
      wrapped.set(k, ins);
    }
    const gone = dels.get(k);
    if (!gone) continue;
    const d = delOf(doc, gone);
    if (k === b.length) {
      const last = b[b.length - 1];
      if (!last) (now.querySelector('p, h1, h2, h3, h4, h5, h6, li, td, th') ?? now).append(d);
      else if (wrapped.has(b.length - 1) || runs.has(b.length - 1)) (wrapped.get(b.length - 1) ?? last.node).after(d);
      else if (last.atomic) last.node.after(d);
      else { const text = last.node as Text; if (last.end < text.length) text.splitText(last.end).before(d); else text.after(d); }
    } else if (wrapped.has(k)) wrapped.get(k)!.before(d);
    else if (b[k].atomic) b[k].node.before(d);
    else { const text = b[k].node as Text; if (b[k].start === 0) text.before(d); else text.splitText(b[k].start).before(d); }
  }
  return true;
}

const itemsOf = (e: Element) => [...e.querySelectorAll(':scope > ul > li, :scope > ol > li')];
const textOf = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();

/** Lists: item by item — unchanged items untouched, paired items word-marked, the rest marked whole. */
function markList(was: Element, now: Element): boolean {
  const a = itemsOf(was), b = itemsOf(now);
  if (!a.length || !b.length) return false;
  const kept = lcs(a.map(textOf), b.map(textOf));
  let pi = 0, pj = 0;
  for (const [i, j] of [...kept, [a.length, b.length] as [number, number]]) {
    const olds = a.slice(pi, i), news = b.slice(pj, j);
    news.forEach((li, k) => {
      if (k < olds.length && markText(olds[k], li)) return;
      li.classList.add('rv-ins-item');
      if (k < olds.length) {
        const ghost = olds[k].cloneNode(true) as Element;
        ghost.className = 'rv-del rv-del-item';
        ghost.setAttribute('aria-label', t('removed'));
        li.before(ghost);
      }
    });
    const extra = olds.slice(news.length);
    if (extra.length) {
      const at = b[j] ?? null;
      const parent = at?.parentElement ?? b[b.length - 1].parentElement!;
      for (const li of extra) {
        const ghost = li.cloneNode(true) as Element;
        ghost.className = 'rv-del rv-del-item';
        ghost.setAttribute('aria-label', t('removed'));
        parent.insertBefore(ghost, at);
      }
    }
    pi = i + 1; pj = j + 1;
  }
  return true;
}

/** Tables of the same shape: cell by cell. */
function markTable(was: Element, now: Element): boolean {
  const cells = (e: Element) => [...e.querySelectorAll('tr')].map((r) => [...r.children]);
  const a = cells(was), b = cells(now);
  if (a.length !== b.length || a.some((r, i) => r.length !== b[i].length)) return false;
  for (let i = 0; i < b.length; i++) for (let j = 0; j < b[i].length; j++) {
    if (textOf(a[i][j]) === textOf(b[i][j])) continue;
    if (!markText(a[i][j], b[i][j])) b[i][j].classList.add('rv-ins-cell');
  }
  return true;
}

// Task 64: added code lines are painted with the CSS Custom Highlight API (no DOM change: the highlighter's spans can
// span lines, and they're rebuilt when highlighting lands); removed lines go in as struck ghost lines.
const added: Range[] = [];
const paintAdded = () => {
  const reg = (globalThis as { CSS?: { highlights?: Map<string, unknown> } }).CSS?.highlights;
  const H = (globalThis as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  if (reg && H) reg.set('rv-code-add', new H(...added.filter((r) => r.startContainer.isConnected || r.startContainer.getRootNode() !== r.startContainer)));
};

/** Where each line of `code` starts and ends ([text node, offset]; the end is its "\n", or the text's end). */
function lineStarts(code: Element): { starts: Array<[Text, number]>; ends: Array<[Text, number]> } {
  const starts: Array<[Text, number]> = [], ends: Array<[Text, number]> = [];
  const walker = code.ownerDocument.createTreeWalker(code, 4 /* SHOW_TEXT */);
  let pending = true; // the next line starts in the next text node (the first one; or after a node ending in "\n")
  let last: Text | null = null;
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    if (n.parentElement?.closest('.rv-del')) continue;
    if (pending && n.length) { starts.push([n, 0]); pending = false; }
    for (let i = n.data.indexOf('\n'); i >= 0; i = n.data.indexOf('\n', i + 1)) {
      ends.push([n, i]);
      if (i + 1 < n.length) starts.push([n, i + 1]);
      else pending = true; // at this node's end: a ghost line may sit between here and the next node
    }
    last = n;
  }
  if (last && ends.length < starts.length) ends.push([last, last.length]); // a last line without "\n"
  if (pending && last) { starts.push([last, last.length]); ends.push([last, last.length]); } // a last, empty line
  return { starts, ends };
}

let codeGen = 0;

/** The added code lines' text, for tests (jsdom has no highlight registry to look at). */
export const addedLines = (): string[] => added.map((r) => r.toString());

/** A replaced fence, line by line: false when it isn't a fit (too long, or mostly rewritten). */
function markCode(was: Element, now: Element): boolean {
  const oc = was.querySelector('pre code'), nc = now.querySelector('pre code');
  if (!oc || !nc) return false;
  const a = (oc.textContent ?? '').replace(/\n$/, '').split('\n'), b = (nc.textContent ?? '').replace(/\n$/, '').split('\n');
  if (a.length * b.length > 1_500_000) return false;
  const kept = lcs(a, b);
  const changed = a.length + b.length - 2 * kept.length;
  if (!changed) return true;
  if (changed * 2 > a.length + b.length && a.length + b.length > 4) return false;
  const keptB = new Set(kept.map(([, j]) => j));
  const gone = new Map<number, string[]>();
  let pi = 0, pj = 0;
  for (const [i, j] of [...kept, [a.length, b.length] as [number, number]]) {
    if (i > pi) gone.set(pj, a.slice(pi, i));
    pi = i + 1; pj = j + 1;
  }
  const plus = b.length - keptB.size, minus = [...gone.values()].reduce((n, g) => n + g.length, 0);
  const head = now.querySelector('.code-head');
  if (head) {
    const sum = now.ownerDocument.createElement('span');
    sum.className = 'rv-code-sum';
    sum.textContent = [plus && `+${plus}`, minus && `\u2212${minus}`].filter(Boolean).join(' ');
    sum.setAttribute('aria-label', [plus && tn(plus, '{n} line added', '{n} lines added'), minus && t('{n} removed', { n: minus })].filter(Boolean).join(', '));
    head.querySelector('.code-lang')?.after(sum);
  }
  const id = String(++codeGen);
  (now as HTMLElement).dataset.rvCode = id;
  const apply = () => {
    if ((now as HTMLElement).dataset.rvCode !== id) return; // cleared (or reviewed again) meanwhile
    const doc = now.ownerDocument;
    // Removed lines first, back to front (a split keeps the leading part in place); then the added lines are measured
    // around them (a live range would stretch over a ghost inserted at its edge).
    const before = lineStarts(nc).starts;
    for (const k of [...gone.keys()].sort((x, y) => y - x)) {
      const ghost = doc.createElement('span');
      ghost.className = 'rv-del rv-del-line';
      ghost.setAttribute('aria-label', t('removed'));
      ghost.textContent = gone.get(k)!.join('\n') + '\n';
      const at = before[k];
      if (!at) { nc.append(...(nc.textContent?.endsWith('\n') ? [] : ['\n']), ghost); continue; }
      const [node, off] = at;
      if (off === 0) node.before(ghost); else if (off >= node.length) node.after(ghost); else node.splitText(off).before(ghost);
    }
    const { starts, ends } = lineStarts(nc);
    for (let k = 0; k < b.length; k++) {
      if (keptB.has(k) || !starts[k] || !ends[k]) continue;
      const r = doc.createRange();
      r.setStart(...starts[k]);
      r.setEnd(...ends[k]);
      added.push(r);
    }
    paintAdded();
  };
  const pending = highlighting.get(nc);
  if (pending) void pending.then(apply); else apply();
  return true;
}

/** Word-level marks for one replaced block; false = leave it to the block-level mark. */
export function markWords(was: Element, now: Element): boolean {
  if (now.querySelector('.code-block pre code') && was.querySelector('.code-block pre code')) return markCode(was, now); // Task 64
  if (now.querySelector('pre')) return false;
  if (itemsOf(now).length && itemsOf(was).length) return markList(was, now);
  if (now.querySelector('table') && was.querySelector('table')) return markTable(was, now);
  return markText(was, now);
}

/** Remove every word mark under root (live reload / Mark as read / a new review). */
export function clearWords(root: Element): void {
  const parents = new Set<Node>();
  for (const d of root.querySelectorAll('.rv-del')) d.remove();
  for (const i of root.querySelectorAll('ins.rv-ins')) { const p = i.parentNode; if (p) parents.add(p); i.replaceWith(...i.childNodes); }
  for (const e of root.querySelectorAll('.rv-ins-item, .rv-ins-cell')) e.classList.remove('rv-ins-item', 'rv-ins-cell');
  for (const e of root.querySelectorAll('.rv-code-sum')) e.remove();
  for (const e of root.querySelectorAll<HTMLElement>('[data-rv-code]')) delete e.dataset.rvCode; // a late highlight won't mark
  for (let i = added.length - 1; i >= 0; i--) if (root.contains(added[i].startContainer)) added.splice(i, 1); // (live reload clears before it patches)
  paintAdded();
  for (const p of parents) p.normalize();
}
