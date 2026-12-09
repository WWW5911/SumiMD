/**
 * Task 96: the file changed on disk while the page held unsaved edits — a three-way merge by block. `base` is the text
 * the edits started from, `mine` the draft, `theirs` the file now. Where only one side changed a block, that side
 * wins; where both changed it differently, the result keeps mine and reports a conflict for the user to decide.
 */
import { toBlocks } from './core/blocks';
import { commonBlocks } from './core/patch';

/**
 * The document cut at block starts: each unit is a block plus the gap after it (blank lines, link references, footnote
 * definitions), the first also what precedes block 0. Joined, the units are the document, byte for byte.
 */
export function units(md: string): string[] {
  const starts = toBlocks(md).filter((b) => !b.derived).map((b) => b.sourceStart);
  if (!starts.length) return md ? [md] : [];
  starts[0] = 0;
  return starts.map((s, i) => md.slice(s, i + 1 < starts.length ? starts[i + 1] : md.length));
}

/** A region both sides changed: the merged text holds `mine` at [start, end). */
export interface Conflict { mine: string; theirs: string; start: number; end: number }

export function merge3(base: string, mine: string, theirs: string): { text: string; conflicts: Conflict[] } {
  if (mine === base) return { text: theirs, conflicts: [] };
  if (theirs === base || theirs === mine) return { text: mine, conflicts: [] };
  const B = units(base), M = units(mine), T = units(theirs);
  const inMine = new Map(commonBlocks(B, M));
  const inTheirs = new Map(commonBlocks(B, T));
  // Stable units: unchanged on both sides. commonBlocks pairs are increasing on both sides, so these stay in order.
  const stable: [number, number, number][] = [];
  for (let i = 0; i < B.length; i++) if (inMine.has(i) && inTheirs.has(i)) stable.push([i, inMine.get(i)!, inTheirs.get(i)!]);
  stable.push([B.length, M.length, T.length]);
  let text = '';
  const conflicts: Conflict[] = [];
  let b = 0, m = 0, t = 0;
  const region = (was: string, my: string, their: string) => {
    if (my === was) text += their;
    else if (their === was || their === my) text += my;
    else {
      conflicts.push({ mine: my, theirs: their, start: text.length, end: text.length + my.length });
      text += my;
    }
  };
  for (const [bi, mi, ti] of stable) {
    const n = bi - b;
    if (n > 1 && mi - m === n && ti - t === n) for (let k = 0; k < n; k++) region(B[b + k], M[m + k], T[t + k]); // block by block
    else region(B.slice(b, bi).join(''), M.slice(m, mi).join(''), T.slice(t, ti).join(''));
    if (bi < B.length) text += B[bi];
    b = bi + 1; m = mi + 1; t = ti + 1;
  }
  return { text, conflicts };
}
