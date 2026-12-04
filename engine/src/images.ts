import { postEvent } from './bridge';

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
    if (img.hidden || key(img.src) !== want) continue;
    const box = doc.createElement('span');
    box.className = 'img-blocked';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', m.canAllow ? 'Image outside this folder, not loaded' : 'Network image, never loaded');
    const path = doc.createElement('code');
    path.textContent = m.path; // text, never markup
    const why = doc.createElement('span');
    why.className = 'img-blocked-why';
    why.textContent = m.canAllow ? 'Outside this document’s folder' : 'Network path — never loaded';
    box.append(why, path);
    if (m.canAllow) {
      const button = (label: string, kind: 'image-load' | 'image-trust') => {
        const b = doc.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.addEventListener('click', () => postEvent(kind, m.path));
        return b;
      };
      box.append(button('Load this image', 'image-load'), button('Trust this folder', 'image-trust'));
    }
    img.hidden = true;
    img.before(box);
  }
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
