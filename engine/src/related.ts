import { flip } from './flip';
import { postEvent } from './bridge';
import { peekable, PANEL_QUERY } from './peek';
import { onLang, t, tx } from './i18n';

/**
 * Related-files panel (Task 18c, Ctrl+Shift+F). Two sections, as decided by the user:
 *  top    — "Links": what the document links to (expanded through linked Markdown) + "Backlinks";
 *  bottom — "This folder": every Markdown file beside it.
 * The host computes everything (files are its business) and only opens paths it listed itself.
 * Built with DOM APIs only: labels are file names, never markup.
 */

export interface RelatedEntry {
  path: string;
  label: string;
  kind: 'md' | 'image' | 'changed';
  detail?: string; // Task 67: "+3 −1" / "new to you"
  missing?: boolean;
  seen?: boolean;
  children?: RelatedEntry[];
}

export interface RelatedMessage {
  type: 'related';
  path: string;
  links: RelatedEntry[];
  backlinks: RelatedEntry[] | null;
  folder: RelatedEntry[];
  changed?: RelatedEntry[]; // Task 67: files under the root changed since read / written while open, newest first
}

const KEY = 'mdv.related';

export function bindRelated(doc: Document = document): { show(m: RelatedMessage): void; toggle(): void; reveal(): void; nextChanged(): string | undefined; setChanges(...sections: (HTMLElement | null | undefined)[]): void } {
  const nav = doc.createElement('nav');
  nav.className = 'related';
  tx(nav, 'Related files', 'aria-label');
  doc.body.append(nav);
  let open = localStorage.getItem(KEY) === '1';
  let last: RelatedMessage | undefined;
  let changes: HTMLElement[] = []; // Task 43 / 44: the change list and the comments, shown first
  // Where it can't dock beside the centred column, it opens over the text (styles.css).
  const peek = peekable(nav, PANEL_QUERY, () => apply(), doc);

  const apply = () => {
    nav.hidden = !(open || peek.isOpen());
    doc.body.classList.toggle('with-related', open);
    const shown = !nav.hidden && (peek.isOpen() || !peek.narrow());
    doc.body.classList.toggle('related-shown', shown); // toggle lit = on screen
    doc.querySelector('.toggle-related')?.setAttribute('aria-expanded', String(shown)); // Task 52: its state, for screen readers
  };

  const entry = (e: RelatedEntry, current: string): HTMLLIElement => {
    const li = doc.createElement('li');
    const name = e.label.split('/').pop()!;
    const dir = e.label.slice(0, -name.length);
    let el: HTMLElement;
    if ((e.kind === 'md' || e.kind === 'changed') && !e.missing && e.path !== current) {
      el = doc.createElement('button');
      (el as HTMLButtonElement).type = 'button';
      el.dataset.path = e.path;
    } else {
      el = doc.createElement('span');
    }
    el.className = `rel rel-${e.kind}${e.missing ? ' rel-missing' : ''}${e.seen ? ' rel-seen' : ''}${e.path === current ? ' rel-current' : ''}`;
    el.title = e.missing ? t('{name} (not found)', { name: e.label }) : e.seen ? t('{name} (listed above)', { name: e.label }) : e.label;
    if (dir) {
      const d = doc.createElement('span');
      d.className = 'rel-dir';
      d.textContent = dir;
      el.append(d);
    }
    el.append(name);
    if (e.detail) { // Task 67
      const d = doc.createElement('span');
      d.className = 'rel-detail';
      d.textContent = e.detail;
      el.append(d);
      el.title = `${e.label} · ${e.detail}`;
    }
    li.append(el);
    if (e.children?.length) {
      const ul = doc.createElement('ul');
      ul.append(...e.children.map((c) => entry(c, current)));
      li.append(ul);
    }
    return li;
  };

  const section = (title: string, list: RelatedEntry[] | null, current: string, empty: string) => {
    const h = doc.createElement('h2');
    h.textContent = title;
    const body: HTMLElement = list && list.length ? doc.createElement('ul') : doc.createElement('p');
    if (list === null) body.textContent = t('Scanning…');
    else if (!list.length) body.textContent = empty;
    else body.append(...list.map((e) => entry(e, current)));
    if (!(list && list.length)) body.className = 'rel-empty';
    return [h, body];
  };

  /** A repaint keeps the keyboard focus (Task 67: the panel refreshes when files change around the reader). */
  const keepFocus = (render: () => void) => {
    const a = doc.activeElement;
    if (!(a instanceof HTMLElement) || !nav.contains(a)) return render();
    const path = a.dataset.path;
    const sel = a.className ? `${a.tagName.toLowerCase()}.${a.className.trim().split(/\s+/).join('.')}` : a.tagName.toLowerCase();
    const index = [...nav.querySelectorAll(sel)].indexOf(a);
    render();
    const again = path ? [...nav.querySelectorAll<HTMLElement>('[data-path]')].find((e) => e.dataset.path === path) : nav.querySelectorAll<HTMLElement>(sel)[index];
    again?.focus({ preventScroll: true });
  };

  const paint = () => keepFocus(() => flip(nav, paintNow)); // rows slide to their new places instead of jumping
  onLang(() => paint()); // Task 77: section names and states in the new language
  const paintNow = () => {
    if (!last) return nav.replaceChildren(...changes);
    const touched = doc.createElement('section'); // Task 67: what the agent touched, first
    touched.className = 'rel-changed';
    if (last.changed?.length) touched.append(...section(t('Changed files · {n}', { n: last.changed.length }), last.changed, last.path, ''));
    else touched.hidden = true;
    const top = doc.createElement('section');
    top.className = 'rel-top';
    // Empty sections are left out (no filler text); backlinks still say they're being looked for.
    if (last.links.length) top.append(...section(t('Links'), last.links, last.path, ''));
    if (last.backlinks === null || last.backlinks.length) top.append(...section(t('Backlinks'), last.backlinks, last.path, ''));
    if (!top.childElementCount) top.hidden = true;
    const bottom = doc.createElement('section');
    bottom.className = 'rel-bottom';
    bottom.append(...section(t('This folder'), last.folder, last.path, t('No Markdown files')));
    nav.replaceChildren(...changes, touched, top, bottom);
  };

  nav.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button[data-path]');
    if (b) postEvent('open-related', b.dataset.path!);
  });

  const api = {
    /** Task 67: Ctrl+F7 — the newest changed file. */
    nextChanged(): string | undefined {
      return last?.changed?.[0]?.path;
    },
    show(m: RelatedMessage) {
      last = m;
      paint();
    },
    setChanges(...sections: (HTMLElement | null | undefined)[]) {
      changes = sections.filter((x): x is HTMLElement => !!x);
      paint();
    },
    reveal() {
      if (nav.hidden) api.toggle();
      (nav.querySelector<HTMLElement>('button.change, button.note') ?? nav.querySelector<HTMLElement>('button'))?.focus();
    },
    toggle() {
      if (peek.narrow()) {
        peek.toggle();
      } else {
        open = !open;
        localStorage.setItem(KEY, open ? '1' : '0');
        apply();
      }
      if (!nav.hidden) nav.querySelector<HTMLElement>('button')?.focus();
    },
  };
  doc.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      api.toggle();
    }
  });
  apply();
  return api;
}

/** Validate a host message (the web view trusts nothing): an entry tree of strings. */
export function parseRelated(m: unknown): RelatedMessage | null {
  const r = m as Partial<RelatedMessage> | null;
  const ok = (e: unknown): e is RelatedEntry => {
    const x = e as RelatedEntry;
    return !!x && typeof x.path === 'string' && typeof x.label === 'string' && (x.kind === 'md' || x.kind === 'image' || x.kind === 'changed')
      && (x.detail === undefined || typeof x.detail === 'string')
      && (x.children === undefined || (Array.isArray(x.children) && x.children.every(ok)));
  };
  const list = (l: unknown) => Array.isArray(l) && l.every(ok);
  if (r?.type !== 'related' || typeof r.path !== 'string' || !list(r.links) || !list(r.folder)) return null;
  if (r.backlinks !== null && !list(r.backlinks)) return null;
  if (r.changed !== undefined && !list(r.changed)) return null;
  return { type: 'related', path: r.path, links: r.links!, backlinks: r.backlinks ?? null, folder: r.folder!, ...(r.changed ? { changed: r.changed } : {}) };
}
