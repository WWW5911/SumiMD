// @vitest-environment jsdom
import katex from 'katex';
import { describe, expect, it } from 'vitest';
import { renderDocument } from '../src/core';
import { toBlocks } from '../src/core/blocks';
import { createParser } from '../src/core/parse';

describe('one KaTeX build for HTML and CSS', () => {
  it('the plugin renders with exactly the KaTeX whose CSS we ship (main.ts imports katex/dist)', () => {
    // A nested older copy inside the plugin once generated 0.16 HTML styled by 0.19 CSS:
    // super/subscripts collapsed. Identical output ⇒ same build ⇒ layout matches the CSS.
    const md = createParser();
    const html = md.renderer.render(toBlocks('$x_{i}^{2} \\mathbb{R}^{d_{L-1}}$', md)[0].tokens, md.options, {});
    const direct = katex.renderToString('x_{i}^{2} \\mathbb{R}^{d_{L-1}}', { throwOnError: false, trust: false, strict: 'ignore', maxSize: 50 });
    expect(html).toContain(direct);
  });
});

const render = (md: string) => renderDocument(md);
/** The TeX KaTeX was given, read back from its MathML annotation (criterion 2: preserved exactly). */
const tex = (root: Element) =>
  [...root.querySelectorAll('annotation[encoding="application/x-tex"]')].map((a) => a.textContent);

describe('math tokens: Markdown no longer touches the TeX (spec/SPEC-math.md)', () => {
  it('inline $…$ renders with KaTeX (not display mode)', () => {
    const { root } = render('Energy $E = mc^2$ here.');
    expect(root.querySelector('p .katex')).not.toBeNull();
    expect(root.querySelector('.katex-display')).toBeNull();
    expect(tex(root)).toEqual(['E = mc^2']);
  });

  it('backslash escapes that Markdown used to strip are preserved exactly', () => {
    // Before: \; → ;  \{ → {  \| → |  \, → ,
    const src = String.raw`\{\theta_{t-1},\dots\} \;=\; \big\|x\big\|,\, y`;
    expect(tex(render(`$${src}$`).root)).toEqual([src]);
  });

  it('multi-line display $$…$$ is its own block, in display mode, with an exact source range', () => {
    const md = 'before\n\n$$\n\\min_{\\theta} \\; F(\\theta)\n$$\n\nafter';
    const { root, blocks } = render(md);
    expect(blocks.map((b) => b.type)).toEqual(['paragraph', 'math_block', 'paragraph']);
    expect(md.slice(blocks[1].sourceStart, blocks[1].sourceEnd)).toBe('$$\n\\min_{\\theta} \\; F(\\theta)\n$$');
    expect(root.children[1].className).toBe('md-block md-math_block');
    expect(root.children[1].querySelector('.katex-display')).not.toBeNull();
  });

  it('the constructs used by the trigger document render without errors', () => {
    const md = [
      '$$',
      '\\theta^{t+1} = \\begin{cases}',
      '\\theta - \\eta\\, g, & \\text{若觸發 (trigger)}\\\\[6pt]',
      '\\theta, & \\text{否則}',
      '\\end{cases}',
      '$$',
      '',
      '$$',
      'F(y^j) \\;=\\; F(\\theta) \\;+\\; \\underbrace{\\Delta_j}_{\\text{跨 block 污染}} \\qquad \\text{⚠️ 需核對}',
      '$$',
      '',
      '$$',
      's(K) = \\left.\\frac{\\partial\\, h(\\delta)}{\\partial\\, \\delta}\\right|_{\\delta \\to 0^{+}},\\quad',
      '\\mathbb{R}^{d},\\; \\mathcal{Y}_t,\\; \\tfrac{1}{2} s^\\top M s,\\; H \\succeq 0',
      '$$',
    ].join('\n');
    const { root } = render(md);
    expect(root.querySelectorAll('.katex-display')).toHaveLength(3);
    expect(root.querySelector('.katex-error')).toBeNull();
    expect(tex(root)[1]).toContain('跨 block 污染'); // CJK inside \text survives
  });

  it('math inside table cells, list items and blockquotes', () => {
    const { root } = render('| sym | meaning |\n|---|---|\n| $\\Lambda$ | const |\n\n- item $a_i$\n\n> quote $b^2$');
    expect(root.querySelector('td .katex')).not.toBeNull();
    expect(root.querySelector('li .katex')).not.toBeNull();
    expect(root.querySelector('blockquote .katex')).not.toBeNull();
  });

  it('currency and escaped dollars stay literal text', () => {
    const { root } = render('It costs $5 and $10. Escaped: \\$x\\$.');
    expect(root.querySelector('.katex')).toBeNull();
    expect(root.textContent).toContain('$5 and $10');
    expect(root.textContent).toContain('$x$');
  });

  it('invalid TeX shows an error in place and never breaks the page', () => {
    const { root, blocks } = render('ok $\\frac{1}{$ still ok\n\nnext paragraph');
    expect(blocks).toHaveLength(2);
    expect(root.textContent).toContain('still ok');
    expect(root.textContent).toContain('next paragraph');
  });

  it('a page full of math keeps the block invariant (one tagged wrapper per block)', () => {
    const md = '# T\n\n$a$\n\n$$\nb\n$$\n\n- $c$\n\n| $d$ |\n|---|\n| $e$ |';
    const { root, blocks } = render(md);
    expect([...root.children].map((c) => (c as HTMLElement).dataset.blockId)).toEqual(blocks.map((b) => b.id));
  });
});
