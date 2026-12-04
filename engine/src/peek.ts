/**
 * Side panels on narrow windows (Task 25): instead of squeezing the reading column, the panel opens OVER it
 * ("peek"), and closes on Esc or once the reader picked something. The breakpoints live in styles.css; the
 * same media query is passed here so the toggle knows which behaviour applies.
 */
export interface Peek {
  narrow(): boolean;
  isOpen(): boolean;
  toggle(): boolean;
  close(): void;
}

/** Narrower than the centred column + a docked panel each side: panels become pop-overs (styles.css). */
export const PANEL_QUERY = '(max-width: 1351px)';

export function peekable(nav: HTMLElement, query: string, onChange: () => void, doc: Document = document): Peek {
  // (no matchMedia in some environments, e.g. jsdom: treat as wide)
  const mq = typeof matchMedia === 'function' ? matchMedia(query) : undefined;
  const narrow = () => mq?.matches ?? false;
  const isOpen = () => nav.classList.contains('peek');
  const close = () => {
    if (!isOpen()) return;
    nav.classList.remove('peek');
    onChange();
  };
  doc.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) {
      e.preventDefault();
      close();
    }
  });
  nav.addEventListener('click', (e) => {
    if ((e.target as Element).closest('a[href], button[data-path]')) close();
  });
  // Widening the window past the breakpoint turns a pop-over back into the docked panel (or nothing).
  mq?.addEventListener?.('change', () => { close(); onChange(); }); // docked ↔ pop-over: re-derive what's on screen
  return {
    narrow,
    isOpen,
    toggle() {
      nav.classList.toggle('peek');
      onChange();
      return isOpen();
    },
    close,
  };
}
