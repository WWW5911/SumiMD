// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderDocument } from '../src/core';
import { applyReview } from '../src/review';
import { clearFolds, foldUnchanged, revealBlock } from '../src/fold';

const doc = (edit: (i: number) => string) => {
  const parts: string[] = ['# Title'];
  for (let s = 1; s <= 3; s++) {
    parts.push(`## Section ${s}`);
    for (let i = 1; i <= 10; i++) parts.push(edit(s * 100 + i));
  }
  return parts.join('\n\n') + '\n';
};
const plain = (n: number) => `Paragraph ${n} says something ordinary.`;

describe('only changes (Task 68)', () => {
  it('folds unchanged runs, keeping one block of context each side and the section heading', () => {
    const old = doc(plain);
    const now = doc((n) => (n === 105 || n === 306 ? `Paragraph ${n} now says something else entirely, rewritten.` : plain(n)));
    const view = renderDocument(now);
    document.body.replaceChildren(view.root);
    applyReview(view.root, view.blocks, old, 'p');
    const folded = foldUnchanged(view.root);
    const shown = [...view.root.children].filter((c) => c.classList.contains('md-block') && !c.classList.contains('rv-fold-hidden')).map((c) => c.textContent!.trim());
    expect(shown).toEqual(['Section 1', 'Paragraph 104 says something ordinary.', expect.stringContaining('Paragraph 105'), 'Paragraph 106 says something ordinary.',
      'Section 3', 'Paragraph 305 says something ordinary.', expect.stringContaining('Paragraph 306'), 'Paragraph 307 says something ordinary.']);
    expect(folded).toBe(view.blocks.length - shown.length);
    const markers = [...view.root.querySelectorAll('.rv-fold')].map((m) => m.textContent);
    expect(markers[0]).toBe('⋯ 1 unchanged block'); // the title
    expect(markers).toHaveLength(5);
  });

  it('a marker opens its run; revealBlock opens the run a block is in; clearFolds restores everything', () => {
    const old = doc(plain);
    const view = renderDocument(doc((n) => (n === 205 ? 'Paragraph 205 was rewritten completely by the agent today.' : plain(n))));
    document.body.replaceChildren(view.root);
    applyReview(view.root, view.blocks, old, 'p');
    foldUnchanged(view.root);
    const hidden = () => view.root.querySelectorAll('.rv-fold-hidden').length;
    const before = hidden();
    (view.root.querySelector('.rv-fold') as HTMLElement).click();
    expect(hidden()).toBeLessThan(before);
    const deep = [...view.root.querySelectorAll('.md-block')].find((b) => b.textContent!.includes('Paragraph 309'))!;
    expect(deep.classList.contains('rv-fold-hidden')).toBe(true);
    revealBlock(deep.querySelector('p'));
    expect(deep.classList.contains('rv-fold-hidden')).toBe(false);
    clearFolds(view.root);
    expect(hidden()).toBe(0);
    expect(view.root.querySelectorAll('.rv-fold')).toHaveLength(0);
  });

  it('nothing changed: nothing folded', () => {
    const view = renderDocument(doc(plain));
    document.body.replaceChildren(view.root);
    expect(foldUnchanged(view.root)).toBe(0);
    expect(view.root.classList.contains('rv-only')).toBe(false);
  });
});
