import links from '../../tools/e2e/fixtures/links.md?raw';
import math from '../../tools/e2e/fixtures/math.md?raw';
import picked from '../../tools/e2e/fixtures/picked.md?raw';
import syntax from '../../tools/e2e/fixtures/syntax.md?raw';
import { describe, expect, it } from 'vitest';
import { toBlocks } from '../src/core/blocks';
import { rebase, sepOf, splice } from '../src/edit';

// Task 93: only the edited block's bytes change.
const corpus: [string, string][] = [
  ['syntax.md', syntax], ['links.md', links], ['math.md', math], ['picked.md', picked],
  ['crlf + references + footnotes', '# T\r\n\r\nA [ref] and a note[^1].\r\n\r\n[ref]: https://x.test\r\n\r\n- a\r\n- b\r\n\r\n[^1]: The note.\r\n\r\n```js\r\nlet x = 1;\r\n```\r\n'],
  ['front matter', '---\ntitle: T\n---\n\n# Head\n\nText.\n'],
];

describe('editing one block', () => {
  it.each(corpus)('%s: splicing each block with its own text gives back every byte', (_name, md) => {
    for (const b of toBlocks(md).filter((x) => !x.derived)) {
      expect(splice(md, b, md.slice(b.sourceStart, b.sourceEnd))).toBe(md);
    }
  });

  it.each(corpus)('%s: an edit to block k changes bytes only inside its range', (_name, md) => {
    const blocks = toBlocks(md).filter((x) => !x.derived);
    for (const b of blocks) {
      const next = splice(md, b, md.slice(b.sourceStart, b.sourceEnd) + ' EDITED');
      expect(next.slice(0, b.sourceStart)).toBe(md.slice(0, b.sourceStart));
      expect(next.slice(next.length - (md.length - b.sourceEnd))).toBe(md.slice(b.sourceEnd));
    }
  });

  it('the gaps between blocks (link references, footnote definitions) survive an edit next to them', () => {
    const [, md] = corpus[4];
    const para = toBlocks(md).find((b) => b.type === 'paragraph')!;
    const next = splice(md, para, 'A [ref] and a note[^1], edited.');
    expect(next).toContain('[ref]: https://x.test\r\n');
    expect(next).toContain('[^1]: The note.\r\n');
  });

  it('line breaks: the block\'s own, the document\'s when it has none, none forced when it mixes', () => {
    expect(sepOf('a\r\nb', 'x')).toBe('\r\n');
    expect(sepOf('a\nb', 'x\r\n')).toBe('\n');
    expect(sepOf('one line', 'x\r\ny')).toBe('\r\n');
    expect(sepOf('one line', 'x\ny')).toBe('\n');
    expect(sepOf('a\r\nb\nc', 'x')).toBeUndefined();
  });

  it('the user\'s edit is applied to a pending review\'s baseline, so it does not show as a change', () => {
    const baseline = '# Plan\n\nGoal: ship it.\n\nSteps: one.\n';
    const old = '# Plan\n\nGoal: ship it.\n\nSteps: one, two.\n';
    const mine = '# Plan\n\nGoal: ship it today.\n\nSteps: one, two.\n';
    expect(rebase(baseline, old, mine)).toBe('# Plan\n\nGoal: ship it today.\n\nSteps: one.\n');
    expect(rebase('Steps: one.\n', 'Steps: one, two.\n', 'Steps: one, two, three.\n')).toBeNull();
    expect(rebase('x\nx\n', 'x\n', 'y\n')).toBeNull();
  });
});
