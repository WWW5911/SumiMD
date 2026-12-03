import { postEvent } from './bridge';

const EXTERNAL = /^(https?:|mailto:)/i;

/**
 * Links must never navigate the web view — that would unload the app. So every click on a
 * link is cancelled here, then:
 *  * "#id"            → scroll within the page;
 *  * http(s) / mailto → ask the host to open it (the host re-validates: core trust boundary);
 *  * anything else    → nothing in V1 (relative files: see Deferred in spec).
 * The scheme is tested on the RAW attribute: a relative "x.md" would otherwise resolve
 * against the app origin (https://0.0.0.1/x.md) and look external.
 */
export function bindLinks(doc: Document = document): void {
  doc.addEventListener('click', (e) => {
    const link = (e.target as Element | null)?.closest?.('a[href]');
    if (!link) return;
    e.preventDefault();
    const href = (link.getAttribute('href') ?? '').trim();
    if (href.startsWith('#')) {
      doc.getElementById(decodeURIComponent(href.slice(1)))?.scrollIntoView();
    } else if (EXTERNAL.test(href)) {
      postEvent('link-clicked', href);
    }
  });
}
