import { describe, expect, it } from 'vitest';
import html from '../index.html?raw';

// Guards the second security layer so it can't be silently weakened.
const content = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(html)?.[1] ?? '';
const csp = Object.fromEntries(
  content
    .split(';')
    .map((d) => d.trim().split(/\s+/))
    .filter((d) => d[0])
    .map(([name, ...values]) => [name, values]),
);

describe('Content-Security-Policy (engine/index.html)', () => {
  it('is declared before any script', () => {
    expect(content).not.toBe('');
    expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<script'));
  });

  it('allows scripts only from the app itself (no inline, no eval)', () => {
    expect(csp['script-src']).toEqual(["'self'"]);
    expect(content).not.toMatch(/unsafe-eval|strict-dynamic/);
  });

  it('forbids plugins, frames, base hijacking and form posts', () => {
    expect(csp['object-src']).toEqual(["'none'"]);
    expect(csp['frame-src']).toEqual(["'none'"]);
    expect(csp['base-uri']).toEqual(["'none'"]);
    expect(csp['form-action']).toEqual(["'none'"]);
    expect(csp['default-src']).toEqual(["'self'"]);
  });

  it("Task 81: images only from the app, data: and the host's own image origins — never the web", () => {
    // https://mdv-local.example and https://mdv-<hash>.example (WebViewGuard); CSP wildcards cover the leftmost label only
    expect(csp['img-src']).toEqual(["'self'", 'data:', 'https://*.example']);
    expect(csp['img-src']).not.toContain('https:'); // no bare https: (any site)
  });
});
