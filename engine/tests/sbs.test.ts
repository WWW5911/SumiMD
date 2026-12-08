// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseBlocks } from '../src/core';
import { bindSideBySide, closeSideBySide, openSideBySide, rowsOf } from '../src/sbs';
import type { Change } from '../src/changes';

const before = '# Plan\n\nKeep the old scheduler for a week.\n\nGone paragraph here.\n\nUnchanged tail.\n';
const after = '# Plan\n\nKeep the old scheduler for two weeks.\n\nUnchanged tail.\n\nA new closing line.\n';

describe('side by side (Task 71)', () => {
  it('one row per block pair, an empty side where one has nothing', () => {
    const rows = rowsOf(parseBlocks(before), parseBlocks(after));
    expect(rows.map((r) => r[2])).toEqual(['same', 'changed', 'removed', 'same', 'added']);
    expect(rows[2]).toEqual([2, null, 'removed']);
    expect(rows[4]).toEqual([null, 3, 'added']);
  });

  it('the layer: old left, new right, word marks on both sides, Esc closes', () => {
    bindSideBySide();
    const box = openSideBySide(before, after, 'What you last read', undefined);
    expect(document.body.classList.contains('with-sbs')).toBe(true);
    const rows = [...box.querySelectorAll('.sbs-row')];
    expect(rows).toHaveLength(5);
    const changed = box.querySelector('.sbs-changed')!;
    expect(changed.querySelector('.sbs-right ins.rv-ins')!.textContent).toBe('two weeks');
    expect(changed.querySelector('.sbs-left ins.rv-ins')!.textContent).toBe('a week'); // shown struck: what went
    expect(box.querySelector('.sbs-removed .sbs-right')!.childElementCount).toBe(0);
    expect(box.querySelectorAll('[id]')).toHaveLength(0); // no duplicate anchors
    expect(box.querySelector('.sbs-head span')!.textContent).toBe('What you last read');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.sbs')).toBeNull();
    expect(document.body.classList.contains('with-sbs')).toBe(false);
    closeSideBySide(); // harmless when closed
  });
});

describe('the change list inside side by side (Task 84)', () => {
  // A stand-in for changes.ts's builder: the document's entries, keyed as review.ts keys them.
  const listOf = (keys: string[], clicks: string[]) => (jump: (c: Change) => void) => {
    const ul = document.createElement('ul');
    for (const key of keys) {
      const b = document.createElement('button');
      b.className = 'rel change';
      b.dataset.key = key;
      b.textContent = key.slice(0, 6);
      b.addEventListener('click', () => { clicks.push(key); jump({ key } as Change); });
      const li = document.createElement('li');
      li.append(b);
      ul.append(li);
    }
    return ul;
  };

  it('lists the changes, maps each to its row, jumps there; F7 steps inside the view', () => {
    localStorage.clear();
    bindSideBySide();
    const old = parseBlocks(before), now = parseBlocks(after);
    const keys = [now[1].key, `-${old[2].key}`, now[3].key, 'gone-from-both']; // changed, removed, added, one with no row
    const clicks: string[] = [];
    const box = openSideBySide(before, after, 'What you last read', undefined, document, listOf(keys, clicks));
    const scrolls: number[] = [];
    box.scrollTo = ((o: ScrollToOptions) => { scrolls.push(o.top ?? 0); }) as typeof box.scrollTo;
    const panel = box.querySelector('.sbs-changes')!;
    expect(panel.querySelector('h2')!.textContent).toBe('Changes · 4');
    const buttons = [...panel.querySelectorAll<HTMLButtonElement>('button.change')];
    expect(buttons.map((b) => b.getAttribute('aria-disabled'))).toEqual([null, null, null, 'true']); // no row: inert
    expect([...box.querySelectorAll<HTMLElement>('.sbs-row[data-change]')].map((r) => r.className.split(' ')[1]))
      .toEqual(['sbs-changed', 'sbs-removed', 'sbs-added']);
    buttons[1].click();
    expect(clicks).toEqual([keys[1]]);
    expect(scrolls).toHaveLength(1);
    expect(box.querySelector('.sbs-removed')!.classList.contains('change-flash')).toBe(true);
    const handled = !document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F7', bubbles: true, cancelable: true }));
    expect(handled).toBe(true); // the view's own F7, not the document's
    expect(scrolls).toHaveLength(2);
    expect(box.querySelector('.sbs-list-toggle')!.getAttribute('aria-pressed')).toBe('true');
    (box.querySelector('.sbs-list-toggle') as HTMLButtonElement).click();
    expect(box.classList.contains('sbs-list-off')).toBe(true);
    expect(localStorage.getItem('mdv.sbs.list')).toBe('0'); // remembered
    closeSideBySide();
  });

  it('without a list (no review) there is no panel', () => {
    const box = openSideBySide(before, after, 'x', undefined);
    expect(box.querySelector('.sbs-changes')).toBeNull();
    closeSideBySide();
  });
});
