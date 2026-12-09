import { postEvent } from './bridge';
import type { Rendered } from './core/anchor';
import { t, tx } from './i18n';

/**
 * Open documents as tabs (Task 18a). Each tab keeps its rendered article (never re-rendered on switch)
 * and its reading position. Path '' is the placeholder page (welcome / error): a real document replaces it.
 * The host owns files and watchers; it is told which tab is active and which was closed.
 */

export interface Tab extends Rendered {
  path: string;
  root: HTMLElement;
  /** Reading position while inactive: first visible block and its offset from the top. */
  saved?: { index: number; top: number };
  /** Relative-image base the host sent (kept for re-renders, e.g. switching the math channel). */
  base?: string;
  /** Task 43: changed on disk while in the background — a dot on its tab until it's viewed. */
  updated?: boolean;
}

const nameOf = (tab: Tab) =>
  tab.path ? tab.path.split(/[\\/]/).pop()! : (tab.root.querySelector('h1')?.textContent?.trim() || t('Untitled'));

/** Task 58: a long name loses its middle, not its end — "meeting…inal-v2.md" — so similar names stay apart. */
export const shortName = (name: string) => (name.length > 18 ? `${name.slice(0, 7)}…${name.slice(-10)}` : name);

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/** The document's blocks — not the review's pill or removed-text ghosts (Task 42) — in order. */
const blocksOf = (root: Element) => [...root.children].filter((c) => c.classList.contains('md-block'));

export class Tabs {
  readonly list: Tab[] = [];
  active: Tab | undefined;
  /** Task 93: asked before a tab closes (unsaved edits); false = not now, it calls `close` again when it may. */
  beforeClose?: (path: string, close: (path: string) => void) => boolean;
  private readonly bar: HTMLElement;

  constructor(private readonly host: HTMLElement, private readonly onSwitch: (fresh: boolean) => void, doc: Document = document) {
    this.bar = doc.createElement('div');
    this.bar.className = 'tabbar';
    this.bar.setAttribute('role', 'tablist');
    tx(this.bar, 'Open documents', 'aria-label');
    doc.body.prepend(this.bar);
    this.bar.addEventListener('click', (e) => {
      const el = (e.target as Element).closest<HTMLElement>('[data-path]');
      if (!el) return;
      if ((e.target as Element).closest('.tab-close')) this.close(el.dataset.path!);
      else this.activate(el.dataset.path!);
    });
    // Task 52: the tab pattern (WAI-ARIA APG) — one tab stop; arrows / Home / End move and switch, Delete closes.
    this.bar.addEventListener('keydown', (e) => {
      const el = (e.target as Element).closest<HTMLElement>('.tab-label');
      const path = el?.closest<HTMLElement>('[data-path]')?.dataset.path;
      if (!el || !path || e.ctrlKey || e.altKey || e.metaKey) return;
      const i = this.list.findIndex((t) => t.path === path);
      const n = this.list.length;
      const to = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
      if (to >= 0) {
        e.preventDefault();
        this.activate(this.list[to].path);
        this.bar.querySelector<HTMLElement>('.tab-label[aria-selected="true"]')?.focus();
      } else if (e.key === 'Delete') {
        e.preventDefault();
        this.close(path);
        this.bar.querySelector<HTMLElement>('.tab-label[aria-selected="true"]')?.focus();
      }
    });
    // Task 58: many tabs. The wheel scrolls the strip sideways; edges fade where tabs are hidden.
    this.bar.addEventListener('wheel', (e) => {
      if (!e.deltaY || e.deltaX || e.ctrlKey || this.bar.scrollWidth <= this.bar.clientWidth) return; // Ctrl+wheel: zoom
      e.preventDefault();
      this.bar.scrollLeft += e.deltaY;
    }, { passive: false });
    this.bar.addEventListener('scroll', () => this.edges());
    doc.defaultView?.addEventListener('resize', () => this.reveal());
    this.bar.addEventListener('auxclick', (e) => {
      const el = (e.target as Element).closest<HTMLElement>('[data-path]');
      if (e.button === 1 && el) this.close(el.dataset.path!);
    });
    doc.addEventListener('keydown', (e) => {
      if (!e.ctrlKey || e.altKey || e.metaKey) return;
      const k = e.key;
      if (k === 'Tab' || k === 'PageDown' || k === 'PageUp') {
        e.preventDefault();
        this.step(k === 'PageUp' || (k === 'Tab' && e.shiftKey) ? -1 : 1);
      } else if (!e.shiftKey && k.toLowerCase() === 'w') {
        e.preventDefault();
        this.closeActive();
      }
    });
  }

  get(path: string): Tab | undefined {
    return this.list.find((t) => t.path === path);
  }

  /** A newly rendered document. A real document takes the placeholder's place. */
  add(tab: Tab): void {
    const placeholder = this.get('');
    if (placeholder) this.list.splice(this.list.indexOf(placeholder), 1, tab);
    else this.list.splice(this.active ? this.list.indexOf(this.active) + 1 : this.list.length, 0, tab);
    if (this.active === placeholder) this.active = undefined; // it's gone: nothing to save
    this.activate(tab.path, true);
  }

  activate(path: string, fresh = false): void {
    const tab = this.get(path);
    if (!tab) return;
    tab.updated = false;
    if (tab !== this.active) {
      if (this.active?.root.isConnected) this.active.saved = topOf(this.active.root);
      this.active = tab;
      this.host.replaceChildren(tab.root);
      // Task 28: arriving content eases in (opacity + transform only: compositor work, 60 fps at 1 MB).
      tab.root.classList.remove('enter', 'switch');
      tab.root.classList.add(fresh ? 'enter' : 'switch');
      tab.root.addEventListener('animationend', () => tab.root.classList.remove('enter', 'switch'), { once: true });
      if (fresh || !tab.saved) scrollTo(0, 0);
      else void restore(tab.root, tab.saved);
      postEvent('tab-activated', path);
      this.onSwitch(fresh);
    }
    this.paint();
  }

  /** Ctrl+W, ⋯ > Close. */
  closeActive(): void {
    if (this.active) this.close(this.active.path);
  }

  close(path: string): void {
    const i = this.list.findIndex((t) => t.path === path);
    if (i < 0) return;
    // Task 53: the welcome screen is what's left when nothing is open; closing it would leave an empty window.
    if (path === '' && this.list.length === 1 && !this.list[0].root.classList.contains('error-screen')) return;
    if (this.beforeClose && !this.beforeClose(path, (p) => this.close(p))) return;
    const [gone] = this.list.splice(i, 1);
    postEvent('tab-closed', path);
    if (gone === this.active) {
      this.active = undefined;
      const next = this.list[Math.min(i, this.list.length - 1)];
      if (next) this.activate(next.path);
      else this.host.replaceChildren(); // the host sends the welcome page
    }
    this.paint();
  }

  /**
   * Swap in a fresh rendering of a tab (same document), keeping the reader's place if it is in front.
   * Returns that place, so a caller whose content still changes height (async typesetting) can restore again.
   */
  replaceRoot(tab: Tab, root: HTMLElement, blocks: Tab['blocks']): { index: number; top: number } | undefined {
    let at: { index: number; top: number } | undefined;
    if (tab === this.active) {
      at = topOf(tab.root);
      this.host.replaceChildren(root);
      if (at) void restore(root, at);
    } else if (tab.saved && !blocksOf(root)[tab.saved.index]) {
      tab.saved = undefined;
    }
    tab.root = root;
    tab.blocks = blocks;
    return at;
  }

  step(dir: 1 | -1): void {
    if (this.list.length < 2 || !this.active) return;
    const i = this.list.indexOf(this.active);
    this.activate(this.list[(i + dir + this.list.length) % this.list.length].path);
  }

  /** Redraw the strip. Hidden with fewer than two tabs: one document needs no chrome. */
  paint(): void {
    const show = this.list.length > 1;
    this.bar.hidden = !show;
    this.bar.ownerDocument.body.classList.toggle('with-tabs', show);
    this.bar.replaceChildren(...this.list.map((tab) => {
      const on = tab === this.active;
      const el = document.createElement('div');
      el.className = `tab${tab.updated ? ' updated' : ''}${on ? ' active' : ''}`;
      el.dataset.path = tab.path;
      el.setAttribute('role', 'presentation'); // the label button is the tab (a tab can't contain other buttons)
      el.title = tab.path;
      const label = document.createElement('button');
      label.type = 'button';
      label.className = 'tab-label';
      const full = nameOf(tab);
      label.textContent = on ? full : shortName(full); // the front tab keeps its whole name
      label.setAttribute('role', 'tab');
      label.setAttribute('aria-selected', String(on));
      label.setAttribute('aria-controls', 'doc');
      label.tabIndex = on ? 0 : -1; // roving: Tab enters the strip once, arrows move inside it
      if (tab.updated || label.textContent !== full) label.setAttribute('aria-label', tab.updated ? t('{name} (updated)', { name: full }) : full);
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'tab-close';
      x.textContent = '×';
      x.tabIndex = -1; // Delete on the tab closes it; the × stays for the mouse
      x.setAttribute('aria-label', t('Close {name}', { name: nameOf(tab) }));
      x.title = t('Close (Ctrl+W)'); // Task 61: icon-only buttons say what they do
      el.append(label, x);
      return el;
    }));
    this.reveal();
  }

  /** Task 58: the front tab is always in view (after an open, a switch, a close, a resize). */
  private reveal(): void {
    const a = this.bar.querySelector<HTMLElement>('.tab.active');
    const b = this.bar;
    if (a && !b.hidden) {
      const pad = 12; // the strip's own padding
      if (a.offsetLeft - pad < b.scrollLeft) b.scrollLeft = a.offsetLeft - pad;
      else if (a.offsetLeft + a.offsetWidth + pad > b.scrollLeft + b.clientWidth) b.scrollLeft = a.offsetLeft + a.offsetWidth + pad - b.clientWidth;
    }
    this.edges();
  }

  /** Fade an edge that has tabs beyond it, so a hidden tab never looks like no tab. */
  private edges(): void {
    const b = this.bar;
    b.classList.toggle('more-left', b.scrollLeft > 1);
    b.classList.toggle('more-right', b.scrollLeft + b.clientWidth < b.scrollWidth - 1);
  }
}

/** First block visible at the top of the viewport, and where its top sits. */
export function topOf(root: HTMLElement): { index: number; top: number } | undefined {
  const blocks = blocksOf(root);
  // Binary search: blocks are in document order, so their bottoms increase.
  let lo = 0;
  let hi = blocks.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (blocks[mid].getBoundingClientRect().bottom > 0) hi = mid;
    else lo = mid + 1;
  }
  return lo < blocks.length ? { index: lo, top: blocks[lo].getBoundingClientRect().top } : undefined;
}

/** Put block `index` back at `top` px. Re-anchored for a few frames: off-screen heights are estimates. */
export async function restore(root: HTMLElement, saved: { index: number; top: number }): Promise<void> {
  const el = blocksOf(root)[saved.index];
  if (!el) return;
  // Done only once it HOLDS: a re-attached article lost its remembered block heights, so the blocks just above
  // the target get their real size a frame after it was placed and push it down (measured: 336 px).
  let stable = 0;
  for (let i = 0; i < 30 && stable < 3; i++) {
    if (Math.abs(el.getBoundingClientRect().top - saved.top) >= 1) {
      stable = 0;
      el.scrollIntoView({ block: 'start' });
      scrollBy(0, -saved.top);
    } else {
      stable++;
    }
    await frame();
  }
}
