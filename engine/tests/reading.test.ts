// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { applyReading, parseReading, READING_DEFAULTS, showSettings, type Reading } from '../src/reading';
import { parseHostMessage } from '../src/bridge';

// Task 88: reading settings — parsed like the host parses them, applied as CSS variables, edited live in a dialog.
beforeEach(() => {
  document.documentElement.removeAttribute('style');
  document.body.replaceChildren();
});

describe('reading settings', () => {
  it('parse: out of range clamped, junk dropped, font names made safe to quote', () => {
    const r = parseReading({ body: 'Evil", serif; x', size: 99, leading: 'x', para: -1, measure: 45, appearance: 'neon' });
    expect(r).toEqual({ ...READING_DEFAULTS, body: 'Evil, serif; x', size: 28, para: 0.3, measure: 45 });
    expect(parseReading(null)).toEqual(READING_DEFAULTS);
  });

  it('the host message, with the font list and open flag', () => {
    expect(parseHostMessage(JSON.stringify({ type: 'settings', settings: { size: 20 }, fonts: ['Georgia', 'Bad"'], open: true })))
      .toEqual({ type: 'settings', settings: { ...READING_DEFAULTS, size: 20 }, fonts: ['Georgia', 'Bad'], open: true });
    expect(parseHostMessage(JSON.stringify({ type: 'settings', settings: {} }))).toEqual({ type: 'settings', settings: READING_DEFAULTS });
  });

  it('apply: overrides as variables on <html>; defaults leave the theme alone', () => {
    const s = document.documentElement.style;
    applyReading({ ...READING_DEFAULTS, body: 'Georgia', cjk: 'Microsoft YaHei', size: 20, leading: 1.5, para: 1.2, measure: 50 });
    expect(s.getPropertyValue('--font-read')).toBe('"Georgia", "Sitka Text", "Iowan Old Style", Charter, Georgia, "Microsoft YaHei", serif');
    expect(s.getPropertyValue('--font-mono')).toContain('"Microsoft YaHei", monospace'); // CJK in code follows the CJK font
    expect([s.getPropertyValue('--text'), s.getPropertyValue('--leading'), s.getPropertyValue('--para'), s.getPropertyValue('--measure')])
      .toEqual(['20px', '1.5', '1.2em', '50rem']);
    applyReading(READING_DEFAULTS);
    expect(document.documentElement.getAttribute('style') ?? '').toBe('');
  });

  it('the dialog: a slider applies as it moves, ↺ resets one, Reset all, a missing font is named', () => {
    const changes: Reading[] = [];
    const dialog = showSettings({ ...READING_DEFAULTS, body: 'Gone Font' }, ['Georgia', 'Segoe UI'], (r) => changes.push(r));
    const size = dialog.querySelector<HTMLInputElement>('#set-size')!;
    expect(size.value).toBe('18');
    size.value = '22';
    size.dispatchEvent(new Event('input', { bubbles: true }));
    expect(changes.at(-1)!.size).toBe(22);
    expect(dialog.textContent).toContain('22 px');
    const body = dialog.querySelector<HTMLSelectElement>('#set-body')!;
    expect([...body.options].map((o) => o.value)).toEqual(['', 'Gone Font', 'Georgia', 'Segoe UI']);
    expect(dialog.querySelector('.set-missing')!.textContent).toContain('Gone Font');
    body.value = 'Georgia';
    body.dispatchEvent(new Event('input', { bubbles: true }));
    expect(changes.at(-1)!.body).toBe('Georgia');
    expect((dialog.querySelector('.set-missing') as HTMLElement).hidden).toBe(true);
    const dark = dialog.querySelector<HTMLInputElement>('input[name="appearance"][value="dark"]')!;
    dark.checked = true;
    dark.dispatchEvent(new Event('input', { bubbles: true }));
    expect(changes.at(-1)!.appearance).toBe('dark');
    (size.closest('.row')!.querySelector('.reset') as HTMLButtonElement).click();
    expect(changes.at(-1)).toMatchObject({ size: 18, body: 'Georgia', appearance: 'dark' });
    [...dialog.querySelectorAll('button')].find((b) => b.textContent === 'Reset all')!.click();
    expect(changes.at(-1)).toEqual(READING_DEFAULTS);
    for (const control of dialog.querySelectorAll('select, input[type="range"]')) // every control is named (Narrator)
      expect(dialog.querySelector(`label[for="${control.id}"]`)).not.toBeNull();
  });
});
