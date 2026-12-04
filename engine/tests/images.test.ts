// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { parseImageMessage, retryBlocked, showBlocked } from '../src/images';

// Task 30: refused images become a placeholder in place; local ones offer Load / Trust, network ones nothing.
describe('blocked images', () => {
  const src = 'https://mdv-local.example/i?b=https%3A%2F%2Fmdv-1.example%2F&h=..%2F..%2Fout.png';
  beforeEach(() => {
    document.body.innerHTML = `<div id="doc"><p><img alt="out" src="${src}"></p></div>`;
  });

  it('local file outside the root: path as text + Load / Trust; the image stays (hidden) for a retry', () => {
    showBlocked({ type: 'image-blocked', src, path: 'C:\\x\\<b>out</b>.png', canAllow: true });
    const box = document.querySelector('.img-blocked')!;
    expect(box.querySelector('code')!.textContent).toBe('C:\\x\\<b>out</b>.png');
    expect(box.querySelector('b')).toBeNull(); // never markup
    expect([...box.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Load this image', 'Trust this folder']);
    expect(document.querySelector<HTMLImageElement>('img')!.hidden).toBe(true);
  });

  it('network path: no buttons', () => {
    showBlocked({ type: 'image-blocked', src, path: '\\\\server\\share\\x.png', canAllow: false });
    expect(document.querySelectorAll('.img-blocked button')).toHaveLength(0);
  });

  it('matches the same request even when the query is encoded differently', () => {
    showBlocked({ type: 'image-blocked', src: src.replace('%2F&h', '/&h'), path: 'p', canAllow: true });
    expect(document.querySelectorAll('.img-blocked')).toHaveLength(1);
  });

  it('retry asks again: placeholder gone, image shown, a fresh URL', () => {
    showBlocked({ type: 'image-blocked', src, path: 'p', canAllow: true });
    retryBlocked();
    const img = document.querySelector<HTMLImageElement>('img')!;
    expect(document.querySelector('.img-blocked')).toBeNull();
    expect(img.hidden).toBe(false);
    expect(new URL(img.src).searchParams.get('r')).toMatch(/^\d+$/);
    expect(new URL(img.src).searchParams.get('h')).toBe('../../out.png');
  });

  it('malformed host messages are dropped', () => {
    expect(parseImageMessage({ type: 'image-blocked', src: 1, path: 'p' })).toBeNull();
    expect(parseImageMessage({ type: 'image-retry' })).toEqual({ type: 'image-retry' });
  });
});
