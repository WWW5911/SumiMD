import type { Block } from './blocks';

export interface Rendered {
  markdown: string;
  blocks: Block[];
}

const sourceOf = (doc: Rendered, i: number) => doc.markdown.slice(doc.blocks[i].sourceStart, doc.blocks[i].sourceEnd);

/**
 * Live reload keeps the reader's place by CONTENT, not pixels: after a re-render, find the
 * block in `next` that corresponds to block `i` of `prev` — the nearest block with identical
 * source (so edits above the viewport don't move the reader), else the same index (the
 * anchor block itself was edited). -1 if `next` is empty.
 * (A precursor of V2's per-block reconcile, which needs the same correspondence.)
 */
export function matchBlock(prev: Rendered, i: number, next: Rendered): number {
  if (next.blocks.length === 0) return -1;
  const text = sourceOf(prev, i);
  let best = -1;
  for (let j = 0; j < next.blocks.length; j++) {
    if (sourceOf(next, j) === text && (best < 0 || Math.abs(j - i) < Math.abs(best - i))) best = j;
  }
  return best >= 0 ? best : Math.min(i, next.blocks.length - 1);
}
