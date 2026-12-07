/**
 * Task 80: the Sumi mark — 眉批 / Margin note: four ink strokes (lines of text), the margin rule, and a vermilion note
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
  '<circle class="brand-note-dot" cx="174" cy="116" r="11"/></svg>';
