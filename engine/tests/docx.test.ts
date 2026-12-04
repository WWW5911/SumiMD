// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { docxModel, type DPara, type DTable } from '../src/docx';
import { renderDocument } from '../src/core';

// Task 30d: the rendered document → the block model the host writes as OOXML.
const model = (md: string) => {
  const { root } = renderDocument(md, 'fast');
  document.body.replaceChildren(root);
  return docxModel(root, 'T');
};
const paras = (md: string) => model(md).blocks.filter((b): b is DPara => b.k === 'p');

describe('docx model', () => {
  it('headings keep their level and anchor; inline formatting becomes runs', () => {
    const [h, p] = paras('# Title\n\nSome **bold**, *it*, `code`, ~~gone~~, ==hi==, H~2~O, x^2^ and [a link](https://x.test).');
    expect(h).toMatchObject({ style: 'Heading1', bookmark: 'user-content-title', runs: [{ t: 'Title' }] });
    const by = (t: string) => p.runs.find((r) => r.t === t);
    expect(by('bold')).toMatchObject({ b: 1 });
    expect(by('it')).toMatchObject({ i: 1 });
    expect(by('code')).toMatchObject({ code: 1 });
    expect(by('gone')).toMatchObject({ s: 1 });
    expect(by('hi')).toMatchObject({ mark: 1 });
    expect(by('2')).toMatchObject({ sub: 1 });
    expect(by('a link')).toMatchObject({ href: 'https://x.test' });
  });

  it('nested lists: one numbering instance per list, levels by depth; task boxes as glyphs', () => {
    const m = model('1. one\n2. **two**\n   - inner\n- [x] done\n- [ ] todo\n');
    const items = m.blocks.filter((b): b is DPara => b.k === 'p' && !!b.list);
    expect(items.map((p) => [p.runs.map((r) => r.t).join(''), p.list!.level, m.lists[p.list!.num].ordered])).toEqual([
      ['one', 0, true], ['two', 0, true], ['inner', 1, false], ['☒ done', 0, false], ['☐ todo', 0, false],
    ]);
    expect(items[1].runs.find((r) => r.t === 'two')).toMatchObject({ b: 1 }); // formatting kept in tight items
  });

  it('code: a paragraph per line, coloured runs; quotes and alerts', () => {
    const m = model('```ts\nconst a = 1;\nlet b;\n```\n\n> quoted\n\n> [!WARNING]\n> careful\n');
    const code = m.blocks.filter((b): b is DPara => b.k === 'p' && b.style === 'Code');
    expect(code).toHaveLength(2);
    expect(code[0].runs.map((r) => r.t).join('')).toBe('const a = 1;');
    const texts = m.blocks.filter((b): b is DPara => b.k === 'p').map((p) => p.runs.map((r) => r.t).join(''));
    expect(texts).not.toContain('ts');   // the code header (language tag, Copy) isn't content
    expect(texts).not.toContain('Copy');
    const q = m.blocks.find((b): b is DPara => b.k === 'p' && b.runs[0]?.t === 'quoted')!;
    expect(q.quote).toBe(1);
    const warn = m.blocks.filter((b): b is DPara => b.k === 'p' && !!b.alert);
    expect(warn.map((p) => p.runs.map((r) => r.t).join(''))).toEqual(['WARNING', 'careful']);
  });

  it('tables with header and column alignment; math as MathML + TeX', () => {
    const m = model('| a | b |\n|:--|--:|\n| x | 1 |\n\nInline $x^2$ and\n\n$$\n\\frac{1}{2}\n$$\n');
    const t = m.blocks.find((b): b is DTable => b.k === 'table')!;
    expect(t.header).toBe(1);
    expect(t.cols).toEqual(['left', 'right']);
    expect(t.rows[1].map((c) => c.map((r) => r.t).join(''))).toEqual(['x', '1']);
    const inline = m.blocks.flatMap((b) => (b.k === 'p' ? b.runs : [])).find((r) => r.math && !r.math.display)!;
    expect(inline.math!.mathml).toMatch(/^<math/);
    expect(inline.math!.tex).toBe('x^2');
    const display = m.blocks.find((b): b is DPara => b.k === 'p' && b.align === 'center')!;
    expect(display.runs[0].math).toMatchObject({ display: 1, tex: '\\frac{1}{2}' });
  });
});
