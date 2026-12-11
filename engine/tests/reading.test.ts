// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { applyReading, parseReading, READING_DEFAULTS, readingAttrs, showSettings, still, type Reading } from '../src/reading';
import { parseHostMessage } from '../src/bridge';

// Task 88: reading settings — parsed like the host parses them, applied as CSS variables, edited live in a dialog.
beforeEach(() => {
  document.documentElement.removeAttribute('style');
  document.documentElement.className = '';
  document.body.replaceChildren();
});

describe('reading settings', () => {
  it('parse: out of range clamped, junk dropped, font names made safe to quote', () => {
    const r = parseReading({ body: 'Evil", serif; x', size: 99, leading: 'x', para: -1, measure: 45, appearance: 'neon' });
    expect(r).toEqual({ ...READING_DEFAULTS, body: 'Evil, serif; x', size: 28, para: 0.3, measure: 45 });
    expect(parseReading(null)).toEqual(READING_DEFAULTS);
  });

  it('Task 91: editing is off unless the settings say true', () => {
    expect(READING_DEFAULTS.editing).toBe(false);
    expect(parseReading({}).editing).toBe(false);
    expect(parseReading({ editing: 'yes' }).editing).toBe(false);
    expect(parseReading({ editing: true }).editing).toBe(true);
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

  it('Task 92: the Editing switch, which Reset all leaves alone', () => {
    const changes: Reading[] = [];
    const dialog = showSettings({ ...READING_DEFAULTS }, [], (r) => changes.push(r));
    const box = dialog.querySelector<HTMLInputElement>('#set-editing')!;
    expect(box.checked).toBe(false);
    box.checked = true;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    expect(changes.at(-1)!.editing).toBe(true);
    [...dialog.querySelectorAll('button')].find((b) => b.textContent === 'Reset all')!.click();
    expect(changes.at(-1)!.editing).toBe(true);
    expect(box.checked).toBe(true);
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

describe('detailed settings', () => {
  it('apply: variables and classes; parse keeps defaults for what is missing', () => {
    expect(parseReading({ size: 20 })).toMatchObject({ autospace: true, motion: true, tab: 8, underline: 'always', codeSize: 0.84 });
    expect(parseReading({ tab: 3, underline: 'x', indent: 'yes' })).toMatchObject({ tab: 8, underline: 'always', indent: false });
    applyReading({ ...READING_DEFAULTS, tracking: 0.02, heading: 'Georgia', codeSize: 0.9, tab: 4, imgMax: 60, indent: true, justify: true, ligatures: true, underline: 'hover', autospace: false, motion: false });
    const s = document.documentElement.style;
    expect([s.getPropertyValue('--tracking'), s.getPropertyValue('--font-heading'), s.getPropertyValue('--code-size'), s.getPropertyValue('--tab'), s.getPropertyValue('--img-max')])
      .toEqual(['0.02em', '"Georgia", var(--font-display)', '0.9em', '4', '60%']);
    expect([...document.documentElement.classList].sort()).toEqual(['links-hover', 'no-autospace', 'no-motion', 'read-indent', 'read-justify', 'read-ligatures', 'width-full']);
    expect(still()).toBe(true); // Animations off: the gliding jumps and panel motion stop too
    applyReading(READING_DEFAULTS);
    expect([...document.documentElement.classList]).toEqual(['width-full']); // the default (Task 87)
    expect(document.documentElement.getAttribute('style') ?? '').toBe('');
  });

  it('the dialog: a collapsed section; a checkbox and a segmented choice apply live', () => {
    const changes: Reading[] = [];
    const dialog = showSettings(READING_DEFAULTS, [], (r) => changes.push(r));
    const details = dialog.querySelector('details.set-detailed') as HTMLDetailsElement;
    expect(details.open).toBe(false);
    const motion = dialog.querySelector<HTMLInputElement>('#set-motion')!;
    expect(motion.checked).toBe(true);
    motion.checked = false;
    motion.dispatchEvent(new Event('input', { bubbles: true }));
    expect(changes.at(-1)!.motion).toBe(false);
    const tab4 = dialog.querySelector<HTMLInputElement>('input[name="tab"][value="4"]')!;
    tab4.checked = true;
    tab4.dispatchEvent(new Event('input', { bubbles: true }));
    expect(changes.at(-1)!.tab).toBe(4); // a number, not "4"
    (motion.closest('.row')!.querySelector('.reset') as HTMLButtonElement).click();
    expect(changes.at(-1)).toMatchObject({ motion: true, tab: 4 });
    for (const group of dialog.querySelectorAll('.seg')) expect(group.getAttribute('aria-label')).toBeTruthy();
  });
});

describe('exports carry the settings (Task 88)', () => {
  it('HTML: the variables and reading classes as <html> attributes; nothing when all are default', () => {
    expect(readingAttrs()).toBe('');
    applyReading({ ...READING_DEFAULTS, body: 'Georgia', size: 20, justify: true, motion: false });
    const attrs = readingAttrs();
    expect(attrs).toContain('--font-read: &quot;Georgia&quot;');
    expect(attrs).toContain('--text: 20px');
    expect(attrs).toContain('class="read-justify"'); // not no-motion: a page, not the app
  });

  it('Task 87: full width by default, Column on request; the column slider only matters in Column', () => {
    expect(READING_DEFAULTS.width).toBe('full');
    expect(parseReading({ width: 'column' }).width).toBe('column');
    expect(parseReading({ width: 'wide' }).width).toBe('full');
    applyReading(READING_DEFAULTS);
    expect(document.documentElement.classList.contains('width-full')).toBe(true);
    applyReading({ ...READING_DEFAULTS, width: 'column' });
    expect(document.documentElement.classList.contains('width-full')).toBe(false);
    expect(readingAttrs()).not.toContain('width-full'); // an exported page keeps its own column
    const changes: Reading[] = [];
    const dialog = showSettings(READING_DEFAULTS, [], (r) => changes.push(r));
    const measure = dialog.querySelector<HTMLInputElement>('#set-measure')!;
    expect(measure.disabled).toBe(true);
    const column = dialog.querySelector<HTMLInputElement>('input[name="width"][value="column"]')!;
    column.checked = true;
    column.dispatchEvent(new Event('input', { bubbles: true }));
    expect(changes.at(-1)!.width).toBe('column');
    expect(measure.disabled).toBe(false);
    dialog.remove();
  });

  it('Task 89: the file types switch — only when offered; its own event, not a reading setting', () => {
    const changes: Reading[] = [];
    const calls: string[] = [];
    expect(showSettings(READING_DEFAULTS, [], () => {}).querySelector('#set-files')).toBeNull(); // packaged: not offered
    document.body.replaceChildren();
    const dialog = showSettings(READING_DEFAULTS, [], (r) => changes.push(r), document, [], undefined,
      { on: false, set: (on) => calls.push(on ? 'on' : 'off'), defaults: () => calls.push('apps') });
    const box = dialog.querySelector<HTMLInputElement>('#set-files')!;
    expect(box.checked).toBe(false);
    expect(dialog.querySelector('label[for="set-files"].set-files-label')!.textContent).toBe('Open Markdown files with SuzuriMD');
    box.checked = true;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.dispatchEvent(new Event('change', { bubbles: true }));
    dialog.querySelector<HTMLButtonElement>('.set-default-apps')!.click();
    expect(calls).toEqual(['on', 'apps']);
    expect(changes).toEqual([]); // nothing saved as a reading setting
    dialog.remove();
  });
});
