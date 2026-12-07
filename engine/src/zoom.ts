import { showNotice } from './screens';
import { t } from './i18n';

/**
 * Task 59: bigger or smaller text — Ctrl+= / Ctrl+- / Ctrl+0, Ctrl+wheel, and the host's ⋯ menu ({"type":"zoom"}).
 * The whole page scales (CSS zoom on <html>, like a browser's zoom), remembered between runs (localStorage, in the
 * app's own WebView2 profile). WebView2's built-in zoom is off (WebViewGuard), so the two never stack.
 *
 * CSS zoom leaves media queries on the window's width, so the one layout breakpoint (docked panels need 1352 px) is a
 * class instead: `html.narrow` when the zoomed layout is narrower than that; peek.ts follows its 'mdv-narrow' event.
 */
export const LEVELS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const KEY = 'mdv.zoom';
export const DOCKED_MIN = 1352; // keep in step with the html.narrow rules in styles.css

let zoom = 1;

export const currentZoom = (): number => zoom;

/** The next level up (+1) or down (-1) from z; 0 = actual size. */
export function stepZoom(z: number, step: -1 | 0 | 1): number {
  if (step === 0) return 1;
  const i = LEVELS.findIndex((l) => l >= z - 0.001);
  const at = i < 0 ? LEVELS.length - 1 : i;
  const next = step > 0 ? (LEVELS[at] > z + 0.001 ? at : at + 1) : at - 1;
  return LEVELS[Math.min(LEVELS.length - 1, Math.max(0, next))];
}

function narrow(doc: Document): void {
  const n = (doc.defaultView?.innerWidth ?? Infinity) < DOCKED_MIN * zoom;
  if (doc.documentElement.classList.contains('narrow') === n) return;
  doc.documentElement.classList.toggle('narrow', n);
  doc.dispatchEvent(new Event('mdv-narrow'));
}

/**
 * Set the zoom. `keep` wraps the change so the caller can hold the reader's place (main.ts: the block at the top).
 * `announce`: a short "Zoom 125 %" notice (not on start-up).
 */
export function setZoom(z: number, keep: (apply: () => void) => void = (a) => a(), announce = true, doc: Document = document): void {
  zoom = LEVELS.includes(z) ? z : 1;
  keep(() => {
    doc.documentElement.style.zoom = zoom === 1 ? '' : String(zoom);
    narrow(doc);
  });
  try { if (zoom === 1) localStorage.removeItem(KEY); else localStorage.setItem(KEY, String(zoom)); } catch { /* storage off */ }
  if (announce) showNotice(t('Zoom {pct} %', { pct: Math.round(zoom * 100) }), undefined, doc);
}

/** Restore the saved zoom and bind the keys / wheel. */
export function bindZoom(keep?: (apply: () => void) => void, doc: Document = document): void {
  let saved = 1;
  try { saved = Number(localStorage.getItem(KEY)) || 1; } catch { /* storage off */ }
  setZoom(saved, keep, false, doc);
  doc.defaultView?.addEventListener('resize', () => narrow(doc));
  doc.addEventListener('keydown', (e) => {
    if (!e.ctrlKey || e.altKey || e.metaKey) return;
    const step = e.key === '=' || e.key === '+' ? 1 : e.key === '-' ? -1 : e.key === '0' && !e.shiftKey ? 0 : null;
    if (step === null) return;
    e.preventDefault();
    setZoom(stepZoom(zoom, step), keep, true, doc);
  });
  doc.addEventListener('wheel', (e) => {
    if (!e.ctrlKey || !e.deltaY) return;
    e.preventDefault();
    setZoom(stepZoom(zoom, e.deltaY < 0 ? 1 : -1), keep, true, doc);
  }, { passive: false });
}
