/**
 * Task 82: mermaid itself — imported only by diagram.ts's dynamic import(), so it's a chunk of its own, loaded the first
 * time a document has a diagram. Locked down: securityLevel 'strict' (labels encoded, no click callbacks), no HTML
 * labels (no foreignObject), the security keys out of reach of a diagram's %%{init}%% directive, and the SVG through a
 * DOMPurify instance of its own (SVG profile) before it touches the page — links removed too: a diagram never navigates.
 */
import mermaid from 'mermaid';
import createDOMPurify from 'dompurify';

const purify = createDOMPurify(window);
let configured = '';
let n = 0;

export async function draw(source: string, theme: 'default' | 'dark' | 'neutral'): Promise<DocumentFragment> {
  if (configured !== theme) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      htmlLabels: false,
      flowchart: { htmlLabels: false },
      theme,
      fontFamily: '"Segoe UI", system-ui, sans-serif', // installed: nothing fetched
      suppressErrorRendering: true,
      maxTextSize: 100_000,
      maxEdges: 2_000,
      // mermaid's defaults plus what must not change per diagram
      secure: ['secure', 'securityLevel', 'startOnLoad', 'maxTextSize', 'suppressErrorRendering', 'maxEdges', 'htmlLabels', 'dompurifyConfig', 'fontFamily'],
    });
    configured = theme;
  }
  const { svg } = await mermaid.render(`mdv-mermaid-${++n}`, source);
  return purify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    ADD_TAGS: ['style'], // the diagram's own styles, scoped to its id
    FORBID_TAGS: ['a', 'foreignObject', 'script', 'image', 'use'],
    RETURN_DOM_FRAGMENT: true,
  }) as DocumentFragment;
}
