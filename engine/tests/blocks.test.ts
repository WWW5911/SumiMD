import { describe, expect, it } from 'vitest';
import { lineStarts, toBlocks } from '../src/core/blocks';

/** [type, exact source text the block's range slices back to] — the golden form. */
const slices = (src: string) => toBlocks(src).map((b) => [b.type, src.slice(b.sourceStart, b.sourceEnd)]);

describe('lineStarts', () => {
  it('handles LF, CRLF, lone CR, and a missing final newline', () => {
    expect(lineStarts('a\nb')).toEqual([0, 2, 3]);
    expect(lineStarts('a\r\nb\r\n')).toEqual([0, 3, 6]);
    expect(lineStarts('a\rb')).toEqual([0, 2, 3]);
    expect(lineStarts('')).toEqual([0]);
  });
});

describe('toBlocks — golden cases', () => {
  it('empty document → no blocks', () => {
    expect(toBlocks('')).toEqual([]);
    expect(toBlocks('\n\n  \n')).toEqual([]);
  });

  it('headings and paragraphs, multi-line paragraph kept whole', () => {
    expect(slices('# Title\n\nline one\nline two\n\n## Sub\n')).toEqual([
      ['heading', '# Title'],
      ['paragraph', 'line one\nline two'],
      ['heading', '## Sub'],
    ]);
  });

  it('a nested list is ONE top-level block', () => {
    const src = '- a\n  - a1\n  - a2\n- b\n\nafter\n';
    expect(slices(src)).toEqual([
      ['bullet_list', '- a\n  - a1\n  - a2\n- b'],
      ['paragraph', 'after'],
    ]);
  });

  it('loose ordered list with blank lines between items', () => {
    expect(slices('1. one\n\n2. two\n\n\ntext')).toEqual([
      ['ordered_list', '1. one\n\n2. two'],
      ['paragraph', 'text'],
    ]);
  });

  it('GFM table', () => {
    const src = '| a | b |\n|---|---|\n| 1 | 2 |\n';
    expect(slices(src)).toEqual([['table', '| a | b |\n|---|---|\n| 1 | 2 |']]);
  });

  it('fenced code keeps its fences and inner blank lines', () => {
    const src = 'x\n\n```ts\nconst a = 1;\n\nconst b = 2;\n```\ny';
    expect(slices(src)).toEqual([
      ['paragraph', 'x'],
      ['fence', '```ts\nconst a = 1;\n\nconst b = 2;\n```'],
      ['paragraph', 'y'],
    ]);
  });

  it('unclosed fence runs to end of document', () => {
    expect(slices('```\nno close\n')).toEqual([['fence', '```\nno close']]);
  });

  it('blockquote containing a list is one block', () => {
    expect(slices('> quote\n> - item\n\nafter')).toEqual([
      ['blockquote', '> quote\n> - item'],
      ['paragraph', 'after'],
    ]);
  });

  it('hr, indented code, and raw HTML blocks', () => {
    expect(slices('---\n\n    code\n\n<div>\nhi\n</div>\n')).toEqual([
      ['hr', '---'],
      ['code_block', '    code'],
      ['html_block', '<div>\nhi\n</div>'],
    ]);
  });

  it('CRLF source: ranges point into the ORIGINAL text, CRLF preserved inside blocks', () => {
    const src = '# T\r\n\r\npara\r\nmore\r\n\r\n- a\r\n- b\r\n';
    expect(slices(src)).toEqual([
      ['heading', '# T'],
      ['paragraph', 'para\r\nmore'],
      ['bullet_list', '- a\r\n- b'],
    ]);
  });

  it('keeps trailing spaces on the last content line (hard-break syntax is source)', () => {
    expect(slices('text  \n\nnext')).toEqual([
      ['paragraph', 'text  '],
      ['paragraph', 'next'],
    ]);
  });

  it('ids are unique and positional; tokens span open..close', () => {
    const blocks = toBlocks('# a\n\nb\n\n- c');
    expect(blocks.map((b) => b.id)).toEqual(['b0', 'b1', 'b2']);
    for (const b of blocks) {
      expect(b.tokens[0].level).toBe(0);
      expect(b.tokens.at(-1)!.level).toBe(0);
      expect(b.tokens.reduce((n, t) => n + t.nesting, 0)).toBe(0); // balanced
    }
  });
});

describe('toBlocks — invariants', () => {
  const mixed = [
    '# Heading',
    '',
    'Para with **bold** and a [link](https://x.test).',
    '',
    '- one',
    '  - nested',
    '- two',
    '',
    '> quote',
    '',
    '| h1 | h2 |',
    '|----|----|',
    '| c1 | c2 |',
    '',
    '```js',
    'let x = 1;',
    '',
    '```',
    '',
    '***',
    '',
    '<p>html</p>',
    '',
    'end',
  ].join('\n');

  it('blocks are ordered and non-overlapping', () => {
    const blocks = toBlocks(mixed);
    for (let k = 1; k < blocks.length; k++) {
      expect(blocks[k].sourceStart).toBeGreaterThanOrEqual(blocks[k - 1].sourceEnd);
    }
  });

  it('no content is lost: everything between blocks is whitespace', () => {
    const blocks = toBlocks(mixed);
    let cursor = 0;
    for (const b of blocks) {
      expect(mixed.slice(cursor, b.sourceStart).trim()).toBe('');
      cursor = b.sourceEnd;
    }
    expect(mixed.slice(cursor).trim()).toBe('');
  });

  it('KNOWN GAP: link reference definitions produce no block (they live in parser env)', () => {
    // Documented in docs/wysiwyg-extensibility.md — V2 editing must preserve these gaps verbatim.
    const src = 'See [x][ref].\n\n[ref]: https://x.test\n';
    expect(slices(src)).toEqual([['paragraph', 'See [x][ref].']]);
  });
});
