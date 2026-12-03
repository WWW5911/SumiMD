// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bindShortcuts } from '../src/shortcuts';

const send = vi.fn();
beforeEach(() => {
  send.mockClear();
  window.HybridWebView = { SendRawMessage: send };
});

const press = (init: KeyboardEventInit) => {
  const e = new KeyboardEvent('keydown', { cancelable: true, ...init });
  document.dispatchEvent(e);
  return e;
};

describe('Ctrl+O inside the web view', () => {
  bindShortcuts(document);

  it('asks the host to open a file, and stops the browser default', () => {
    const e = press({ key: 'o', ctrlKey: true });
    expect(send).toHaveBeenCalledWith(JSON.stringify({ kind: 'open-requested' }));
    expect(e.defaultPrevented).toBe(true);
  });

  it('works with Caps Lock (key "O")', () => {
    press({ key: 'O', ctrlKey: true });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['plain o', { key: 'o' }],
    ['Ctrl+Shift+O', { key: 'O', ctrlKey: true, shiftKey: true }],
    ['Ctrl+Alt+O (AltGr layouts)', { key: 'o', ctrlKey: true, altKey: true }],
    ['Ctrl+P', { key: 'p', ctrlKey: true }],
  ])('ignores %s', (_label, init) => {
    press(init);
    expect(send).not.toHaveBeenCalled();
  });
});
