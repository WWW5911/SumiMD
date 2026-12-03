// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderDocument } from '../src/core';
import { bindOutline } from '../src/outline';

describe('outline', () => {
  let root: Element = renderDocument('').root;
  document.body.append(root);
  const outline = bindOutline(() => root);
  const show = (md: string) => {
    const next = renderDocument(md).root;
    root.replaceWith(next);
    root = next;
    outline.refresh();
  };
  const nav = () => document.querySelector('nav.outline') as HTMLElement;
  const tree = (ul = nav().querySelector('ul')!): unknown[] =>
    [...ul.children].map((li) => {
      const sub = li.querySelector(':scope > ul') as HTMLUListElement | null;
      const text = li.querySelector(':scope > a')!.textContent;
      return sub ? [text, tree(sub)] : text;
    });

  it('nests headings, links to their ids, skips headings inside quotes, math text once', () => {
    show('# A\n\n## A1\n\n### A1a\n\n## A2\n\n# B $x^2$\n\n> ## quoted\n\n#### deep');
    expect(tree()).toEqual([['A', [['A1', ['A1a']], 'A2']], ['B x2', ['deep']]]);
    expect(nav().querySelector('a')!.getAttribute('href')).toBe('#user-content-a');
    expect(nav().hidden).toBe(false);
    expect(document.body.classList.contains('with-outline')).toBe(true);
  });

  it('follows live reload; hides for documents with fewer than 2 headings', () => {
    show('# Only');
    expect(nav().hidden).toBe(true);
    show('# One\n\n# Two');
    expect(tree()).toEqual(['One', 'Two']);
  });

  it('keyboard: arrows move, Left/Right fold; Ctrl+Shift+O toggles and remembers', () => {
    show('# A\n\n## A1\n\n# B');
    const [a, a1, b] = [...nav().querySelectorAll('a')];
    const key = (t: Element | Document, k: string, o: KeyboardEventInit = {}) =>
      t.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
    a.focus();
    key(a, 'ArrowDown');
    expect(document.activeElement).toBe(a1);
    key(a, 'ArrowLeft'); // collapse A
    expect(a.parentElement!.querySelector('ul')!.hidden).toBe(true);
    a.focus();
    key(a, 'ArrowDown');
    expect(document.activeElement).toBe(b); // A1 is hidden now
    key(a, 'ArrowRight');
    expect(a.parentElement!.querySelector('ul')!.hidden).toBe(false);
    key(document, 'O', { ctrlKey: true, shiftKey: true });
    expect(nav().hidden).toBe(true);
    expect(localStorage.getItem('mdv.outline')).toBe('0');
    key(document, 'O', { ctrlKey: true, shiftKey: true });
    expect(nav().hidden).toBe(false);
  });
});
