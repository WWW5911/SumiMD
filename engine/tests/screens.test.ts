// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseHostMessage } from '../src/bridge';
import { bindDropOverlay, errorScreen, folderLabels, showNotice, welcomeScreen } from '../src/screens';

const send = vi.fn();
const sent = () => send.mock.calls.map(([m]) => JSON.parse(m));
beforeEach(() => {
  document.body.innerHTML = '';
  window.HybridWebView = { SendRawMessage: send };
  send.mockClear();
});

describe('welcome screen', () => {
  it('wordmark, one drop target that opens the dialog, recent files that ask the host', () => {
    const root = welcomeScreen([{ path: 'C:\\d\\a.md', name: 'a.md', folder: 'C:\\d' }]);
    document.body.append(root);
    expect(root.querySelector('h1')!.getAttribute('aria-label')).toBe('SuzuriMD'); // Task 80: the wordmark "Sumı", read as Sumi
    (root.querySelector('.drop-target') as HTMLElement).click();
    (root.querySelector('.recent-item') as HTMLElement).click();
    expect(sent()).toEqual([{ kind: 'open-requested' }, { kind: 'open-recent', data: 'C:\\d\\a.md' }]);
  });

  it('no recent files → no list; names are text, never markup', () => {
    expect(welcomeScreen([]).querySelector('.recent')).toBeNull();
    const root = welcomeScreen([{ path: 'x', name: '<img src=x onerror=alert(1)>.md', folder: '' }]);
    expect(root.querySelector('img')).toBeNull();
    expect(root.querySelector('.recent-name')!.textContent).toBe('<img src=x onerror=alert(1)>.md');
  });

  it('almost no words: the whole screen is a handful of labels', () => {
    const root = welcomeScreen([]);
    // Task 80: the lockup (mark, "Sumı", tagline) is the logo, not instructions — the budget is for what the screen says
    expect(root.querySelector('.welcome-head .wordmark-tagline')).not.toBeNull();
    root.querySelector('.welcome-head')!.remove();
    const words = root.textContent!.trim().split(/\s+/).length;
    expect(words).toBeLessThanOrEqual(12); // Task 60: "Open a Markdown file — or drop it here" says the row is a button too
  });
});

describe('error screen', () => {
  it('which file, why, and the way out', () => {
    const root = errorScreen('C:\\docs\\locked.md', 'The process cannot access the file.');
    expect(root.getAttribute('role')).toBe('alert');
    expect(root.querySelector('.error-file')!.textContent).toBe('locked.md');
    expect(root.querySelector('.error-why')!.textContent).toBe('The process cannot access the file.');
    (root.querySelector('.error-again') as HTMLElement).click();
    expect(sent()).toEqual([{ kind: 'open-requested' }]);
  });
});

describe('drop overlay', () => {
  it('shows on "over", hides on "leave"/"drop", records the host→page latency once per drag', () => {
    const overlay = bindDropOverlay();
    const el = document.querySelector('.drop-overlay') as HTMLElement;
    overlay.drag({ type: 'drag', state: 'over', sentAt: Date.now() - 12 });
    expect(el.hidden).toBe(false);
    overlay.drag({ type: 'drag', state: 'over', sentAt: Date.now() });
    overlay.drag({ type: 'drag', state: 'drop', sentAt: Date.now() });
    expect(el.hidden).toBe(true);
    expect(overlay.latencies).toHaveLength(1);
    expect(overlay.latencies[0]).toBeGreaterThanOrEqual(12);
  });
});

describe('host messages', () => {
  it('screen and drag are validated', () => {
    expect(parseHostMessage('{"type":"screen","screen":"welcome","recent":[{"path":"a","name":"a","folder":"f"},{"path":1}]}'))
      .toEqual({ type: 'screen', screen: 'welcome', recent: [{ path: 'a', name: 'a', folder: 'f' }], path: '', message: '' });
    expect(parseHostMessage('{"type":"screen","screen":"evil"}')).toBeNull();
    expect(parseHostMessage('{"type":"drag","state":"over","sentAt":5}')).toEqual({ type: 'drag', state: 'over', sentAt: 5 });
    expect(parseHostMessage('{"type":"drag","state":"over"}')).toBeNull();
  });
});

describe('notice (Task 55)', () => {
  it('shows text (never markup) in one polite status box, then hides', () => {
    vi.useFakeTimers();
    expect(parseHostMessage(JSON.stringify({ type: 'notice', text: '<b>x</b>' }))).toEqual({ type: 'notice', text: '<b>x</b>' });
    expect(parseHostMessage(JSON.stringify({ type: 'notice', text: 3 }))).toBeNull();
    showNotice('<b>x</b>');
    const box = showNotice('SuzuriMD opens Markdown files');
    expect(document.querySelectorAll('.notice').length).toBe(1);
    expect(box.getAttribute('role')).toBe('status');
    expect(box.textContent).toBe('SuzuriMD opens Markdown files');
    expect(box.querySelector('b')).toBeNull();
    vi.advanceTimersByTime(5001);
    expect(box.hidden).toBe(true);
    vi.useRealTimers();
  });
});

describe('notice with an action (Task 57)', () => {
  it('one button runs the action and closes the notice', () => {
    const run = vi.fn();
    expect(parseHostMessage(JSON.stringify({ type: 'notice', text: 't', action: 'Show in folder', path: 'C:\\a.pdf' })))
      .toEqual({ type: 'notice', text: 't', action: 'Show in folder', path: 'C:\\a.pdf' });
    const box = showNotice('spec.pdf isn’t a Markdown file', { label: 'Show in folder', run });
    const b = box.querySelector('button')!;
    expect(b.textContent).toBe('Show in folder');
    b.click();
    expect(run).toHaveBeenCalledOnce();
    expect(box.hidden).toBe(true);
    expect(showNotice('plain').querySelector('button')).toBeNull(); // the next notice has no stale button
  });
});

describe('recent files you can tell apart and tidy (Task 62)', () => {
  const e = (path: string) => ({ path, name: path.split('\\').pop()!, folder: path.slice(0, path.lastIndexOf('\\')) });

  it('the folder is as short as still tells same-named files apart', () => {
    expect(folderLabels([e('C:\\u\\a\\docs\\README.md'), e('C:\\u\\b\\docs\\README.md'), e('C:\\u\\notes\\plan.md')]))
      .toEqual(['…\\a\\docs', '…\\b\\docs', 'notes']);
    expect(folderLabels([e('C:\\proj\\README.md'), e('C:\\other\\README.md')])).toEqual(['proj', 'other']);
    expect(folderLabels([e('C:\\x\\README.md'), e('D:\\x\\README.md')])).toEqual(['C:\\x', 'D:\\x']); // the whole path, no ellipsis
  });

  it('× and Delete ask the host to remove one entry; Clear list asks to clear them all', () => {
    const root = welcomeScreen([e('C:\\a\\one.md'), e('C:\\b\\two.md')]);
    document.body.append(root);
    const x = root.querySelectorAll<HTMLButtonElement>('.recent-remove');
    expect(x[1].title).toMatch(/^Remove from this list/);
    expect(x[1].getAttribute('aria-label')).toBe('Remove two.md from recent files');
    x[1].click();
    root.querySelector('.recent-item')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    root.querySelector<HTMLButtonElement>('.recent-clear')!.click();
    expect(sent()).toEqual([{ kind: 'recent-remove', data: 'C:\\b\\two.md' }, { kind: 'recent-remove', data: 'C:\\a\\one.md' }, { kind: 'recent-clear' }]);
  });
});
