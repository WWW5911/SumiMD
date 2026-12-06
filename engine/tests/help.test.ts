// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { bindHelp, SHORTCUTS, showShortcuts } from '../src/help';

// Every engine source as text (Vite's raw glob, like tokens.test.ts reads styles.css).
const sources = import.meta.glob('../src/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const listed = SHORTCUTS.flatMap((g) => g.items.map(([keys, what]) => `${keys} (${what})`)).join(' / ');

describe('keyboard shortcuts sheet (Task 60)', () => {
  it('lists every Ctrl / Ctrl+Shift chord and F-key the engine binds', () => {
    const bound = new Set<string>();
    for (const code of Object.values(sources)) {
      for (const m of code.matchAll(/e\.ctrlKey && (!?)e\.shiftKey[^;{]*?toLowerCase\(\) === '(\w)'/g))
        bound.add(`Ctrl+${m[1] ? '' : 'Shift+'}${m[2].toUpperCase()}`);
      for (const m of code.matchAll(/e\.key (?:===|!==) '(F\d+)'/g)) bound.add(m[1]);
    }
    expect(bound.size).toBeGreaterThan(8); // the scan still finds the bindings
    const missing = [...bound].filter((k) => !new RegExp(`(^|[ /(])${k.replace(/\+/g, '\\+')}($|[ /):,])`).test(listed));
    expect(missing).toEqual([]);
  });

  it('F1 and Ctrl+/ open one modal sheet, as text; Close removes it', () => {
    bindHelp();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F1', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', ctrlKey: true, bubbles: true }));
    expect(document.querySelectorAll('dialog.shortcuts')).toHaveLength(1);
    const d = document.querySelector('dialog.shortcuts')!;
    expect(d.querySelector('h2')!.textContent).toBe('Keyboard shortcuts');
    expect([...d.querySelectorAll('h3')].map((h) => h.textContent)).toEqual([...SHORTCUTS.map((g) => g.group), 'Change marks']); // Task 74: the marks' legend last
    expect([...d.querySelectorAll('dt')][0].querySelectorAll('kbd')).toHaveLength(1);
    expect(document.activeElement?.textContent).toBe('Close');
    (d.querySelector('.shortcuts-close') as HTMLButtonElement).click();
    expect(document.querySelector('dialog.shortcuts')).toBeNull();
    expect(showShortcuts()).toBe(document.querySelector('dialog.shortcuts'));
  });
});
