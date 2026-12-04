/**
 * The STRICT math channel (spec/SPEC-math.md): MathJax 3, TeX in, SVG out. Loaded lazily — this module
 * is its own chunk, fetched the first time strict mode is used, so the fast channel pays nothing.
 *
 * Safety, as for KaTeX's trust:false:
 *  * the `html` package (\href \class \style \cssId \data) is not loaded, nor `autoload` / `require`, which
 *    could pull it in — those macros are undefined and render as errors;
 *  * MathJax's Safe extension filters any URL / class / id / style that still gets through;
 *  * and the output is checked once more: no <a>, no href, no event attributes, no foreignObject.
 * SVG output embeds its glyphs: no font files, nothing for the CSP to allow beyond inline styles.
 */
import { mathjax } from 'mathjax-full/js/mathjax.js';
import { TeX } from 'mathjax-full/js/input/tex.js';
import { SVG } from 'mathjax-full/js/output/svg.js';
import { browserAdaptor } from 'mathjax-full/js/adaptors/browserAdaptor.js';
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js';
import { SafeHandler } from 'mathjax-full/js/ui/safe/SafeHandler.js';
import 'mathjax-full/js/input/tex/base/BaseConfiguration.js';
import 'mathjax-full/js/input/tex/ams/AmsConfiguration.js';
import 'mathjax-full/js/input/tex/newcommand/NewcommandConfiguration.js';
import 'mathjax-full/js/input/tex/noundefined/NoUndefinedConfiguration.js';
import 'mathjax-full/js/input/tex/boldsymbol/BoldsymbolConfiguration.js';
import 'mathjax-full/js/input/tex/braket/BraketConfiguration.js';
import 'mathjax-full/js/input/tex/cancel/CancelConfiguration.js';
import 'mathjax-full/js/input/tex/color/ColorConfiguration.js';
import 'mathjax-full/js/input/tex/mathtools/MathtoolsConfiguration.js';
import 'mathjax-full/js/input/tex/textmacros/TextMacrosConfiguration.js';
import 'mathjax-full/js/input/tex/mhchem/MhchemConfiguration.js';

export const PACKAGES = ['base', 'ams', 'newcommand', 'noundefined', 'boldsymbol', 'braket', 'cancel', 'color', 'mathtools', 'textmacros', 'mhchem'];

const adaptor = browserAdaptor();
SafeHandler(RegisterHTMLHandler(adaptor));
const doc = mathjax.document(document, {
  InputJax: new TeX({ packages: PACKAGES, maxMacros: 1000, maxBuffer: 5 * 1024 }), // bounded \newcommand recursion
  OutputJax: new SVG({ fontCache: 'local' }),
  safeOptions: { allow: { URLs: 'none', classes: 'safe', cssIDs: 'safe', styles: 'safe' } },
});

/** Defence in depth: whatever MathJax produced, no links, scripts, handlers, embedded HTML or odd colours survive. */
function scrub(el: Element): void {
  for (const bad of el.querySelectorAll('a, script, foreignObject, iframe, object')) bad.replaceWith(...bad.childNodes);
  for (const node of [el, ...el.querySelectorAll('*')]) {
    for (const attr of [...node.attributes]) {
      // href: only <use> pointing at a glyph defined in this same SVG ("#id") — that is how MathJax draws
      // every character; removing those made all glyphs invisible (caught by a screenshot, not jsdom).
      if (/^on/i.test(attr.name)) node.removeAttribute(attr.name);
      else if (/href$/i.test(attr.name)) {
        if (!(node.localName === 'use' && /^#[\w.:-]+$/.test(attr.value))) node.removeAttribute(attr.name);
      }
      // \color values land in fill/stroke: only plain colours (no url(), no declarations smuggled in).
      else if (/^(fill|stroke|color|mathcolor|mathbackground)$/i.test(attr.name) && /url\(|[;:]/i.test(attr.value)) node.removeAttribute(attr.name);
    }
  }
}

/** TeX → an element (mjx-container with an SVG). Errors render in place, never throw. */
export function texToElement(tex: string, display: boolean): Element {
  doc.reset(); // per-call state only; the SVG font cache stays local to each formula
  const node = doc.convert(tex, { display }) as Element;
  scrub(node);
  return node;
}
