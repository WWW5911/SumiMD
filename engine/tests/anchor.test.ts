import { describe, expect, it } from 'vitest';
import { matchBlock, type Rendered } from '../src/core/anchor';
import { toBlocks } from '../src/core/blocks';

const doc = (markdown: string): Rendered => ({ markdown, blocks: toBlocks(markdown) });
const text = (d: Rendered, i: number) => d.markdown.slice(d.blocks[i].sourceStart, d.blocks[i].sourceEnd);

const base = doc('# A\n\npara a\n\n# B\n\npara b\n\n# C\n\npara c');
const atB = 2; // reader is at "# B"

describe('matchBlock — keep the reader on the same content across a reload', () => {
  it('unchanged document → same block', () => {
    expect(matchBlock(base, atB, base)).toBe(atB);
  });

  it('blocks inserted ABOVE → follows the content, not the index', () => {
    const next = doc('# New\n\nintro\n\nmore\n\n# A\n\npara a\n\n# B\n\npara b\n\n# C\n\npara c');
    expect(text(next, matchBlock(base, atB, next))).toBe('# B');
  });

  it('blocks deleted ABOVE → still the same content', () => {
    const next = doc('# B\n\npara b\n\n# C\n\npara c');
    expect(text(next, matchBlock(base, atB, next))).toBe('# B');
  });

  it('edits BELOW → unaffected', () => {
    const next = doc('# A\n\npara a\n\n# B\n\npara b\n\n# C\n\npara c — edited\n\nnew tail');
    expect(matchBlock(base, atB, next)).toBe(atB);
  });

  it('the anchor block itself edited → falls back to the same position', () => {
    const next = doc('# A\n\npara a\n\n# B (renamed)\n\npara b\n\n# C\n\npara c');
    expect(text(next, matchBlock(base, atB, next))).toBe('# B (renamed)');
  });

  it('duplicate blocks → picks the one nearest the old position', () => {
    const prev = doc('---\n\nx\n\n---\n\ny\n\n---'); // hr at 0, 2, 4
    expect(matchBlock(prev, 2, prev)).toBe(2);
  });

  it('document shrank below the anchor → clamps to the last block', () => {
    const next = doc('# A');
    expect(matchBlock(base, 5, next)).toBe(0);
  });

  it('empty document → -1', () => {
    expect(matchBlock(base, atB, doc(''))).toBe(-1);
  });
});
