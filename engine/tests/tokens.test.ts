import { describe, expect, it } from 'vitest';
import tokens from '../src/tokens.css?raw';
import styles from '../src/styles.css?raw';

// Task 24: colours, fonts and the type scale live in tokens.css only; both themes are complete.
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

const defined = (css: string) => new Set([...strip(css).matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
const [light, dark] = (() => {
  const i = tokens.indexOf('@media screen and (prefers-color-scheme: dark)');
  return [defined(tokens.slice(0, i)), defined(tokens.slice(i))];
})();

describe('design tokens', () => {
  it('styles.css has no hard-coded colours (hex, rgb/hsl, named) — only tokens', () => {
    const css = strip(styles);
    expect(css.match(/#[0-9a-f]{3,8}\b/gi) ?? []).toEqual([]);
    expect(css.match(/\b(rgba?|hsla?|oklch|lab)\(/gi) ?? []).toEqual([]);
    expect(css.match(/:\s*(white|black|red|blue|green|yellow|gray|grey)\b/gi) ?? []).toEqual([]);
  });

  it('no font stacks outside tokens.css', () => {
    expect(strip(styles).match(/font-family:\s*["A-Z]/g) ?? []).toEqual([]);
  });

  it('every token styles.css uses is defined', () => {
    const used = new Set([...strip(styles).matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]));
    const local = defined(styles); // e.g. --alert set per alert kind
    const missing = [...used].filter((v) => !light.has(v) && !local.has(v));
    expect(missing).toEqual([]);
  });

  it('dark overrides every colour the light theme defines (no light value leaking into dark)', () => {
    const colours = [...light].filter((t) => /^--(bg|surface|fg|muted|rule|code-bg|accent|mark|find|changed|shadow|alert-|syn-)/.test(t)
      && !/-soft$/.test(t));
    expect(colours.filter((t) => !dark.has(t))).toEqual([]);
  });
});
