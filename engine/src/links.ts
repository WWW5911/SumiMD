import { revealBlock } from './fold';
import { postEvent } from './bridge';
import { t } from './i18n';

const EXTERNAL = /^(https?:|mailto:)/i;
const SCHEME = /^[a-z][a-z0-9+.-]*:|^\/\//i;

/**
 * Links must never navigate the web view — that would unload the app. So every click on a
 * link is cancelled here, then:
 *  * "#id"            → jump within the page (heading ids carry GitHub's "user-content-" prefix);
 *  * http(s) / mailto → ask the host to open it (the host re-validates: core trust boundary);
 *  * relative         → ask the host ("doc-link"); it opens Markdown files under the document
 *                       root and ignores everything else (policy lives in C#, LinkPolicy);
 *  * other schemes    → nothing.
 * The scheme is tested on the RAW attribute: a relative "x.md" would otherwise resolve
 * against the app origin (https://0.0.0.1/x.md) and look external.
 */
export function bindLinks(doc: Document = document): void {
  doc.addEventListener('click', (e) => {
    const link = (e.target as Element | null)?.closest?.('a[href]');
    if (!link) return;
    e.preventDefault();
    const href = (link.getAttribute('href') ?? '').trim();
    const wiki = link.getAttribute('data-wiki'); // Task 51: [[name]] — the host resolves the name (Obsidian's rules)
    if (wiki) {
      postEvent('wiki-link', wiki);
    } else if (href.startsWith('#')) {
      const id = decodeURIComponent(href.slice(1));
      const target = doc.getElementById(id) ?? doc.getElementById(`user-content-${id}`);
      if (target) void jumpTo(target);
    } else if (EXTERNAL.test(href)) {
      postEvent('link-clicked', href);
    } else if (href && !SCHEME.test(href)) {
      postEvent('doc-link', href);
    }
  });
}

const titled = new WeakSet<Element>(); // links whose title is our "Not found" note

/**
 * Task 57: links whose target the host found missing (its related-files scan; `missing` = full paths) get a dotted
 * underline and a "not found" tooltip — before the click, not after. Relative links only: "/x.md" (root-relative)
 * isn't resolved here, and [[wikilinks]] have their own resolution.
 */
export function markMissingLinks(root: Element, docPath: string, missing: readonly string[]): void {
  const norm = (p: string) => p.replace(/\\/g, '/').toLowerCase();
  const gone = new Set(missing.map(norm));
  if (!gone.size) { // the usual case, and every first paint (a 5 MB file: no walk over its links — bigfile-20)
    for (const a of root.querySelectorAll<HTMLAnchorElement>('a.link-missing')) { a.classList.remove('link-missing'); a.removeAttribute('title'); }
    return;
  }
  const dir = 'file:///' + norm(docPath).replace(/[^/]*$/, '');
  for (const a of root.querySelectorAll<HTMLAnchorElement>('a[href]:not([data-wiki])')) {
    const href = (a.getAttribute('href') ?? '').trim();
    let off = false;
    if (href && !href.startsWith('#') && !href.startsWith('/') && !SCHEME.test(href)) {
      try { off = gone.has(norm(decodeURIComponent(new URL(href, dir).pathname).replace(/^\//, ''))); } catch { /* not a path */ }
    }
    a.classList.toggle('link-missing', off);
    if (off) { a.title = t('Not found — this file isn’t there'); titled.add(a); }
    else if (titled.delete(a)) a.removeAttribute('title'); // ours, in whichever language it was set
  }
}

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

let jumps = 0; // a newer jump (or the reader scrolling) ends an older one

/**
 * Scroll `el` to the top, EXACTLY. Blocks use content-visibility:auto, so off-screen heights are
 * estimates: the first scrollIntoView lands short once the blocks on the way get laid out.
 * Re-anchor until the target sits at the top or stops moving (end of page).
 *
 * Task 79 (the user, 2026-12-07): the jump is seen, not a cut — a far target is reached by landing one screen short
 * (instantly; heights there are estimates anyway), then gliding the last screen (smooth scroll, where heights are
 * known), then the exact re-anchor. A near one just glides. Not under reduced motion; the reader's wheel / keys stop it.
 */
export async function jumpTo(el: Element, maxFrames = 20): Promise<void> {
  revealBlock(el); // Task 68: the outline / a link may point into a folded run
  const id = ++jumps;
  const win = el.ownerDocument.defaultView;
  if (win && !win.matchMedia?.('(prefers-reduced-motion: reduce)').matches && typeof win.scrollBy === 'function') {
    const doc = el.ownerDocument;
    let taken = false; // the reader took over (wheel, keys, touch): don't fight them
    const stop = () => { taken = true; };
    const opts = { passive: true, once: true } as const;
    doc.addEventListener('wheel', stop, opts);
    doc.addEventListener('keydown', stop, opts);
    doc.addEventListener('touchstart', stop, opts);
    try {
      const vh = win.innerHeight;
      const top = el.getBoundingClientRect().top;
      if (Math.abs(top) > vh * 1.2) { // far: one screen short, on the side we come from
        el.scrollIntoView({ block: 'start' });
        await frame();
        win.scrollBy(0, top > 0 ? -vh * 0.8 : vh * 0.8);
        await frame();
      }
      if (id !== jumps || taken) return;
      el.scrollIntoView({ block: 'start', behavior: 'smooth' });
      await new Promise<void>((done) => {
        const end = () => { win.removeEventListener('scrollend', end); done(); };
        win.addEventListener('scrollend', end);
        win.setTimeout(end, 700); // no scrollend (already there, or not supported)
      });
      if (id !== jumps || taken) return;
    } finally {
      doc.removeEventListener('wheel', stop);
      doc.removeEventListener('keydown', stop);
      doc.removeEventListener('touchstart', stop);
    }
  }
  let last = Number.NaN;
  for (let i = 0; i < maxFrames; i++) {
    if (id !== jumps) return;
    el.scrollIntoView({ block: 'start' });
    await frame();
    const top = el.getBoundingClientRect().top;
    if (Math.abs(top) < 1 || Math.abs(top - last) < 1) return;
    last = top;
  }
}
