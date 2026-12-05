/**
 * The STRICT math channel (spec/SPEC-math.md): MathJax 3, TeX in, SVG out. Loaded lazily — this module
 * is its own chunk, fetched the first time strict mode is used, so the fast channel pays nothing.
 *
 * Packages: every TeX extension MathJax ships, bundled (AllPackages) — the equivalent of the combined
 * build's autoload, which here could not work: autoload / \require fetch extension code at run time, which
 * this app has no loader for and the CSP forbids. \require{…} is therefore a no-op macro (everything it
 * could ask for is already here). Left out: `setoptions` (lets a document change parser options) and
 * `noerrors` (would hide errors). Equations are numbered AMS-style (\label / \eqref work).
 *
 * Safety (the html package — \href \class \style \cssId \data — is on, as asked for documents that use it):
 *  * MathJax's Safe extension: URLs http/https only, classes / ids / data must be mjx-*, styles from its
 *    safe list (colours, borders, padding, sizes; no url());
 *  * and the output is checked once more: links only to http(s), no scripts, handlers, embedded HTML or
 *    odd colours; glyph references only to "#id" in the same SVG. A link click goes through links.ts → the
 *    host's LinkPolicy, like any other link.
 * SVG output embeds its glyphs: no font files, nothing for the CSP to allow beyond inline styles.
 */
import { mathjax } from 'mathjax-full/js/mathjax.js';
import { TeX } from 'mathjax-full/js/input/tex.js';
import { SVG } from 'mathjax-full/js/output/svg.js';
import { browserAdaptor } from 'mathjax-full/js/adaptors/browserAdaptor.js';
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js';
import { SafeHandler } from 'mathjax-full/js/ui/safe/SafeHandler.js';
import { AssistiveMmlHandler } from 'mathjax-full/js/a11y/assistive-mml.js';
import { AllPackages } from 'mathjax-full/js/input/tex/AllPackages.js';

export const PACKAGES = AllPackages.filter((p) => !['setoptions', 'noerrors', 'require', 'autoload'].includes(p));

const adaptor = browserAdaptor();
// Task 52: each formula also carries hidden MathML (mjx-assistive-mml) that screen readers read; the SVG is aria-hidden.
AssistiveMmlHandler(SafeHandler(RegisterHTMLHandler(adaptor)));
const tex = new TeX({
  packages: PACKAGES,
  tags: 'ams',
  macros: { require: ['', 1] }, // \require{x}: the extension is already bundled
  maxMacros: 1000, // bounded \newcommand recursion
  maxBuffer: 5 * 1024,
});
const doc = mathjax.document(document, {
  InputJax: tex,
  OutputJax: new SVG({ fontCache: 'local' }),
  safeOptions: {
    allow: { URLs: 'safe', classes: 'safe', cssIDs: 'safe', styles: 'safe' },
    safeProtocols: { http: true, https: true, file: false, javascript: false, data: false },
  },
});

/** Start of a document's typesetting: labels and equation numbers are per document (\eqref, (1), (2)…). */
export function resetDocument(): void {
  tex.reset();
}

/** Defence in depth: whatever MathJax produced, no links, scripts, handlers, embedded HTML or odd colours survive. */
function scrub(el: Element): void {
  for (const bad of el.querySelectorAll('script, foreignObject, iframe, object')) bad.replaceWith(...bad.childNodes);
  // \href: keep the link only for http(s), as a plain href (links.ts and the host's LinkPolicy take it from there).
  for (const a of el.querySelectorAll('a')) {
    const url = a.getAttribute('href') ?? a.getAttribute('xlink:href') ?? '';
    if (/^https?:\/\//i.test(url)) {
      a.removeAttribute('xlink:href');
      a.setAttribute('href', url);
      a.setAttribute('data-mdv-link', '');
    } else {
      a.replaceWith(...a.childNodes);
    }
  }
  for (const node of [el, ...el.querySelectorAll('*')]) {
    for (const attr of [...node.attributes]) {
      // href: only <use> pointing at a glyph defined in this same SVG ("#id") — that is how MathJax draws
      // every character; removing those made all glyphs invisible (caught by a screenshot, not jsdom).
      if (/^on/i.test(attr.name)) node.removeAttribute(attr.name);
      else if (/href$/i.test(attr.name)) {
        const glyph = node.localName === 'use' && /^#[\w.:-]+$/.test(attr.value);
        const link = node.localName === 'a' && attr.name === 'href' && /^https?:\/\//i.test(attr.value);
        if (!glyph && !link) node.removeAttribute(attr.name);
      }
      // \color values land in fill/stroke: only plain colours (no url(), no declarations smuggled in).
      else if (/^(fill|stroke|color|mathcolor|mathbackground)$/i.test(attr.name) && /url\(|[;:]/i.test(attr.value)) node.removeAttribute(attr.name);
    }
  }
}

/** TeX → an element (mjx-container with an SVG). Errors render in place, never throw. */
export function texToElement(source: string, display: boolean): Element {
  doc.reset(); // per-call state only; the SVG font cache stays local to each formula
  const node = doc.convert(source, { display }) as Element;
  scrub(node);
  return node;
}
