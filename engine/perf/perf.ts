// Real-browser perf for spec criterion 7. jsdom is far slower than Chromium at DOM
// work, so the vitest perf test only guards scaling; this page gives the real number.
import '../src/tokens.css';
import '../src/styles.css'; // same stylesheet as the app (content-visibility matters for layout)
import { renderDocument } from '../src/core';
import { toBlocks } from '../src/core/blocks';
import { bigDoc } from '../tests/fixtures';

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

function time(f: () => void, runs = 5): number {
  f(); // warm up
  const samples: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t = performance.now();
    f();
    samples.push(performance.now() - t);
  }
  return Math.round(median(samples));
}

const md = bigDoc(Number(new URLSearchParams(location.search).get('bytes') ?? 1_000_000));
const host = document.getElementById('doc')!;

const result = {
  bytes: md.length,
  blocks: toBlocks(md).length,
  parseMs: time(() => toBlocks(md)),
  renderDetachedMs: time(() => renderDocument(md)),
  renderAttachLayoutMs: time(() => {
    host.replaceChildren(renderDocument(md).root);
    void host.offsetHeight; // force layout: what the user actually waits for
  }, 3),
};
document.getElementById('result')!.textContent = JSON.stringify(result);
