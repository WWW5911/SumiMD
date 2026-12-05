import type { MarkdownIt as Parser } from 'markdown-it';
import { slugify } from './syntax';

// Task 51: Obsidian syntax, read-only.
//   [[note]]  [[note#Heading]]  [[note#^block]] / [[note^block]]  [[note|alias]]  [[#Heading]] (this note)
//   ![[note]] / ![[note#Heading]] / ![[note^block]] → an embed placeholder the host fills (embeds.ts)
//   ![[pic.png]] / ![[pic.png|200]] → an image (the host finds a bare name anywhere under the root)
//   #tag → a tag chip;  "text ^block-id" at the end of a paragraph → that paragraph's id ("^block-id")
// Names are resolved by the host (WikiLinks.cs), never here: the engine only says what was written.

const MD_EXT = /\.(md|markdown|mdown|mkd|txt)$/i;
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif|bmp|ico|svg)$/i;

export interface WikiRef { name: string; sub: string; block: boolean; alias: string | null }

/** "note#Heading|alias" → its parts. */
export function parseWiki(inner: string): WikiRef {
  const bar = inner.indexOf('|');
  const target = bar < 0 ? inner : inner.slice(0, bar);
  const alias = bar < 0 ? null : inner.slice(bar + 1).trim();
  const m = /^([^#^]*)(#\^|#|\^)?(.*)$/.exec(target)!;
  return { name: m[1].trim(), sub: m[2] ? m[3].trim() : '', block: m[2] === '#^' || m[2] === '^', alias };
}

const encodePath = (p: string) => encodeURI(p).replace(/\?/g, '%3F').replace(/#/g, '%23');

/** Where a wikilink points, as a relative href (the host re-resolves the name; this is for hover / copy). */
export function wikiHref(ref: WikiRef): string {
  const file = ref.name && !MD_EXT.test(ref.name) && !IMAGE_EXT.test(ref.name) ? `${ref.name}.md` : ref.name;
  const frag = ref.sub ? `#${ref.block ? `^${ref.sub}` : `user-content-${slugify(ref.sub)}`}` : '';
  return encodePath(file) + frag;
}

const TAG = /^#([\p{L}\p{N}_/-]+)/u;
const BLOCK_ID = /[ \t]\^([A-Za-z0-9-]+)$/;

export function wikilinks(md: Parser): void {
  const esc = md.utils.escapeHtml;

  md.inline.ruler.before('link', 'wikilink', (state, silent) => {
    const src = state.src;
    let pos = state.pos;
    const embed = src.charCodeAt(pos) === 0x21; // !
    if (embed) pos++;
    if (src.charCodeAt(pos) !== 0x5b || src.charCodeAt(pos + 1) !== 0x5b) return false;
    const end = src.indexOf(']]', pos + 2);
    const inner = end < 0 ? '' : src.slice(pos + 2, end);
    if (!inner.trim() || /[[\]\n]/.test(inner)) return false;
    if (!silent) {
      const ref = parseWiki(inner);
      if (embed && IMAGE_EXT.test(ref.name)) {
        const size = /^(\d+)(?:x(\d+))?$/.exec(ref.alias ?? '');
        const img = state.push('image', 'img', 0);
        img.attrs = [['src', encodePath(ref.name)], ['alt', '']];
        if (size) { img.attrSet('width', size[1]); if (size[2]) img.attrSet('height', size[2]); }
        const alt = new state.Token('text', '', 0);
        alt.content = size ? ref.name : (ref.alias ?? ref.name);
        img.children = [alt];
        img.content = alt.content;
      } else if (embed) {
        const t = state.push('wiki_embed', 'span', 0);
        t.meta = { ...ref };
      } else {
        const open = state.push('link_open', 'a', 1);
        open.attrs = [['href', ref.name ? wikiHref(ref) : wikiHref({ ...ref, name: '' })], ['class', 'wikilink']];
        if (ref.name) open.attrSet('data-wiki', ref.name);
        const text = state.push('text', '', 0);
        text.content = ref.alias || (ref.name && ref.sub ? `${ref.name} > ${ref.sub}` : ref.name || ref.sub);
        state.push('link_close', 'a', -1);
      }
    }
    state.pos = end + 2;
    return true;
  });

  md.renderer.rules.wiki_embed = (tokens, idx) => {
    const ref = tokens[idx].meta as unknown as WikiRef;
    const label = ref.name + (ref.sub ? (ref.block ? ` ^${ref.sub}` : ` > ${ref.sub}`) : '');
    return `<span class="wiki-embed" data-name="${esc(ref.name)}" data-sub="${esc(ref.sub)}"${ref.block ? ' data-block=""' : ''}>${esc(label)}</span>`;
  };

  // #tag: after a space / line start, not all digits ("#12" is an issue number), not inside a word ("C#").
  md.inline.ruler.push('tag', (state, silent) => {
    if (state.src.charCodeAt(state.pos) !== 0x23) return false;
    if (state.pos > 0 && !/\s/.test(state.src[state.pos - 1])) return false;
    const m = TAG.exec(state.src.slice(state.pos, state.pos + 200));
    if (!m || /^[\d/-]+$/.test(m[1])) return false;
    if (!silent) state.push('tag', 'span', 0).content = m[1];
    state.pos += m[0].length;
    return true;
  });
  md.renderer.rules.tag = (tokens, idx) => `<span class="tag">#${esc(tokens[idx].content)}</span>`;

  // "… ^id" ending a paragraph: Obsidian's block reference target.
  md.core.ruler.after('inline', 'block_ids', (state) => {
    const t = state.tokens;
    for (let i = 1; i + 1 < t.length; i++) {
      if (t[i].type !== 'inline' || t[i - 1].type !== 'paragraph_open' || t[i - 1].hidden) continue;
      const kids = t[i].children ?? [];
      const last = kids[kids.length - 1];
      const m = last?.type === 'text' ? BLOCK_ID.exec(last.content) : null;
      if (!m) continue;
      last.content = last.content.slice(0, m.index);
      t[i - 1].attrSet('id', `^${m[1]}`);
    }
  });
}
