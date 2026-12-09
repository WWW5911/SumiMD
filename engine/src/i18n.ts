/**
 * Task 77: the page's words in English, 繁體中文, 简体中文 or 日本語. The host picks the language (Windows' display language, or
 * ⋯ > Language) and sends {"type":"lang"}. Dictionaries are keyed by the English text (English needs none; a missing key
 * falls back to it). The host embeds the same JSON files for the native menu and dialogs.
 *
 * - t('Close') / t('{n} of {total} seen', { n, total }) for text made when it's shown;
 * - tn(n, '{n} change', '{n} changes') for English plurals (Chinese and Japanese have one form);
 * - tx(el, 'Outline', 'aria-label') for chrome built once: set now and again on every language change;
 * - N_('…') marks a key that is translated later (a constant list) — tests/i18n.test.ts finds every key by these names.
 */
import zhTW from './i18n/zh-TW.json';
import zhCN from './i18n/zh-CN.json';
import ja from './i18n/ja.json';

export type Lang = 'en' | 'zh-TW' | 'zh-CN' | 'ja';
const DICTS: Record<Lang, Record<string, string>> = { en: {}, 'zh-TW': zhTW, 'zh-CN': zhCN, ja };
let lang: Lang = 'en';
const listeners: (() => void)[] = [];

export const currentLang = (): Lang => lang;
export const N_ = (key: string): string => key;

export function t(key: string, vars?: Record<string, string | number>): string {
  const s = DICTS[lang][key] ?? key;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
}

export const tn = (n: number, one: string, other: string, vars?: Record<string, string | number>): string =>
  t(n === 1 ? one : other, { n, ...vars });

type Attr = 'text' | 'aria-label' | 'title' | 'placeholder';
const DATA: Record<Attr, string> = { text: 'i18n', 'aria-label': 'i18nAria', title: 'i18nTitle', placeholder: 'i18nPlaceholder' };

function paint(el: HTMLElement, attr: Attr, key: string): void {
  if (attr === 'text') el.textContent = t(key);
  else el.setAttribute(attr, t(key));
}

/** Label built-once chrome: the text (or an attribute) now, and again whenever the language changes. */
export function tx<E extends HTMLElement>(el: E, key: string, attr: Attr = 'text'): E {
  el.dataset[DATA[attr]] = key;
  paint(el, attr, key);
  return el;
}

/** Re-label every tx() element in the document; then the listeners re-render what they own. */
export function setLang(next: string, doc: Document = document): void {
  const l: Lang = next in DICTS ? (next as Lang) : 'en';
  if (l === lang) return;
  lang = l;
  doc.documentElement.lang = l;
  for (const attr of Object.keys(DATA) as Attr[]) {
    const name = DATA[attr].replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
    doc.querySelectorAll<HTMLElement>(`[data-${name}]`).forEach((el) => paint(el, attr, el.dataset[DATA[attr]]!));
  }
  for (const f of listeners) f();
}

/** Called after every language change (re-render text that tx() can't reach: lists, counts, the review). */
export function onLang(f: () => void): void {
  listeners.push(f);
}
