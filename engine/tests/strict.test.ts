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
  it.each(hostile)('%s', async (tex) => {
    for (const display of [false, true]) {
      const el = await texToElement(tex, display);
      const html = el.outerHTML;
      expect(el.querySelector('a, script, foreignObject, img, iframe')).toBeNull();
      // The hidden MathML for screen readers (Task 52) carries \text{…} as escaped TEXT ("&lt;img … onerror=…"),
      // so: no handler / javascript: in any attribute, and none in the markup once text nodes are taken out.
      for (const n of [el, ...el.querySelectorAll('*')]) for (const a of n.attributes) expect(/^on/i.test(a.name) || /javascript:/i.test(a.value), `${n.localName} ${a.name}`).toBe(false);
      expect(html.replace(/>[^<]*</g, '><')).not.toMatch(/\son\w+=|javascript:/i);
      // The only hrefs left are MathJax's own glyph references inside the SVG.
      for (const n of el.querySelectorAll('*')) {
        for (const a of n.attributes) if (/href$/i.test(a.name)) expect([n.localName, a.value[0]]).toEqual(['use', '#']);
      }
      expect([...el.querySelectorAll('[class]')].every((n) => [...n.classList].every((c) => /^mjx-|^MathJax|^MJX-/.test(c) || c === ''))).toBe(true);
    }
  });

  it('screen readers get MathML: hidden assistive MathML beside an aria-hidden SVG (Task 52)', async () => {
    const el = await texToElement('\\frac{a}{b}', true);
    expect(el.querySelector('mjx-assistive-mml math mfrac')).not.toBeNull();
    expect(el.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('a normal formula renders as SVG whose glyph references all resolve inside it', async () => {
    const el = await texToElement('\\frac{a}{b} + \\sqrt{x^2}', true);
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
  it('fast is the default and untouched: KaTeX, no placeholders', async () => {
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
    expect([...root.querySelectorAll('.mdv-math[data-done]')].filter((m) => m.querySelector('svg'))).toHaveLength(3); // MathJax 4 may nest an svg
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

describe('strict channel coverage (all bundled extensions, html under Safe)', () => {
  const red = (el: Element) => el.querySelectorAll('[data-mjx-error], [data-mml-node="mtext"][fill="red"]').length;

  it('\\href to http(s) stays a link (handled by links.ts like any other); other schemes do not', async () => {
    const ok = await texToElement(String.raw`\href{https://example.com}{x}`, false);
    expect([...ok.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['https://example.com']);
    for (const bad of ['javascript:alert(1)', 'file:///C:/x', 'data:text/html,x', 'mailto:a@b.c']) {
      expect((await texToElement(String.raw`\href{` + bad + '}{x}', false)).querySelector('a')).toBeNull();
    }
  });

  it('extensions the combined build would autoload are simply there; \\require is a harmless no-op', async () => {
    const cases = [String.raw`\bbox[5px]{x}`, String.raw`\enclose{circle}{x}`, String.raw`\unicode{x263A}`,
      String.raw`\require{cancel}\cancel{x}`, String.raw`\mmlToken{mi}{x}`, String.raw`\style{color:red}{x}`];
    for (const t of cases) expect(red(await texToElement(t, true)), t).toBe(0);
  });

  it('\\style keeps safe properties only', async () => {
    const html = (await texToElement(String.raw`\style{color: red; background-image: url(https://evil.test/x.png); position: fixed}{x}`, false)).outerHTML;
    expect(html).not.toMatch(/url\(|position:\s*fixed/);
  });

  it('equations are numbered per document and \\eqref resolves', async () => {
    const md = '$$\n' + String.raw`\begin{equation}\label{e1}E=mc^2\end{equation}` + '\n$$\n\nSee $' + String.raw`\eqref{e1}` + '$.';
    for (let run = 0; run < 2; run++) { // a second document starts again at (1), no "multiply defined"
      const root = renderDocument(md, 'strict').root;
      await typesetStrict(root);
      expect(red(root)).toBe(0);
      expect(root.querySelectorAll('[data-mml-node="mlabeledtr"]')).toHaveLength(1);
    }
  });

  it('known MathJax 4 gaps (not a configuration problem): \\intertext \\csname \\numberwithin; \\char now works (Task 83)', async () => {
    const gaps = [String.raw`\begin{align} a &= b \\ \intertext{x} c &= d \end{align}`, String.raw`\csname alpha\endcsname`,
      String.raw`\numberwithin{equation}{section}`];
    for (const t of gaps) expect(red(await texToElement(t, true)), t).toBeGreaterThan(0);
    expect(red(await texToElement(String.raw`\char"41`, true))).toBe(0); // a MathJax 3 gap, closed by 4
  });
});

