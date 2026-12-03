// @vitest-environment jsdom
import DOMPurify from 'dompurify';
import { describe, expect, it } from 'vitest';
import { toBlocks } from '../src/core/blocks';
import { createParser } from '../src/core/parse';
import { hasRawHtml, sanitizeToFragment } from '../src/core/sanitize';

// Option A's premise (core/sanitize.ts): markdown-it output WITHOUT raw HTML is already
// safe, so skipping DOMPurify for it changes nothing. If DOMPurify would alter any of these,
// the fast path is trusting something it shouldn't — this test is the tripwire.

const md = createParser();
const serialize = (n: Node) => {
  const d = document.createElement('div');
  d.append(n);
  return d.innerHTML;
};
const parsed = (html: string) => {
  const t = document.createElement('template');
  t.innerHTML = html;
  return serialize(t.content);
};

const hostileMarkdown = [
  '[js](javascript:alert(1))',
  '[JS](JAVASCRIPT:alert(1))',
  '[entity](&#106;avascript:alert(1))',
  '[spaced](<  javascript:alert(1)>)',
  '[vb](vbscript:msgbox(1))',
  '[file](file:///C:/Windows/win.ini)',
  '<javascript:alert(1)>',
  '![svg](data:image/svg+xml;base64,PHN2Zz48c2NyaXB0PmFsZXJ0KDEpPC9zY3JpcHQ+PC9zdmc+)',
  '![html](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)',
  '![png](data:image/png;base64,iVBORw0KGgo=)',
  '[title](https://x.test "a\\"onmouseover=alert(1)")',
  '![alt " onerror=alert(1) x="](https://x.test/i.png)',
  'escaped &lt;script&gt; and a lone < sign',
  '`<script>alert(1)</script>` in inline code',
  'https://example.com/a?b=1&c="x"onclick=alert(1)',
  '- [x] task\n- [ ] todo',
  '| a | b |\n|:-|-:|\n| 1 | 2 |',
  '> quote **bold** ~~s~~',
  '    <script>indented code</script>',
  // Task 12 syntax: new renderers must stay inside markdown-it's escaping model
  '---\ntitle: <script>alert(1)</script>\nlink: javascript:alert(1)\n---\n\nbody',
  '> [!NOTE]\n> [x](javascript:alert(1)) <-- not a tag',
  'Ref[^x].\n\n[^x]: [y](javascript:alert(1)) note',
  'Term `<b>`\n: def [z](javascript:alert(1))',
  '==[m](javascript:alert(1))== H~<i>~O x^"onmouseover^ :smile:',
  // Task 13: heading ids must never clobber DOM globals (DOMPurify strips such ids)
  '# Title\n\n## location\n\n## cookie "onmouseover=alert(1)\n\n# Title',
];

describe('trusted path: DOMPurify would change nothing on pure-Markdown blocks', () => {
  it.each(hostileMarkdown)('%s', (src) => {
    const blocks = toBlocks(src, md);
    expect(blocks.some(hasRawHtml), 'corpus item must exercise the TRUSTED path').toBe(false);
    for (const b of blocks) {
      const html = md.renderer.render(b.tokens, md.options, {});
      expect(serialize(sanitizeToFragment(html))).toBe(parsed(html));
    }
  });
});

// KaTeX output also takes the trusted path (math tokens are not raw HTML), so the same
// tripwire must hold for hostile TeX. Runs with trust:false (spec/SPEC-math.md).
const hostileTex = [
  '$\\href{javascript:alert(1)}{click}$',
  '$\\url{javascript:alert(1)}$',
  '$\\htmlClass{evil}{x} \\htmlStyle{background:url(javascript:alert(1))}{y}$',
  '$\\htmlId{x}{y} \\htmlData{foo=bar}{z}$',
  '$\\includegraphics{https://evil.test/track.png}$',
  '$\\text{<img src=x onerror=alert(1)>}$',
  '$x</span><script>alert(1)</script>$',
  '$$\n\\text{<script>alert(1)</script>} \\href{javascript:alert(1)}{y}\n$$',
  '$\\frac{1}{$ broken <b>tex</b> after', // error path echoes TeX: must be escaped
];

// The ONE accepted difference: DOMPurify bans MathML <semantics>/<annotation>, which KaTeX uses
// to carry the original TeX as plain text (accessibility, copying a formula). The ban exists
// because of <annotation-xml> (an HTML integration point, mXSS vector); <annotation> is
// text-only, KaTeX never emits <annotation-xml> (asserted below), and we parse KaTeX output
// exactly once (no sanitize→serialize→reparse cycle for mXSS to exploit).
const katexAware = (html: string) =>
  serialize(DOMPurify.sanitize(html, { RETURN_DOM_FRAGMENT: true, ADD_TAGS: ['semantics', 'annotation'], ADD_ATTR: ['encoding'] })!);

describe('trusted path: KaTeX output for hostile TeX', () => {
  it.each(hostileTex)('%s', (src) => {
    const blocks = toBlocks(src, md);
    for (const b of blocks) {
      if (hasRawHtml(b)) continue; // (the last case's "<b>" is real HTML → DOMPurify path, fine)
      const html = md.renderer.render(b.tokens, md.options, {});
      expect(katexAware(html)).toBe(parsed(html));
      const t = document.createElement('template');
      t.innerHTML = html;
      expect(t.content.querySelector('script, img, a[href], annotation-xml')).toBeNull(); // no links/images from TeX
    }
  });

  it('the only element DOMPurify would drop from benign math is the TeX annotation', () => {
    const html = md.renderer.render(toBlocks('$x^2$', md)[0].tokens, md.options, {});
    expect(serialize(sanitizeToFragment(html))).not.toContain('annotation'); // production sanitizer: stricter
    expect(katexAware(html)).toBe(parsed(html)); // …and that is the whole difference
  });
});

describe('hasRawHtml routes HTML-bearing blocks to DOMPurify', () => {
  it.each([
    ['html block', '<div>x</div>', true],
    ['inline html in a paragraph', 'a <img src=x onerror=alert(1)> b', true],
    ['inline html deep in a list item', '- a\n  - b <span>c</span>', true],
    ['html comment', '<!-- hi -->', true],
    // A raw "<" in a link destination breaks the link, leaving a real <script> tag behind.
    ['script inside a broken image link', '![x](data:text/html,<script>alert(1)</script>)', true],
    ['pure markdown', '# t\n\n**b** [l](https://x.test)', false],
  ])('%s', (_label, src, expected) => {
    expect(toBlocks(src, md).some(hasRawHtml)).toBe(expected);
  });
});
