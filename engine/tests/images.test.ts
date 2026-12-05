// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { bindMissingImages, parseImageMessage, retryBlocked, showBlocked } from '../src/images';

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

// Task 56: an image that fails to load names what's missing; a host refusal still wins.
describe('missing images', () => {
  bindMissingImages();
  const fail = (src: string, alt = 'logo') => {
    document.body.innerHTML = `<div id="doc"><p><img alt="${alt}" src="${src}"></p></div>`;
    const img = document.querySelector('img')!;
    img.dispatchEvent(new Event('error'));
    return img;
  };

  it('a local file under the root: "Image not found" + its path as written; alt kept in the label', () => {
    const img = fail('https://mdv-0123456789ab.example/proj/my%20logo.png');
    const box = document.querySelector('.img-missing')!;
    expect(box.textContent).toBe('Image not foundproj/my logo.png');
    expect(box.getAttribute('aria-label')).toBe('logo: Image not found — proj/my logo.png');
    expect(img.hidden).toBe(true);
  });

  it('a local image by href (outside-root channel) shows the href; a web image says it is not fetched', () => {
    fail('https://mdv-local.example/i?b=x&h=..%2Fpics%2Fa.png');
    expect(document.querySelector('.img-missing code')!.textContent).toBe('../pics/a.png');
    fail('https://example.com/<b>x</b>.png');
    expect(document.querySelector('.img-missing .img-blocked-why')!.textContent).toBe('Web image — not loaded (MdViewerr works offline)');
    expect(document.querySelector('.img-missing b')).toBeNull();
  });

  it('a refusal reported by the host replaces the "not found" placeholder', () => {
    const src = 'https://mdv-local.example/i?b=x&h=..%2Fout.png';
    fail(src);
    showBlocked({ type: 'image-blocked', src, path: 'C:\\out.png', canAllow: true });
    expect(document.querySelector('.img-missing')).toBeNull();
    expect(document.querySelectorAll('.img-blocked')).toHaveLength(1);
  });
});
