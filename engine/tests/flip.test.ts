// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flip } from '../src/flip';

// jsdom has no layout: rows sit at their data-y; every element is "on screen"; animate() is recorded.
const calls: { text: string; frames: Keyframe[] }[] = [];
function fakeLayout(reduce = false) {
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (this: HTMLElement) {
    return [{}] as unknown as DOMRectList;
  });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const y = Number(this.dataset.y ?? 0);
    return { left: 0, top: y, right: 100, bottom: y + 20, width: 100, height: 20, x: 0, y, toJSON: () => ({}) } as DOMRect;
  });
  (HTMLElement.prototype as unknown as { animate: unknown }).animate = function (this: HTMLElement, frames: Keyframe[]) {
    calls.push({ text: this.textContent ?? '', frames });
    return {} as Animation;
  };
  window.matchMedia = ((q: string) => ({ matches: reduce && q.includes('reduce') })) as unknown as typeof window.matchMedia;
}

const panel = (rows: [string, number][]) => {
  const nav = document.createElement('nav');
  for (const [text, y] of rows) {
    const b = document.createElement('button');
    b.className = 'rel';
    b.textContent = text;
    b.dataset.y = String(y);
    nav.append(b);
  }
  return nav;
};

describe('related panel animation (2026-12-07)', () => {
  afterEach(() => { vi.restoreAllMocks(); calls.length = 0; });

  it('slides a row that moved, fades in a new one, leaves a still one alone', () => {
    fakeLayout();
    const nav = panel([['a.md', 0], ['b.md', 20]]);
    document.body.append(nav);
    flip(nav, () => nav.replaceChildren(...panel([['new.md', 0], ['a.md', 20], ['b.md', 20]]).children));
    // after the rebuild: new.md at 0 (new → fade), a.md 0 → 20 (slides from -20), b.md 20 → 20 (still)
    expect(calls.map((c) => c.text)).toEqual(['new.md', 'a.md']);
    expect(calls[0].frames[0]).toMatchObject({ opacity: 0 });
    expect(calls[1].frames[0]).toMatchObject({ transform: 'translate(0px, -20px)' });
  });

  it('just repaints under reduced motion, and on the first paint of a hidden panel', () => {
    fakeLayout(true);
    const nav = panel([['a.md', 0]]);
    document.body.append(nav);
    let rebuilt = 0;
    flip(nav, () => { rebuilt++; nav.replaceChildren(...panel([['b.md', 0], ['a.md', 20]]).children); });
    expect(rebuilt).toBe(1);
    expect(calls).toEqual([]);
    vi.restoreAllMocks();
    fakeLayout();
    nav.hidden = true;
    flip(nav, () => { rebuilt++; });
    expect(rebuilt).toBe(2);
    expect(calls).toEqual([]);
  });
});
