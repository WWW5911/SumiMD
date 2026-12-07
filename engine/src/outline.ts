/**
 * Outline sidebar (Ctrl+Shift+O): the document's headings as a collapsible tree.
 * Entries are plain `<a href="#user-content-…">` links, so clicks go through links.ts, which
 * already jumps EXACTLY despite content-visibility (Task 13). Only top-level headings are listed
 * (not ones inside quotes/alerts/lists), matching GitHub's outline.
 */

import { peekable, PANEL_QUERY } from './peek';
import { readingY } from './spine';
import { sectionsOf } from './changes';
import { onLang, t, tn, tx } from './i18n';

const HEADINGS = ':scope > .md-block > :is(h1, h2, h3, h4, h5, h6)';
const KEY = 'mdv.outline';

interface Outline {
  /** Rebuild from the rendered document (new file or live reload). */
  refresh(): void;
  /** Task 70: show each section's change count (after a review). */
  marks(): void;
  toggle(): void;
}

/** Visible text of a heading (KaTeX keeps a hidden MathML copy of each formula: skip it). */
function headingText(h: Element): string {
  if (!h.querySelector('.katex-mathml, mjx-assistive-mml')) return h.textContent?.trim() ?? '';
  const c = h.cloneNode(true) as Element;
  c.querySelectorAll('.katex-mathml, mjx-assistive-mml').forEach((m) => m.remove());
  return c.textContent?.trim() ?? '';
}

export function bindOutline(root: () => Element | null, doc: Document = document): Outline {
  const nav = doc.createElement('nav');
  nav.className = 'outline';
  nav.hidden = true; // until a document with headings builds it (welcome / error screens never do)
  tx(nav, 'Outline', 'aria-label');
  doc.body.prepend(nav);

  let headings: HTMLElement[] = [];
  let items: HTMLAnchorElement[] = [];
  let active = -1;
  let announce = 0; // timer: aria-current follows the highlight once scrolling settles
  let open = (localStorage.getItem(KEY) ?? '1') === '1';
  // Where it can't dock beside the centred column, the outline opens over the text (styles.css).
  const peek = peekable(nav, PANEL_QUERY, () => apply(), doc);

  const apply = () => {
    const enough = items.length > 1;
    nav.hidden = !((open || peek.isOpen()) && enough);
    doc.body.classList.toggle('with-outline', open && enough); // docks only where there's room (CSS)
    const shown = !nav.hidden && (peek.isOpen() || !peek.narrow());
    doc.body.classList.toggle('outline-shown', shown); // toggle lit = on screen
    doc.querySelector('.toggle-outline')?.setAttribute('aria-expanded', String(shown)); // Task 52: its state, for screen readers
    doc.body.classList.toggle('outline-docked', !nav.hidden && !peek.narrow());
  };

  const labelFold = (fold: Element) => {
    const expanded = fold.getAttribute('aria-expanded') === 'true';
    fold.setAttribute('aria-label', expanded ? t('Collapse') : t('Expand'));
    fold.setAttribute('title', expanded ? t('Hide the headings under this one') : t('Show the headings under this one'));
  };
  // Task 77: a language change re-labels the folds and the change counts (tx() covers the rest).
  onLang(() => { nav.querySelectorAll('button.fold').forEach(labelFold); marks(); });

  let stale = true; // built lazily: a closed outline costs nothing per load
  const build = () => {
    if (!open && !peek.isOpen()) {
      stale = true;
      headings = [];
      items = [];
      nav.replaceChildren();
      apply();
      return;
    }
    stale = false;
    const start = performance.now();
    const el = root();
    headings = el ? Array.from(el.querySelectorAll<HTMLElement>(HEADINGS)) : [];
    const top = doc.createElement('ul');
    const stack: { level: number; list: HTMLUListElement; li?: HTMLLIElement }[] = [{ level: 0, list: top }];
    items = headings.map((h) => {
      const level = Number(h.tagName[1]);
      while (stack.length > 1 && stack[stack.length - 1].level >= level) stack.pop();
      let parent = stack[stack.length - 1];
      if (parent.li && !parent.li.querySelector(':scope > ul')) {
        const sub = doc.createElement('ul');
        parent.li.append(sub);
        const fold = doc.createElement('button');
        fold.type = 'button';
        fold.className = 'fold';
        fold.setAttribute('aria-expanded', 'true');
        labelFold(fold); // Task 61: says what it hides
        parent.li.prepend(fold);
        parent = { ...parent, list: sub };
        stack[stack.length - 1] = parent;
      }
      const li = doc.createElement('li');
      const a = doc.createElement('a');
      a.href = `#${h.id}`;
      const text = headingText(h);
      if (text) a.textContent = text;
      else tx(a, '(untitled)');
      a.className = `h${level}`;
      li.append(a);
      parent.list.append(li);
      stack.push({ level, list: parent.list, li });
      return a;
    });
    nav.replaceChildren(top);
    active = -1;
    apply();
    marks();
    performance.measure('mdv:outline', { start }); // read by tools/e2e (no-regression check)
    track();
  };

  /** The section the reader is in: last heading at or above the top band. Binary search. */
  const track = () => {
    if (nav.hidden || !headings.length) return;
    let lo = 0;
    let hi = headings.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      // At or above the reading line (a quarter down the window): the same section the spine marks.
      if (headings[mid].getBoundingClientRect().top <= readingY(doc)) lo = mid + 1;
      else hi = mid;
    }
    const i = Math.max(lo - 1, 0);
    if (i === active) return;
    items[active]?.classList.remove('current');
    active = i;
    const a = items[i];
    a.classList.add('current');
    // aria-current only once scrolling settles: each change rebuilds part of Chromium's accessibility tree, ~50 ms
    // with a big outline (Task 28, measured) — per section while scrolling, that was most of the jank.
    clearTimeout(announce);
    announce = window.setTimeout(() => {
      nav.querySelector('[aria-current]')?.removeAttribute('aria-current');
      items[active]?.setAttribute('aria-current', 'location');
    }, 250);
    // Reveal it inside a collapsed branch? No: collapsing is the reader's choice. Just keep it in view.
    if (a.offsetParent) {
      const r = a.getBoundingClientRect();
      const n = nav.getBoundingClientRect();
      if (r.top < n.top || r.bottom > n.bottom) nav.scrollTop += r.top - n.top - n.height / 2;
    }
  };

  // Every 100 ms while scrolling, not every frame: per-frame tracking cost ~1 s of main thread per 60 frames on a
  // 1 MB doc (Task 28, measured); the highlight needn't move faster than the eye reads it. The last call always lands
  // after the last scroll event, so the final position is exact.
  let timer = 0;
  addEventListener('scroll', () => {
    if (!timer) timer = window.setTimeout(() => { timer = 0; track(); }, 100);
  }, { passive: true });

  nav.addEventListener('click', (e) => {
    const fold = (e.target as Element).closest('button.fold');
    if (!fold) return;
    const expanded = fold.getAttribute('aria-expanded') !== 'true';
    fold.setAttribute('aria-expanded', String(expanded));
    labelFold(fold);
    (fold.parentElement!.querySelector(':scope > ul') as HTMLElement).hidden = !expanded;
  });

  // Arrow keys move between visible entries; Left/Right fold; Enter follows the link (native).
  nav.addEventListener('keydown', (e) => {
    const a = (e.target as Element).closest('a');
    if (!a) return;
    const visible = items.filter((x) => !x.closest('[hidden]'));
    const i = visible.indexOf(a as HTMLAnchorElement);
    const fold = a.parentElement!.querySelector<HTMLButtonElement>(':scope > button.fold');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      visible[Math.min(Math.max(i + (e.key === 'ArrowDown' ? 1 : -1), 0), visible.length - 1)]?.focus();
    } else if ((e.key === 'ArrowLeft' && fold?.getAttribute('aria-expanded') === 'true') || (e.key === 'ArrowRight' && fold?.getAttribute('aria-expanded') === 'false')) {
      e.preventDefault();
      fold!.click();
    }
  });

  /** Task 70: a count beside every heading whose own section changed ("3 changes" for screen readers). */
  function marks(): void {
    const { counts } = sectionsOf(root());
    headings.forEach((h, i) => {
      const a = items[i];
      if (!a) return;
      const li = a.parentElement!;
      li.querySelector(':scope > .ol-changes')?.remove();
      const n = counts.get(h) ?? 0;
      if (!n) { a.removeAttribute('aria-label'); return; }
      const badge = doc.createElement('span');
      badge.className = 'ol-changes';
      badge.textContent = String(n);
      badge.setAttribute('aria-hidden', 'true');
      a.after(badge);
      a.setAttribute('aria-label', tn(n, '{heading}, {n} change', '{heading}, {n} changes', { heading: a.textContent ?? '' }));
    });
  }

  const api: Outline = {
    refresh: build,
    marks,
    toggle() {
      if (peek.narrow()) {
        // Over the text, for this look only; the docked preference is untouched.
        if (peek.toggle() && stale) build();
      } else {
        open = !open;
        localStorage.setItem(KEY, open ? '1' : '0');
        if (open && stale) build();
        else apply();
      }
      if (!nav.hidden) {
        active = -1;
        track();
        (items[active] ?? items[0])?.focus();
      }
    },
  };

  doc.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      api.toggle();
    }
  });
  return api;
}
