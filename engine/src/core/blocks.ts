import type { Token } from 'markdown-it';
import { createParser, type Parser } from './parse';

/**
 * A top-level block of the document, addressable back to its source.
 * This is the WYSIWYG-readiness contract (spec success criterion 5).
 */
export interface Block {
  /** Stable within one render pass. ponytail: positional ids; V2 needs ids that survive edits. */
  id: string;
  /** Token type minus "_open": paragraph, heading, bullet_list, ordered_list, blockquote, table, fence, code_block, hr, html_block. */
  type: string;
  /** Offset into the ORIGINAL source (CRLF preserved). */
  sourceStart: number;
  /** Exclusive. source.slice(sourceStart, sourceEnd) is the block's Markdown, without trailing line breaks. */
  sourceEnd: number;
  /** markdown-it tokens for this block, opening token through its matching close. */
  tokens: Token[];
  /**
   * Identity for diffing across reloads (core/patch.ts, core/anchor.ts): the block's source text.
   * DERIVED blocks have no single source range (the footnotes section is assembled from
   * definitions scattered through the document): empty range at the end, key from content.
   */
  key: string;
  derived?: true;
}

// Same line-break rule markdown-it normalizes with, so our line numbers match token.map exactly.
const NEWLINE = /\r\n?|\n/g;
// Trailing line breaks and whitespace-only lines (not trailing spaces on the last content line).
const TRAILING_BREAKS = /(?:(?:\r\n?|\n)[ \t]*)+$/;

/** Offset at which each line starts, plus a sentinel at source.length. */
export function lineStarts(source: string): number[] {
  const starts = [0];
  for (const m of source.matchAll(NEWLINE)) starts.push(m.index + m[0].length);
  if (starts[starts.length - 1] !== source.length) starts.push(source.length);
  return starts;
}

const defaultParser = createParser();

export function toBlocks(source: string, md: Parser = defaultParser): Block[] {
  const tokens = md.parse(source, {});
  const starts = lineStarts(source);
  const at = (line: number) => starts[Math.min(line, starts.length - 1)];

  const blocks: Block[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const open = tokens[i];
    if (open.level !== 0 || open.nesting === -1) continue;

    // Walk to the matching close; self-contained tokens (fence, hr, html_block…) have nesting 0.
    let j = i;
    for (let depth = open.nesting; depth > 0; ) depth += tokens[++j].nesting;
    const blockTokens = tokens.slice(i, j + 1);
    const type = open.type.replace(/_open$/, '');

    if (open.map) {
      const start = at(open.map[0]);
      const end = start + source.slice(start, at(open.map[1])).replace(TRAILING_BREAKS, '').length;
      blocks.push({ id: `b${blocks.length}`, type, sourceStart: start, sourceEnd: end, tokens: blockTokens, key: source.slice(start, end) });
    } else {
      // Derived (e.g. footnote_block, which plugins push with block=false and no map): was silently
      // dropped before Task 12 — never lose content.
      const content = blockTokens.map((t) => t.type + ':' + t.content + (t.children ?? []).map((c) => c.content).join('')).join('|');
      blocks.push({ id: `b${blocks.length}`, type, sourceStart: source.length, sourceEnd: source.length, tokens: blockTokens, key: `derived:${content}`, derived: true });
    }
    i = j;
  }
  return blocks;
}
