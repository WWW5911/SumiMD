import type { Block } from './core/blocks';
import { changesIn, sectionsOf } from './changes';
import { lineAt } from './editor';

/**
 * Task 72: the review as text to hand on — a PR description, a chat, the agent. Per change: its section, kind and
 * line range (CRLF-aware: `lineAt`), the text before and after (quoted Markdown source), and for a word-level change
 * the sentence with ~~old~~ **new**. The review leaves the old source on its marks (`data-review-old`, `-lines`).
 */
export interface ReportDoc { path: string; markdown: string; blocks: Block[]; root: Element }

const quote = (md: string) => md.split(/\r\n|\n|\r/).map((l) => `> ${l}`).join('\n');
const range = (a: number, b: number) => (a === b ? `line ${a}` : `lines ${a}-${b}`);

/** The block's text with its word marks spelled out: ~~removed~~ **added**. */
function words(el: Element): string | null {
  if (!el.querySelector('ins.rv-ins, .rv-del')) return null;
  const c = el.cloneNode(true) as Element;
  for (const d of c.querySelectorAll('.rv-del')) d.replaceWith(`~~${(d.textContent ?? '').trim()}~~ `);
  for (const i of c.querySelectorAll('ins.rv-ins')) i.replaceWith(`**${(i.textContent ?? '').trim()}**`);
  for (const h of c.querySelectorAll('.code-head, .katex-mathml')) h.remove();
  return (c.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function changeReport(doc: ReportDoc, since: string, comments?: string): string {
  const list = changesIn(doc.root);
  const { of } = sectionsOf(doc.root);
  const out = [`Changes in ${doc.path} (${since.toLowerCase()}): ${list.length} change${list.length === 1 ? '' : 's'}`, ''];
  let section: Element | null | undefined;
  list.forEach((c, n) => {
    const h = of.get(c.el) ?? null;
    if (h !== section && h) out.push(`## ${(h.textContent ?? '').trim()}`, '');
    section = h;
    const block = doc.blocks.find((b) => b.id === c.el.getAttribute('data-block-id'));
    const now = block ? range(lineAt(doc.markdown, block.sourceStart), lineAt(doc.markdown, block.sourceEnd)) : '';
    const old = c.el.getAttribute('data-review-old');
    const oldLines = c.el.getAttribute('data-review-lines');
    const label = c.kind === 'removed' ? `Removed (was ${oldLines ?? '?'})` : c.kind === 'added' ? `New (${now})`
      : c.kind === 'moved' ? `Moved (${now}; was ${oldLines ?? '?'})` : `Changed (${now})`;
    out.push(`${n + 1}. ${label}`);
    const src = block ? doc.markdown.slice(block.sourceStart, block.sourceEnd) : '';
    if (c.kind === 'removed') out.push(quote(old ?? c.text));
    else {
      const w = words(c.el);
      if (w) out.push(`   ${w}`);
      else {
        if (old && c.kind !== 'added') out.push('   Before:', quote(old));
        out.push(c.kind === 'added' ? quote(src) : `   After:\n${quote(src)}`);
      }
    }
    out.push('');
  });
  if (comments) out.push(comments);
  return out.join('\n').replace(/\n+$/, '\n');
}
