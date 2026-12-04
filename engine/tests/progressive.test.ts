// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderDocument } from '../src/core';
import { patchBlocks } from '../src/core/patch';
import { hasLateDefinitions, safePrefixEnd } from '../src/core/progressive';

const T = 2000; // small target so the test documents stay small

/** First paint from the prefix, then the full render patched in — exactly what main.ts does. */
function progressive(md: string) {
  const cut = safePrefixEnd(md, T);
  const prefix = md.slice(0, cut);
  const first = renderDocument(prefix);
  const late = hasLateDefinitions(md, cut);
  const blocks = late ? first.blocks.map((b) => ({ ...b, key: `partial:${b.key}` })) : first.blocks;
  const prefixNodes = Array.from(first.root.children);
  const full = renderDocument(md);
  const stats = patchBlocks(first.root, { markdown: prefix, blocks }, full, md);
  return { cut, prefix, first, prefixNodes, stats, late };
}

const filler = (n: number) => Array.from({ length: n }, (_, i) => `Paragraph ${i} with **bold** and \`code\`.`).join('\n\n');

const shapes: Record<string, string> = {
  'plain paragraphs': filler(200),
  'a fence spanning the target': filler(40) + '\n\n```js\n' + 'const x = 1;\n\nconst y = 2;\n'.repeat(200) + '```\n\n' + filler(50),
  'display math spanning it': filler(40) + '\n\n$$\n' + 'a + b \\\\\n\n'.repeat(150) + '$$\n\n' + filler(50),
  'a loose list (blank lines between items)': filler(40) + '\n\n' + Array.from({ length: 200 }, (_, i) => `- item ${i}\n\n  continued ${i}`).join('\n\n') + '\n\n' + filler(10),
  'an ordered list': filler(40) + '\n\n' + Array.from({ length: 200 }, (_, i) => `${i + 1}. step ${i}`).join('\n\n') + '\n\n' + filler(10),
  'a long blockquote': filler(40) + '\n\n' + Array.from({ length: 200 }, (_, i) => `> quoted ${i}\n>`).join('\n') + '\n\n' + filler(10),
  'indented code': filler(40) + '\n\n' + '    code line\n\n'.repeat(300) + filler(10),
  'a table': filler(40) + '\n\n| a | b |\n|---|---|\n' + '| 1 | 2 |\n'.repeat(400) + '\n' + filler(10),
  'html blocks': filler(40) + '\n\n' + '<div>\n\nmarkdown inside\n\n</div>\n\n'.repeat(100) + filler(10),
  'CRLF': filler(200).replace(/\n/g, '\r\n'),
  'a reference defined at the end': '[early link][ref] and [^1]\n\n' + filler(200) + '\n\n[ref]: https://example.com\n\n[^1]: A late footnote.',
};

describe('progressive first paint: prefix + patch === one full render', () => {
  it.each(Object.entries(shapes))('%s', (_label, md) => {
    const { cut, first } = progressive(md);
    expect(cut).toBeLessThanOrEqual(md.length);
    expect(first.root.innerHTML).toBe(renderDocument(md).root.innerHTML);
  });

  it('the prefix really is a prefix, and its blocks stay the same DOM nodes', () => {
    const md = shapes['plain paragraphs'];
    const { cut, first, prefixNodes, stats } = progressive(md);
    expect(cut).toBeGreaterThanOrEqual(T);
    expect(cut).toBeLessThan(md.length / 2);
    expect(stats.kept).toBe(prefixNodes.length);
    expect(prefixNodes.every((n) => n.parentElement === first.root)).toBe(true);
  });

  it('never cuts inside a fence or display math', () => {
    for (const label of ['a fence spanning the target', 'display math spanning it']) {
      const md = shapes[label];
      const before = md.slice(0, safePrefixEnd(md, T));
      expect((before.match(/^```/gm) ?? []).length % 2).toBe(0);
      expect((before.match(/^\$\$/gm) ?? []).length % 2).toBe(0);
    }
  });

  it('late definitions: the prefix is replaced, not kept (its links would be wrong)', () => {
    const { late, stats, first } = progressive(shapes['a reference defined at the end']);
    expect(late).toBe(true);
    expect(stats.kept).toBe(0);
    expect(first.root.querySelector('a[href="https://example.com"]')).not.toBeNull();
  });

  it('small documents and documents with no safe cut render in one go', () => {
    expect(safePrefixEnd('# small\n\ntext', T)).toBe('# small\n\ntext'.length);
    const oneFence = '```\n' + 'x\n\n'.repeat(150_000) + '```\n';
    expect(safePrefixEnd(oneFence, T)).toBe(oneFence.length);
  });
});
