// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { bindPanes, clampW, DEFAULT_W, MAX_W, MIN_W } from '../src/panes';

const keydown = (el: Element, key: string, shiftKey = false) =>
  el.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }));

describe('panel widths and edge tabs (2026-12-07)', () => {
  const width = (px: number) => Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: px });
  beforeEach(() => {
    localStorage.clear(); document.body.replaceChildren(); document.body.removeAttribute('style');
    document.documentElement.classList.remove('narrow');
    width(3000); // room for any width
  });

  it('clamps', () => {
    expect(clampW(10)).toBe(MIN_W);
    expect(clampW(9999)).toBe(MAX_W);
    expect(clampW(300.4)).toBe(300);
  });

  it('arrow keys resize each panel toward its own side, remembered; double-click resets; Home / End', () => {
    localStorage.setItem('mdv.related.w', '320');
    bindPanes({ outline: () => {}, related: () => {} }, { outline: () => true, related: () => true });
    const o = document.querySelector('.split-outline')!;
    const r = document.querySelector('.split-related')!;
    const w = (side: string) => document.body.style.getPropertyValue(`--${side}-w`);
    expect(w('outline')).toBe(`${DEFAULT_W}px`);
    expect(w('related')).toBe('320px'); // saved width restored
    expect(o.getAttribute('role')).toBe('separator');
    keydown(o, 'ArrowRight');
    expect(w('outline')).toBe(`${DEFAULT_W + 16}px`);
    keydown(r, 'ArrowLeft', true); // the related panel widens leftwards; Shift = 48
    expect(w('related')).toBe('368px');
    expect(localStorage.getItem('mdv.related.w')).toBe('368');
    expect(r.getAttribute('aria-valuenow')).toBe('368');
    keydown(o, 'End');
    expect(w('outline')).toBe(`${MAX_W}px`);
    o.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(w('outline')).toBe(`${DEFAULT_W}px`);
    keydown(r, 'Home');
    expect(w('related')).toBe(`${MIN_W}px`);
  });

  it('a docked panel only grows as far as it still docks (never flips to pop-overs); a saved wider width is kept', () => {
    width(1600); // room per side beyond the default layout: (1600 - 1352) / 2 = 124 → at most 388 px
    localStorage.setItem('mdv.related.w', '500');
    bindPanes({ outline: () => {}, related: () => {} }, { outline: () => true, related: () => true });
    const w = (side: string) => document.body.style.getPropertyValue(`--${side}-w`);
    expect(w('related')).toBe('388px'); // shown as wide as fits
    keydown(document.querySelector('.split-outline')!, 'End');
    expect(w('outline')).toBe('388px');
    expect(document.documentElement.classList.contains('narrow')).toBe(false);
    expect(localStorage.getItem('mdv.related.w')).toBe('500'); // untouched until the reader resizes it
    document.documentElement.classList.add('narrow'); // pop-over mode: over the text, the saved width again
    document.dispatchEvent(new Event('mdv-narrow'));
    expect(w('related')).toBe('500px');
  });

  it('the edge tab opens a closed panel only when it can open', () => {
    let opened = 0;
    let can = false;
    bindPanes({ outline: () => opened++, related: () => {} }, { outline: () => can, related: () => true });
    const edge = document.querySelector('.edge-outline')!;
    expect(edge.getAttribute('aria-hidden')).toBe('true');
    edge.dispatchEvent(new Event('pointerenter'));
    edge.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(opened).toBe(0); // e.g. a document with fewer than two headings: no outline to open
    can = true;
    edge.dispatchEvent(new Event('pointerenter'));
    expect(edge.classList.contains('live')).toBe(true);
    edge.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(opened).toBe(1);
  });
});
