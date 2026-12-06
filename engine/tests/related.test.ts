// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseHostMessage } from '../src/bridge';
import { bindRelated, parseRelated, type RelatedMessage } from '../src/related';

const send = vi.fn();
const sent = () => send.mock.calls.map(([m]) => JSON.parse(m));

const msg: RelatedMessage = {
  type: 'related',
  path: 'C:\\r\\index.md',
  links: [
    { path: 'C:\\r\\a.md', label: 'a.md', kind: 'md', children: [{ path: 'C:\\r\\index.md', label: 'index.md', kind: 'md', seen: true }] },
    { path: 'C:\\r\\gone.md', label: 'gone.md', kind: 'md', missing: true },
    { path: 'C:\\r\\img\\p.png', label: 'img/p.png', kind: 'image' },
  ],
  backlinks: null,
  folder: [
    { path: 'C:\\r\\a.md', label: 'a.md', kind: 'md' },
    { path: 'C:\\r\\index.md', label: 'index.md', kind: 'md' },
    { path: 'C:\\r\\<img src=x onerror=alert(1)>.md', label: '<img src=x onerror=alert(1)>.md', kind: 'md' },
  ],
};

let panel: ReturnType<typeof bindRelated>;
beforeEach(() => {
  document.body.innerHTML = '';
  localStorage.clear();
  window.HybridWebView = { SendRawMessage: send };
  send.mockClear();
  panel = bindRelated();
});
const nav = () => document.querySelector('nav.related') as HTMLElement;

describe('related-files panel', () => {
  it('two sections: links + backlinks on top, the folder below; empty sections are left out', () => {
    panel.show(msg);
    expect([...nav().querySelectorAll('.rel-top h2')].map((h) => h.textContent)).toEqual(['Links', 'Backlinks']);
    expect(nav().querySelector('.rel-bottom h2')!.textContent).toBe('This folder');
    expect(nav().querySelector('.rel-top .rel-empty')!.textContent).toBe('Scanning…'); // backlinks pending
    panel.show({ ...msg, backlinks: [] });
    expect([...nav().querySelectorAll('.rel-top h2')].map((h) => h.textContent)).toEqual(['Links']);
    panel.show({ ...msg, links: [], backlinks: [] });
    expect((nav().querySelector('.rel-top') as HTMLElement).hidden).toBe(true);
  });

  it('only existing Markdown other than the current file is clickable; a click asks the host', () => {
    panel.show(msg);
    const buttons = [...nav().querySelectorAll('button[data-path]')].map((b) => (b as HTMLElement).dataset.path);
    expect(buttons).toEqual(['C:\\r\\a.md', 'C:\\r\\a.md', 'C:\\r\\<img src=x onerror=alert(1)>.md']);
    expect(nav().querySelector('.rel-missing')!.tagName).toBe('SPAN');
    expect(nav().querySelector('.rel-image')!.tagName).toBe('SPAN');
    expect(nav().querySelector('.rel-current')!.tagName).toBe('SPAN');
    (nav().querySelector('button[data-path]') as HTMLElement).click();
    expect(sent()).toEqual([{ kind: 'open-related', data: 'C:\\r\\a.md' }]);
  });

  it('names are text, never markup; nested links keep the tree', () => {
    panel.show(msg);
    expect(nav().querySelector('img')).toBeNull();
    expect(nav().querySelector('.rel-top ul ul .rel-seen')!.textContent).toBe('index.md');
  });

  it('Ctrl+Shift+F toggles and remembers', () => {
    expect(nav().hidden).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F', ctrlKey: true, shiftKey: true, bubbles: true }));
    expect(nav().hidden).toBe(false);
    expect(document.body.classList.contains('with-related')).toBe(true);
    expect(localStorage.getItem('mdv.related')).toBe('1');
  });
});

describe('related message validation', () => {
  it('accepts the host shape, rejects anything else', () => {
    expect(parseRelated(JSON.parse(JSON.stringify(msg)))).toEqual(msg);
    expect(parseHostMessage(JSON.stringify(msg))).toEqual(msg);
    expect(parseRelated({ ...msg, links: [{ path: 1, label: 'x', kind: 'md' }] })).toBeNull();
    expect(parseRelated({ ...msg, folder: [{ path: 'x', label: 'x', kind: 'exe' }] })).toBeNull();
    expect(parseRelated({ ...msg, backlinks: 'nope' })).toBeNull();
  });
});

describe('changed files (Task 67)', () => {
  it('listed first with their detail; a refresh keeps the keyboard focus', () => {
    document.body.innerHTML = '';
    window.HybridWebView = { SendRawMessage: send };
    const r = bindRelated();
    const changed: RelatedMessage = { ...msg, changed: [{ path: 'C:/r/b.md', label: 'b.md', kind: 'changed', detail: '+1 \u22121' }] };
    expect(parseRelated(JSON.parse(JSON.stringify(changed)))).toEqual(changed);
    r.show(changed);
    const b = [...document.querySelectorAll<HTMLButtonElement>('.rel-changed button')].find((x) => x.dataset.path === 'C:/r/b.md')!;
    expect(b.querySelector('.rel-detail')!.textContent).toBe('+1 \u22121');
    expect(r.nextChanged()).toBe('C:/r/b.md');
    b.focus();
    r.show({ ...changed }); // the host refreshed the panel
    expect((document.activeElement as HTMLElement).dataset.path).toBe('C:/r/b.md');
    const item = document.createElement('button');
    item.className = 'rel change';
    const box = document.createElement('section');
    box.append(item);
    r.setChanges(box);
    item.focus();
    const item2 = item.cloneNode() as HTMLButtonElement;
    const box2 = document.createElement('section');
    box2.append(item2);
    r.setChanges(box2);
    expect(document.activeElement).toBe(item2);
  });
});
