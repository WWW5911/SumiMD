import type { RenderMode } from './registry';

/**
 * Math channel switch (Task 22). FAST = KaTeX at render time (default). STRICT = placeholders at render time
 * (core/parse.ts), typeset here with MathJax, which is loaded on first use (its own chunk).
 */

const KEY = 'mdv.math';

export const mathMode = (): RenderMode => (localStorage.getItem(KEY) === 'strict' ? 'strict' : 'fast');
export const setMathMode = (m: RenderMode): void => localStorage.setItem(KEY, m);

let engine: Promise<typeof import('./strict')> | undefined;

/**
 * Typeset every pending strict placeholder under `root`, a slice per frame so a long document stays
 * responsive. Resolves when done (or when `root` left the document — a newer render replaced it).
 */
export async function typesetStrict(root: Element, sliceMs = 12): Promise<number> {
  const pending = Array.from(root.querySelectorAll<HTMLElement>('.mdv-math:not([data-done])'));
  if (!pending.length) return 0;
  const { texToElement } = await (engine ??= import('./strict'));
  let i = 0;
  while (i < pending.length) {
    const until = performance.now() + sliceMs;
    while (i < pending.length && performance.now() < until) {
      const el = pending[i++];
      if (el.dataset.done) continue;
      el.replaceChildren(texToElement(el.dataset.tex ?? '', el.hasAttribute('data-display')));
      el.dataset.done = '1';
    }
    if (i < pending.length) await new Promise((r) => requestAnimationFrame(r));
  }
  return pending.length;
}
