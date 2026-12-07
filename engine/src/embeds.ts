import { postEvent } from './bridge';
import { renderDocument } from './core';
import type { RenderMode } from './core/render/registry';
import { t } from './i18n';

// Task 51: ![[note]] embeds. The engine never reads files: it asks the host ("transclude": the tab, the note it's
// written in, the name) and renders the text it gets back. The host resolves the name inside the tab's root only,
// so an embed can't reach outside it. Depth ≤ 3; a note already on the way down is a cycle and isn't rendered again.

export interface Transclusion { type: 'transclusion'; id: number; path?: string; markdown?: string; base?: string; error?: string }

export function parseTransclusion(m: Record<string, unknown>): Transclusion | null {
  if (!Number.isInteger(m.id)) return null;
  const s = (v: unknown) => (typeof v === 'string' ? v : undefined);
  return { type: 'transclusion', id: m.id as number, path: s(m.path), markdown: s(m.markdown), base: s(m.base), error: s(m.error) };
}

export const MAX_DEPTH = 3;
const pending = new Map<number, HTMLElement>();
let nextId = 1;

/** The filled embeds around `el`, innermost first. */
const owners = (el: Element): HTMLElement[] => {
  const list: HTMLElement[] = [];
  for (let o = el.parentElement?.closest<HTMLElement>('.wiki-embed[data-path]'); o; o = o.parentElement?.closest<HTMLElement>('.wiki-embed[data-path]')) list.push(o);
  return list;
};

function mark(el: HTMLElement, why: string): void {
  el.classList.add('wiki-embed-missing');
  el.title = why;
  el.append(` (${why})`);
}

/** Ask the host for every embed in `root` not asked yet. `tab` = the tab's file (the host takes the root from it). */
export function requestEmbeds(root: Element, tab: string): void {
  for (const el of root.querySelectorAll<HTMLElement>('.wiki-embed:not([data-asked])')) {
    el.dataset.asked = '';
    const up = owners(el);
    if (!el.dataset.name) { mark(el, t('embeds of this note are not supported')); continue; }
    if (up.length >= MAX_DEPTH) { mark(el, t('embedded more than {n} deep', { n: MAX_DEPTH })); continue; }
    const id = nextId++;
    pending.set(id, el);
    el.dataset.tab = tab;
    postEvent('transclude', JSON.stringify({ id, tab, from: up[0]?.dataset.path ?? tab, name: el.dataset.name }));
  }
}

/** The blocks of a heading's section: the heading and what follows it, up to the next heading of its level or higher. */
function section(blocks: Element[], heading: string): Element[] {
  const level = (b: Element) => { const h = b.firstElementChild; return h && /^H[1-6]$/.test(h.tagName) ? Number(h.tagName[1]) : 0; };
  const want = heading.trim().toLowerCase();
  const start = blocks.findIndex((b) => level(b) && b.firstElementChild!.textContent!.trim().toLowerCase() === want);
  if (start < 0) return [];
  let end = start + 1;
  while (end < blocks.length && !(level(blocks[end]) && level(blocks[end]) <= level(blocks[start]))) end++;
  return blocks.slice(start, end);
}

/**
 * The host's answer: render the note (or its section / block) inside the placeholder. Returns the filled embed — the
 * caller asks for the embeds inside it — or null (gone, missing, a cycle).
 */
export function fillEmbed(m: Transclusion, mode: RenderMode): HTMLElement | null {
  const el = pending.get(m.id);
  pending.delete(m.id);
  if (!el) return null; // (a background tab's root is detached: still filled, for when it's shown)
  if (m.error || m.markdown === undefined || !m.path) { mark(el, m.error ?? t('not found')); return null; }
  const path = m.path.toLowerCase();
  if ([el.dataset.tab ?? '', ...owners(el).map((o) => o.dataset.path ?? '')].some((p) => p.toLowerCase() === path)) {
    mark(el, t('cycle: already embedded above'));
    return null;
  }
  const view = renderDocument(m.markdown, mode, m.base);
  let blocks = [...view.root.children];
  const sub = el.dataset.sub ?? '';
  if (sub && el.hasAttribute('data-block')) blocks = blocks.filter((b) => [b, ...b.querySelectorAll('[id]')].some((e) => e.id === `^${sub}`));
  else if (sub) blocks = section(blocks, sub);
  if (!blocks.length) { mark(el, el.hasAttribute('data-block') ? t('no block "{sub}"', { sub }) : t('no heading "{sub}"', { sub })); return null; }
  for (const b of blocks) {
    b.className = 'wiki-embed-block'; // not an .md-block of THIS document (source ranges, review, comments, outline)
    b.removeAttribute('data-key');
    for (const e of b.querySelectorAll('[id]')) e.removeAttribute('id'); // the embedded note's anchors aren't this page's
  }
  const body = document.createElement('span');
  body.className = 'wiki-embed-body';
  body.append(...blocks);
  el.replaceChildren(body);
  el.dataset.path = m.path;
  el.title = m.path;
  return el;
}
