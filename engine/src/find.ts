import { revealBlock } from './fold';
import { N_, tx } from './i18n';
/**
 * Find in document (Ctrl+F). Matches are painted with the CSS Custom Highlight API: no DOM
 * mutation, so blocks keep their identity (live-reload patching, V2 editing) and content-visibility
 * keeps skipping off-screen work. Search runs per block over its concatenated text, so a match may
 * span formatting ("foo **bar**" finds "o b"). Case-insensitive via a `iu` RegExp on the original
 * text — offsets never shift (toLowerCase can change string length, e.g. "İ").
 */

const SKIP = '.katex-mathml, mjx-assistive-mml, .code-head, .review-bar, .review-deleted, .review-moved-from, .review-added-mark, .rv-del, .rv-fold, script, style'; // KaTeX's hidden MathML copy; code blocks' UI labels (TS, Copy)

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Every match of `query` under `root`, in document order. */
export function findMatches(root: Element, query: string): Range[] {
  if (!query) return [];
  const re = new RegExp(escape(query), 'giu');
  const ranges: Range[] = [];
  const blocks = root.querySelectorAll('.md-block');
  for (const block of blocks.length ? blocks : [root]) {
    const nodes: Text[] = [];
    const starts: number[] = [];
    let text = '';
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement?.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
      nodes.push(n);
      starts.push(text.length);
      text += n.data;
    }
    for (const m of text.matchAll(re)) {
      const r = document.createRange();
      const [sn, so] = locate(nodes, starts, m.index);
      const [en, eo] = locate(nodes, starts, m.index + m[0].length, true);
      r.setStart(sn, so);
      r.setEnd(en, eo);
      ranges.push(r);
    }
  }
  return ranges;
}

/** Text offset → (node, offset). `end`: prefer the end of the previous node over the start of the next. */
function locate(nodes: Text[], starts: number[], offset: number, end = false): [Text, number] {
  let lo = 0;
  let hi = nodes.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] < offset || (!end && starts[mid] === offset)) lo = mid;
    else hi = mid - 1;
  }
  return [nodes[lo], offset - starts[lo]];
}

/** First match whose bottom is below the viewport top. Binary search: one layout query per step, not per match. */
function firstBelowTop(ranges: Range[]): number {
  let lo = 0;
  let hi = ranges.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ranges[mid].startContainer.parentElement!.getBoundingClientRect().bottom > 0) hi = mid; // element box: cheap, close enough
    else lo = mid + 1;
  }
  return lo < ranges.length ? lo : 0;
}

interface FindBar {
  open(): void;
  /** Re-run the current search (after a live reload replaced blocks). */
  refresh(): void;
}

/** The Ctrl+F bar. `root()` is the rendered document. */
export function bindFind(root: () => Element | null, doc: Document = document): FindBar {
  const bar = doc.createElement('div');
  bar.className = 'find-bar';
  bar.hidden = true;
  bar.setAttribute('role', 'search');
  const input = doc.createElement('input');
  input.type = 'search';
  tx(input, 'Find', 'placeholder');
  tx(input, 'Find in document', 'aria-label');
  const count = doc.createElement('output');
  count.setAttribute('aria-live', 'polite');
  const button = (label: string, text: string, onClick: () => void) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.textContent = text;
    tx(b, label, 'title'); // labels below are N_-marked keys
    tx(b, label, 'aria-label');
    b.addEventListener('click', onClick);
    return b;
  };
  // Stroke icons (same set as the panel toggles), not text glyphs.
  const svg = (d: string) => `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const prev = button(N_('Previous (Shift+Enter)'), '', () => step(-1));
  const next = button(N_('Next (Enter)'), '', () => step(1));
  const shut = button(N_('Close (Esc)'), '', () => close());
  prev.innerHTML = svg('M4 10l4-4 4 4');
  next.innerHTML = svg('M4 6l4 4 4-4');
  shut.innerHTML = svg('M4.5 4.5l7 7M11.5 4.5l-7 7');
  bar.append(input, count, prev, next, shut);
  doc.body.append(bar);

  const highlights = (globalThis.CSS as { highlights?: Map<string, unknown> } | undefined)?.highlights;
  const Highlight = (globalThis as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  let matches: Range[] = [];
  let current = -1;

  // Task 27: where the matches are in the whole document — ticks along the right edge (one canvas, so 27k
  // matches cost one draw), the current one in the accent colour.
  const ticks = doc.createElement('canvas');
  ticks.className = 'find-ticks';
  ticks.hidden = true;
  ticks.setAttribute('aria-hidden', 'true');
  doc.body.append(ticks);
  let tickYs: number[] = [];
  const drawTicks = () => {
    const ctx = ticks.getContext?.('2d');
    if (!ctx || bar.hidden) return;
    const h = ticks.clientHeight;
    ticks.width = ticks.clientWidth * devicePixelRatio;
    ticks.height = h * devicePixelRatio;
    ctx.scale(devicePixelRatio, devicePixelRatio);
    const css = getComputedStyle(ticks);
    ctx.fillStyle = css.getPropertyValue('--tick').trim() || 'gray';
    const w = ticks.clientWidth;
    for (const y of tickYs) ctx.fillRect(w / 2 - 5, Math.round(y * h), 10, 3);
    if (current >= 0 && tickYs[current] !== undefined) {
      // The current hit: a larger mark with a ring in the page colour, readable on the filled and the empty rail.
      const y = Math.round(tickYs[current] * h);
      ctx.fillStyle = css.getPropertyValue('--tick-ring').trim() || 'white';
      ctx.fillRect(w / 2 - 8, y - 4, 16, 10);
      ctx.fillStyle = css.getPropertyValue('--tick-current').trim() || 'black';
      ctx.fillRect(w / 2 - 6, y - 2, 12, 6);
    }
  };
  const measureTicks = () => {
    // Position = the match's block in the document (cheap: one offsetTop per block, not per match).
    const height = doc.documentElement.scrollHeight || 1;
    const seen = new Map<Element, number>();
    tickYs = matches.map((m) => {
      const block = (m.startContainer.parentElement ?? null)?.closest('.md-block') ?? doc.body;
      let y = seen.get(block);
      if (y === undefined) seen.set(block, (y = (block as HTMLElement).offsetTop / height));
      return y;
    });
    ticks.hidden = !matches.length;
    drawTicks();
  };
  addEventListener('resize', () => requestAnimationFrame(measureTicks));

  const paint = () => {
    count.textContent = matches.length ? `${current + 1}/${matches.length}` : input.value ? '0/0' : '';
    drawTicks();
    if (!highlights || !Highlight) return;
    highlights.set('find', new Highlight(...matches));
    highlights.set('find-current', current >= 0 ? new Highlight(matches[current]) : new Highlight());
  };

  const reveal = async (r: Range) => {
    // content-visibility: a skipped block has no reliable geometry until it's on screen.
    const block = (r.startContainer.parentElement ?? null)?.closest('.md-block');
    revealBlock(block); // Task 68: a match inside a folded run opens it
    block?.scrollIntoView({ block: 'center' });
    await new Promise<void>((res) => requestAnimationFrame(() => res()));
    const rect = r.getBoundingClientRect();
    if (rect.top < 80 || rect.bottom > innerHeight - 40) scrollBy(0, rect.top - innerHeight / 2);
  };

  const search = (keepPosition = false) => {
    const el = root();
    const before = keepPosition ? current : -1;
    matches = el ? findMatches(el, input.value) : [];
    current = matches.length ? Math.min(Math.max(before, 0), matches.length - 1) : -1;
    if (!keepPosition && matches.length) {
      // Start at the first match at or below the top of the viewport, like a browser.
      current = firstBelowTop(matches);
      void reveal(matches[current]);
    }
    paint();
    requestAnimationFrame(measureTicks);
  };

  const step = (dir: 1 | -1) => {
    if (!matches.length) return;
    current = (current + dir + matches.length) % matches.length;
    paint();
    void reveal(matches[current]);
  };

  // The bar docks under the tabs and pushes the page down (styles.css: body.find-open); scrolling by the same
  // amount keeps the text where the reader was looking.
  const dock = (on: boolean) => {
    if (doc.body.classList.contains('find-open') === on) return;
    doc.body.classList.toggle('find-open', on);
    scrollBy(0, on ? 44 : -44);
  };

  const close = () => {
    bar.hidden = true;
    ticks.hidden = true;
    dock(false);
    matches = [];
    current = -1;
    highlights?.delete('find');
    highlights?.delete('find-current');
  };

  input.addEventListener('input', () => search());
  bar.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Enter' || e.key === 'F3') {
      e.preventDefault();
      step(e.shiftKey ? -1 : 1);
    }
  });
  doc.addEventListener('keydown', (e) => {
    if (e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'f') { // (Ctrl+Shift+F: related files)
      e.preventDefault();
      api.open();
    } else if (e.key === 'F3' && !bar.hidden && !bar.contains(e.target as Node)) {
      e.preventDefault();
      step(e.shiftKey ? -1 : 1);
    }
  });

  const api: FindBar = {
    open() {
      const el = root();
      if (!el || el.classList.contains('screen')) return; // Task 54: welcome / error screens have nothing to find
      const wasHidden = bar.hidden;
      bar.hidden = false;
      dock(true);
      input.focus();
      input.select();
      if (wasHidden && input.value) search();
    },
    refresh() {
      if (!bar.hidden && input.value) search(true);
    },
  };
  return api;
}
