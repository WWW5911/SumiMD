/**
 * Task 82: ```mermaid fences drawn as diagrams. The block renders at once as a code block showing its source (so a
 * diagram is never a blank space, and the review's line diff — Task 64 — works on it unchanged); after the first paint
 * `renderDiagrams` loads mermaid (its own chunk: a document without diagrams never loads it) and draws each one in the
 * block, the source kept behind a "Source / Diagram" toggle. A diagram that doesn't parse keeps its source and says why.
 */
import { t, tx } from '../../i18n';
import type { BlockRenderer } from './registry';

export const isMermaid = (info: string): boolean => /^mermaid(\s|$)/i.test(info.trim());

/** The block: header (language, change count from the review, Source / Diagram, Copy), the drawing, the source. */
export const diagramRenderer: BlockRenderer = (block) => {
  const fence = block.tokens[0];
  const doc = document;
  const box = doc.createElement('div');
  box.className = 'code-block mermaid-block';
  box.dataset.state = 'pending'; // pending → drawing → done | error
  box.dataset.view = 'diagram';
  const head = doc.createElement('div');
  head.className = 'code-head';
  const tag = doc.createElement('span');
  tag.className = 'code-lang';
  tag.textContent = 'mermaid';
  const toggle = doc.createElement('button');
  toggle.type = 'button';
  toggle.className = 'mermaid-toggle'; // not .code-copy: copy.ts would copy on click and relabel it "Copy"
  tx(toggle, 'Source');
  const copy = doc.createElement('button');
  copy.type = 'button';
  copy.className = 'code-copy';
  tx(copy, 'Copy');
  tx(copy, 'Copy code', 'aria-label');
  const tools = doc.createElement('span');
  tools.className = 'mermaid-tools';
  tools.append(toggle, copy);
  head.append(tag, tools);
  const figure = doc.createElement('div');
  figure.className = 'mermaid-diagram';
  figure.setAttribute('role', 'img');
  tx(figure, 'Diagram', 'aria-label');
  const pre = doc.createElement('pre');
  const code = doc.createElement('code');
  code.className = 'language-mermaid';
  code.textContent = fence.content;
  pre.append(code);
  const error = doc.createElement('p');
  error.className = 'mermaid-error';
  error.hidden = true;
  box.append(head, figure, pre, error);
  return box;
};

type Theme = 'default' | 'dark' | 'neutral';
/** The app's look: High Contrast → neutral (black on white, no tints), dark → dark, else default. */
export const diagramTheme = (): Theme =>
  matchMedia('(forced-colors: active)').matches ? 'neutral' : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'default';

let engine: Promise<typeof import('./mermaid-engine')> | undefined;

/** The diagram's source as written — without the review's struck removed lines (Task 64 puts them in the code). */
export function sourceOf(box: Element): string {
  const code = box.querySelector('pre code');
  if (!code) return '';
  if (!code.querySelector('.rv-del')) return code.textContent ?? '';
  const copy = code.cloneNode(true) as Element;
  copy.querySelectorAll('.rv-del').forEach((d) => d.remove());
  return copy.textContent ?? '';
}

/** Draw every pending diagram under root, one after another. Resolves with how many were attempted. */
export async function renderDiagrams(root: ParentNode | null | undefined): Promise<number> {
  const pending = root ? [...root.querySelectorAll<HTMLElement>('.mermaid-block[data-state="pending"]')] : [];
  if (!pending.length) return 0;
  const { draw } = await (engine ??= import('./mermaid-engine'));
  const theme = diagramTheme();
  for (const box of pending) {
    if (box.dataset.state !== 'pending' || !box.isConnected) continue;
    box.dataset.state = 'drawing';
    const error = box.querySelector<HTMLElement>('.mermaid-error')!;
    try {
      box.querySelector('.mermaid-diagram')!.replaceChildren(await draw(sourceOf(box), theme));
      box.dataset.state = 'done';
      error.hidden = true;
    } catch (e) {
      box.dataset.state = 'error';
      const reason = String((e as Error)?.message ?? e).split('\n').find((l) => l.trim())?.trim().slice(0, 200) ?? '';
      error.textContent = t("This diagram can't be drawn: {reason}", { reason });
      error.hidden = false;
    }
  }
  return pending.length;
}

/** Light ↔ dark ↔ High Contrast: draw everything again in the new theme. */
export function redrawDiagrams(root: ParentNode | null | undefined): Promise<number> {
  for (const b of root?.querySelectorAll<HTMLElement>('.mermaid-block[data-state="done"], .mermaid-block[data-state="error"]') ?? []) b.dataset.state = 'pending';
  return renderDiagrams(root);
}

/** The Source / Diagram toggle (delegated: works for blocks rebuilt by a live reload, side by side and embeds). */
export function bindDiagrams(doc: Document = document): void {
  doc.addEventListener('click', (e) => {
    const b = (e.target as Element | null)?.closest?.('.mermaid-toggle');
    const box = b?.closest<HTMLElement>('.mermaid-block');
    if (!b || !box) return;
    box.dataset.view = box.dataset.view === 'source' ? 'diagram' : 'source';
    tx(b as HTMLElement, box.dataset.view === 'source' ? 'Diagram' : 'Source');
  });
}
