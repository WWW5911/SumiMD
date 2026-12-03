import MarkdownIt from 'markdown-it';
import type { MarkdownIt as Parser } from 'markdown-it'; // default export is the constructor; this is the instance type
import katexModule from '@vscode/markdown-it-katex';
import deflistModule from 'markdown-it-deflist';
import { full as emojiFull } from 'markdown-it-emoji';
import footnoteModule from 'markdown-it-footnote';
import markModule from 'markdown-it-mark';
import subModule from 'markdown-it-sub';
import supModule from 'markdown-it-sup';
import { frontMatter, githubAlerts, headingIds, relativeImages } from './syntax';

// CommonJS interop: Vitest unwraps a module's default export, Vite's production bundle may not
// (the KaTeX plugin once arrived as { default: fn } and the app rendered blank). Unwrap always.
const esm = <T,>(m: T): T => (m as { default?: T }).default ?? m;
const katexPlugin = esm(katexModule);

export type { Parser };

const TASK = /^\[([ xX])\] /;

/**
 * GFM task lists at the token level: "- [ ] todo" / "- [x] done" → a disabled checkbox.
 * A dedicated token type (not html_inline), so a list stays pure Markdown and keeps the
 * fast, trusted render path (see core/sanitize.ts).
 */
function taskLists(md: Parser): void {
  md.core.ruler.after('inline', 'task-lists', (state) => {
    const t = state.tokens;
    for (let i = 2; i < t.length; i++) {
      // A list item's first paragraph (hidden in tight lists, but still in the stream).
      if (t[i].type !== 'inline' || t[i - 1].type !== 'paragraph_open' || t[i - 2].type !== 'list_item_open') continue;
      const first = t[i].children?.[0];
      const m = first?.type === 'text' ? TASK.exec(first.content) : null;
      if (!first || !m) continue;

      first.content = first.content.slice(m[0].length);
      const box = new state.Token('task_checkbox', 'input', 0);
      box.meta = { checked: m[1] !== ' ' };
      t[i].children!.unshift(box);
      t[i - 2].attrJoin('class', 'task-list-item');

      const item = t[i - 2];
      for (let j = i - 3; j >= 0; j--) {
        const list = t[j];
        if ((list.type === 'bullet_list_open' || list.type === 'ordered_list_open') && list.level === item.level - 1) {
          if (!String(list.attrGet('class') ?? '').includes('contains-task-list')) list.attrJoin('class', 'contains-task-list');
          break;
        }
      }
    }
  });
  md.renderer.rules.task_checkbox = (tokens, idx) =>
    `<input type="checkbox" disabled${tokens[idx].meta?.checked ? ' checked' : ''}>`;
}

/**
 * Math (spec/SPEC-math.md): `$…$` and `$$…$$` become math tokens, so Markdown never touches
 * the TeX inside (no stripped `\{` `\;` `\,` `\|`), rendered by KaTeX — the FAST channel.
 * ponytail: the strict channel (MathJax) would switch on RenderContext.mode here; Deferred.
 */
const katexOptions = {
  throwOnError: false, // invalid TeX renders as a visible error in place
  trust: false,        // NEVER true: it lets \href / \url / \html* emit links and attributes
  strict: 'ignore',    // CJK/emoji inside \text{} are fine; don't spam the console
  maxSize: 50,         // cap user-specified sizes (em), e.g. \rule{1e6em}{1em}
} as const;

// CommonMark + GFM: the 'default' preset adds tables and strikethrough on top of CommonMark.
// html: GFM allows raw HTML; blocks containing it are sanitized (core/sanitize.ts).
// linkify: GFM autolinks (bare URLs).
export function createParser(): Parser {
  return new MarkdownIt('default', { html: true, linkify: true, typographer: false })
    .use(frontMatter)
    .use(taskLists)
    .use(githubAlerts)
    .use(headingIds)
    .use(relativeImages)
    .use(esm(footnoteModule))
    .use(esm(deflistModule))
    .use(esm(markModule))      // ==highlight==
    .use(esm(subModule))       // H~2~O
    .use(esm(supModule))       // x^2^
    .use(esm(emojiFull), { shortcuts: {} }) // :smile: — no ":)" -> emoji surprises in technical text
    .use(katexPlugin, katexOptions);
}
