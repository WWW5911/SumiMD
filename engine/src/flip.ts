/**
 * The related panel changes without jumping (the user, 2026-12-07): rows that stay slide from where they were to where
 * they are; new rows fade in; the rest of the panel follows (FLIP — measure, rebuild, animate the difference with
 * transforms only, so no extra layout). The panel is rebuilt wholesale, so a row is recognised by what it shows
 * (tag, class, text; the n-th of identical ones). Not on the first paint of a hidden panel, not under reduced motion.
 */
import { still as noMotion } from './reading';
const ROWS = 'h2, p, button, select, label, .rel, .rel-empty, .change-section';
const MAX_ROWS = 400; // ponytail: a long folder list just repaints; per-row keys from the builders if that ever matters
const DURATION = 200;
const EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)';

/** The innermost rows: a row inside another row moves with it. */
function rows(root: HTMLElement): HTMLElement[] {
  const all = [...root.querySelectorAll<HTMLElement>(ROWS)];
  return all.filter((el) => !el.querySelector(ROWS) && el.getClientRects().length > 0);
}

function keyed(els: HTMLElement[]): Map<string, HTMLElement> {
  const seen = new Map<string, number>();
  const out = new Map<string, HTMLElement>();
  for (const el of els) {
    const base = `${el.tagName}|${el.className}|${(el.textContent ?? '').trim().slice(0, 120)}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    out.set(`${base}|${n}`, el);
  }
  return out;
}

export function flip(root: HTMLElement, rebuild: () => void): void {
  const win = root.ownerDocument.defaultView;
  const still = !win || typeof root.animate !== 'function' || noMotion(root.ownerDocument);
  const before = still || root.hidden ? [] : rows(root);
  if (!before.length || before.length > MAX_ROWS) return rebuild();
  const was = new Map([...keyed(before)].map(([k, el]) => [k, el.getBoundingClientRect()]));
  rebuild();
  const after = rows(root);
  if (after.length > MAX_ROWS) return;
  for (const [k, el] of keyed(after)) {
    const from = was.get(k);
    if (!from) {
      el.animate([{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], { duration: DURATION, easing: EASE });
      continue;
    }
    const to = el.getBoundingClientRect();
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: DURATION, easing: EASE });
  }
}
