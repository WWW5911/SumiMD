/**
 * Task 80: the Sumi mark — 眉批 / Margin note: four ink strokes (lines of text), the margin rule, and a vermilion note (a cherry-blossom petal)
 * whose line points at the third line. The clean small-size version of the user's design (no ink texture), in
 * currentColor with the note in --brand-accent. Static markup, ours. (A brush-stroke version is kept in
 * tools/design/sumi-brush/.)
 */
export const MARK_SVG =
  '<svg class="brand-mark" viewBox="0 0 200 200" aria-hidden="true" focusable="false">' +
  '<g fill="none" stroke="currentColor" stroke-linecap="round">' +
  '<path d="M30 56 H124" stroke-width="15"/><path d="M30 86 H138" stroke-width="15"/>' +
  '<path d="M30 116 H104" stroke-width="15"/><path d="M30 146 H130" stroke-width="15"/>' +
  '<path d="M156 44 V158" stroke-width="3"/></g>' +
  '<path class="brand-note" d="M114 116 H160" fill="none" stroke-width="4" stroke-linecap="round"/>' +
  '<path class="brand-note-dot" d="M166.0 124.0C165.5 117.4 169.6 109.2 176.3 103.7C181.1 99.8 186.4 99.0 188.5 101.2L187.7 104.5L191.0 104.0C193.0 106.4 191.6 111.5 187.2 115.9C181.1 122.0 172.5 125.2 166.0 124.0Z"/></svg>';
