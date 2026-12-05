// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderDocument } from '../src/core';
import { officeHtml } from '../src/office';

// Task 48: Copy for Office — inline styles only, MathML for Word's equations, nothing external.
const MD = [
  '# Report',
  '',
  'Text with **bold**, `code`, a [site](https://x.test) and a [doc](other.md). Inline $x^2$.',
  '',
  '$$',
  '\\frac{a}{b}',
  '$$',
  '',
  '```ts',
  'const answer = 42;',
  '```',
  '',
  '| a | b |',
  '|---|--:|',
  '| 1 | 2 |',
  '',
  '> [!WARNING]',
  '> Careful.',
  '',
  '- [x] done',
  '',
].join('\n');

function copy(selector?: string) {
  const view = renderDocument(MD, 'fast');
  document.body.replaceChildren(view.root);
  let range: Range | null = null;
  if (selector) {
    range = document.createRange();
    range.selectNodeContents(view.root.querySelector(selector)!);
  }
  return officeHtml({ markdown: MD, blocks: view.blocks, root: view.root }, range);
}

describe('Copy for Office', () => {
  it('inline styles only: no class, id, script or stylesheet', () => {
    const { html } = copy();
    expect(html).not.toMatch(/\sclass=/);
    expect(html).not.toMatch(/\sid=/);
    expect(html).not.toMatch(/<script|<style|<link/i);
    expect(html).toMatch(/^<div style="font-family:Georgia/);
  });

  it('formulas as MathML (no TeX annotation to show as text); display ones centred', () => {
    const { html } = copy();
    const maths = html.match(/<math[\s\S]*?<\/math>/g)!;
    expect(maths).toHaveLength(2);
    expect(html).not.toContain('<annotation');
    expect(html).not.toContain('<semantics');
    expect(maths[1]).toContain('display="block"');
    expect(maths[1]).toContain('<mfrac>');
  });

  it('code with inline token colours; tables with borders and alignment; alerts as tinted boxes; task boxes', () => {
    const { html } = copy();
    expect(html).toMatch(/<pre style="font-family:Consolas[^"]*">/);
    // (token colours: highlighting loads asynchronously — asserted in e2e copy-office-48)
    expect(html).toMatch(/<td style="border:1px solid #[0-9a-f]{6};padding:3pt 7pt;text-align:right">2<\/td>/i);
    expect(html).toMatch(/<div style="border-left:3pt solid #[0-9a-f]{3,6};background:#[0-9a-f]{6}/i);
    expect(html).toContain('☒ done');
  });

  it('only web / mail links stay links; a selection copies just its blocks, with its text', () => {
    const { html } = copy();
    expect(html).toContain('<a href="https://x.test"');
    expect(html).not.toContain('other.md');
    const part = copy('table');
    expect(part.html).toContain('<table');
    expect(part.html).not.toContain('Report');
    expect(part.text).toContain('a');
  });
});
