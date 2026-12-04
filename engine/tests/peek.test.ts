// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { peekable } from '../src/peek';

const narrowWindow = (narrow: boolean) =>
  ((q: string) => ({ matches: narrow, media: q, addEventListener: () => {} })) as unknown as typeof matchMedia;

describe('side panels on narrow windows (Task 25)', () => {
  it('toggle opens over the text, Esc and picking an entry close it', () => {
    window.matchMedia = narrowWindow(true);
    document.body.innerHTML = '<nav><a href="#x">x</a><button data-path="p">p</button></nav>';
    const nav = document.querySelector('nav')!;
    let changes = 0;
    const peek = peekable(nav, '(max-width: 999px)', () => changes++);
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
  });

  it('wide windows report not narrow (the panel docks instead)', () => {
    window.matchMedia = narrowWindow(false);
    document.body.innerHTML = '<nav></nav>';
    expect(peekable(document.querySelector('nav')!, '(max-width: 999px)', () => {}).narrow()).toBe(false);
  });
});
