import { postEvent } from './bridge';
import { t } from './i18n';

/**
 * Images the host refused (Task 30): in the image's place, a placeholder with the path — and, for a local file outside
 * the root, [Load this image] (this session) / [Trust this folder] (persisted, confirmed by the host). Network paths get
 * no buttons: never loaded. The host only honours a request for a path it reported itself.
 */
export interface ImageBlocked {
  type: 'image-blocked';
  src: string;
  path: string;
  canAllow: boolean;
}
export interface ImageRetry {
  type: 'image-retry';
}

export function parseImageMessage(m: Record<string, unknown>): ImageBlocked | ImageRetry | null {
  if (m.type === 'image-retry') return { type: 'image-retry' };
  return m.type === 'image-blocked' && typeof m.src === 'string' && typeof m.path === 'string'
    ? { type: 'image-blocked', src: m.src, path: m.path, canAllow: m.canAllow === true }
    : null;
}

/** Same request = same document base and href (the query's encoding may differ between the page and the host). */
const key = (src: string) => {
  try {
    const u = new URL(src);
    return `${u.host}|${u.searchParams.get('b')}|${u.searchParams.get('h')}`;
  } catch {
    return src;
  }
};

export function showBlocked(m: ImageBlocked, doc: Document = document): void {
  const want = key(m.src);
  for (const img of doc.querySelectorAll<HTMLImageElement>('#doc img')) {
    if (key(img.src) !== want) continue;
    if (img.previousElementSibling?.classList.contains('img-missing')) img.previousElementSibling.remove(); // refused, not missing
    else if (img.hidden) continue;
    const box = doc.createElement('span');
    box.className = 'img-blocked';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', m.canAllow ? t('Image outside this folder, not loaded') : t('Network image, never loaded'));
    const path = doc.createElement('code');
    path.textContent = m.path; // text, never markup
    const why = doc.createElement('span');
    why.className = 'img-blocked-why';
    why.textContent = m.canAllow ? t('Outside this document’s folder') : t('Network path — never loaded');
    box.append(why, path);
    if (m.canAllow) {
      const button = (label: string, kind: 'image-load' | 'image-trust') => {
        const b = doc.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.addEventListener('click', () => postEvent(kind, m.path));
        return b;
      };
      box.append(button(t('Load this image'), 'image-load'), button(t('Trust this folder'), 'image-trust'));
    }
    img.hidden = true;
    img.before(box);
  }
}

const OURS = /^mdv-[\w-]*\.example$/i; // the host's image origins (WebViewGuard): anything else is the web

/**
 * Task 56: an image that didn't load says what's missing instead of the browser's broken-image icon — a local file
 * by its path as written, a web image as not fetched (the app never goes online). The alt text stays for screen
 * readers. A refusal from the host (showBlocked) replaces this placeholder whichever arrives first. Shown in print and
 * exports too: it is the document's content. Errors don't bubble, hence a capturing listener.
 */
export function bindMissingImages(doc: Document = document): void {
  doc.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || img.hidden || !img.closest('#doc')) return;
    let url: URL | null = null;
    try { url = new URL(img.src); } catch { /* no src */ }
    const ours = !!url && OURS.test(url.hostname);
    const name = !url ? img.getAttribute('src') ?? '' : url.searchParams.get('h') ?? (ours ? decodeURIComponent(url.pathname.slice(1)) : url.href);
    const box = doc.createElement('span');
    box.className = 'img-missing';
    box.setAttribute('role', 'img');
    const why = doc.createElement('span');
    why.className = 'img-blocked-why';
    why.textContent = ours ? t('Image not found') : t('Web image — not loaded (MdViewerr works offline)');
    const path = doc.createElement('code');
    path.textContent = name; // text, never markup
    box.setAttribute('aria-label', img.alt ? t('{alt}: {why} — {name}', { alt: img.alt, why: why.textContent ?? '', name }) : t('{why} — {name}', { why: why.textContent ?? '', name }));
    box.append(why, path);
    img.hidden = true;
    img.before(box);
  }, true);
}

/** Trust changed: ask again for every refused image (each may come back refused, and get its placeholder back). */
export function retryBlocked(doc: Document = document): void {
  for (const box of doc.querySelectorAll('#doc .img-blocked')) {
    const img = box.nextElementSibling;
    box.remove();
    if (!(img instanceof HTMLImageElement)) continue;
    img.hidden = false;
    const url = new URL(img.src);
    url.searchParams.set('r', String(Date.now())); // a new request (the host ignores it)
    img.src = url.href;
  }
}
