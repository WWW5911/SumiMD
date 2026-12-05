// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderDocument } from '../src/core';
import { bindLinks, markMissingLinks } from '../src/links';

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

  it.each([
    ['other.md'], ['sub/dir/x.md#part'], ['../up.md'], ['/root.md'], ['image.png'],
  ])('relative %s → "doc-link" to the host (which applies the root/extension policy)', (href) => {
    const e = click(`[x](${href})`);
    expect(e.defaultPrevented).toBe(true);
    expect(sent()).toEqual([{ kind: 'doc-link', data: href }]);
  });

  it.each([['javascript:alert(1)'], ['file:///C:/x.md'], ['ms-settings:privacy'], ['//evil.test/x.md']])(
    '%s → nothing at all', (href) => {
      document.body.innerHTML = `<a href="${href}">x</a>`;
      const e = new MouseEvent('click', { bubbles: true, cancelable: true });
      document.querySelector('a')!.dispatchEvent(e);
      expect(e.defaultPrevented).toBe(true);
      expect(send).not.toHaveBeenCalled();
    });

  it('"#slug" finds a heading through the GitHub user-content- prefix', () => {
    document.body.replaceChildren(renderDocument('[go](#deep-dive)\n\n## Deep Dive').root);
    const h = document.getElementById('user-content-deep-dive')!;
    h.scrollIntoView = vi.fn();
    document.querySelector('a')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(h.scrollIntoView).toHaveBeenCalled();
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

describe('missing link targets (Task 57)', () => {
  it('relative links to a missing file get a class and a tooltip; others are untouched; the mark clears', () => {
    const root = renderDocument('[a](nope.md) [b](../x/My%20File.md) [c](ok.md) [d](https://e.com) [e](#h) [f](/root.md)').root;
    markMissingLinks(root, 'C:\\d\\sub\\doc.md', ['C:\\d\\sub\\nope.md', 'C:\\D\\x\\my file.md', 'C:\\d\\root.md']);
    const marked = () => [...root.querySelectorAll('a.link-missing')].map((a) => a.textContent);
    expect(marked()).toEqual(['a', 'b']);
    expect(root.querySelector('a.link-missing')!.getAttribute('title')).toMatch(/^Not found/);
    markMissingLinks(root, 'C:\\d\\sub\\doc.md', []);
    expect(marked()).toEqual([]);
    expect(root.querySelector('a[title]')).toBeNull();
  });
});
