// @vitest-environment jsdom
import DOMPurify from 'dompurify';
import { describe, expect, it } from 'vitest';
import { renderDocument } from '../src/core';
import { numberXrefs } from '../src/core/crossref';
import { patchBlocks } from '../src/core/patch';

// Task 47: pandoc-crossref labels and references, numbered over the rendered document.
const DOC = [
  '# Results',
  '',
  'See @fig:arch and @tbl:runs; the update is @eq:clip, the loss @eq:loss. Missing: @fig:nope. Email a@fig:x stays.',
  '',
  '![System architecture](arch.png){#fig:arch}',
  '',
  '| run | loss |',
  '|---|--:|',
  '| a | 1 |',
  '',
  ': Training runs {#tbl:runs}',
  '',
  '$$',
  'g \\leftarrow g \\cdot \\min(1, c / \\|g\\|)',
  '$$ {#eq:clip}',
  '',
  '$$ L = \\sum_i \\ell_i $$ {#eq:loss}',
  '',
  '```md',
  '$$ x $$ {#eq:in-code}',
  '```',
  '',
].join('\n');

function rendered(md = DOC, mode: 'fast' | 'strict' = 'fast') {
  const view = renderDocument(md, mode);
  document.body.replaceChildren(view.root);
  numberXrefs(view.root);
  return view;
}
const text = (root: Element, sel: string) => [...root.querySelectorAll(sel)].map((e) => e.textContent!.trim());

describe('cross-references', () => {
  it('numbers figures, tables and equations; references read and link to them', () => {
    const { root } = rendered();
    expect(text(root, '.xref-fig .xref-caption')).toEqual(['Figure 1: System architecture']);
    expect(text(root, '.xref-tbl-caption')).toEqual(['Table 1: Training runs']);
    expect(text(root, '.xref-eq > .xref-no')).toEqual(['(1)', '(2)']);
    const refs = [...root.querySelectorAll<HTMLAnchorElement>('a.xref')].map((a) => [a.textContent, a.getAttribute('href'), a.classList.contains('xref-missing')]);
    expect(refs).toEqual([
      ['Figure 1', '#xref-fig:arch', false], ['Table 1', '#xref-tbl:runs', false],
      ['(1)', '#xref-eq:clip', false], ['(2)', '#xref-eq:loss', false], ['@fig:nope', '#xref-fig:nope', true],
    ]);
    expect(root.textContent).toContain('a@fig:x stays'); // not a reference
    const own = rendered('$$ x $$ {#eq:a}\n\nAs in (@eq:a) and Equation @eq:a.\n').root;
    expect(own.textContent).toContain('As in (1) and Equation (1).'); // no "((1))"
    expect(root.querySelector('#xref-fig\\:arch img')).not.toBeNull();
    expect(root.querySelectorAll('.xref-eq .katex-display')).toHaveLength(2); // a real display formula, both forms
    expect(root.textContent).toContain('{#eq:in-code}'); // fenced code untouched
  });

  it('the source stays exact: block ranges still slice the original text', () => {
    const { blocks } = rendered();
    const eq = blocks.find((b) => b.type === 'math_block')!;
    expect(DOC.slice(eq.sourceStart, eq.sourceEnd)).toContain('$$ {#eq:clip}');
  });

  it('numbers follow a live reload that keeps the later blocks (a figure inserted above)', () => {
    const { root, blocks } = rendered();
    const next = DOC.replace('# Results\n', '# Results\n\n![Overview](o.png){#fig:overview}\n');
    const view = renderDocument(next, 'fast');
    patchBlocks(root as HTMLElement, { markdown: DOC, blocks }, view, next);
    numberXrefs(root);
    expect(text(root, '.xref-fig .xref-caption')).toEqual(['Figure 1: Overview', 'Figure 2: System architecture']);
    expect(root.querySelector('a.xref')!.textContent).toBe('Figure 2');
  });

  it('a duplicate label numbers once; the strict math channel keeps equation numbers', () => {
    const { root } = rendered('![A](a.png){#fig:a}\n\n![B](b.png){#fig:a}\n\n@fig:a\n');
    expect(text(root, '.xref-caption')).toEqual(['Figure 1: A', '??B']);
    const strict = rendered(DOC, 'strict');
    expect(text(strict.root, '.xref-eq > .xref-no')).toEqual(['(1)', '(2)']);
    expect(strict.root.querySelectorAll('.xref-eq .mdv-math')).toHaveLength(2);
  });

  it('the generated markup needs no sanitizing (trust tripwire)', () => {
    const { root } = rendered();
    for (const b of root.querySelectorAll(':scope > .md-block')) {
      const clean = b.cloneNode(true) as Element;
      for (const e of clean.querySelectorAll('.xref-no, a.xref')) { e.textContent = ''; e.removeAttribute('title'); e.classList.remove('xref-missing'); }
      const html = clean.innerHTML;
      if (b.querySelector('.katex')) continue; // KaTeX output is checked by the trust suite itself
      expect(DOMPurify.sanitize(html)).toBe(html);
    }
  });
});
