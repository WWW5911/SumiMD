import DOMPurify from 'dompurify';
import type { Block } from './blocks';

// HTML policy (spec: Boundaries) — the single place that decides what HTML is trusted.
//
//  * A block with NO raw HTML (no html_block / html_inline tokens) is markdown-it's own
//    output. markdown-it escapes all text and attribute values and rejects
//    javascript:/vbscript:/file:/non-image data: URLs — its documented security model for
//    output without raw HTML. Such blocks skip DOMPurify (it was ~2/3 of render time).
//  * A block WITH raw HTML goes through DOMPurify, one block at a time, so unbalanced
//    markup can't escape its block or spoof another block's id.
//  * Math tokens are not raw HTML: KaTeX output takes the trusted path too (trust:false, see
//    core/parse.ts). Its only DOMPurify-visible difference is the text-only TeX <annotation>
//    — reasoned and pinned in tests/trust.test.ts.
//  * Second layer: the web view's CSP (engine/index.html) forbids inline script, so even a
//    bypass here can't execute.
//
// Renderer overrides (core/render/*) build DOM directly and never parse user input as HTML.

export function hasRawHtml(block: Block): boolean {
  return block.tokens.some(
    (t) => t.type === 'html_block' || t.children?.some((c) => c.type === 'html_inline') === true,
  );
}

/** DOMPurify for blocks containing raw HTML. */
export function sanitizeToFragment(html: string): DocumentFragment {
  const fragment = DOMPurify.sanitize(html, {
    RETURN_DOM_FRAGMENT: true,
    // Block ids are engine-owned; raw HTML must not be able to spoof one.
    FORBID_ATTR: ['data-block-id'],
  });
  // Fail closed: if DOMPurify can't run, render nothing rather than unsanitized HTML.
  return fragment ?? document.createDocumentFragment();
}
