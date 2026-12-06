// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { MAX, MAX_BYTES, versionControl, Versions } from '../src/versions';

describe('versions seen while open (Task 65)', () => {
  it('one version per change; an unchanged save is not one; the comparison texts', () => {
    const v = new Versions();
    v.push('C:/d/a.md', 'v1', 1000);
    v.push('C:/d/a.md', 'v1', 2000);
    v.push('C:/d/a.md', 'v2', 3000);
    v.push('C:/d/a.md', 'v3', 4000);
    v.push('', 'welcome', 5000);
    expect(v.list('C:/d/a.md').map((x) => x.md)).toEqual(['v1', 'v2', 'v3']);
    expect(v.list('')).toEqual([]);
    expect(v.base('C:/d/a.md', { kind: 'last' })).toBe('v2');
    expect(v.base('C:/d/a.md', { kind: 'version', at: 1000 })).toBe('v1');
    expect(v.base('C:/d/a.md', { kind: 'version', at: 999 })).toBeUndefined();
    expect(v.base('C:/d/a.md', { kind: 'read' })).toBeUndefined();
  });

  it('memory caps: at most MAX versions and MAX_BYTES of text, the newest always kept', () => {
    const v = new Versions();
    for (let i = 0; i < MAX + 5; i++) v.push('a', `v${i}`, i);
    expect(v.list('a')).toHaveLength(MAX);
    expect(v.list('a')[MAX - 1].md).toBe(`v${MAX + 4}`);
    const big = 'x'.repeat(MAX_BYTES / 2 / 3 + 1); // three of these are just over the byte cap (2 bytes a char)
    const w = new Versions();
    for (let i = 0; i < 3; i++) w.push('b', big + i, i);
    expect(w.list('b').length).toBe(2);
    const huge = new Versions();
    huge.push('c', 'y'.repeat(MAX_BYTES), 1);
    expect(huge.list('c')).toHaveLength(1); // a single version over the cap is still kept
  });

  it('the control: shown from two versions, "the write before this one" and each earlier version', () => {
    const v = new Versions();
    v.push('a', 'v1', Date.UTC(2026, 11, 6, 14, 0, 0));
    expect(versionControl(document, v.list('a'), { kind: 'read' }, () => {})).toBeNull();
    v.push('a', 'v2', Date.UTC(2026, 11, 6, 14, 1, 0));
    v.push('a', 'v3', Date.UTC(2026, 11, 6, 14, 2, 0));
    const pick = vi.fn();
    const box = versionControl(document, v.list('a'), { kind: 'last' }, pick)!;
    expect(box.querySelector('.versions-now')!.textContent).toMatch(/^Version 3 of 3 · \d\d:\d\d:\d\d$/);
    const sel = box.querySelector('select')!;
    expect([...sel.options].map((o) => o.textContent!.replace(/ · .*/, ''))).toEqual(['what you last read', 'the write before this one', 'version 2', 'version 1']);
    expect(sel.value).toBe('last');
    sel.value = sel.options[3].value;
    sel.dispatchEvent(new Event('change'));
    expect(pick).toHaveBeenCalledWith({ kind: 'version', at: v.list('a')[0].at });
  });
});
