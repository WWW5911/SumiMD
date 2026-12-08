// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

// mermaid needs real layout (getBBox): its module is stubbed here; tools/e2e `mermaid-82` draws real diagrams.
const draw = vi.fn();
vi.mock('../src/core/render/mermaid-engine', () => ({ draw }));

import { renderDocument } from '../src/core';
import { bindDiagrams, isMermaid, renderDiagrams } from '../src/core/render/diagram';
import { docxModel } from '../src/docx';

window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {} })) as unknown as typeof window.matchMedia;
const svg = () => {
  const f = document.createDocumentFragment();
  f.append(document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
  return f;
};

describe('mermaid diagrams (Task 82)', () => {
  afterEach(() => { draw.mockReset(); document.body.replaceChildren(); });

  it('recognises mermaid fences only', () => {
    expect(isMermaid('mermaid')).toBe(true);
    expect(isMermaid('  Mermaid  {.x}')).toBe(true);
    expect(isMermaid('mermaidjs')).toBe(false);
    expect(isMermaid('js')).toBe(false);
  });

  it('renders a code block showing the source at once (never blank), then the drawing; the block keeps its source range', async () => {
    const md = '# A\n\n```mermaid\nflowchart LR\n  A --> B\n```\n\n```js\nx\n```\n';
    const { root, blocks } = renderDocument(md, 'fast');
    document.body.append(root);
    const box = root.querySelector<HTMLElement>('.mermaid-block')!;
    expect(box.dataset.state).toBe('pending');
    expect(box.querySelector('pre code')!.textContent).toBe('flowchart LR\n  A --> B\n');
    expect(box.classList.contains('code-block')).toBe(true); // the review's line diff (Task 64) applies unchanged
    expect(root.querySelectorAll('.mermaid-block')).toHaveLength(1); // the js fence stays code
    const fence = blocks.find((b) => b.type === 'fence' && b.tokens[0].info === 'mermaid')!;
    expect(md.slice(fence.sourceStart, fence.sourceEnd)).toBe('```mermaid\nflowchart LR\n  A --> B\n```'); // Copy as Markdown gives the fence
    draw.mockResolvedValue(svg());
    expect(await renderDiagrams(root)).toBe(1);
    expect(draw).toHaveBeenCalledWith('flowchart LR\n  A --> B\n', 'default');
    expect(box.dataset.state).toBe('done');
    expect(box.querySelector('.mermaid-diagram svg')).not.toBeNull();
    expect(await renderDiagrams(root)).toBe(0); // drawn once
  });

  it('a diagram that does not parse keeps its source and says why', async () => {
    const { root } = renderDocument('```mermaid\nflowchart LR\n  A -->\n```\n', 'fast');
    document.body.append(root);
    draw.mockRejectedValue(new Error('Parse error on line 2:\n...A -->\n------^'));
    await renderDiagrams(root);
    const box = root.querySelector<HTMLElement>('.mermaid-block')!;
    expect(box.dataset.state).toBe('error');
    expect(box.querySelector('.mermaid-error')!.textContent).toBe("This diagram can't be drawn: Parse error on line 2:");
    expect(box.querySelector('pre code')!.textContent).toContain('A -->');
  });

  it("draws what the author wrote, not the review's struck removed lines (Phase 10 checkpoint)", async () => {
    const { root } = renderDocument('```mermaid\nsequenceDiagram\n  A->>B: new\n```\n', 'fast');
    document.body.append(root);
    const ghost = document.createElement('span');
    ghost.className = 'rv-del rv-del-line'; // what Task 64's line diff inserts for a removed line
    ghost.textContent = '  A->>B: old\n';
    root.querySelector('.mermaid-block pre code')!.append(ghost);
    draw.mockResolvedValue(svg());
    await renderDiagrams(root);
    expect(draw).toHaveBeenCalledWith('sequenceDiagram\n  A->>B: new\n', 'default');
  });

  it('the toggle is not a Copy button (copy.ts would copy on click and relabel it)', () => {
    const { root } = renderDocument('```mermaid\nflowchart LR\n  A --> B\n```\n', 'fast');
    expect(root.querySelector('.mermaid-toggle')!.classList.contains('code-copy')).toBe(false);
  });

  it('Source / Diagram toggles the view', async () => {
    bindDiagrams();
    const { root } = renderDocument('```mermaid\nflowchart LR\n  A --> B\n```\n', 'fast');
    document.body.append(root);
    draw.mockResolvedValue(svg());
    await renderDiagrams(root);
    const box = root.querySelector<HTMLElement>('.mermaid-block')!;
    const toggle = box.querySelector<HTMLButtonElement>('.mermaid-toggle')!;
    expect(toggle.textContent).toBe('Source');
    toggle.click();
    expect(box.dataset.view).toBe('source');
    expect(toggle.textContent).toBe('Diagram');
    toggle.click();
    expect(box.dataset.view).toBe('diagram');
  });

  it('Word gets a picture of a drawn diagram, the source of one that is not', async () => {
    const { root } = renderDocument('```mermaid\nflowchart LR\n  A --> B\n```\n\n```mermaid\nbroken\n```\n', 'fast');
    document.body.append(root);
    draw.mockResolvedValueOnce(svg()).mockRejectedValueOnce(new Error('Parse error'));
    await renderDiagrams(root);
    const model = docxModel(root, 'T');
    const paras = model.blocks.filter((b): b is Extract<typeof b, { k: 'p' }> => b.k === 'p');
    expect(paras.flatMap((b) => b.runs).filter((r) => r.img).map((r) => r.img!.alt)).toEqual(['diagram']);
    expect(paras.some((b) => b.style === 'Code' && b.runs.some((r) => r.t === 'broken'))).toBe(true);
  });
});
