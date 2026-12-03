// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderDocument } from '../src/core';
import { bindLinks } from '../src/links';

const send = vi.fn();
bindLinks(document);

beforeEach(() => {
  send.mockClear();
  window.HybridWebView = { SendRawMessage: send };
});

/** Render Markdown into the page and click the first link (or the element matching `sel`). */
function click(md: string, sel = 'a') {
  document.body.replaceChildren(renderDocument(md).root);
  const el = document.querySelector(sel)!;
  const e = new MouseEvent('click', { bubbles: true, cancelable: true });
  el.dispatchEvent(e);
  return e;
}
const sent = () => send.mock.calls.map(([raw]) => JSON.parse(raw));

describe('links never navigate the web view', () => {
  it.each([
    ['https', '[x](https://example.com/a?b=1)', 'https://example.com/a?b=1'],
    ['http', '[x](http://example.com)', 'http://example.com'],
    ['mailto', '[x](mailto:someone@example.com)', 'mailto:someone@example.com'],
    ['bare-URL autolink', 'see https://example.com', 'https://example.com'],
  ])('%s → handed to the host, default prevented', (_label, md, href) => {
    const e = click(md);
    expect(e.defaultPrevented).toBe(true);
    expect(sent()).toEqual([{ kind: 'link-clicked', data: href }]);
  });

  it('a click on formatting inside a link still counts as the link', () => {
    click('[**bold link**](https://example.com)', 'a strong');
    expect(sent()).toEqual([{ kind: 'link-clicked', data: 'https://example.com' }]);
  });

  it('relative file links do nothing in V1 (and are not mistaken for app-origin https)', () => {
    const e = click('[other](other.md)');
    expect(e.defaultPrevented).toBe(true);
    expect(send).not.toHaveBeenCalled();
  });

  it('"#id" scrolls within the page instead of navigating', () => {
    document.body.replaceChildren(renderDocument('[jump](#target)').root);
    const target = document.createElement('div');
    target.id = 'target';
    target.scrollIntoView = vi.fn();
    document.body.append(target);
    const e = new MouseEvent('click', { bubbles: true, cancelable: true });
    document.querySelector('a')!.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(target.scrollIntoView).toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('clicks outside links are left alone', () => {
    const e = click('just text', 'p');
    expect(e.defaultPrevented).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });
});
