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

/** Narrower than the centred column + a docked panel each side: panels become pop-overs (styles.css html.narrow).
 *  Task 59: a class set by zoom.ts (zoom-aware) rather than a media query (which CSS zoom doesn't affect). */
export const PANEL_QUERY = 'html.narrow';

export function peekable(nav: HTMLElement, query: string, onChange: () => void, doc: Document = document): Peek {
  const narrow = () => doc.documentElement.matches(query); // jsdom: no zoom.ts → never narrow (wide)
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
  doc.addEventListener('mdv-narrow', () => { close(); onChange(); }); // docked ↔ pop-over: re-derive what's on screen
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
