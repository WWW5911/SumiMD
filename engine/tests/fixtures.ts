/** ~targetBytes of mixed, realistic Markdown (perf + profiling). */
export function bigDoc(targetBytes = 1_000_000): string {
  const chunk = [
    '## Section',
    '',
    'A paragraph with **bold**, *em*, `code`, a [link](https://x.test) and some more words to pad it out to a normal length.',
    '',
    '- item one',
    '- [x] item two',
    '  - nested',
    '',
    '| a | b | c |',
    '|---|---|---|',
    '| 1 | 2 | 3 |',
    '',
    '```ts',
    'function f(x: number) {',
    '  return x * 2;',
    '}',
    '```',
    '',
    '> a quote',
    '',
  ].join('\n');
  return chunk.repeat(Math.ceil(targetBytes / chunk.length));
}
