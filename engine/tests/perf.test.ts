import { describe, expect, it } from 'vitest';
import { toBlocks } from '../src/core/blocks';
import { createParser } from '../src/core/parse';
import { bigDoc } from './fixtures';

// Spec criterion 7, split by where it can be judged honestly:
//  * HERE (npm test): OUR pipeline — parse, block model, HTML assembly — scales linearly.
//    This is where an algorithmic regression in our code would show up.
//  * engine/perf.html in real Chromium: the absolute number (1 MB < 500 ms) and DOM scaling.
//    jsdom can't judge those: its own innerHTML is super-linear (measured 12x time for 4x
//    input) while Chromium's is linear (1 MB in ~94 ms).

const md = createParser();
const pipeline = (src: string) =>
  toBlocks(src, md)
    .map((b) => md.renderer.render(b.tokens, md.options, {}))
    .join('');

function timeIt(bytes: number): number {
  const src = bigDoc(bytes);
  const samples: number[] = [];
  for (let i = 0; i < 5; i++) {
    const t = performance.now();
    pipeline(src);
    samples.push(performance.now() - t);
  }
  return samples.sort((a, b) => a - b)[2];
}

describe('performance (spec success criterion 7)', () => {
  it('parse + block model + HTML assembly scale linearly', () => {
    timeIt(50_000); // warm up JIT
    const small = timeIt(100_000);
    const large = timeIt(400_000); // 4x the input
    console.log(`[perf] 100 KB ${small.toFixed(0)} ms, 400 KB ${large.toFixed(0)} ms, ratio ${(large / small).toFixed(1)} (linear ≈ 4, quadratic ≈ 16)`);
    expect(large / small).toBeLessThan(8);
  }, 120_000);
});
