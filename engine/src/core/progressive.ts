/**
 * Large-file first paint (Task 20): render a prefix first, the whole document right after it has painted.
 * The cut must not change how the prefix renders, so it is made only at a blank line that is
 *  * outside fenced code (``` / ~~~) and display math ($$),
 *  * followed by a line that starts a new block at column 0 (not an indented continuation, list item or
 *    quote line — those could join the block above across the blank line).
 * Reference / footnote definitions later in the document can still change prefix links: see
 * hasLateDefinitions — the caller then replaces the prefix instead of keeping it.
 */

export const PROGRESSIVE_MIN = 400_000; // smaller documents render in one go (well under the perf target)
export const PREFIX_TARGET = 10_000; // several screens of text; 30 KB measured ~80–120 ms to render cold
const PREFIX_MAX = 200_000; // no safe cut by then (one huge fence?) → render in one go

/** End offset of a safe prefix of about `target` chars, or `md.length` if there is none worth having. */
export function safePrefixEnd(md: string, target = PREFIX_TARGET): number {
  if (md.length <= target * 2) return md.length;
  let fence: string | null = null; // the opening marker while inside a fence / math block
  let pos = 0;
  let prevBlank = false;
  while (pos < md.length && pos <= PREFIX_MAX) {
    const nl = md.indexOf('\n', pos);
    const end = nl < 0 ? md.length : nl + 1;
    const line = md.slice(pos, end).replace(/\r?\n$/, '');
    const blank = line.trim() === '';
    if (fence) {
      if (line.trimStart().startsWith(fence) && line.trim().replace(/[`~$]/g, '') === '') fence = null;
    } else {
      const open = /^ {0,3}(`{3,}|~{3,}|\$\$)/.exec(line);
      if (open) {
        // A one-line $$…$$ closes itself.
        if (!(open[1] === '$$' && line.trim().length > 2 && line.trim().endsWith('$$'))) fence = open[1];
      } else if (prevBlank && pos >= target && !blank && /^[^\s>*+\-\d|]/.test(line) && !/^\[[^\]]+\]:/.test(line)) {
        return pos; // the blank line(s) before belong to the prefix; this line starts the rest
      }
    }
    prevBlank = blank && !fence;
    pos = end;
  }
  return md.length;
}

/** Link reference or footnote definitions after `from` (they can change how earlier links render). */
export const hasLateDefinitions = (md: string, from: number): boolean => /^ {0,3}\[[^\]\n]+\]:/m.test(md.slice(from));
