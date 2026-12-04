// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderDocument } from '../src/core';
import { typesetStrict } from '../src/core/render/math';
import { texToElement } from '../src/core/render/strict';

// The same hostile corpus the fast channel is held to (trust.test.ts), plus MathJax's own HTML macros.
const hostile = [
  '\\href{javascript:alert(1)}{click}',
  '\\url{javascript:alert(1)}',
  '\\class{evil}{x} \\style{background:url(javascript:alert(1))}{y}',
  '\\cssId{x}{y} \\data{foo=bar}{z}',
  '\\require{html} \\href{javascript:alert(1)}{z}',
  '\\text{<img src=x onerror=alert(1)>}',
  'x</span><script>alert(1)</script>',
  '\\color{red; background: url(javascript:alert(1))}{x}',
  '\\newcommand{\\a}{\\a}\\a', // runaway recursion is bounded
];

describe('strict channel (MathJax) under hostile TeX', () => {
  it.each(hostile)('%s', (tex) => {
    for (const display of [false, true]) {
      const el = texToElement(tex, display);
      const html = el.outerHTML;
      expect(el.querySelector('a, script, foreignObject, img, iframe')).toBeNull();
      expect(html).not.toMatch(/\son\w+=|javascript:/i);
      // The only hrefs left are MathJax's own glyph references inside the SVG.
      for (const n of el.querySelectorAll('*')) {
        for (const a of n.attributes) if (/href$/i.test(a.name)) expect([n.localName, a.value[0]]).toEqual(['use', '#']);
      }
      expect([...el.querySelectorAll('[class]')].every((n) => [...n.classList].every((c) => /^mjx-|^MathJax|^MJX-/.test(c) || c === ''))).toBe(true);
    }
  });

  it('a normal formula renders as SVG whose glyph references all resolve inside it', () => {
    const el = texToElement('\\frac{a}{b} + \\sqrt{x^2}', true);
    expect(el.querySelector('svg')).not.toBeNull();
    const uses = [...el.querySelectorAll('use')];
    expect(uses.length).toBeGreaterThan(0); // every glyph is a <use> of a path in <defs>
    for (const u of uses) {
      const ref = u.getAttribute('xlink:href') ?? u.getAttribute('href');
      expect(ref).toMatch(/^#/);
      expect(el.querySelector(`[id="${ref!.slice(1)}"]`)).not.toBeNull();
    }
  });
});

describe('strict render path', () => {
  it('fast is the default and untouched: KaTeX, no placeholders', () => {
    const root = renderDocument('$x^2$\n\n$$\ny\n$$').root;
    expect(root.querySelector('.katex')).not.toBeNull();
    expect(root.querySelector('.mdv-math')).toBeNull();
  });

  it('strict renders placeholders carrying the exact TeX, then typesets them', async () => {
    const root = renderDocument('Inline $a<b$ and\n\n$$\n\\frac{1}{2}\n$$\n\nand $`x`$', 'strict').root;
    const spans = [...root.querySelectorAll<HTMLElement>('.mdv-math')];
    expect(spans.map((s) => [s.dataset.tex, s.hasAttribute('data-display')])).toEqual([['a<b', false], ['\\frac{1}{2}', true], ['x', false]]);
    expect(root.querySelector('.katex')).toBeNull();
    expect(await typesetStrict(root)).toBe(3);
    expect(root.querySelectorAll('.mdv-math[data-done] svg')).toHaveLength(3);
    expect(await typesetStrict(root)).toBe(0); // nothing left
  });
});

describe('copy in strict mode', () => {
  it('Copy TeX / plain copy read the placeholder, before and after typesetting', async () => {
    const { texOf } = await import('../src/copy');
    const root = renderDocument('$a+b$\n\n$$\nc\n$$', 'strict').root;
    const [inline, display] = [...root.querySelectorAll('.mdv-math')];
    expect([texOf(inline), texOf(display)]).toEqual(['$a+b$', '$$\nc\n$$']);
    await typesetStrict(root);
    expect([texOf(inline), texOf(display)]).toEqual(['$a+b$', '$$\nc\n$$']);
  });
});
