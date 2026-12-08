// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { applyStyle, BUILT_IN, cleanToken, contrast, guard, loadTemplates, parseTemplate, styleCss } from '../src/style';
import { READING_DEFAULTS, showSettings, type Reading } from '../src/reading';

// Task 86: style templates — token values only, checked for contrast, applied as one <style> after tokens.css.
describe('style templates', () => {
  it('only whitelisted variables with plain values get through', () => {
    expect(cleanToken('--bg', '#fff')).toBe('#fff');
    expect(cleanToken('--bg', 'rgb(10 20 30 / 50%)')).toBe('rgb(10 20 30 / 50%)');
    expect(cleanToken('--font-read', '"My Font", Georgia, serif')).toBe('"My Font", Georgia, serif');
    expect(cleanToken('--text', '17px')).toBe('17px');
    for (const [k, v] of [
      ['--bg', 'url(https://x.test/a.png)'], ['--bg', 'expression(alert(1))'], ['--bg', 'red; } body { display: none'],
      ['--font-read', '"a"; } @import url(x)'], ['--font-read', 'Georgia</style><script>'], ['--font-read', 'local(x)'],
      ['--text', '99px'], ['--text', '1em'], ['--leading', 'calc(1 + 1)'], ['--unknown', '#fff'], ['--check-icon', 'url(data:x)'], ['--bg', 5],
    ] as const) expect(cleanToken(k, v), `${k}: ${v}`).toBeNull();
  });

  it('a file: unknown keys and bad values are ignored, the rest applies', () => {
    const tpl = parseTemplate({ file: 'ocean.json', text: JSON.stringify({ name: 'Ocean<b>', tokens: { '--text': '17px', '--evil': 'x', '--font-read': '@import x' }, light: { '--bg': '#f2f8ff', '--accent': 'url(x)' }, dark: {} }) });
    expect(tpl).toEqual({ id: 'ocean.json', name: 'Oceanb', tokens: { '--text': '17px' }, light: { '--bg': '#f2f8ff' }, dark: {} });
    expect(parseTemplate({ file: 'x.json', text: '{nope' })).toBe('not valid JSON');
  });

  it('guard rails: low contrast text or links, or review marks alike, reject the template', () => {
    expect(guard({ tokens: {}, light: { '--fg': '#cccccc' }, dark: {} })).toMatch(/text.*Light/);
    expect(guard({ tokens: {}, light: {}, dark: { '--accent': '#202020' } })).toMatch(/links.*Dark/);
    expect(guard({ tokens: {}, light: { '--alert-tip': '#b3361b' }, dark: {} })).toMatch(/review marks/); // same as removed
    expect(guard({ tokens: {}, light: { '--alert-note': 'rgb(11 107 97 / 0.2)' }, dark: {} })).toMatch(/review marks/); // see-through
    const { list, broken } = loadTemplates([{ file: 'grey.json', text: JSON.stringify({ light: { '--fg': '#bbbbbb' } }) }, { file: 'ok.json', text: '{}' }]);
    expect(broken).toEqual([expect.stringMatching(/^grey\.json: /)]);
    expect(list.map((s) => s.id)).toEqual(['', 'sumi', 'github', 'book', 'ok.json']);
  });

  it('every built-in passes its own guard rails', () => {
    for (const s of BUILT_IN) expect(guard(s), s.name).toBeNull();
    expect(contrast('#000', '#fff')).toBeCloseTo(21);
  });

  it('the template CSS: light for light screens and print, dark for dark screens', () => {
    expect(styleCss(BUILT_IN[2])).toContain('@media not screen and (prefers-color-scheme: dark) { :root { --bg: #ffffff;');
    expect(styleCss(BUILT_IN[2])).toContain('@media screen and (prefers-color-scheme: dark) { :root { --bg: #0d1117;');
  });

  it('apply: one <style> after the stylesheets; Default empties it; an unknown id is Default', () => {
    applyStyle(BUILT_IN, 'github');
    const el = document.getElementById('mdv-style')!;
    expect(el.textContent).toContain('--font-read');
    expect(document.documentElement.dataset.style).toBe('github');
    expect(applyStyle(BUILT_IN, 'gone.json').id).toBe('');
    expect(el.textContent).toBe('');
  });

  it('Settings lists the templates with a swatch; picking one applies it and Style can be reset', () => {
    const changes: Reading[] = [];
    let opened = 0;
    const dialog = showSettings(READING_DEFAULTS, [], (r) => changes.push(r), document, BUILT_IN, () => opened++);
    const radios = [...dialog.querySelectorAll<HTMLInputElement>('input[name="style"]')];
    expect(radios.map((r) => r.value)).toEqual(['', 'sumi', 'github', 'book']);
    expect(radios[0].checked).toBe(true);
    expect(dialog.querySelector('.set-styles')!.getAttribute('aria-label')).toBe('Style');
    radios[3].checked = true;
    radios[3].dispatchEvent(new Event('input', { bubbles: true }));
    expect(changes.at(-1)!.style).toBe('book');
    dialog.querySelector<HTMLButtonElement>('button[aria-label="Reset to default: Style"]')!.click();
    expect(changes.at(-1)!.style).toBe('');
    dialog.querySelector<HTMLButtonElement>('.set-folder')!.click();
    expect(opened).toBe(1);
    dialog.remove();
  });
});
