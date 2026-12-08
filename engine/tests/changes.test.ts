// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderDocument } from '../src/core';
import { applyReview } from '../src/review';
import { bindChanges, changesIn } from '../src/changes';
import { Tabs } from '../src/tabs';

// Task 43: the review's changes as a list, F7 navigation, follow mode, and the "updated" dot.
beforeEach(() => {
  localStorage.clear();
  window.HybridWebView = { SendRawMessage: () => {} };
  window.scrollTo = vi.fn() as never;
});

function reviewed() {
  const view = renderDocument('# T\n\nKept.\n\nNew wording.\n\nTail.\n\nBrand new paragraph that is rather long, much longer than sixty characters in all.\n', 'fast');
  document.body.replaceChildren(view.root);
  applyReview(view.root, view.blocks, '# T\n\nKept.\n\nOld wording.\n\nGone.\n\nTail.\n', 'p');
  return view.root;
}

describe('change list', () => {
  it('one entry per changed / new / removed place, in document order, with a short preview', () => {
    const list = changesIn(reviewed());
    expect(list.map((c) => c.kind)).toEqual(['changed', 'added']); // the old text's ghost belongs to the change
    expect(list[0].text).toBe('New wording.');
    expect(list[1].text).toHaveLength(60);
    expect(list[1].text.endsWith('…')).toBe(true);
    const pure = renderDocument('# T\n\nA.\n', 'fast');
    applyReview(pure.root, pure.blocks, '# T\n\nGone.\n\nA.\n', 'p');
    expect(changesIn(pure.root).map((c) => [c.kind, c.text])).toEqual([['removed', 'Gone.']]);
  });

  it('the panel section: buttons that jump; a Follow toggle that is remembered', () => {
    const root = reviewed();
    const changes = bindChanges(() => root);
    const section = changes.section()!;
    expect(section.querySelector('h2')!.textContent).toBe('Changes · 2');
    expect(section.querySelectorAll('button.change')).toHaveLength(2);
    section.querySelector<HTMLButtonElement>('button.change')!.click();
    expect(window.scrollTo).toHaveBeenCalled();
    const toggle = section.querySelector<HTMLButtonElement>('.follow-toggle')!;
    expect(toggle.getAttribute('aria-pressed')).toBe('false'); // off by default
    toggle.click();
    expect(localStorage.getItem('mdv.follow')).toBe('1');
    expect(bindChanges(() => root).follow).toBe(true);
    expect(bindChanges(() => document.createElement('article')).section()).toBeNull(); // nothing to list
  });

  it('follow: goes to what changed — but not while the reader selects text or holds the mouse', () => {
    const root = reviewed();
    localStorage.setItem('mdv.follow', '1');
    const changes = bindChanges(() => root);
    const target = root.querySelector('.review-added')!;
    const range = document.createRange();
    range.selectNodeContents(root.querySelector('h1')!);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
    expect(changes.followed([target])).toBe(false);
    getSelection()!.removeAllRanges();
    document.dispatchEvent(new Event('pointerdown'));
    expect(changes.followed([target])).toBe(false);
    document.dispatchEvent(new Event('pointerup'));
    expect(changes.followed([target])).toBe(true);
    localStorage.setItem('mdv.follow', '0');
    expect(bindChanges(() => root).followed([target])).toBe(false); // off: never
  });
});

describe('updated dot', () => {
  it('a background tab that changed shows a dot until it is viewed', () => {
    const host = document.createElement('div');
    document.body.replaceChildren(host);
    const tabs = new Tabs(host, () => {});
    document.body.append((tabs as unknown as { bar: HTMLElement }).bar);
    const mk = (path: string) => ({ path, markdown: '', blocks: [], root: document.createElement('article') });
    tabs.add(mk('a.md'));
    tabs.add(mk('b.md'));
    tabs.get('a.md')!.updated = true;
    tabs.paint();
    expect(document.querySelector('.tab.updated')?.getAttribute('data-path')).toBe('a.md');
    tabs.activate('a.md');
    expect(document.querySelector('.tab.updated')).toBeNull();
  });
});

describe('ticking changes off (Task 66)', () => {
  it('each change has a content key; ✓ toggles it; Space on the current change ticks it and goes on', () => {
    const root = reviewed();
    const list = changesIn(root);
    expect(list.every((c) => c.key.length > 0)).toBe(true);
    expect(new Set(list.map((c) => c.key)).size).toBe(list.length);
    const ticked = new Set<string>();
    const changes = bindChanges(() => root, document, { isSeen: (k) => ticked.has(k), toggle: (k) => { if (!ticked.delete(k)) ticked.add(k); } });
    const box = changes.section()!;
    const checks = [...box.querySelectorAll<HTMLButtonElement>('.change-seen')];
    expect(checks).toHaveLength(list.length);
    expect(checks[0].getAttribute('aria-pressed')).toBe('false');
    checks[1].click();
    expect(ticked.has(list[1].key)).toBe(true);
    (list[0].el as HTMLElement).tabIndex = -1;
    (list[0].el as HTMLElement).focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    expect(ticked.has(list[0].key)).toBe(true);
    expect(changes.section()!.querySelectorAll('li.seen')).toHaveLength(2);
  });
});

describe('where the changes are (Task 70)', () => {
  it('counts changes per section and groups the change list under section headings', async () => {
    const { sectionsOf } = await import('../src/changes');
    const { bindOutline } = await import('../src/outline');
    const before = '# Doc\n\n## A\n\nOne.\n\nTwo.\n\n## B\n\nThree.\n\nFour.\n\n## C\n\nFive.\n';
    const after = '# Doc\n\n## A\n\nOne, edited here.\n\nTwo, edited too.\n\n## B\n\nThree.\n\nFour.\n\n## C\n\nFive, edited.\n';
    const view = renderDocument(after, 'fast');
    document.body.replaceChildren(view.root);
    applyReview(view.root, view.blocks, before, 'p');
    const { counts } = sectionsOf(view.root);
    expect([...counts.entries()].map(([h, n]) => `${h.textContent}:${n}`)).toEqual(['A:2', 'C:1']);
    const changes = bindChanges(() => view.root);
    expect([...changes.section()!.querySelectorAll('.change-section')].map((e) => e.textContent)).toEqual(['A', 'C']);
    localStorage.setItem('mdv.outline', '1');
    const outline = bindOutline(() => view.root);
    outline.refresh();
    const badges = [...document.querySelectorAll('.outline .ol-changes')].map((b) => `${b.previousElementSibling!.textContent}:${b.textContent}`);
    expect(badges).toEqual(['A:2', 'C:1']);
    expect(document.querySelector('.outline a[aria-label]')!.getAttribute('aria-label')).toBe('A, 2 changes');
  });
});

describe('ticking moves on (Task 85)', () => {
  it('a tick jumps to the next unseen change (skipping seen ones, wrapping) and focuses its ✓; unticking stays; the last one offers Mark as read', () => {
    const now = ['# T', 'One changed.', 'Keep a.', 'Two changed.', 'Keep b.', 'Three changed.', 'Keep c.', 'Four changed.'].join(String.fromCharCode(10, 10));
    const was = ['# T', 'One.', 'Keep a.', 'Two.', 'Keep b.', 'Three.', 'Keep c.', 'Four.'].join(String.fromCharCode(10, 10));
    const view = renderDocument(now, 'fast');
    document.body.replaceChildren(view.root);
    applyReview(view.root, view.blocks, was, 'p');
    const root = view.root;
    const list = changesIn(root);
    expect(list).toHaveLength(4);
    const ticked = new Set<string>([list[1].key]); // the second one already seen
    const nav = document.createElement('nav');
    document.body.append(nav);
    const jumps: string[] = [];
    let changes: ReturnType<typeof bindChanges>;
    const paint = () => { nav.replaceChildren(changes.list((c) => jumps.push(c.key))); }; // a tick rebuilds the list, as main.ts does
    changes = bindChanges(() => root, document, { isSeen: (k) => ticked.has(k), toggle: (k) => { if (!ticked.delete(k)) ticked.add(k); paint(); } });
    paint();
    const tickOf = (key: string) => [...nav.querySelectorAll<HTMLElement>('button.change')].find((b) => b.dataset.key === key)!.parentElement!.querySelector<HTMLButtonElement>('.change-seen')!;
    tickOf(list[0].key).click();
    expect(jumps).toEqual([list[2].key]); // the seen second one skipped
    expect(document.activeElement).toBe(tickOf(list[2].key)); // Space walks on from here
    tickOf(list[0].key).click(); // untick: no move
    expect(jumps).toHaveLength(1);
    tickOf(list[2].key).click(); // on to the fourth (still unseen)
    expect(jumps.at(-1)).toBe(list[3].key);
    tickOf(list[3].key).click(); // nothing after it: wraps back to the first (unticked again)
    expect(jumps.at(-1)).toBe(list[0].key);
    for (const c of list) if (!ticked.has(c.key) && c.key !== list[0].key) ticked.add(c.key);
    paint();
    tickOf(list[0].key).click(); // the last one
    const notice = document.querySelector('.notice')!;
    expect(notice.textContent).toContain('All changes seen');
    expect(notice.querySelector('.notice-action')!.textContent).toBe('Mark as read');
    expect(jumps).toHaveLength(3); // no jump after the last
  });
});
