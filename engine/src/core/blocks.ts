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
    if (open.level !== 0 || !open.map) continue; // only top-level blocks carry a source map

    // Walk to the matching close; self-contained tokens (fence, hr, html_block…) have nesting 0.
    let j = i;
    for (let depth = open.nesting; depth > 0; ) depth += tokens[++j].nesting;

    const start = at(open.map[0]);
    const raw = source.slice(start, at(open.map[1]));
    blocks.push({
      id: `b${blocks.length}`,
      type: open.type.replace(/_open$/, ''),
      sourceStart: start,
      sourceEnd: start + raw.replace(TRAILING_BREAKS, '').length,
      tokens: tokens.slice(i, j + 1),
    });
    i = j;
  }
  return blocks;
}
