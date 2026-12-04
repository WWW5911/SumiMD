import type { Tab } from './tabs';
import { topOf } from './tabs';

/** 1-based line of `offset` in `md`; CRLF, LF and lone CR each end one line (markdown-it's rule). */
export function lineAt(md: string, offset: number): number {
  let line = 1;
  const end = Math.min(offset, md.length);
  for (let i = 0; i < end; i++) {
    const c = md.charCodeAt(i);
    if (c === 10) line++;
    else if (c === 13) {
      line++;
      if (md.charCodeAt(i + 1) === 10) i++; // CRLF is one break
    }
  }
  return line;
}

/** The source line of the block at the top of the view (where "Open in VS Code" should land). */
export function topLine(tab: Tab | undefined): number {
  if (!tab) return 1;
  const top = topOf(tab.root);
  const block = top ? tab.blocks[top.index] : undefined;
  return block && !block.derived ? lineAt(tab.markdown, block.sourceStart) : 1;
}
