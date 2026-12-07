import { blockSpan, type Doc } from './copy';

/**
 * Copy for Office (Task 48): the selected blocks — or the whole document — as clean HTML with inline styles only
 * (Word / Outlook / Teams ignore stylesheets and classes): the light palette (Office pages are white), code token
 * colours inline, tables with real borders, alerts as tinted boxes, formulas as MathML (Word turns it into native,
 * editable equations) or — strict mode, MathJax SVG — a picture with the TeX as its text. No class, no id, no script;
 * local images stay as their mdv-local URL for the host to inline as data: (nothing outside is referenced).
 */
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

/** Light-theme token values, whatever the app's scheme (the base :root rule, not the dark media one). */
function lightTokens(doc: Document): (name: string, fallback: string) => string {
  const base = new Map<string, string>();
  for (const sheet of doc.styleSheets) {
    let rules: CSSRuleList;
    try { rules = sheet.cssRules; } catch { continue; }
    for (const r of rules) if (r instanceof CSSStyleRule && r.selectorText === ':root') for (const n of r.style) base.set(n, r.style.getPropertyValue(n).trim());
  }
  return (n, fallback) => (/^#[0-9a-f]{3,8}$/i.test(base.get(n) ?? '') ? base.get(n)! : fallback);
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const tint = (hex: string) => {
  const c = hex.length === 4 ? hex.slice(1).split('').map((x) => x + x) : [hex.slice(1, 3), hex.slice(3, 5), hex.slice(5, 7)];
  return '#' + c.map((x) => Math.round(255 - (255 - parseInt(x, 16)) * 0.1).toString(16).padStart(2, '0')).join('');
};
const svgData = (svg: string) => 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));

export function officeHtml(doc: Doc, selection: Range | null, d: Document = document): { html: string; text: string } {
  const token = lightTokens(d);
  const ink = token('--fg', '#1f1d1a');
  const muted = token('--muted', '#6b665d');
  const rule = token('--rule', '#d9d3c7');
  const accent = token('--accent', '#0b6b61');
  const codeBg = token('--code-bg', '#f1ede5');
  const blocks = [...doc.root.children].filter((c) => c.classList.contains('md-block'));
  const span = selection && !selection.collapsed ? blockSpan(selection, doc) : null;
  const chosen = span ? blocks.slice(span[0], span[1] + 1) : blocks;

  const mathml = (k: Element, display: boolean): string => {
    const m = k.querySelector('.katex-mathml math');
    if (!m) return '';
    const c = m.cloneNode(true) as Element;
    for (const a of c.querySelectorAll('annotation, annotation-xml')) a.remove(); // the TeX would show as text
    const sem = c.querySelector('semantics');
    if (sem) sem.replaceWith(...sem.childNodes);
    c.setAttribute('xmlns', 'http://www.w3.org/1998/Math/MathML');
    if (display) c.setAttribute('display', 'block');
    return c.outerHTML;
  };

  const node = (n: Node): string => {
    if (n.nodeType === 3) return esc(n.textContent ?? '');
    if (!(n instanceof Element)) return '';
    const e = n;
    const tag = e.tagName.toLowerCase();
    const kids = () => [...e.childNodes].map(node).join('');
    if (e.matches('.review-bar, .review-deleted, .review-moved-from, .review-added-mark, .rv-del, .rv-fold, .img-blocked, .code-copy, .code-head, .fm-sep, .katex-html')) return '';
    if (e.matches('.katex-display')) {
      const k = e.querySelector('.katex');
      return k ? `<p style="text-align:center;margin:6pt 0">${mathml(k, true)}</p>` : '';
    }
    if (e.matches('.katex')) return mathml(e, false);
    if (e.matches('.mdv-math')) {
      const svg = e.querySelector('svg');
      const tex = e.getAttribute('data-tex') ?? '';
      return svg ? `<img alt="${esc(tex)}" src="${svgData(svg.outerHTML)}" style="vertical-align:middle">` : esc(tex);
    }
    if (e.matches('.mermaid-block[data-state="done"]')) { // Task 82: the drawn diagram as a picture
      const svg = e.querySelector('.mermaid-diagram svg');
      if (svg) {
        const w = Math.round(svg.getBoundingClientRect().width);
        return `<p style="text-align:center;margin:6pt 0"><img alt="diagram" src="${svgData(svg.outerHTML)}"${w ? ` width="${w}"` : ''}></p>`;
      }
    }
    if (e.matches('.code-block')) {
      const code = e.querySelector('pre code') ?? e.querySelector('pre');
      return `<pre style="font-family:Consolas,'Courier New',monospace;font-size:10pt;line-height:1.4;background:${token('--code-bg', '#f4f1ea')};padding:8pt;margin:0 0 8pt;white-space:pre-wrap">${code ? [...code.childNodes].map(node).join('') : ''}</pre>`;
    }
    if (e.matches('.markdown-alert')) {
      const kind = /markdown-alert-(\w+)/.exec(e.className)?.[1] ?? 'note';
      const color = token(ALERTS[kind] ?? '--alert-note', accent);
      return `<div style="border-left:3pt solid ${color};background:${tint(color)};padding:6pt 9pt;margin:0 0 8pt">${kids()}</div>`;
    }
    if (e.matches('.markdown-alert-title')) return `<p style="margin:0 0 3pt;font:bold 8.5pt 'Segoe UI',sans-serif;letter-spacing:.5pt;text-transform:uppercase;color:inherit">${kids()}</p>`;
    if (tag === 'span') {
      for (const [re, v] of TOK) if (re.test(e.className)) return `<span style="color:${token(v, ink)}">${kids()}</span>`;
      return kids();
    }
    switch (tag) {
      case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6': {
        const size = { h1: 22, h2: 17, h3: 14, h4: 12, h5: 11, h6: 10 }[tag];
        return `<${tag} style="font-family:'Segoe UI',sans-serif;font-size:${size}pt;color:${ink};margin:12pt 0 6pt">${kids()}</${tag}>`;
      }
      case 'p': return e.closest('li') ? kids() : `<p style="margin:0 0 8pt">${kids()}</p>`;
      case 'strong': case 'b': case 'em': case 'i': case 'del': case 's': case 'sub': case 'sup': case 'u':
        return `<${tag}>${kids()}</${tag}>`;
      case 'mark': return `<span style="background:#fde68a">${kids()}</span>`;
      case 'code': return e.closest('pre') ? kids() : `<code style="font-family:Consolas,'Courier New',monospace;background:${codeBg};padding:0 2pt">${kids()}</code>`;
      case 'kbd': return `<code style="font-family:Consolas,monospace;border:1px solid ${rule};padding:0 2pt">${kids()}</code>`;
      case 'a': {
        const h = e.getAttribute('href') ?? '';
        return /^(https?:|mailto:)/i.test(h) ? `<a href="${esc(h)}" style="color:${accent}">${kids()}</a>` : kids();
      }
      case 'br': return '<br>';
      case 'hr': return `<hr style="border:0;border-top:1px solid ${rule}">`;
      case 'ul': case 'ol': return `<${tag} style="margin:0 0 8pt">${kids()}</${tag}>`;
      case 'li': return `<li>${kids()}</li>`;
      case 'input': return (e as HTMLInputElement).type === 'checkbox' ? ((e as HTMLInputElement).checked ? '☒ ' : '☐ ') : '';
      case 'blockquote': return `<blockquote style="border-left:2pt solid ${rule};margin:0 0 8pt;padding-left:9pt;color:${muted}">${kids()}</blockquote>`;
      case 'table': return `<table style="border-collapse:collapse;margin:0 0 8pt;font-family:'Segoe UI',sans-serif;font-size:10pt">${kids()}</table>`;
      case 'thead': case 'tbody': case 'tr': return `<${tag}>${kids()}</${tag}>`;
      case 'th': case 'td': {
        const align = (e as HTMLElement).style.textAlign || e.getAttribute('align') || 'left';
        return `<${tag} style="border:1px solid ${rule};padding:3pt 7pt;text-align:${align}${tag === 'th' ? ';font-weight:bold;background:' + codeBg : ''}">${kids()}</${tag}>`;
      }
      case 'img': {
        const img = e as HTMLImageElement;
        if (img.hidden) return '';
        const w = Math.round(img.getBoundingClientRect().width || img.naturalWidth);
        return `<img src="${esc(img.src)}" alt="${esc(img.alt)}"${w ? ` width="${w}"` : ''}>`;
      }
      case 'dl': return e.matches('.front-matter')
        ? `<p style="margin:0 0 8pt;font:9pt 'Segoe UI',sans-serif;color:${muted}">${[...e.querySelectorAll(':scope > div')].map((r) => `${esc(r.querySelector('dt')?.textContent ?? '')}: ${esc(r.querySelector('dd')?.textContent ?? '')}`).join(' · ')}</p>`
        : `<dl style="margin:0 0 8pt">${kids()}</dl>`;
      case 'dt': return `<dt style="font-weight:bold">${kids()}</dt>`;
      case 'dd': return `<dd style="margin:0 0 4pt 18pt">${kids()}</dd>`;
      case 'section': return e.matches('.footnotes') ? `<div style="font-size:9pt;color:${muted};border-top:1px solid ${rule};margin-top:10pt;padding-top:4pt">${kids()}</div>` : kids();
      case 'script': case 'style': case 'svg': case 'button': return '';
      default: return kids(); // wrappers (div, figure, span…): their content only
    }
  };

  const body = chosen.map((b) => [...b.childNodes].map(node).join('')).join('\n');
  const html = `<div style="font-family:Georgia,'Sitka Text',serif;font-size:11pt;line-height:1.45;color:${ink}">${body}</div>`;
  const text = selection && !selection.collapsed ? selection.toString() : chosen.map((b) => (b as HTMLElement).innerText ?? b.textContent ?? '').join('\n\n');
  return { html, text };
}
