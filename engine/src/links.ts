import { postEvent } from './bridge';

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

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/**
 * Scroll `el` to the top, EXACTLY. Blocks use content-visibility:auto, so off-screen heights are
 * estimates: the first scrollIntoView lands short once the blocks on the way get laid out.
 * Re-anchor until the target sits at the top or stops moving (end of page).
 */
export async function jumpTo(el: Element, maxFrames = 20): Promise<void> {
  let last = Number.NaN;
  for (let i = 0; i < maxFrames; i++) {
    el.scrollIntoView({ block: 'start' });
    await frame();
    const top = el.getBoundingClientRect().top;
    if (Math.abs(top) < 1 || Math.abs(top - last) < 1) return;
    last = top;
  }
}
