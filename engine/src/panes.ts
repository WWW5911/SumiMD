/**
 * Side panel widths (the user, 2026-12-07): a divider on the outline's right edge and on the related panel's left edge —
 * drag it, or focus it and use the arrow keys (Shift: bigger steps, Home / End); double-click resets. Remembered.
 * And while a panel is closed, the pointer at that window edge shows a tab that opens it.
 */
import { currentZoom, DOCKED_MIN } from './zoom';
import { tx } from './i18n';

export const MIN_W = 180;
export const MAX_W = 560;
export const DEFAULT_W = 264; // keep in step with styles.css (--outline-w / --related-w)
export const clampW = (w: number): number => Math.round(Math.min(MAX_W, Math.max(MIN_W, w)));

type Side = 'outline' | 'related';

export function bindPanes(
  panels: Record<Side, () => void>,
  canOpen: Record<Side, () => boolean>,
  doc: Document = document,
): void {
  const body = doc.body;
  const widths: Record<Side, number> = { outline: DEFAULT_W, related: DEFAULT_W }; // as chosen (saved)
  const splits = {} as Record<Side, HTMLElement>;

  // The widest a panel may be and still dock: the window's room beyond the default layout, per side. A width never moves
  // the docking breakpoint — it once did, and widening a panel past it switched to pop-overs, closing both panels.
  const fit = (): number => {
    if (doc.documentElement.classList.contains('narrow')) return MAX_W; // pop-over: opens over the text
    const room = Math.max(0, ((doc.defaultView?.innerWidth ?? 0) / currentZoom() - DOCKED_MIN) / 2);
    return Math.min(MAX_W, Math.floor(DEFAULT_W + room));
  };
  const shown = (side: Side) => Math.min(widths[side], fit());
  const paint = (side: Side) => {
    body.style.setProperty(`--${side}-w`, `${shown(side)}px`);
    splits[side].setAttribute('aria-valuenow', String(shown(side)));
  };
  /** A width the reader chose: as far as there's room (a drag stops at the edge of it); remembered. */
  const set = (side: Side, w: number, save = true) => {
    widths[side] = Math.min(clampW(w), Math.max(MIN_W, fit()));
    paint(side);
    if (save) try { localStorage.setItem(`mdv.${side}.w`, String(widths[side])); } catch { /* storage off */ }
  };

  for (const side of ['outline', 'related'] as Side[]) {
    const grow = side === 'outline' ? 1 : -1; // the outline widens to the right, the related panel to the left
    const split = doc.createElement('div');
    split.className = `split split-${side}`;
    split.tabIndex = 0;
    split.setAttribute('role', 'separator');
    split.setAttribute('aria-orientation', 'vertical');
    if (side === 'outline') tx(split, 'Outline width', 'aria-label'); else tx(split, 'Related files width', 'aria-label'); // literal keys: tests/i18n.test.ts reads them
    split.setAttribute('aria-valuemin', String(MIN_W));
    split.setAttribute('aria-valuemax', String(MAX_W));
    tx(split, 'Drag to resize · double-click to reset', 'title');
    splits[side] = split;

    let start: { x: number; w: number; k: number } | null = null;
    let frame = 0;
    split.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const nav = doc.querySelector<HTMLElement>(`.${side}`);
      // Client px per CSS px (page zoom): the panel's on-screen width over its CSS width.
      const k = (nav?.getBoundingClientRect().width || shown(side)) / shown(side);
      start = { x: e.clientX, w: shown(side), k };
      split.setPointerCapture?.(e.pointerId);
      split.classList.add('active');
      body.classList.add('resizing');
    });
    split.addEventListener('pointermove', (e) => {
      if (!start) return;
      const w = start.w + (grow * (e.clientX - start.x)) / start.k;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => set(side, w, false)); // one layout per frame
    });
    const end = () => {
      if (!start) return;
      start = null;
      split.classList.remove('active');
      body.classList.remove('resizing');
      cancelAnimationFrame(frame);
      requestAnimationFrame(() => set(side, widths[side]));
    };
    split.addEventListener('pointerup', end);
    split.addEventListener('pointercancel', end);
    split.addEventListener('lostpointercapture', end);
    split.addEventListener('dblclick', () => set(side, DEFAULT_W));
    split.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 48 : 16;
      const w = e.key === 'ArrowRight' ? shown(side) + grow * step
        : e.key === 'ArrowLeft' ? shown(side) - grow * step
        : e.key === 'Home' ? MIN_W : e.key === 'End' ? MAX_W : null;
      if (w === null) return;
      e.preventDefault();
      set(side, w);
    });

    // The edge tab: pointer-only (the toggles and Ctrl+Shift+O / F already serve the keyboard and screen readers).
    const edge = doc.createElement('div');
    edge.className = `edge-hint edge-${side}`;
    edge.setAttribute('aria-hidden', 'true');
    const pill = doc.createElement('span');
    pill.className = 'edge-pill';
    if (side === 'outline') tx(pill, 'Outline ›'); else tx(pill, '‹ Related files');
    edge.append(pill);
    edge.addEventListener('pointerenter', () => edge.classList.toggle('live', canOpen[side]()));
    edge.addEventListener('pointermove', (e) => { if (e.target === edge) edge.style.setProperty('--y', `${e.offsetY}px`); }); // the tab follows the pointer
    edge.addEventListener('click', () => { if (edge.classList.contains('live')) { edge.classList.remove('live'); panels[side](); } });

    body.append(split, edge);
    let saved = DEFAULT_W;
    try { saved = Number(localStorage.getItem(`mdv.${side}.w`)) || DEFAULT_W; } catch { /* storage off */ }
    widths[side] = clampW(saved); // as saved; shown as wide as this window allows
    paint(side);
  }
  // A smaller window (or more zoom) shows a saved wide panel narrower; the saved width comes back with the room.
  const repaint = () => { paint('outline'); paint('related'); };
  doc.defaultView?.addEventListener('resize', repaint);
  doc.addEventListener('mdv-narrow', repaint);
}
