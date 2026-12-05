import type { Parser } from './parse';

// Two small rules written here instead of extra dependencies (spec Task 12):
// YAML front matter and GitHub alerts. Both emit dedicated token types — never html_* — so
// documents stay on the trusted render path, and both renderers escape everything they print.

/** Front matter: only at line 0, only if the body looks like YAML (else `---` stays an <hr>). */
export function frontMatter(md: Parser): void {
  md.block.ruler.before('table', 'front_matter', (state, startLine, endLine, silent) => {
    if (startLine !== 0) return false;
    const raw = (n: number) => state.src.slice(state.bMarks[n], state.eMarks[n]);
    if (raw(0).trimEnd() !== '---') return false;
    let end = 1;
    while (end < endLine && !/^(---|\.\.\.)\s*$/.test(raw(end))) end++;
    if (end >= endLine) return false; // never closed: a horizontal rule, not front matter
    const body: string[] = [];
    for (let n = 1; n < end; n++) body.push(raw(n));
    const yamlish = (l: string) => !l.trim() || /^([\w.-]+\s*:|\s|-\s|#)/.test(l);
    if (!body.some((l) => /^[\w.-]+\s*:/.test(l)) || !body.every(yamlish)) return false;
    if (silent) return true;
    const token = state.push('front_matter', '', 0);
    token.block = true;
    token.map = [0, end + 1];
    token.content = body.join('\n');
    token.markup = '---';
    // The document's first ATX H1, so a `title` that only repeats it can be left out of the card.
    token.meta = { h1: /^#[ \t]+(.+?)[ \t#]*$/m.exec(state.src.slice(state.eMarks[end]))?.[1] };
    state.line = end + 1;
    return true;
  });
  md.renderer.rules.front_matter = (tokens, idx) => frontMatterCard(tokens[idx].content, md.utils.escapeHtml, (tokens[idx].meta as { h1?: string } | null)?.h1);
}

/** A compact key/value card for top-level `key: value` pairs; nested lines join their key. A `title` equal to the
 *  document's H1 is left out (it would say the same thing twice, one line apart). */
export function frontMatterCard(yaml: string, esc: (s: string) => string, h1?: string): string {
  const pairs: [string, string[]][] = [];
  for (const line of yaml.split('\n')) {
    const m = /^([\w.-]+)\s*:\s*(.*)$/.exec(line);
    if (m) pairs.push([m[1], m[2].trim() ? [unquote(m[2])] : []]);
    else if (pairs.length && line.trim() && !line.trim().startsWith('#')) {
      pairs[pairs.length - 1][1].push(unquote(line.trim().replace(/^-\s*/, '')));
    }
  }
  if (!pairs.length) return `<pre class="front-matter">${esc(yaml)}</pre>\n`;
  const plain = (t: string) => t.replace(/[*_`~]/g, '').trim().toLowerCase();
  const shown = pairs.filter(([k, v]) => !(h1 && k.toLowerCase() === 'title' && plain(v.join(' ')) === plain(h1)));
  if (!shown.length) return '';
  // A list (tags, authors…) reads as chips; a hidden ", " keeps the text natural for copy / screen readers.
  const value = (v: string[]) => v.length > 1
    ? v.map((x) => `<span class="fm-chip">${esc(x)}</span>`).join('<span class="fm-sep">, </span>')
    : esc(v[0] ?? '');
  const rows = shown.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${value(v)}</dd></div>`).join('');
  return `<dl class="front-matter">${rows}</dl>\n`;
}
const unquote = (s: string) => s.trim().replace(/^(['"])(.*)\1$/, '$2');

// GitHub's five, and Obsidian callouts (Task 51): any [!type], an optional title after it, "-" folded / "+" open.
const ALERT = /^\[!([A-Za-z][\w-]*)\]([+-]?)[ \t]*([^\n]*)(?:\n|$)/;
const ALERT_TITLE: Record<string, string> = { note: 'Note', tip: 'Tip', important: 'Important', warning: 'Warning', caution: 'Caution' };
/** Obsidian's callout types onto the five alert colours (unknown types are notes, as in Obsidian). */
const CALLOUT_KIND: Record<string, string> = {
  info: 'note', todo: 'note', abstract: 'note', summary: 'note', tldr: 'note', quote: 'note', cite: 'note', example: 'note',
  hint: 'tip', success: 'tip', check: 'tip', done: 'tip',
  question: 'important', help: 'important', faq: 'important',
  attention: 'warning',
  danger: 'caution', error: 'caution', failure: 'caution', fail: 'caution', missing: 'caution', bug: 'caution',
};

/** GitHub alerts: `> [!NOTE]` as the first line of a blockquote; Obsidian callouts `> [!info]- Title` too. */
export function githubAlerts(md: Parser): void {
  md.core.ruler.after('inline', 'github_alerts', (state) => {
    const t = state.tokens;
    for (let i = 0; i + 2 < t.length; i++) {
      if (t[i].type !== 'blockquote_open' || t[i + 1].type !== 'paragraph_open' || t[i + 2].type !== 'inline') continue;
      const inline = t[i + 2];
      const m = ALERT.exec(inline.content);
      // GitHub's own spelling ([!NOTE], capitals) with text on the marker line stays a quote, as on GitHub; any other
      // spelling / type follows Obsidian, where that text is the callout's title ([!note] Title).
      if (!m || (/^(NOTE|TIP|IMPORTANT|WARNING|CAUTION)$/.test(m[1]) && (m[2] || m[3].trim()))) continue;
      const type = m[1].toLowerCase();
      const kind = ALERT_TITLE[type] ? type : CALLOUT_KIND[type] ?? 'note';
      const caption = m[3].trim() || ALERT_TITLE[type] || type[0].toUpperCase() + type.slice(1);

      let j = i + 1; // the matching blockquote_close
      for (let depth = 1; ; j++) {
        if (t[j].type === 'blockquote_open') depth++;
        else if (t[j].type === 'blockquote_close' && --depth === 0) break;
      }
      t[i].tag = t[j].tag = m[2] ? 'details' : 'div'; // foldable: a native disclosure, no script
      if (m[2] === '+') t[i].attrSet('open', '');
      t[i].attrJoin('class', `markdown-alert markdown-alert-${kind}`);

      // Drop the marker and re-tokenize what's left of the first paragraph.
      inline.content = inline.content.replace(ALERT, '');
      inline.children = [];
      state.md.inline.parse(inline.content, state.md, state.env, inline.children);
      if (!inline.content.trim()) t[i + 1].hidden = t[i + 3].hidden = true;

      const title = new state.Token('alert_title', '', 0);
      title.block = true;
      title.level = t[i].level + 1;
      title.meta = { title: caption, fold: !!m[2] };
      t.splice(i + 1, 0, title);
    }
  });
  md.renderer.rules.alert_title = (tokens, idx) => {
    const { title, fold } = tokens[idx].meta as { title: string; fold: boolean };
    const tag = fold ? 'summary' : 'p';
    return `<${tag} class="markdown-alert-title">${md.utils.escapeHtml(title)}</${tag}>\n`;
  };
}

/** GitHub's heading slug (github-slugger): lowercase, drop punctuation/symbols, spaces → "-". */
export function slugify(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-');
}

/**
 * Heading ids, GitHub-style: `user-content-<slug>`, duplicates `-1`, `-2`… The prefix (GitHub's
 * too) keeps ids from clobbering DOM globals — e.g. "# Title" → "title" would shadow
 * document.title lookups, and DOMPurify would strip it, breaking the trusted-path tripwire.
 * `[x](#slug)` links resolve through the prefix in links.ts.
 */
export function headingIds(md: Parser): void {
  md.core.ruler.after('inline', 'heading_ids', (state) => {
    const seen = new Map<string, number>();
    const t = state.tokens;
    for (let i = 0; i + 1 < t.length; i++) {
      if (t[i].type !== 'heading_open') continue;
      const text = (t[i + 1].children ?? []).filter((c) => c.type === 'text' || c.type === 'code_inline').map((c) => c.content).join('');
      const base = slugify(text);
      let slug = base;
      while (seen.has(slug)) {
        const n = seen.get(base)! + 1;
        seen.set(base, n);
        slug = `${base}-${n}`;
      }
      seen.set(slug, 0);
      t[i].attrSet('id', `user-content-${slug}`);
    }
  });
}

/**
 * Image src → the host's image server (Task 30). Web images (http/https/data) and fragments stay as written; every
 * file reference — relative, root-relative, `C:\…`, `file:///…`, `\\host…`, `//host…` — goes to one URL carrying
 * the document's base (env.base: its folder under the root's host) and the href exactly as written. The host decides:
 * inside the root / trusted → served; outside → placeholder with Load / Trust; network → never.
 * Without a base (no host: tests, welcome page), images stay as written.
 */
export function relativeImages(md: Parser): void {
  const image = md.renderer.rules.image!;
  md.renderer.rules.image = (tokens, idx, options, env, self) => {
    const t = tokens[idx];
    const src = t.attrGet('src');
    if (env?.base && src) t.attrSet('src', rebase(String(src), String(env.base)));
    return image(tokens, idx, options, env, self);
  };
}

const WEB = /^(?:https?:|data:|#)/i;
/** The host's image server (Platforms/Windows/WebViewGuard.ServeLocalImage). */
export const LOCAL_IMAGES = 'https://mdv-local.example/i';

export const rebase = (src: string, base: string): string =>
  WEB.test(src) ? src : `${LOCAL_IMAGES}?b=${encodeURIComponent(base)}&h=${encodeURIComponent(src)}`;
