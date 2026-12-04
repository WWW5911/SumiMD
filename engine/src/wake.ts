/**
 * After the first paint, let `content-visibility: auto` go — in idle batches (Task 28, measured).
 *
 * content-visibility makes the first paint of a large document cheap (it skips off-screen blocks). But every
 * element that keeps it costs the browser visibility bookkeeping on EVERY scrolled frame: with ~7k blocks + ~2k
 * outline entries on a 1 MB document, 60 frames of scrolling took ~2 s of main-thread time (25-40 fps); with
 * the blocks "awake", 226 ms (60 fps). So once the document has painted, blocks are switched to normal rendering
 * in small idle batches (`.awake` keeps the same containment, so spacing between blocks doesn't move).
 */
export function wake(root: Element, selector: string, batch = 250): void {
  const els = Array.from(root.querySelectorAll(selector)).filter((e) => !e.classList.contains('awake'));
  if (!els.length) return;
  const idle = typeof requestIdleCallback === 'function'
    ? (f: () => void) => requestIdleCallback(f, { timeout: 1000 })
    : (f: () => void) => setTimeout(f, 16);
  let i = 0;
  const step = () => {
    if (!root.isConnected) return; // a detached tab wakes when it's shown again
    const end = Math.min(els.length, i + batch);
    for (; i < end; i++) els[i].classList.add('awake');
    if (i < els.length) idle(step);
  };
  idle(step);
}
