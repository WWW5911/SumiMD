// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderDocument } from '../src/core';
import { shortName, Tabs } from '../src/tabs';
import { errorScreen } from '../src/screens';

const send = vi.fn();
window.scrollTo = vi.fn() as typeof window.scrollTo;
window.scrollBy = vi.fn() as typeof window.scrollBy;
Element.prototype.scrollIntoView = vi.fn();

let host: HTMLElement;
let tabs: Tabs;
let switches = 0;
const tab = (path: string, md = `# ${path || 'Welcome'}`) => {
  const v = renderDocument(md);
  return { path, markdown: md, blocks: v.blocks, root: v.root };
};
const sent = () => send.mock.calls.map(([m]) => JSON.parse(m));
const names = () => [...document.querySelectorAll('.tabbar .tab-label')].map((b) => b.textContent);
const key = (k: string, o: KeyboardEventInit = {}) =>
  document.dispatchEvent(new KeyboardEvent('keydown', { key: k, ctrlKey: true, bubbles: true, cancelable: true, ...o }));

beforeEach(() => {
  document.body.innerHTML = '<main id="doc"></main>';
  host = document.getElementById('doc')!;
  window.HybridWebView = { SendRawMessage: send };
  send.mockClear();
  switches = 0;
  tabs = new Tabs(host, () => switches++);
});

describe('tabs', () => {
  it('long names lose their middle on inactive tabs; the full name stays for screen readers (Task 58)', () => {
    expect(shortName('short-name.md')).toBe('short-name.md');
    expect(shortName('meeting-notes-2024-12-final-v2.md')).toBe('meeting…inal-v2.md');
    tabs.add(tab('C:/d/meeting-notes-2024-12-final-v1.md'));
    tabs.add(tab('C:/d/meeting-notes-2024-12-final-v2.md'));
    expect(names()).toEqual(['meeting…inal-v1.md', 'meeting-notes-2024-12-final-v2.md']);
    expect(document.querySelector('.tab-label')!.getAttribute('aria-label')).toBe('meeting-notes-2024-12-final-v1.md');
    tabs.list.splice(0); tabs.active = undefined;
  });

  it('an error tab is labelled "Couldn’t open <file>", spaced (Task 54)', () => {
    tabs.add(tab('C:/d/a.md'));
    tabs.add({ path: '', markdown: '', blocks: [], root: errorScreen('C:/d/guide.md', 'gone') });
    expect(names()).toEqual(['a.md', 'Couldn’t open guide.md']);
    tabs.list.splice(0); tabs.active = undefined; // its document-level Ctrl+W listener outlives the test
  });

  it('Ctrl+W never closes the welcome screen; the error screen closes (Task 53)', () => {
    tabs.add(tab(''));
    key('w'); key('w');
    expect(tabs.list.map((t) => t.path)).toEqual(['']);
    expect(host.children.length).toBe(1);
    expect(sent().filter((m) => m.kind === 'tab-closed')).toEqual([]);
    tabs.list[0].root.classList.add('error-screen');
    tabs.closeActive();
    expect(tabs.list).toEqual([]);
    expect(sent().filter((m) => m.kind === 'tab-closed')).toEqual([{ kind: 'tab-closed', data: '' }]);
  });

  it('the ARIA tab pattern: the label is the tab, one tab stop, arrows / Home / End switch, Delete closes (Task 52)', () => {
    for (const p of ['C:\\d\\a.md', 'C:\\d\\b.md', 'C:\\d\\c.md']) tabs.add(tab(p));
    const labels = () => [...document.querySelectorAll<HTMLElement>('.tabbar .tab-label')];
    expect(labels().map((l) => [l.getAttribute('role'), l.getAttribute('aria-selected'), l.tabIndex])).toEqual([
      ['tab', 'false', -1], ['tab', 'false', -1], ['tab', 'true', 0]]);
    expect(document.querySelector('.tabbar .tab')?.getAttribute('role')).toBe('presentation');
    const press = (k: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    labels()[2].focus();
    press('ArrowRight'); // wraps
    expect([tabs.active!.path, document.activeElement?.textContent]).toEqual(['C:\\d\\a.md', 'a.md']);
    press('End');
    expect(tabs.active!.path).toBe('C:\\d\\c.md');
    press('ArrowLeft');
    expect(tabs.active!.path).toBe('C:\\d\\b.md');
    press('Delete');
    expect(names()).toEqual(['a.md', 'c.md']);
    expect(document.activeElement?.getAttribute('aria-selected')).toBe('true');
  });

  it('a real document replaces the welcome placeholder; one tab shows no strip', () => {
    tabs.add(tab(''));
    tabs.add(tab('C:\\d\\a.md'));
    expect(tabs.list.map((t) => t.path)).toEqual(['C:\\d\\a.md']);
    expect((document.querySelector('.tabbar') as HTMLElement).hidden).toBe(true);
    expect(host.firstElementChild).toBe(tabs.active!.root);
  });

  it('new tabs open after the active one, are activated, and tell the host', () => {
    tabs.add(tab('C:\\d\\a.md'));
    tabs.add(tab('C:\\d\\b.md'));
    tabs.activate('C:\\d\\a.md');
    tabs.add(tab('C:\\d\\c.md'));
    expect(names()).toEqual(['a.md', 'c.md', 'b.md']);
    expect(tabs.active!.path).toBe('C:\\d\\c.md');
    expect(sent().filter((m) => m.kind === 'tab-activated').map((m) => m.data)).toEqual(['C:\\d\\a.md', 'C:\\d\\b.md', 'C:\\d\\a.md', 'C:\\d\\c.md']);
    expect((document.querySelector('.tabbar') as HTMLElement).hidden).toBe(false);
  });

  it('switching swaps the SAME rendered article back in (no re-render)', () => {
    tabs.add(tab('a.md'));
    const a = tabs.active!.root;
    tabs.add(tab('b.md'));
    tabs.activate('a.md');
    expect(host.firstElementChild).toBe(a);
    expect(switches).toBe(3);
  });

  it('Ctrl+Tab / Ctrl+Shift+Tab cycle; Ctrl+W closes and activates the neighbour', () => {
    for (const p of ['a.md', 'b.md', 'c.md']) tabs.add(tab(p));
    tabs.activate('a.md');
    key('Tab');
    expect(tabs.active!.path).toBe('b.md');
    key('Tab', { shiftKey: true });
    key('Tab', { shiftKey: true });
    expect(tabs.active!.path).toBe('c.md');
    key('w');
    expect(tabs.list.map((t) => t.path)).toEqual(['a.md', 'b.md']);
    expect(tabs.active!.path).toBe('b.md');
    expect(sent().some((m) => m.kind === 'tab-closed' && m.data === 'c.md')).toBe(true);
  });

  it('closing the last tab empties the view (the host then sends the welcome page)', () => {
    tabs.add(tab('a.md'));
    key('w');
    expect(tabs.list).toEqual([]);
    expect(host.children).toHaveLength(0);
  });

  it('the close button and middle click close that tab', () => {
    for (const p of ['a.md', 'b.md', 'c.md']) tabs.add(tab(p));
    (document.querySelector('[data-path="a.md"] .tab-close') as HTMLElement).click();
    document.querySelector('[data-path="b.md"]')!.dispatchEvent(new MouseEvent('auxclick', { button: 1, bubbles: true }));
    expect(tabs.list.map((t) => t.path)).toEqual(['c.md']);
  });
});
