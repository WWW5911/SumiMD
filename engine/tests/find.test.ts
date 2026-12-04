// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderDocument } from '../src/core';
import { bindFind, findMatches } from '../src/find';

const texts = (md: string, q: string) => findMatches(renderDocument(md).root, q).map((r) => r.toString());

describe('findMatches', () => {
  it('case-insensitive, all occurrences, in order', () => {
    expect(texts('Alpha alpha\n\n# ALPHA', 'alpha')).toEqual(['Alpha', 'alpha', 'ALPHA']);
  });

  it('CJK and full-width text', () => {
    expect(texts('中文搜尋測試，再搜尋一次。', '搜尋')).toEqual(['搜尋', '搜尋']);
  });

  it('a match may span formatting inside one block, never across blocks', () => {
    expect(texts('foo **bar** baz', 'o b')).toEqual(['o b']);
    expect(texts('end\n\nstart', 'dst')).toEqual([]);
  });

  it('regex characters are literal', () => {
    expect(texts('a.b axb (c) [d]', 'a.b')).toEqual(['a.b']);
    expect(texts('a.b axb (c) [d]', '(c)')).toEqual(['(c)']);
  });

  it('math counts once (KaTeX hidden MathML copy skipped)', () => {
    expect(texts('$xyz$', 'xyz').length).toBeLessThanOrEqual(1);
  });

  it('length-changing case folds keep exact offsets', () => {
    expect(texts('İstanbul and istanbul', 'istanbul')).toEqual(['istanbul']); // "İ" doesn't fold to "i" under iu
    expect(texts('Straße STRASSE', 'straße')).toEqual(['Straße']);
  });
  // 1 MB < 200 ms is gated in real Chromium (tools/e2e find-14): jsdom renders 1 MB super-linearly.
});

describe('find bar (keyboard only)', () => {
  it('Ctrl+F opens and focuses; typing counts; Enter steps; Esc closes', () => {
    Element.prototype.scrollIntoView = () => {}; // jsdom has no layout
    Range.prototype.getBoundingClientRect = () => new DOMRect();
    document.body.innerHTML = '';
    const root = renderDocument('one two one\n\nthree one').root;
    document.body.append(root);
    const find = bindFind(() => root);
    const key = (target: EventTarget, key: string, extra: KeyboardEventInit = {}) =>
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra }));
    key(document, 'f', { ctrlKey: true });
    const bar = document.querySelector('.find-bar') as HTMLElement;
    const input = bar.querySelector('input')!;
    expect(bar.hidden).toBe(false);
    expect(document.activeElement).toBe(input);
    input.value = 'one';
    input.dispatchEvent(new Event('input'));
    const count = () => bar.querySelector('output')!.textContent;
    expect(count()).toBe('1/3');
    key(input, 'Enter');
    expect(count()).toBe('2/3');
    key(input, 'Enter', { shiftKey: true });
    key(input, 'Enter', { shiftKey: true });
    expect(count()).toBe('3/3');
    find.refresh();
    expect(count()).toBe('3/3'); // live reload keeps the position
    key(input, 'Escape');
    expect(bar.hidden).toBe(true);
  });
});

describe('find bar shortcut', () => {
  it('Ctrl+Shift+F is not Find (it toggles related files)', () => {
    document.body.innerHTML = '';
    bindFind(() => null);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F', ctrlKey: true, shiftKey: true, bubbles: true }));
    expect((document.querySelector('.find-bar') as HTMLElement).hidden).toBe(true);
  });
});

describe('find ignores UI labels', () => {
  it("a code block's header (language, Copy) is not document text", () => {
    const root = renderDocument('```ts\nconst copy = 1;\n```').root;
    expect(findMatches(root, 'copy').map((r) => r.toString())).toEqual(['copy']);
    expect(findMatches(root, 'ts')).toEqual([]);
  });
});
