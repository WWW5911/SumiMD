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
import { crossrefs } from './crossref';
import { wikilinks } from './wikilinks';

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
      // Task 52: named by its item's text — a screen reader says "done, checkbox, checked", not just "checkbox".
      const label = t[i].children!.filter((c) => c.type === 'text' || c.type === 'code_inline').map((c) => c.content).join('').trim();
      box.meta = { checked: m[1] !== ' ', label };
      t[i].children!.unshift(box);
      t[i - 2].attrJoin('class', m[1] !== ' ' ? 'task-list-item done' : 'task-list-item');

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
    `<input type="checkbox" disabled${tokens[idx].meta?.checked ? ' checked' : ''} aria-label="${md.utils.escapeHtml(String(tokens[idx].meta?.label ?? ''))}">`;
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

/**
 * Strict channel (Task 22): with env.mathMode === 'strict', math tokens render as placeholders carrying
 * the TeX; core/render/math.ts typesets them with MathJax (lazily loaded). The fast channel is untouched.
 */
function strictPlaceholders(md: Parser): void {
  const esc = md.utils.escapeHtml;
  const rules = md.renderer.rules;
  const wrap = (name: string, display: boolean) => {
    const fast = rules[name]!;
    rules[name] = (tokens, idx, options, env, self) => {
      if (env?.mathMode !== 'strict') return fast(tokens, idx, options, env, self);
      let tex = tokens[idx].content;
      if (!display && tex.length > 2 && tex.startsWith('`') && tex.endsWith('`')) tex = tex.slice(1, -1); // as the KaTeX plugin
      if (display) tex = tex.trim();
      const span = `<span class="mdv-math"${display ? ' data-display=""' : ''} data-tex="${esc(tex)}"></span>`;
      return display ? `<p class="mdv-math-block">${span}</p>\n` : span;
    };
  };
  wrap('math_inline', false);
  for (const name of ['math_block', 'math_inline_block', 'math_inline_bare_block']) wrap(name, true);
}

// Task 49: a soft line break between two CJK characters is no space (CSS Text 3 segment-break rule, which Chromium
// doesn't implement): "右括號，\n這是" reads "右括號，這是". Han, kana, bopomofo, CJK / fullwidth punctuation; not Hangul.
const CJK = /[⺀-⿟　-〿぀-ㇿ㐀-䶿一-鿿豈-﫿︰-﹏＀-｠￠-￦]/;
function cjkBreaks(md: Parser): void {
  md.core.ruler.push('cjk-breaks', (state) => {
    for (const t of state.tokens) {
      const c = t.children;
      if (!c) continue;
      const edge = (i: number, step: number) => { // nearest character across markup like ** / _
        for (; i >= 0 && i < c.length; i += step) {
          if (c[i].type === 'softbreak' || c[i].type === 'hardbreak') return '';
          if (c[i].content) return step < 0 ? c[i].content.slice(-1) : c[i].content[0];
        }
        return '';
      };
      for (let i = 0; i < c.length; i++) {
        if (c[i].type === 'softbreak' && CJK.test(edge(i - 1, -1)) && CJK.test(edge(i + 1, 1))) {
          c[i].type = 'text';
          c[i].content = '';
        }
      }
    }
  });
}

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
    .use(katexPlugin, katexOptions)
    .use(strictPlaceholders)
    .use(crossrefs) // after the math and image renderers it wraps
    .use(cjkBreaks)
    .use(wikilinks) // Task 51: [[links]], ![[embeds]], #tags, ^block ids
    // file:///C:/… images reach the host's image server (Task 30), which decides; markdown-it would drop them.
    // (A file: LINK still goes nowhere: the host's link policy refuses it, and the sanitizer strips the href.)
    .use((md: Parser) => {
      const ok = md.validateLink;
      md.validateLink = (url) => /^file:/i.test(url.trim()) || ok(url);
      // …images only: a file: LINK renders without an href (dead), so no block relies on the sanitizer (trust tripwire).
      md.core.ruler.push('file-links', (state) => {
        for (const t of state.tokens) for (const c of t.children ?? []) {
          if (c.type === 'link_open' && /^file:/i.test(String(c.attrGet('href') ?? '').trim())) c.attrs = (c.attrs ?? []).filter(([k]) => k !== 'href');
        }
      });
    })
    // Footnote references as bare numerals ("text¹"), not "[1]": the brackets read as citation noise.
    .use((md: Parser) => { md.renderer.rules.footnote_caption = (tokens, idx) => {
      const m = tokens[idx].meta as { id: number; subId?: number };
      return `${m.id + 1}${m.subId ? `:${m.subId}` : ''}`;
    }; });
}
