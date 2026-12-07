import type { RenderMode } from './registry';

/**
 * Math channel switch (Task 22). FAST = KaTeX at render time (default). STRICT = placeholders at render time
 * (core/parse.ts), typeset here with MathJax, which is loaded on first use (its own chunk).
 */

const KEY = 'mdv.math';

export const mathMode = (): RenderMode => (localStorage.getItem(KEY) === 'strict' ? 'strict' : 'fast');
export const setMathMode = (m: RenderMode): void => localStorage.setItem(KEY, m);

let engine: Promise<typeof import('./strict')> | undefined;

// Formulas whose output depends on the others in the document: AMS numbering and cross-references.
const NUMBERED = /\\(label|eqref|ref|tag)\b|\\begin\{(equation|align|gather|multline|flalign|alignat|eqnarray)\}/;

/**
 * Typeset strict placeholders under `root`, a slice per frame so a long document stays responsive.
 * Labels and equation numbers are per document: if any formula is numbered or cross-referenced, the
 * whole document is (re)typeset from a reset; otherwise only the pending placeholders are.
 * Resolves with how many formulas were typeset.
 */
export async function typesetStrict(root: Element, sliceMs = 12): Promise<number> {
  const all = Array.from(root.querySelectorAll<HTMLElement>('.mdv-math'));
  const pending = all.filter((el) => !el.dataset.done);
  if (!pending.length) return 0;
  const { texToElement, resetDocument } = await (engine ??= import('./strict'));
  const numbered = all.some((el) => NUMBERED.test(el.dataset.tex ?? ''));
  const work = numbered ? all : pending;
  resetDocument();
  let i = 0;
  while (i < work.length) {
    const until = performance.now() + sliceMs;
    while (i < work.length && performance.now() < until) {
      const el = work[i++];
      el.replaceChildren(await texToElement(el.dataset.tex ?? '', el.hasAttribute('data-display')));
      el.dataset.done = '1';
    }
    if (i < work.length) await new Promise((r) => requestAnimationFrame(r));
  }
  return work.length;
}
