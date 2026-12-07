import { toBlocks, type Block } from './blocks';
import { createParser } from './parse';
import { markdownHtml, overrideFor, registerRenderer, sanitizedRenderer, type RenderMode } from './render/registry';
import { codeRenderer } from './render/code';
import { diagramRenderer, isMermaid } from './render/diagram';
import { hasRawHtml } from './sanitize';

// Task 82: a mermaid fence is a diagram (drawn after paint); every other fence is code.
registerRenderer('fence', (block, ctx) => (isMermaid(block.tokens[0].info) ? diagramRenderer(block, ctx) : codeRenderer(block, ctx)));

export interface DocumentView {
  root: HTMLElement;
  blocks: Block[];
}

const parser = createParser();
// The block type rides on the wrapper (md-heading, md-fence…) so CSS can style by it without :has()
// (measured: :has() cost ~90 ms of style recalc at 1 MB). b.type is a markdown-it token type, never user input.
const wrapper = (b: Block, inner = '') => `<div class="md-block md-${b.type}" data-block-id="${b.id}">${inner}</div>`;

/**
 * Markdown → DOM. Each top-level block becomes <div class="md-block" data-block-id>,
 * so every rendered element resolves (via closest()) to a block and its source range.
 *
 * Speed: pure-Markdown blocks are joined into ONE string and parsed once (trusted per
 * core/sanitize.ts). Blocks with raw HTML or a renderer override get an empty wrapper in
 * that string and are filled through the DOM afterwards — never spliced into the string.
 */
export function renderDocument(markdown: string, mode: RenderMode = 'fast', base?: string): DocumentView {
  const ctx = { md: parser, mode, base };
  const blocks = toBlocks(markdown, parser);

  const parts: string[] = [];
  const deferred: number[] = [];
  blocks.forEach((b, i) => {
    if (overrideFor(b.type) || hasRawHtml(b)) {
      parts.push(wrapper(b));
      deferred.push(i);
    } else {
      parts.push(wrapper(b, markdownHtml(b, ctx)));
    }
  });

  const root = document.createElement('article');
  root.className = 'md-doc';
  root.innerHTML = parts.join(''); // trusted: engine wrappers + markdown-it output without raw HTML

  // Snapshot once: `children` is live, and indexed access can re-walk it (O(n²) in jsdom).
  const wrappers = Array.from(root.children);
  if (wrappers.length !== blocks.length) {
    // markdown-it output is balanced, so this means a bug — keep the invariant anyway.
    console.warn('md_viewerr: batch render lost block alignment; using per-block path');
    return renderPerBlock(blocks, ctx);
  }
  for (const i of deferred) {
    const b = blocks[i];
    wrappers[i].append((overrideFor(b.type) ?? sanitizedRenderer)(b, ctx));
  }
  return { root, blocks };
}

function renderPerBlock(blocks: Block[], ctx: { md: typeof parser; mode: RenderMode; base?: string }): DocumentView {
  const root = document.createElement('article');
  root.className = 'md-doc';
  for (const b of blocks) {
    const el = document.createElement('div');
    el.className = `md-block md-${b.type}`;
    el.dataset.blockId = b.id;
    el.append((overrideFor(b.type) ?? sanitizedRenderer)(b, ctx));
    root.append(el);
  }
  return { root, blocks };
}

/** The blocks of a Markdown source, without rendering (Task 42: diffing against the last-read version). */
export function parseBlocks(markdown: string): Block[] {
  return toBlocks(markdown, parser);
}

/** Render some blocks (Task 42: the removed ones, shown as ghosts). One wrapper per block, like renderDocument. */
export function renderBlocks(blocks: Block[], mode: RenderMode = 'fast', base?: string): HTMLElement {
  return renderPerBlock(blocks, { md: parser, mode, base }).root;
}
