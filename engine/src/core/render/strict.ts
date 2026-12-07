/**
 * The STRICT math channel (spec/SPEC-math.md): MathJax 4 (Task 83; was 3.2.2), TeX in, SVG out. Loaded lazily — this module
 * is its own chunk, fetched the first time strict mode is used, so the fast channel pays nothing.
 *
 * Packages: every TeX extension MathJax ships, bundled (each package registers itself when imported; v4 has no
 * AllPackages list, so all of them are imported here) — the equivalent of the combined build's autoload, which here
 * could not work: autoload / \require fetch extension code at run time, which the CSP forbids. \require{…} is therefore a no-op macro (everything it
 * could ask for is already here). Left out: `setoptions` (lets a document change parser options) and
 * `noerrors` (would hide errors). Equations are numbered AMS-style (\label / \eqref work).
 *
 * Safety (the html package — \href \class \style \cssId \data — is on, as asked for documents that use it):
 *  * MathJax's Safe extension: URLs http/https only, classes / ids / data must be mjx-*, styles from its
 *    safe list (colours, borders, padding, sizes; no url());
 *  * and the output is checked once more: links only to http(s), no scripts, handlers, embedded HTML or
 *    odd colours; glyph references only to "#id" in the same SVG. A link click goes through links.ts → the
 *    host's LinkPolicy, like any other link.
 * SVG output embeds its glyphs: no font files, nothing for the CSP to allow beyond inline styles. MathJax 4's font
 * (New Computer Modern) keeps rarer glyph ranges in separate files it asks for while typesetting: they're bundled as
 * lazy chunks of this app and handed over through `mathjax.asyncLoad` — never fetched from anywhere else.
 */
import { mathjax } from '@mathjax/src/js/mathjax.js';
import { TeX } from '@mathjax/src/js/input/tex.js';
import { SVG } from '@mathjax/src/js/output/svg.js';
import { browserAdaptor } from '@mathjax/src/js/adaptors/browserAdaptor.js';
import { RegisterHTMLHandler } from '@mathjax/src/js/handlers/html.js';
import { SafeHandler } from '@mathjax/src/js/ui/safe/SafeHandler.js';
import { AssistiveMmlHandler } from '@mathjax/src/js/a11y/assistive-mml.js';
import { ConfigurationHandler } from '@mathjax/src/js/input/tex/Configuration.js';
import { MathJaxNewcmFont } from '@mathjax/mathjax-newcm-font/js/svg.js';

// Every TeX package registers itself on import (eager: they're the point of the strict channel).
import.meta.glob('/node_modules/@mathjax/src/mjs/input/tex/*/*Configuration.js', { eager: true });
const SKIP = ['setoptions', 'noerrors', 'require', 'autoload', 'texhtml']; // texhtml: raw HTML inside TeX — never
// Only packages for the TeX parser itself (text-base / textmacros belong to \text's own parser).
export const PACKAGES = [...ConfigurationHandler.keys()].filter((p) => !SKIP.includes(p) && ConfigurationHandler.get(p)?.parser === 'tex');

// The font's rarer glyph ranges: bundled lazy chunks, the only thing asyncLoad will ever hand out.
const RANGES = import.meta.glob('/node_modules/@mathjax/mathjax-newcm-font/mjs/svg/dynamic/*.js');
mathjax.asyncLoad = (name: string) => {
  const file = /[^/\\]+?(\.js)?$/.exec(name)?.[0].replace(/\.js$/, '') ?? '';
  const load = RANGES[`/node_modules/@mathjax/mathjax-newcm-font/mjs/svg/dynamic/${file}.js`];
  return load ? load() : Promise.reject(new Error(`not bundled: ${name}`));
};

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
  OutputJax: new SVG({ fontCache: 'local', fontData: MathJaxNewcmFont }),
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
      // data-latex (MathJax 4): a copy of the TeX on every node — not needed (the placeholder keeps the source) and it
      // would carry whatever the author typed (e.g. "javascript:") into the page's attributes.
      if (/^on/i.test(attr.name) || /^data-latex/i.test(attr.name)) node.removeAttribute(attr.name);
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

/** TeX → an element (mjx-container with an SVG). Errors render in place, never throw. Async: MathJax 4 may first
 *  load a glyph range of its font (a bundled chunk) — convertPromise retries the formula once it's there. */
export async function texToElement(source: string, display: boolean): Promise<Element> {
  doc.reset(); // per-call state only; the SVG font cache stays local to each formula
  const node = (await doc.convertPromise(source, { display })) as Element;
  scrub(node);
  return node;
}
