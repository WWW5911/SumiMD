import { postEvent } from './bridge';
import type { Block } from './core/blocks';
import { lineAt } from './editor';
import { t } from './i18n';

/**
 * Task 44: comments on blocks — kept on this machine beside the review baseline, never written into the .md — and
 * "Copy as prompt": every comment with its file, line range and quoted source, ready to paste to an agent.
 * A comment anchors to the exact run of blocks it was made on (their keys = their source, as live reload uses);
 * after an edit it is found again wherever those blocks went, or flagged "outdated" (its original quote and lines
 * are kept, so the prompt still says what it was about).
 */
export interface Note { keys: string[]; quote: string; comment: string; lines: [number, number]; at: number }
export interface Placed { note: Note; first: number; last: number; outdated: boolean }

const MAX_NOTES = 500;

export function parseNotes(json: unknown): Note[] {
  try {
    const raw = typeof json === 'string' ? JSON.parse(json) : json;
    if (!Array.isArray(raw)) return [];
    return raw.slice(0, MAX_NOTES).filter((n): n is Note =>
      !!n && Array.isArray(n.keys) && n.keys.length > 0 && n.keys.every((k: unknown) => typeof k === 'string')
      && typeof n.quote === 'string' && typeof n.comment === 'string'
      && Array.isArray(n.lines) && n.lines.length === 2 && n.lines.every((x: unknown) => Number.isInteger(x)) && typeof n.at === 'number');
  } catch {
    return [];
  }
}

/** Where each note's blocks are now: the same run of keys, else outdated. */
export function place(notes: Note[], blocks: Block[]): Placed[] {
  return notes.map((note) => {
    for (let i = 0; i + note.keys.length <= blocks.length; i++) {
      if (note.keys.every((k, n) => blocks[i + n].key === k)) return { note, first: i, last: i + note.keys.length - 1, outdated: false };
    }
    return { note, first: -1, last: -1, outdated: true };
  });
}

/** The source of blocks first..last (trailing line breaks off) and its 1-based line range — CRLF-aware. */
export function sourceOf(markdown: string, blocks: Block[], first: number, last: number): { quote: string; lines: [number, number] } {
  const start = blocks[first].sourceStart;
  let end = blocks[last].sourceEnd;
  while (end > start && (markdown[end - 1] === '\n' || markdown[end - 1] === '\r')) end--;
  return { quote: markdown.slice(start, end), lines: [lineAt(markdown, start), lineAt(markdown, Math.max(start, end - 1))] };
}

export function newNote(markdown: string, blocks: Block[], first: number, last: number, comment: string): Note {
  const { quote, lines } = sourceOf(markdown, blocks, first, last);
  return { keys: blocks.slice(first, last + 1).map((b) => b.key), quote, comment, lines, at: Date.now() };
}

/** The review as a prompt: one entry per comment, in document order (outdated ones last, marked). */
export function promptText(path: string, markdown: string, blocks: Block[], placed: Placed[]): string {
  const order = [...placed].sort((a, b) => (a.outdated === b.outdated ? a.first - b.first : a.outdated ? 1 : -1));
  const out = [t('Review comments on {path}', { path }), ''];
  order.forEach((p, n) => {
    const { quote, lines } = p.outdated ? p.note : sourceOf(markdown, blocks, p.first, p.last);
    const [a, b] = lines;
    const head = p.outdated
      ? (a === b ? t('Line {a} (the text has changed since this comment; quoted as it was):', { a }) : t('Lines {a}-{b} (the text has changed since this comment; quoted as it was):', { a, b }))
      : (a === b ? t('Line {a}:', { a }) : t('Lines {a}-{b}:', { a, b }));
    out.push(`${n + 1}. ${head}`);
    for (const l of quote.split(/\r\n|\r|\n/)) out.push(`   > ${l}`);
    for (const l of p.note.comment.split(/\r\n|\r|\n/)) out.push(`   ${l}`);
    out.push('');
  });
  return out.join('\n').trimEnd() + '\n';
}

/** The comment editor: a native modal; Ctrl+Enter saves, Esc cancels. Resolves to the text, or null. */
export function askComment(quote: string, doc: Document = document): Promise<string | null> {
  return new Promise((resolve) => {
    const dialog = doc.createElement('dialog');
    dialog.className = 'note-dialog';
    dialog.setAttribute('aria-label', t('Comment'));
    const form = doc.createElement('form');
    form.method = 'dialog';
    const q = doc.createElement('blockquote');
    q.textContent = quote.length > 240 ? `${quote.slice(0, 239)}…` : quote;
    const text = doc.createElement('textarea');
    text.name = 'comment';
    text.rows = 4;
    text.placeholder = t('Comment for whoever edits this next…');
    text.setAttribute('aria-label', t('Comment'));
    const cancel = Object.assign(doc.createElement('button'), { type: 'submit', value: 'cancel', textContent: t('Cancel') });
    const save = Object.assign(doc.createElement('button'), { type: 'submit', value: 'save', textContent: t('Save'), className: 'primary' });
    const actions = doc.createElement('div');
    actions.className = 'actions';
    actions.append(cancel, save);
    form.append(q, text, actions);
    text.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); dialog.close('save'); }
    });
    dialog.append(form);
    dialog.addEventListener('close', () => {
      const v = text.value.trim();
      dialog.remove();
      resolve(dialog.returnValue === 'save' && v ? v : null);
    });
    doc.body.append(dialog);
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    text.focus();
  });
}

/** Mark the commented blocks (a bar in the right margin; no layout). */
export function decorate(root: Element, placed: Placed[]): void {
  const blocks = [...root.children].filter((c) => c.classList.contains('md-block'));
  for (const b of blocks) b.classList.remove('annotated');
  for (const p of placed) if (!p.outdated) for (let i = p.first; i <= p.last; i++) blocks[i]?.classList.add('annotated');
}

/** Persist a file's notes through the host (it validates and stores them beside the review baseline). */
export function saveNotes(path: string, notes: Note[]): void {
  postEvent('notes-save', JSON.stringify({ path, notes }));
}
