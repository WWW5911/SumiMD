// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseBlocks } from '../src/core';
import { bindSideBySide, closeSideBySide, openSideBySide, rowsOf } from '../src/sbs';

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
