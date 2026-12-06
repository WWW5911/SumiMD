// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { peekable } from '../src/peek';

// Task 59: "narrow" is html.narrow (zoom.ts sets it from the zoomed width), not a media query.
const narrowWindow = (narrow: boolean) => document.documentElement.classList.toggle('narrow', narrow);

describe('side panels on narrow windows (Task 25)', () => {
  it('toggle opens over the text, Esc and picking an entry close it', () => {
    narrowWindow(true);
    document.body.innerHTML = '<nav><a href="#x">x</a><button data-path="p">p</button></nav>';
    const nav = document.querySelector('nav')!;
    let changes = 0;
    const peek = peekable(nav, 'html.narrow', () => changes++);
    expect(peek.narrow()).toBe(true);
    expect(peek.toggle()).toBe(true);
    expect(nav.classList.contains('peek')).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(peek.isOpen()).toBe(false);
    peek.toggle();
    nav.querySelector<HTMLElement>('button[data-path]')!.click();
    expect(peek.isOpen()).toBe(false);
    peek.toggle();
    nav.querySelector('a')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(peek.isOpen()).toBe(false);
    expect(changes).toBe(6);
    peek.toggle();
    document.dispatchEvent(new Event('mdv-narrow')); // the window (or the zoom) crossed the breakpoint: the pop-over closes
    expect(peek.isOpen()).toBe(false);
  });

  it('wide windows report not narrow (the panel docks instead)', () => {
    narrowWindow(false);
    document.body.innerHTML = '<nav></nav>';
    expect(peekable(document.querySelector('nav')!, 'html.narrow', () => {}).narrow()).toBe(false);
  });
});
