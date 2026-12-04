// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { renderDocument } from '../src/core';
import { copyText, htmlOf, markdownOf, texOf } from '../src/copy';
import { parseHostMessage } from '../src/bridge';

const md = '# Title\r\n\r\nSome **bold** text with $x^2$ inline.\r\n\r\n$$\r\n\\frac{a}{b}\r\n$$\r\n\r\n[ref]: https://x.test\r\n\r\n- one\r\n- two\r\n\r\nNote[^1].\r\n\r\n[^1]: The note.\r\n';
let doc: ReturnType<typeof setup>;
function setup() {
  const view = renderDocument(md);
  document.body.replaceChildren(view.root);
  return { markdown: md, blocks: view.blocks, root: view.root };
}
const select = (from: Node, fromOffset: number, to: Node, toOffset: number) => {
  const r = document.createRange();
  r.setStart(from, fromOffset);
  r.setEnd(to, toOffset);
  getSelection()!.removeAllRanges();
  getSelection()!.addRange(r);
  return r;
};
const block = (i: number) => doc.root.children[i];
beforeEach(() => (doc = setup()));

describe('copy as Markdown', () => {
  it('whole-block selections equal the source slice exactly (CRLF, ref definitions in gaps)', () => {
    const r = select(block(1), 0, block(3), block(3).childNodes.length); // paragraph .. list
    const want = md.slice(doc.blocks[1].sourceStart, doc.blocks[3].sourceEnd);
    expect(markdownOf(r, doc)).toBe(want);
    expect(want).toContain('[ref]: https://x.test');
    expect(want).toContain('\r\n');
  });

  it('a partial selection copies the blocks it touches', () => {
    const strong = block(1).querySelector('strong')!.firstChild!;
    select(strong, 1, strong, 3);
    expect(copyText('markdown', doc, null)).toBe('Some **bold** text with $x^2$ inline.');
  });

  it('the footnotes section (derived, no own range) is skipped, nothing else lost', () => {
    const last = doc.root.children.length - 1;
    const r = select(block(last - 1), 0, block(last), block(last).childNodes.length);
    expect(markdownOf(r, doc)).toBe('Note[^1].');
  });

  it('nothing selected → nothing', () => {
    getSelection()!.removeAllRanges();
    expect(copyText('markdown', doc, null)).toBe('');
  });
});

describe('formulas → exact TeX', () => {
  it('inline and display', () => {
    const [inline, display] = [doc.root.querySelector('.katex')!, doc.root.querySelector('.katex-display')!];
    expect(texOf(inline)).toBe('$x^2$');
    expect(texOf(display)).toBe('$$\n\\frac{a}{b}\n$$');
  });

  it('"Copy TeX" uses the right-clicked formula, even from deep inside its glyphs', () => {
    getSelection()!.removeAllRanges();
    const glyph = doc.root.querySelector('.katex-display .katex-html span span')!;
    expect(copyText('tex', doc, glyph)).toBe('$$\n\\frac{a}{b}\n$$');
  });

  it('or every formula in the selection', () => {
    select(block(1), 0, block(2), block(2).childNodes.length);
    expect(copyText('tex', doc, null)).toBe('$x^2$\n$$\n\\frac{a}{b}\n$$');
  });
});

describe('copy as HTML', () => {
  it('no engine wrappers, formulas as MathML, a half-selected formula taken whole', () => {
    const glyph = block(1).querySelector('.katex-html')!;
    const r = select(block(1).querySelector('strong')!.firstChild!, 0, glyph, 1);
    const html = htmlOf(r);
    expect(html).not.toContain('data-block-id');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<math');
    expect(html).not.toContain('katex-html');
  });
});

describe('bridge', () => {
  it('copy requests are validated', () => {
    expect(parseHostMessage('{"type":"copy","format":"tex"}')).toEqual({ type: 'copy', format: 'tex' });
    expect(parseHostMessage('{"type":"copy","format":"exe"}')).toBeNull();
  });
});
