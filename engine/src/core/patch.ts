import type { Block } from './blocks';
import type { DocumentView } from './index';

/**
 * Which blocks are unchanged between two versions, as ordered [oldIndex, newIndex] pairs
 * (both strictly increasing). Patience-diff style:
 *  1. match the common prefix and suffix;
 *  2. in what remains, blocks whose text occurs exactly ONCE on each side are reliable
 *     anchors — keep the longest in-order run of them (repeated blocks like "---" can't
 *     hijack the match);
 *  3. recurse into the gaps between anchors.
 * Several scattered edits in one save (find/replace, formatter, git pull) still keep every
 * untouched block.
 */
export function commonBlocks(a: readonly string[], b: readonly string[]): [number, number][] {
  const pairs: [number, number][] = [];

  const diff = (a0: number, a1: number, b0: number, b1: number): void => {
    while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) pairs.push([a0++, b0++]);
    const tail: [number, number][] = [];
    while (a0 < a1 && b0 < b1 && a[a1 - 1] === b[b1 - 1]) tail.push([--a1, --b1]);

    if (a0 < a1 && b0 < b1) {
      const inA = new Map<string, number>(); // text → index, or -1 if repeated
      for (let i = a0; i < a1; i++) inA.set(a[i], inA.has(a[i]) ? -1 : i);
      const inB = new Map<string, number>();
      for (let j = b0; j < b1; j++) inB.set(b[j], inB.has(b[j]) ? -1 : j);
      const anchors: [number, number][] = []; // unique on both sides, in b order
      for (let j = b0; j < b1; j++) {
        const i = inA.get(b[j]);
        if (i !== undefined && i >= 0 && inB.get(b[j]) === j) anchors.push([i, j]);
      }
      const run = longestIncreasingByOld(anchors);
      if (!run.length) { // nothing unique to anchor on (repeated paragraphs): a plain LCS over the gap
        pairs.push(...lcs(a, b, a0, a1, b0, b1));
        for (let k = tail.length - 1; k >= 0; k--) pairs.push(tail[k]);
        return;
      }
      let pa = a0;
      let pb = b0;
      for (const [i, j] of run) {
        diff(pa, i, pb, j);
        pairs.push([i, j]);
        pa = i + 1;
        pb = j + 1;
      }
      if (pa > a0 || pb > b0) diff(pa, a1, pb, b1); // no anchors → leave the gap replaced
    }
    for (let k = tail.length - 1; k >= 0; k--) pairs.push(tail[k]);
  };

  diff(0, a.length, 0, b.length);
  return pairs;
}

/**
 * Classic LCS table over a[a0..a1) × b[b0..b1). ponytail: O(n·m) memory, so only for gaps up to 1M cells (4 MB); a bigger
 * gap with no unique block stays replaced (Myers' O(ND) if that ever matters).
 */
function lcs(a: readonly string[], b: readonly string[], a0: number, a1: number, b0: number, b1: number): [number, number][] {
  const n = a1 - a0, m = b1 - b0;
  if (n * m > 1_000_000) return [];
  const t = new Uint32Array((n + 1) * (m + 1)); // t[i][j] = LCS of a[a0+i..), b[b0+j..)
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      t[i * (m + 1) + j] = a[a0 + i] === b[b0 + j] ? t[(i + 1) * (m + 1) + j + 1] + 1 : Math.max(t[(i + 1) * (m + 1) + j], t[i * (m + 1) + j + 1]);
  const out: [number, number][] = [];
  for (let i = 0, j = 0; i < n && j < m;) {
    if (a[a0 + i] === b[b0 + j]) out.push([a0 + i++, b0 + j++]);
    else if (t[(i + 1) * (m + 1) + j] >= t[i * (m + 1) + j + 1]) i++;
    else j++;
  }
  return out;
}

/** Longest subsequence (already sorted by new index) whose old indices also increase. O(k log k). */
function longestIncreasingByOld(anchors: [number, number][]): [number, number][] {
  const tails: number[] = []; // tails[len-1] = index into anchors ending the best run of that length
  const prev = new Array<number>(anchors.length).fill(-1);
  for (let k = 0; k < anchors.length; k++) {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (anchors[tails[mid]][0] < anchors[k][0]) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) prev[k] = tails[lo - 1];
    tails[lo] = k;
  }
  const out: [number, number][] = [];
  for (let k = tails.length ? tails[tails.length - 1] : -1; k >= 0; k = prev[k]) out.push(anchors[k]);
  return out.reverse();
}

/**
 * Live reload without throwing the page away: unchanged blocks stay the SAME DOM nodes
 * (never moved or detached), changed ones are removed, new ones inserted around them.
 * Unchanged blocks keep their size, highlighting and content-visibility state, so the
 * page doesn't shift under the reader. (First step of V2's per-block reconcile.)
 *
 * `live` is mutated in place to show `next`; block ids are renumbered to `next`'s.
 */
export function patchBlocks(
  live: HTMLElement,
  prev: { markdown: string; blocks: Block[] },
  next: DocumentView,
  nextMarkdown: string,
): { kept: number; replaced: number; inserted: number; changed: Element[] } {
  // Block identity = Block.key (its source; content for derived blocks like footnotes).
  const pairs = commonBlocks(prev.blocks.map((b) => b.key), next.blocks.map((b) => b.key));

  const old = Array.from(live.children);
  const fresh = Array.from(next.root.children);
  const keptFor = new Array<Element | undefined>(fresh.length);
  const keep = new Set<number>();
  for (const [i, j] of pairs) {
    keptFor[j] = old[i];
    keep.add(i);
  }
  old.forEach((el, i) => keep.has(i) || el.remove());

  // Kept nodes are already in order; slot each new block in before its next kept neighbour.
  let ref: Element | null = null;
  const changed: Element[] = [];
  for (let j = fresh.length - 1; j >= 0; j--) {
    const kept = keptFor[j];
    if (kept) {
      ref = kept;
    } else {
      live.insertBefore(fresh[j], ref);
      ref = fresh[j];
      changed.push(fresh[j]);
    }
  }
  changed.reverse();

  // Positional ids must match `next.blocks` again (the invariant V2 relies on).
  Array.from(live.children).forEach((el, i) => ((el as HTMLElement).dataset.blockId = next.blocks[i].id));
  return { kept: pairs.length, replaced: old.length - pairs.length, inserted: fresh.length - pairs.length, changed };
}
