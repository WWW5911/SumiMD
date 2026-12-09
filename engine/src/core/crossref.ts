import type { MarkdownIt as Parser, Token } from 'markdown-it';
import { N_, t } from '../i18n';

/**
 * Cross-references, pandoc-crossref style (Task 47): labels `{#fig:x}` after an image, `{#eq:x}` after display
 * math (`$$ … $$ {#eq:x}`), a `: Caption {#tbl:x}` paragraph next to a table; references `@fig:x`, `@tbl:x`,
 * `@eq:x` become links to them. Parsing only marks them (`.xref-no[data-xref]`, `a.xref[data-xref]`); the numbers
 * are filled in by a pass over the rendered document (numberXrefs) — after every render AND every live-reload patch,
 * because a patch keeps unchanged blocks' DOM and a figure inserted above would otherwise leave stale numbers.
 * Equation numbers are an element beside the formula (not \tag), so both math channels number the same way.
 * Resolved locally; a later citations resolver (Task 46) can share numberXrefs' label map.
 */
const LABEL = '[A-Za-z0-9_.:-]*[A-Za-z0-9_]';
const EQ_LINE = new RegExp(`^(.*\\$\\$)([ \\t]*)\\{#(eq:${LABEL})\\}([ \\t]*)$`);
const FIG = new RegExp(`^[ \\t]*\\{#(fig:${LABEL})\\}`);
const TBL = new RegExp(`^(?:Table)?:[ \\t]*([\\s\\S]*?)[ \\t]*\\{#(tbl:${LABEL})\\}[ \\t]*$`);
const REF = new RegExp(`(^|[^\\w@])@((?:fig|tbl|eq):${LABEL})`, 'g');

export function crossrefs(md: Parser): void {
  const esc = md.utils.escapeHtml;

  // 1. `$$ … $$ {#eq:x}`: the math plugin would drop the label (multi-line) or fall back to inline math (one line).
  //    Move the closing $$ to the end of the line over the label (same length: every offset stays exact) and
  //    remember the label by line. Fenced code is left alone.
  md.core.ruler.before('block', 'xref-eq-labels', (state) => {
    if (!state.src.includes('{#eq:')) return;
    const lines = state.src.split('\n');
    const labels = new Map<number, string>();
    let fence: string | null = null;
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      const cr = raw.endsWith('\r') ? '\r' : '';
      const line = cr ? raw.slice(0, -1) : raw;
      const f = /^\s*(`{3,}|~{3,})/.exec(line);
      if (f) fence = fence === null ? f[1][0] : fence === f[1][0] ? null : fence;
      if (fence) continue;
      const m = EQ_LINE.exec(line);
      if (!m) continue;
      const pre = m[1].slice(0, -2); // without the closing $$
      lines[i] = pre + ' '.repeat(line.length - pre.length - 2) + '$$' + cr;
      labels.set(i, m[3]);
    }
    if (labels.size) {
      state.src = lines.join('\n');
      (state.env as { xrefEq?: Map<number, string> }).xrefEq = labels;
    }
  });
  md.core.ruler.after('block', 'xref-eq-tokens', (state) => {
    const labels = (state.env as { xrefEq?: Map<number, string> }).xrefEq;
    if (!labels) return;
    for (const t of state.tokens) {
      if (!t.type.startsWith('math_') || !t.map) continue;
      const label = labels.get(t.map[1] - 1) ?? labels.get(t.map[0]);
      if (label) t.meta = { ...(t.meta ?? {}), xref: label };
    }
  });

  // 2. Figures, table captions and references (after inline parsing).
  md.core.ruler.push('xref-inline', (state) => {
    const ts = state.tokens;
    for (let i = 0; i < ts.length; i++) {
      const t = ts[i];
      if (t.type !== 'inline' || !t.children) continue;
      // Table caption: a paragraph ": Caption {#tbl:x}" right before or after a table.
      if (ts[i - 1]?.type === 'paragraph_open' && (ts[i - 2]?.type === 'table_close' || ts[i + 2]?.type === 'table_open')) {
        const m = TBL.exec(t.content);
        if (m) {
          ts[i - 1].meta = { ...(ts[i - 1].meta ?? {}), xrefTbl: m[2] };
          stripText(t.children, /^(?:Table)?:[ \t]*/, new RegExp(`[ \\t]*\\{#tbl:${LABEL}\\}[ \\t]*$`));
        }
      }
      const kids = t.children;
      for (let k = 0; k < kids.length; k++) {
        const c = kids[k];
        if (c.type === 'image' && kids[k + 1]?.type === 'text') {
          const m = FIG.exec(kids[k + 1].content);
          if (m) {
            c.meta = { ...(c.meta ?? {}), xref: m[1] };
            kids[k + 1].content = kids[k + 1].content.slice(m[0].length);
          }
        }
      }
      // References: split text tokens (not inside links) on @fig: / @tbl: / @eq:.
      let inLink = 0;
      const out: Token[] = [];
      for (const c of kids) {
        if (c.type === 'link_open') inLink++;
        if (c.type === 'link_close') inLink--;
        if (c.type !== 'text' || inLink || !c.content.includes('@')) { out.push(c); continue; }
        let last = 0;
        for (const m of c.content.matchAll(REF)) {
          const at = m.index! + m[1].length;
          if (at > last) out.push(text(state, c.content.slice(last, at)));
          const ref = new state.Token('xref_ref', 'a', 0);
          ref.meta = { label: m[2] };
          out.push(ref);
          last = at + 1 + m[2].length;
        }
        if (last === 0) out.push(c);
        else if (last < c.content.length) out.push(text(state, c.content.slice(last)));
      }
      t.children = out;
    }
  });

  const r = md.renderer.rules;
  r.xref_ref = (tokens, idx) => {
    const l = esc(String((tokens[idx].meta as { label: string }).label));
    return `<a class="xref" href="#xref-${l}" data-xref="${l}">@${l}</a>`;
  };
  const image = r.image!;
  r.image = (tokens, idx, options, env, self) => {
    const html = image(tokens, idx, options, env, self);
    const l = tokens[idx].meta?.xref as string | undefined;
    if (!l) return html;
    const caption = esc(self.renderInlineAsText(tokens[idx].children ?? [], options, env));
    return `<span class="xref-fig" id="xref-${esc(l)}">${html}<span class="xref-caption"><span class="xref-no" data-xref="${esc(l)}"></span>${caption}</span></span>`;
  };
  const para = r.paragraph_open ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
  r.paragraph_open = (tokens, idx, options, env, self) => {
    const l = tokens[idx].meta?.xrefTbl as string | undefined;
    if (!l) return para(tokens, idx, options, env, self);
    return `<p class="xref-tbl-caption" id="xref-${esc(l)}"><span class="xref-no" data-xref="${esc(l)}"></span>`;
  };
  for (const name of ['math_block', 'math_inline_block', 'math_inline_bare_block']) {
    const prev = r[name];
    if (!prev) continue;
    r[name] = (tokens, idx, options, env, self) => {
      const html = prev(tokens, idx, options, env, self);
      const l = tokens[idx].meta?.xref as string | undefined;
      return l ? `<div class="xref-eq" id="xref-${esc(l)}">${html}<span class="xref-no" data-xref="${esc(l)}"></span></div>\n` : html;
    };
  }
}

function text(state: { Token: new (type: string, tag: string, nesting: 0) => Token }, content: string): Token {
  const t = new state.Token('text', '', 0);
  t.content = content;
  return t;
}

function stripText(kids: Token[], head: RegExp, tail: RegExp): void {
  const first = kids.find((c) => c.type === 'text');
  if (first) first.content = first.content.replace(head, '');
  const last = [...kids].reverse().find((c) => c.type === 'text');
  if (last) last.content = last.content.replace(tail, '');
}

// In the UI language: a Japanese reader gets 「表 1」, not "Table 1".
const NAMES: Record<string, string> = { fig: N_('Figure {n}'), tbl: N_('Table {n}') };

/**
 * Number the document's figures, tables and equations in order, and fill in every reference — or flag it.
 * Only the document's own blocks count (not a review ghost). Returns the label → text map and the unresolved count.
 */
export function numberXrefs(root: Element): { labels: Map<string, string>; missing: number } {
  const labels = new Map<string, string>();
  const counts: Record<string, number> = {};
  for (const no of root.querySelectorAll(':scope > .md-block .xref-no')) {
    const label = no.getAttribute('data-xref') ?? '';
    const kind = label.split(':')[0];
    if (labels.has(label)) { no.textContent = '??'; continue; } // a duplicate label numbers once
    const n = (counts[kind] = (counts[kind] ?? 0) + 1);
    const ref = kind === 'eq' ? `(${n})` : t(NAMES[kind], { n });
    labels.set(label, ref);
    no.textContent = kind === 'eq' ? ref : `${ref}: `;
  }
  let missing = 0;
  for (const a of root.querySelectorAll<HTMLElement>(':scope > .md-block a.xref')) {
    const label = a.dataset.xref ?? '';
    const ref = labels.get(label);
    a.classList.toggle('xref-missing', !ref);
    a.title = ref ? '' : t('Nothing labelled {#{label}} in this document', { label });
    // "(@eq:x)" written with its own parentheses: "(1)", not "((1))".
    const wrapped = ref?.startsWith('(') && /\($/.test(a.previousSibling?.textContent ?? '') && /^\)/.test(a.nextSibling?.textContent ?? '');
    a.textContent = ref ? (wrapped ? ref.slice(1, -1) : ref) : `@${label}`;
    if (!ref) missing++;
  }
  return { labels, missing };
}
