import type { Block } from '../blocks';
import type { Parser } from '../parse';
import { sanitizeToFragment } from '../sanitize';
import { rebase } from '../syntax';

/** Dual channel (spec: Rendering modes). Heavy renderers (math, mermaid — V2) honor it; the rest ignore it. */
export type RenderMode = 'fast' | 'strict';

export interface RenderContext {
  md: Parser;
  mode: RenderMode;
  /** URL of the document's folder (host-mapped origin); relative images resolve against it. */
  base?: string;
}

/**
 * Produces a block's CONTENT. The engine wraps it in the tagged block element,
 * so a renderer cannot break the block-id invariant.
 */
export type BlockRenderer = (block: Block, ctx: RenderContext) => Node;

export const markdownHtml = (block: Block, ctx: RenderContext): string =>
  ctx.md.renderer.render(block.tokens, ctx.md.options, { base: ctx.base, mathMode: ctx.mode });

/** Blocks containing raw HTML: markdown-it's HTML, sanitized per block (raw <img> rebased too). */
export const sanitizedRenderer: BlockRenderer = (block, ctx) => {
  const frag = sanitizeToFragment(markdownHtml(block, ctx));
  if (ctx.base) for (const img of frag.querySelectorAll('img[src]')) img.setAttribute('src', rebase(img.getAttribute('src')!, ctx.base));
  return frag;
};

// ponytail: overrides only (fence now; math/mermaid in V2). Everything else is markdown-it's HTML.
const overrides = new Map<string, BlockRenderer>();

export function registerRenderer(type: string, renderer: BlockRenderer): void {
  overrides.set(type, renderer);
}

export function overrideFor(type: string): BlockRenderer | undefined {
  return overrides.get(type);
}
