/**
 * Task 80: the Sumi mark — 眉批 / Margin note: four ink strokes (lines of text), the margin rule, and a vermilion note (a cherry blossom)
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
  '<path class="brand-note-dot" d="M176.0 114.5C172.7 112.1 169.1 107.3 170.3 103.1C171.1 101.0 173.9 100.5 174.7 101.6L176.0 103.4L177.3 101.6C178.1 100.5 180.9 101.0 181.7 103.1C182.9 107.3 179.3 112.1 176.0 114.5ZM177.4 115.5C178.7 111.7 182.1 106.7 186.5 106.6C188.7 106.7 190.0 109.2 189.3 110.3L188.0 112.1L190.1 112.8C191.3 113.2 191.8 116.1 190.0 117.4C186.4 119.9 180.7 117.9 177.4 115.5ZM176.9 117.2C181.0 117.2 186.7 119.0 188.2 123.1C188.8 125.2 186.8 127.3 185.6 126.9L183.4 126.2L183.4 128.4C183.4 129.7 180.8 131.0 179.0 129.8C175.5 127.1 175.6 121.1 176.9 117.2ZM175.1 117.2C176.4 121.1 176.5 127.1 173.0 129.8C171.2 131.0 168.6 129.7 168.6 128.4L168.6 126.2L166.4 126.9C165.2 127.3 163.2 125.2 163.8 123.1C165.3 119.0 171.0 117.2 175.1 117.2ZM174.6 115.5C171.3 117.9 165.6 119.9 162.0 117.4C160.2 116.1 160.7 113.2 161.9 112.8L164.0 112.1L162.7 110.3C162.0 109.2 163.3 106.7 165.5 106.6C169.9 106.7 173.3 111.7 174.6 115.5Z"/></svg>';
