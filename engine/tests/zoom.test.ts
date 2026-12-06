// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { bindZoom, currentZoom, setZoom, stepZoom } from '../src/zoom';

const key = (k: string, o: KeyboardEventInit = {}) =>
  document.dispatchEvent(new KeyboardEvent('keydown', { key: k, ctrlKey: true, bubbles: true, cancelable: true, ...o }));

describe('zoom (Task 59)', () => {
  beforeEach(() => localStorage.clear());

  it('steps through browser-like levels, clamped; 0 is actual size', () => {
    expect(stepZoom(1, 1)).toBe(1.1);
    expect(stepZoom(1, -1)).toBe(0.9);
    expect(stepZoom(1.25, 1)).toBe(1.5);
    expect(stepZoom(3, 1)).toBe(3);
    expect(stepZoom(0.5, -1)).toBe(0.5);
    expect(stepZoom(2, 0)).toBe(1);
    expect(stepZoom(1.2, 1)).toBe(1.25); // between levels: the next one up
  });

  it('keys zoom the page, remember it, announce it; narrow follows the zoomed width', () => {
    window.innerWidth = 1440; // docked panels fit at 100 %, not at 125 % (1440 < 1352 × 1.25)
    bindZoom();
    expect(document.documentElement.classList.contains('narrow')).toBe(false);
    let flips = 0;
    document.addEventListener('mdv-narrow', () => flips++);
    key('='); key('+');
    expect(currentZoom()).toBe(1.25);
    expect(document.documentElement.style.zoom).toBe('1.25');
    expect(localStorage.getItem('mdv.zoom')).toBe('1.25');
    expect(document.documentElement.classList.contains('narrow')).toBe(true);
    expect(flips).toBe(1);
    expect(document.querySelector('.notice')!.textContent).toBe('Zoom 125 %');
    key('-');
    expect(currentZoom()).toBe(1.1);
    key('0');
    expect(currentZoom()).toBe(1);
    expect(document.documentElement.style.zoom).toBe('');
    expect(localStorage.getItem('mdv.zoom')).toBeNull();
    expect(document.documentElement.classList.contains('narrow')).toBe(false);
  });

  it('the saved level comes back on start; a junk value is actual size', () => {
    localStorage.setItem('mdv.zoom', '1.5');
    setZoom(Number(localStorage.getItem('mdv.zoom')), undefined, false);
    expect(currentZoom()).toBe(1.5);
    setZoom(7, undefined, false);
    expect(currentZoom()).toBe(1);
  });
});
