// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { onLang, setLang, t, tn, tx } from '../src/i18n';
import zhTW from '../src/i18n/zh-TW.json';
import zhCN from '../src/i18n/zh-CN.json';
import ja from '../src/i18n/ja.json';

// Sources as text through Vite (no Node typings in this project): the page's .ts, the host's .cs.
const engineSrc = import.meta.glob(['../src/**/*.ts', '!../src/i18n.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const hostSrc = import.meta.glob(['../../src/MdViewerr/**/*.cs', '!../../src/MdViewerr/obj/**', '!../../src/MdViewerr/bin/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

/** A JS string literal's body → its value (“, \n, \' …), whatever the quote. */
const unquote = (_q: string, body: string): string => JSON.parse('"' + body.replace(/\\(['`])/g, '$1').replace(/(?<!\\)"/g, '\\"') + '"');

/** Every key the page uses: t('…'), tn(n, '…', '…'), tx(el, '…'), N_('…'). */
function engineKeys(): Set<string> {
  const keys = new Set<string>();
  const lit = String.raw`(['"\`])((?:\\.|(?!\1).)*?)\1`;
  for (const src of Object.values(engineSrc)) {
    for (const m of src.matchAll(new RegExp(String.raw`\b(?:t|N_)\(\s*` + lit, 'g'))) keys.add(unquote(m[1], m[2]));
    for (const m of src.matchAll(new RegExp(String.raw`\btx\(\s*[^,()]+(?:\([^()]*\))?\s*,\s*` + lit, 'g'))) keys.add(unquote(m[1], m[2]));
    for (const m of src.matchAll(new RegExp(String.raw`\btn\(\s*[^,]+,\s*` + lit + String.raw`\s*,\s*` + lit, 'g'))) {
      keys.add(unquote(m[1], m[2]));
      keys.add(unquote(m[3], m[4]));
    }
  }
  return keys;
}

/** The host's keys (L.T("…") and the ⋯ menu's Command("…")): the dictionaries are shared. */
function hostKeys(): Set<string> {
  const keys = new Set<string>();
  for (const src of Object.values(hostSrc))
    for (const m of src.matchAll(/(?:\bL\.T|\bCommand)\(\s*"((?:[^"\\]|\\.)*)"/g)) keys.add(JSON.parse(`"${m[1]}"`));
  return keys;
}

describe('languages (Task 77)', () => {
  afterEach(() => setLang('en'));

  it('every key used by the page or the host is in every dictionary, and none is left over', () => {
    const used = new Set([...engineKeys(), ...hostKeys()]);
    expect(used.size).toBeGreaterThan(150);
    for (const [name, dict] of [['zh-TW', zhTW], ['zh-CN', zhCN], ['ja', ja]] as const) {
      const d = dict as Record<string, string>;
      expect([...used].filter((k) => !(k in d)), `${name} lacks`).toEqual([]);
      expect(Object.keys(d).filter((k) => !used.has(k)), `${name} has unused`).toEqual([]);
      for (const [k, v] of Object.entries(d)) {
        const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
        expect(holes(v), `${name} placeholders of "${k}"`).toBe(holes(k));
        expect(v.trim().length, `${name} "${k}" is empty`).toBeGreaterThan(0);
      }
    }
  });

  it('translates, fills placeholders, falls back to English, and re-labels tx() chrome on a change', () => {
    const b = tx(document.createElement('button'), 'Close');
    const a = tx(document.createElement('nav'), 'Outline', 'aria-label');
    document.body.append(b, a);
    let calls = 0;
    onLang(() => calls++);
    expect(b.textContent).toBe('Close');
    setLang('zh-TW');
    expect(document.documentElement.lang).toBe('zh-TW');
    expect(b.textContent).toBe((zhTW as Record<string, string>).Close);
    expect(a.getAttribute('aria-label')).toBe((zhTW as Record<string, string>).Outline);
    expect(calls).toBe(1);
    expect(t('No such key {x}', { x: 1 })).toBe('No such key 1');
    setLang('zh-CN');
    expect(b.textContent).toBe((zhCN as Record<string, string>).Close);
    setLang('fr');
    expect(b.textContent).toBe('Close');
    expect(tn(1, '{n} change', '{n} changes')).toBe('1 change');
    expect(tn(3, '{n} change', '{n} changes')).toBe('3 changes');
  });
});
