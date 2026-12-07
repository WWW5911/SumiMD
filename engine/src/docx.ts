/**
 * Export ▸ Word (Task 30d), the page's half: the rendered document as a small block model the host writes as OOXML
 * (no library). Everything is read from the DOM the reader sees — so what's exported is what's shown: images the
 * preview refused aren't in it, math comes as KaTeX's MathML (the host makes it a Word equation) and, where the host
 * can't, as a picture of the rendered formula (rect, measured in the page's shot layout).
 */
export interface DRun {
  t?: string;
  b?: 1; i?: 1; s?: 1; code?: 1; mark?: 1; sup?: 1; sub?: 1; br?: 1;
  href?: string;
  color?: string; // #rrggbb (code tokens, light theme)
  math?: { mathml: string; tex: string; display?: 1; rect: Rect };
  img?: { src: string; alt: string; rect: Rect };
}
export interface Rect { x: number; y: number; w: number; h: number }
export interface DPara {
  k: 'p';
  style: string; // Normal | Heading1-6 | Code | Quote | Meta | Rule | Term | Definition | Caption
  runs: DRun[];
  quote?: number;
  list?: { num: number; level: number };
  alert?: string; // #rrggbb (bar + tint)
  bookmark?: string;
  align?: 'center';
}
export interface DTable { k: 'table'; cols: string[]; rows: DRun[][][]; header: number; quote?: number }
export interface DDoc { title: string; lists: { ordered: boolean }[]; blocks: (DPara | DTable)[] }

/** Light-theme value of a token (Word pages are white), whatever the app's scheme is. */
function lightTokens(doc: Document): (name: string) => string {
  const base = new Map<string, string>();
  for (const sheet of doc.styleSheets) {
    let rules: CSSRuleList;
    try { rules = sheet.cssRules; } catch { continue; }
    for (const r of rules) {
      if (r instanceof CSSStyleRule && r.selectorText === ':root') for (const n of r.style) if (n.startsWith('--')) base.set(n, r.style.getPropertyValue(n).trim());
    }
  }
  return (n) => base.get(n) ?? '';
}

const TOK: [RegExp, string][] = [
  [/\btok-(keyword|operatorKeyword|controlKeyword|modifier)\b/, '--syn-keyword'],
  [/\btok-(string2?|inserted|character|regexp)\b/, '--syn-string'],
  [/\btok-(number|bool|atom|literal)\b/, '--syn-number'],
  [/\btok-comment\b/, '--syn-comment'],
  [/\btok-(typeName|className|namespace|propertyName)\b/, '--syn-type'],
  [/\btok-(definition|function|macroName|labelName)\b/, '--syn-def'],
  [/\btok-(meta|punctuation|operator)\b/, '--syn-meta'],
  [/\btok-(invalid|deleted)\b/, '--syn-invalid'],
];
const ALERTS: Record<string, string> = { note: '--alert-note', tip: '--alert-tip', important: '--alert-important', warning: '--alert-warning', caution: '--alert-caution' };

export function docxModel(root: Element, title: string, doc: Document = document): DDoc {
  const token = lightTokens(doc);
  const hex = (v: string) => (/^#[0-9a-f]{6}$/i.test(v) ? v : /^#[0-9a-f]{3}$/i.test(v) ? '#' + [...v.slice(1)].map((c) => c + c).join('') : undefined);
  const rect = (e: Element): Rect => {
    const r = e.getBoundingClientRect();
    return { x: Math.floor(r.left + scrollX), y: Math.floor(r.top + scrollY), w: Math.ceil(r.width), h: Math.ceil(r.height) };
  };
  const out: DDoc = { title, lists: [], blocks: [] };
  const para = (p: Omit<DPara, 'k'>) => { if (p.runs.length || p.style === 'Rule') out.blocks.push({ k: 'p', ...p }); };

  type Fmt = Omit<DRun, 't' | 'br' | 'math' | 'img'>;
  const runs = (node: Node, fmt: Fmt = {}, acc: DRun[] = []): DRun[] => {
    for (const c of node.childNodes) {
      if (c.nodeType === 3) {
        const t = c.textContent ?? '';
        if (t) acc.push({ t, ...fmt });
        continue;
      }
      if (!(c instanceof Element)) continue;
      const tag = c.tagName.toLowerCase();
      const cls = c.getAttribute('class') ?? '';
      if (c.matches('.katex-display')) continue; // display math is its own paragraph
      if (c.matches('.katex')) {
        acc.push({ math: { mathml: c.querySelector('.katex-mathml math')?.outerHTML ?? '', tex: c.querySelector('annotation')?.textContent?.trim() ?? c.textContent ?? '', rect: rect(c) } });
        continue;
      }
      if (c.matches('.mdv-math')) { // strict channel (MathJax SVG): no MathML here → a picture
        acc.push({ math: { mathml: '', tex: c.getAttribute('data-tex') ?? '', rect: rect(c) } });
        continue;
      }
      if (tag === 'img') {
        if (!(c as HTMLImageElement).hidden) acc.push({ img: { src: (c as HTMLImageElement).src, alt: c.getAttribute('alt') ?? '', rect: rect(c) } });
        continue;
      }
      if (tag === 'br') { acc.push({ br: 1 }); continue; }
      if (tag === 'input' && (c as HTMLInputElement).type === 'checkbox') { acc.push({ t: (c as HTMLInputElement).checked ? '☒ ' : '☐ ', ...fmt }); continue; }
      if (c.matches('.img-blocked, .code-copy, .code-head, .fm-sep, .rv-del, .rv-fold')) continue;
      const f: Fmt = { ...fmt };
      if (tag === 'strong' || tag === 'b') f.b = 1;
      if (tag === 'em' || tag === 'i') f.i = 1;
      if (tag === 'del' || tag === 's') f.s = 1;
      if (tag === 'code' || tag === 'kbd') f.code = 1;
      if (tag === 'mark') f.mark = 1;
      if (tag === 'sup') f.sup = 1;
      if (tag === 'sub') f.sub = 1;
      if (tag === 'a') {
        const h = c.getAttribute('href') ?? '';
        if (/^(https?:|mailto:)/i.test(h) || h.startsWith('#')) f.href = h;
      }
      for (const [re, v] of TOK) if (re.test(cls)) f.color = hex(token(v));
      runs(c, f, acc);
    }
    return acc;
  };
  const trim = (rs: DRun[]) => {
    while (rs.length && rs[0].t !== undefined && !rs[0].t.trim()) rs.shift();
    while (rs.length && rs[rs.length - 1].t !== undefined && !rs[rs.length - 1].t!.trim()) rs.pop();
    if (rs[0]?.t) rs[0] = { ...rs[0], t: rs[0].t.replace(/^\s+/, '') };
    const l = rs.length - 1;
    if (rs[l]?.t) rs[l] = { ...rs[l], t: rs[l].t!.replace(/\s+$/, '') };
    return rs;
  };

  const block = (el: Element, ctx: { quote: number; alert?: string }) => {
    const tag = el.tagName.toLowerCase();
    if (el.matches('.review-bar, .review-deleted, .review-moved-from, .review-added-mark, .rv-del, .rv-fold')) return; // Task 42 / 63 / 68 review UI, not content
    if (el.matches('.md-block')) { for (const c of el.children) block(c, ctx); return; }
    if (el.matches('.katex-display, .katex-block, .mdv-math-block')) {
      const k = el.querySelector('.katex') ?? el;
      return para({ style: 'Normal', align: 'center', quote: ctx.quote || undefined, runs: [{ math: { mathml: k.querySelector('.katex-mathml math')?.outerHTML ?? '', tex: k.querySelector('annotation')?.textContent?.trim() ?? el.getAttribute('data-tex') ?? '', display: 1, rect: rect(el) } }] });
    }
    if (/^h[1-6]$/.test(tag)) return para({ style: `Heading${tag[1]}`, runs: trim(runs(el)), bookmark: el.id || undefined, quote: ctx.quote || undefined });
    if (tag === 'p') {
      if (el.matches('.markdown-alert-title')) return para({ style: 'Normal', runs: [{ t: (el.textContent ?? '').trim().toUpperCase(), b: 1, color: ctx.alert }], quote: ctx.quote || undefined, alert: ctx.alert });
      return para({ style: 'Normal', runs: trim(runs(el)), quote: ctx.quote || undefined, alert: ctx.alert });
    }
    if (el.matches('.markdown-alert')) {
      const kind = /markdown-alert-(\w+)/.exec(el.className)?.[1] ?? 'note';
      const color = hex(token(ALERTS[kind] ?? '--alert-note')) ?? '#6b665d';
      for (const c of el.children) block(c, { quote: ctx.quote, alert: color });
      return;
    }
    if (tag === 'blockquote') { for (const c of el.children) block(c, { ...ctx, quote: ctx.quote + 1 }); return; }
    if (tag === 'ul' || tag === 'ol') return list(el, 0, ctx);
    // Task 82: a drawn diagram → a picture of it (the host captures the rect, as for strict math); not drawn → its source.
    const diagram = el.matches('.mermaid-block[data-state="done"]') ? el.querySelector('.mermaid-diagram svg') : null;
    if (diagram) return para({ style: 'Normal', align: 'center', quote: ctx.quote || undefined, runs: [{ img: { src: '', alt: 'diagram', rect: rect(diagram) } }] });
    if (el.matches('.code-block, pre')) { // the header (language tag, Copy) isn't content
      const code = el.querySelector('pre code') ?? el.querySelector('pre') ?? el;
      // One paragraph per line, the token colours kept.
      let line: DRun[] = [];
      const flush = () => { para({ style: 'Code', runs: line.length ? line : [{ t: '' }], quote: ctx.quote || undefined }); line = []; };
      for (const r of runs(code, { code: 1 })) {
        const parts = (r.t ?? '').split('\n');
        parts.forEach((p, n) => { if (n) flush(); if (p) line.push({ ...r, t: p }); });
      }
      if (line.length) flush();
      return;
    }
    if (tag === 'table') {
      const head = el.querySelectorAll('thead tr').length;
      const rows = [...el.querySelectorAll('tr')].map((tr) => [...tr.children].map((td) => trim(runs(td, td.tagName === 'TH' ? { b: 1 } : {}))));
      const align = [...(el.querySelector('tr')?.children ?? [])].map((c) => (c as HTMLElement).style.textAlign || c.getAttribute('align') || '');
      out.blocks.push({ k: 'table', cols: align, rows, header: head, quote: ctx.quote || undefined });
      return;
    }
    if (tag === 'hr') return para({ style: 'Rule', runs: [] });
    if (tag === 'dl') {
      for (const c of el.children) {
        if (c.matches('.front-matter') || el.matches('.front-matter')) break;
        if (c.tagName === 'DT') para({ style: 'Term', runs: trim(runs(c)), quote: ctx.quote || undefined });
        if (c.tagName === 'DD') para({ style: 'Definition', runs: trim(runs(c)), quote: ctx.quote || undefined });
      }
      if (el.matches('.front-matter')) {
        const meta = [...el.querySelectorAll(':scope > div')].map((d) => `${d.querySelector('dt')?.textContent ?? ''}: ${d.querySelector('dd')?.textContent ?? ''}`);
        para({ style: 'Meta', runs: [{ t: meta.join('   ·   ') }] });
      }
      return;
    }
    if (el.matches('section.footnotes')) {
      para({ style: 'Rule', runs: [] });
      for (const c of el.children) block(c, ctx);
      return;
    }
    if (tag === 'figure' || tag === 'div' || tag === 'section' || tag === 'nav' || tag === 'article') {
      for (const c of el.children) block(c, ctx);
      return;
    }
    // Anything else with text: a plain paragraph.
    const rs = trim(runs(el));
    if (rs.length) para({ style: 'Normal', runs: rs, quote: ctx.quote || undefined });
  };

  const list = (el: Element, level: number, ctx: { quote: number; alert?: string }) => {
    const num = out.lists.push({ ordered: el.tagName === 'OL' }) - 1;
    for (const li of el.children) {
      if (li.tagName !== 'LI') continue;
      const own: DRun[] = [];
      let first = true;
      for (const c of li.childNodes) {
        if (c instanceof Element && (c.tagName === 'UL' || c.tagName === 'OL')) {
          if (own.length) { para({ style: 'Normal', runs: trim(own.splice(0)), list: { num, level }, quote: ctx.quote || undefined }); first = false; }
          list(c, Math.min(level + 1, 8), ctx);
        } else if (c instanceof Element && c.tagName === 'P') {
          if (own.length) own.push({ br: 1 });
          runs(c, {}, own);
        } else if (c instanceof Element && c.matches('.code-block, pre, blockquote, table, .katex-display')) {
          if (own.length) { para({ style: 'Normal', runs: trim(own.splice(0)), list: first ? { num, level } : undefined, quote: ctx.quote || undefined }); first = false; }
          block(c, { ...ctx, quote: ctx.quote + 1 });
        } else runs({ childNodes: [c] } as unknown as Node, {}, own); // the node itself, its own formatting included
      }
      if (own.length) para({ style: 'Normal', runs: trim(own), list: first ? { num, level } : undefined, quote: ctx.quote || undefined });
    }
  };

  for (const c of root.children) block(c, { quote: 0 });
  return out;
}
