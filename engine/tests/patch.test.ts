// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderDocument } from '../src/core';
import { commonBlocks, patchBlocks } from '../src/core/patch';

const base = '# A\n\npara a\n\n# B\n\npara b\n\n# C\n\npara c';

/** Render `prevMd`, then patch it to `nextMd`; returns the live root plus the old nodes. */
function reload(prevMd: string, nextMd: string) {
  const first = renderDocument(prevMd);
  const oldNodes = Array.from(first.root.children);
  const next = renderDocument(nextMd);
  const { changed, ...stats } = patchBlocks(first.root, { markdown: prevMd, blocks: first.blocks }, next, nextMd);
  return { live: first.root, oldNodes, next, stats, changed };
}

/** Patching must never diverge from rendering: the live DOM equals a fresh full render. */
function expectSameAsFreshRender(live: HTMLElement, nextMd: string) {
  expect(live.innerHTML).toBe(renderDocument(nextMd).root.innerHTML);
}

describe('patchBlocks — changed blocks (Task 19 highlight)', () => {
  it('exactly the edited and inserted blocks, in document order; nothing for a deletion', () => {
    const nextMd = base.replace('para b', 'para b EDITED') + '\n\nnew tail';
    const { live, changed } = reload(base, nextMd);
    expect(changed.map((c) => c.textContent!.trim())).toEqual(['para b EDITED', 'new tail']);
    expect(changed.every((c) => c.parentElement === live)).toBe(true);
    expect(reload(base, base).changed).toEqual([]);
    expect(reload(base, base.replace('\n\n# C\n\npara c', '')).changed).toEqual([]);
  });
});

describe('patchBlocks — reload keeps unchanged blocks as the same DOM nodes', () => {
  it('identical document → every node kept, nothing replaced', () => {
    const { live, oldNodes, stats } = reload(base, base);
    expect(stats).toEqual({ kept: 6, replaced: 0, inserted: 0 });
    expect(Array.from(live.children)).toEqual(oldNodes);
  });

  it('edit in the middle → only that block is replaced', () => {
    const nextMd = base.replace('para b', 'para b EDITED');
    const { live, oldNodes, stats } = reload(base, nextMd);
    expect(stats).toEqual({ kept: 5, replaced: 1, inserted: 1 });
    const kids = Array.from(live.children);
    expect(kids.filter((n, i) => n === oldNodes[i])).toHaveLength(5);
    expect(kids[3].textContent).toContain('EDITED');
    expectSameAsFreshRender(live, nextMd);
  });

  it('insert at the TOP → all old nodes survive, shifted down, ids renumbered', () => {
    const nextMd = '# New\n\nintro\n\n' + base;
    const { live, oldNodes, stats } = reload(base, nextMd);
    expect(stats).toEqual({ kept: 6, replaced: 0, inserted: 2 });
    expect(Array.from(live.children).slice(2)).toEqual(oldNodes);
    expect((live.children[2] as HTMLElement).dataset.blockId).toBe('b2');
    expectSameAsFreshRender(live, nextMd);
  });

  it('delete a block → the rest survive', () => {
    const nextMd = '# A\n\npara a\n\n# C\n\npara c';
    const { live, oldNodes, stats } = reload(base, nextMd);
    expect(stats.kept).toBe(4);
    expect(Array.from(live.children)).toEqual([oldNodes[0], oldNodes[1], oldNodes[4], oldNodes[5]]);
    expectSameAsFreshRender(live, nextMd);
  });

  it('append at the END → old nodes untouched', () => {
    const nextMd = base + '\n\n# D';
    const { live, oldNodes, stats } = reload(base, nextMd);
    expect(stats).toEqual({ kept: 6, replaced: 0, inserted: 1 });
    expect(Array.from(live.children).slice(0, 6)).toEqual(oldNodes);
    expectSameAsFreshRender(live, nextMd);
  });

  it('a highlighted code block keeps its DOM (no re-highlight flash) when unchanged', () => {
    const md = '# T\n\n```js\nlet x = 1;\n```\n\ntail';
    const { live, oldNodes } = reload(md, md.replace('tail', 'tail edited'));
    expect(live.children[1]).toBe(oldNodes[1]);
  });

  it('edits at BOTH ends in one save (find/replace, git pull) → the middle survives', () => {
    // The live-reload failure: top inserted AND tail changed, so there's no common prefix or suffix.
    const prevMd = base + '\n\nold tail';
    const nextMd = '# New top\n\n' + base + '\n\nnew tail';
    const { live, oldNodes, stats } = reload(prevMd, nextMd);
    expect(stats.kept).toBe(6); // all of A, B, C and their paragraphs
    expect(Array.from(live.children).slice(1, 7)).toEqual(oldNodes.slice(0, 6));
    expectSameAsFreshRender(live, nextMd);
  });

  it('whole document replaced → everything swapped, invariant holds', () => {
    const nextMd = '- x\n- y\n\n> q';
    const { live } = reload(base, nextMd);
    expect(Array.from(live.children).map((k) => (k as HTMLElement).dataset.blockId)).toEqual(['b0', 'b1']);
    expectSameAsFreshRender(live, nextMd);
  });
});

describe('commonBlocks — which blocks survive', () => {
  const kept = (a: string[], b: string[]) => commonBlocks(a, b).map(([i]) => a[i]);

  it('identical → everything', () => {
    expect(commonBlocks(['a', 'b', 'c'], ['a', 'b', 'c'])).toEqual([[0, 0], [1, 1], [2, 2]]);
  });

  it('scattered edits keep every untouched block', () => {
    expect(kept(['h1', 'p1', 'h2', 'p2', 'h3', 'p3'], ['NEW', 'h1', 'p1', 'h2', 'p2 edited', 'h3', 'p3', 'END']))
      .toEqual(['h1', 'p1', 'h2', 'h3', 'p3']);
  });

  it('a repeated block ("---") inserted at the top cannot hijack the match', () => {
    const a = ['h1', 'p1', '---', 'h2', 'p2', '---', 'h3'];
    const b = ['---', 'h1', 'p1', '---', 'h2', 'p2', '---', 'h3'];
    expect(kept(a, b)).toEqual(a); // all old blocks kept, the new "---" is the insertion
  });

  it('a moved block: keeps the longest in-order run, re-renders the mover', () => {
    expect(kept(['a', 'b', 'c', 'd'], ['b', 'c', 'd', 'a'])).toEqual(['b', 'c', 'd']);
  });

  it('only repeated blocks between the edits (no unique anchor) are still kept, not all replaced', () => {
    const a = ['h', 'One', 'f1', 'f2', 'Two', 'f1', 'f2', 'Three'];
    const b = ['h', 'One!', 'f1', 'f2', 'Two!', 'f1', 'f2', 'Three!'];
    expect(kept(a, b)).toEqual(['h', 'f1', 'f2', 'f1', 'f2']);
  });

  it('nothing in common → nothing kept', () => {
    expect(commonBlocks(['a', 'b'], ['x', 'y'])).toEqual([]);
  });

  it('pairs are strictly increasing on both sides (kept nodes never need moving)', () => {
    const a = ['x', 'a', 'y', 'b', 'x', 'c', 'y', 'd'];
    const b = ['a', 'x', 'c', 'b', 'y', 'd', 'x'];
    const pairs = commonBlocks(a, b);
    for (let k = 1; k < pairs.length; k++) {
      expect(pairs[k][0]).toBeGreaterThan(pairs[k - 1][0]);
      expect(pairs[k][1]).toBeGreaterThan(pairs[k - 1][1]);
    }
    for (const [i, j] of pairs) expect(a[i]).toBe(b[j]);
  });
});
