import 'katex/dist/katex.min.css'; // KaTeX fonts ship as local assets (CSP: 'self')
import './styles.css';
import { connect, postEvent, type HostMessage, type LoadDocument } from './bridge';
import { bindCopy, copyText, type CopyFormat } from './copy';
import { renderDocument } from './core';
import { matchBlock, type Rendered } from './core/anchor';
import { patchBlocks } from './core/patch';
import { bindFind } from './find';
import { bindLinks } from './links';
import { bindOutline } from './outline';
import { bindShortcuts } from './shortcuts';

let current: (Rendered & { path: string; root: HTMLElement }) | undefined;
const find = bindFind(() => current?.root ?? null);
const outline = bindOutline(() => current?.root ?? null);
const copy = bindCopy();

/** Copy via the host's clipboard (the page may not write it without a permission prompt). */
function copyAs(format: CopyFormat): void {
  const text = copyText(format, current, copy.target());
  if (text) postEvent('copy-text', text);
}
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'c') {
    e.preventDefault(); // (also keeps WebView2's DevTools "inspect" chord away)
    copyAs('markdown');
  }
});

/** First block visible at the top of the viewport, and where its top sits on screen. */
function topAnchor(root: HTMLElement): { index: number; el: Element; top: number } | undefined {
  const blocks = root.children;
  for (let i = 0; i < blocks.length; i++) {
    const top = blocks[i].getBoundingClientRect();
    if (top.bottom > 0) return { index: i, el: blocks[i], top: top.top };
  }
  return undefined;
}

/**
 * After a live reload, briefly tint exactly the blocks the diff inserted (changed or new). A background
 * fade only — no size change, so no layout shift. Off under prefers-reduced-motion.
 */
function markChanged(blocks: Element[]): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const b of blocks) {
    b.classList.add('md-changed');
    b.addEventListener('animationend', () => b.classList.remove('md-changed'), { once: true });
  }
}

function show(doc: LoadDocument): void {
  const host = document.getElementById('doc');
  if (!host) return;
  // After the frame that paints this document (rAF, then a task): measure load → painted (tools/e2e,
  // Task 20), then build the outline — built in the same frame it added ~0.3 s to a 1 MB first paint
  // (measured: median ~0.97 s vs ~0.67 s; after the paint: ~0.69 s vs ~0.67 s).
  const start = performance.now();
  requestAnimationFrame(() => setTimeout(() => {
    performance.measure('mdv:show', { start });
    outline.refresh();
  }));
  const view = renderDocument(doc.markdown, 'fast', doc.base);

  if (!current || doc.path === '' || doc.path !== current.path) {
    host.replaceChildren(view.root); // a different document: fresh page, from the top
    window.scrollTo(0, 0);
    current = { markdown: doc.markdown, blocks: view.blocks, path: doc.path, root: view.root };
    find.refresh();
    return;
  }

  // Live reload of the same file: patch only the changed blocks, then keep the reader's place.
  const anchor = topAnchor(current.root);
  const prev: Rendered = { markdown: current.markdown, blocks: current.blocks };
  const { changed } = patchBlocks(current.root, prev, view, doc.markdown);
  markChanged(changed);
  const next: Rendered = { markdown: doc.markdown, blocks: view.blocks };

  if (anchor && anchor.el.isConnected) {
    window.scrollBy(0, anchor.el.getBoundingClientRect().top - anchor.top); // same node: exact
  } else if (anchor) {
    const j = matchBlock(prev, anchor.index, next); // the anchor block itself was edited
    if (j >= 0) {
      current.root.children[j].scrollIntoView({ block: 'start' });
      window.scrollBy(0, -anchor.top);
    }
  }
  current = { ...next, path: doc.path, root: current.root };
  find.refresh();
}

bindShortcuts();
bindLinks();
const hosted = connect((m: HostMessage) => (m.type === 'load' ? show(m) : copyAs(m.format)));
if (!hosted) {
  // Plain-browser dev loop (`npm run dev`): no MAUI host, so render a sample.
  show({
    type: 'load',
    path: 'dev-sample.md',
    markdown: '# Dev sample\n\nNo host — running in a browser.\n\n- [x] engine\n- [ ] shell',
  });
}
