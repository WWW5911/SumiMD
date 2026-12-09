/**
 * Task 93: edit one block in place (Phase 11). Double-click a block, or F2, opens it in a CodeMirror editor holding
 * exactly its source; Esc, Ctrl+Enter or leaving it applies the edit to the page's draft; Ctrl+S saves the
 * draft through the host (Task 91). Only the edited block's bytes change: the draft is the old text with that range
 * replaced, the gaps between blocks (link references, footnote definitions) untouched. Ctrl+Z / Ctrl+Y outside the
 * editor undo / redo whole edits. Nothing here runs unless Settings > Editing is on.
 */
import type { LoadDocument, SavedMessage } from './bridge';
import { postEvent } from './bridge';
import type { BlockEditor } from './blockedit';
import type { Block } from './core/blocks';
import { t } from './i18n';
import { merge3, type Conflict } from './merge';
import { showNotice } from './screens';
import type { Tab } from './tabs';

/** The document with block `b`'s source replaced by `text`; every byte outside its range is the old one. */
export function splice(markdown: string, b: Pick<Block, 'sourceStart' | 'sourceEnd'>, text: string): string {
  return markdown.slice(0, b.sourceStart) + text + markdown.slice(b.sourceEnd);
}

/**
 * The line break to edit `slice` with: its own when it uses one kind, the document's when it has none, undefined when
 * it mixes kinds (the editor then splits on any break and joins with "\n": that block's breaks become "\n").
 */
export function sepOf(slice: string, markdown: string): string | undefined {
  const crlf = (slice.match(/\r\n/g) ?? []).length;
  const lf = (slice.match(/(?<!\r)\n/g) ?? []).length;
  const cr = (slice.match(/\r(?!\n)/g) ?? []).length;
  if ([crlf, lf, cr].filter((n) => n > 0).length > 1) return undefined;
  if (crlf) return '\r\n';
  if (cr) return '\r';
  if (lf) return '\n';
  return /\r\n/.test(markdown) ? '\r\n' : /\r/.test(markdown) ? '\r' : '\n';
}

/**
 * The user turned `old` into `next` while a review compares against `baseline`: apply the same edit to the baseline,
 * so the user's own words don't show as a change. Same rule as the host's DocumentWriter.Rebase: the edited span with
 * 40, 20 or 10 characters of context must occur in the baseline exactly once; otherwise null (the edit shows).
 */
export function rebase(baseline: string, old: string, next: string): string | null {
  const max = Math.min(old.length, next.length);
  let p = 0;
  while (p < max && old[p] === next[p]) p++;
  let s = 0;
  while (s < max - p && old[old.length - 1 - s] === next[next.length - 1 - s]) s++;
  if (p === old.length && p === next.length) return baseline;
  for (const k of [40, 20, 10]) {
    const l = Math.max(0, p - k), r = Math.min(old.length, old.length - s + k);
    const needle = old.slice(l, r);
    const at = baseline.indexOf(needle);
    if (at < 0) continue;
    if (baseline.indexOf(needle, at + 1) >= 0) return null;
    const start = at + (p - l);
    return baseline.slice(0, start) + next.slice(p, next.length - s) + baseline.slice(start + (old.length - s - p));
  }
  return null;
}

export interface EditHost {
  enabled(): boolean;
  active(): Tab | undefined;
  tab(path: string): Tab | undefined;
  /** Show this text in the tab as the page's own change (no "changed on disk" marks). */
  apply(path: string, markdown: string): void;
  /** Bring an open tab to the front. */
  activate(path: string): void;
  baselines: Map<string, string>;
  /** A tab gained or lost unsaved edits. */
  dirty?(path: string): void;
}

interface Open {
  tab: Tab;
  /** The block being edited; null for a new block (an insertion point, Task 95). */
  el: HTMLElement | null;
  index: number;
  type: string;
  box: HTMLElement;
  editor?: BlockEditor;
  start: number;
  end: number;
  original: string;
  markdown: string;
  sep?: string;
}

const nameOf = (path: string) => path.split(/[\\/]/).pop()!;
const blocksOf = (root: Element) => [...root.children].filter((c) => c.classList.contains('md-block')) as HTMLElement[];

export class Editing {
  /** The text on disk as last known: what a save is based on (the host refuses if the file is no longer this). */
  private readonly disk = new Map<string, string>();
  /**
   * The user's draft, only once they have edited (what the page shows can lag the disk on purpose — a large file's
   * prefix, a write held as possibly half-done — so "shown ≠ disk" is not "unsaved").
   */
  private readonly drafts = new Map<string, string>();
  private readonly undos = new Map<string, string[]>();
  private readonly redos = new Map<string, string[]>();
  private readonly reported = new Map<string, boolean>();
  private readonly saving = new Map<string, string>();
  /** A write that arrived while the draft had unsaved edits or an editor was open (Task 96 merges these). */
  private readonly pending = new Map<string, LoadDocument>();
  /** Task 96: blocks changed both in the draft and in the file, not decided yet (saving waits for them). */
  private readonly conflicts = new Map<string, Conflict[]>();
  /** Task 97: a change undone from the review, being saved: the text before it, and whether to offer undoing the undo. */
  private readonly reverts = new Map<string, { old: string; back: boolean; then?: () => void }>();
  /** Closing a tab with Save: the tab closes when its save is confirmed. */
  private readonly afterSave = new Map<string, () => void>();
  private open: Open | null = null;

  constructor(private readonly host: EditHost, private readonly doc: Document = document) {
    doc.addEventListener('dblclick', (e) => this.onDoubleClick(e));
    doc.addEventListener('keydown', (e) => this.onKey(e));
  }

  isDirty(path: string): boolean {
    return this.drafts.has(path) && this.drafts.get(path) !== this.disk.get(path);
  }

  /** Is a block editor open (in any tab)? */
  get editing(): boolean { return this.open !== null; }

  /**
   * Every load from the host passes here first. True = held back: the draft has unsaved edits (or an editor is open)
   * and the file now says something else. A load equal to the draft (our own save coming back) is taken.
   */
  intercept(m: LoadDocument): boolean {
    const tab = m.path ? this.host.tab(m.path) : undefined;
    if (!tab) { if (m.path) this.disk.set(m.path, m.markdown); return false; }
    const busy = this.isDirty(m.path) || this.open?.tab === tab;
    if (busy && m.markdown !== (this.drafts.get(m.path) ?? tab.markdown)) {
      if (m.focus) this.host.activate(m.path); // opened again: the tab comes forward, the draft stays
      if (this.open?.tab === tab) { // merged when this block is finished (the open editor's text is part of the draft)
        this.pending.set(m.path, m);
        showNotice(t('{name} changed on disk. Your edits are kept; the file’s changes come in when you finish this block.', { name: nameOf(m.path) }));
      } else this.mergeIn(m.path, m.markdown);
      return true;
    }
    this.disk.set(m.path, m.markdown);
    if (this.drafts.get(m.path) === m.markdown) this.drafts.delete(m.path); // our save, back from the host
    this.pending.delete(m.path);
    this.report(m.path);
    return false;
  }

  private onDoubleClick(e: MouseEvent): void {
    if (!this.host.enabled() || this.open) return;
    const target = e.target as Element | null;
    if (!target || target.closest('a, button, input, select, summary, .cm-editor, .review-bar')) return;
    const el = target.closest<HTMLElement>('.md-block');
    const tab = this.host.active();
    if (!el || !tab || el.parentElement !== tab.root) return;
    const word = this.doc.getSelection()?.toString().trim() ?? '';
    void this.start(tab, el, word);
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.host.enabled()) return;
    const inField = (e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable="true"], .cm-editor');
    const mod = e.ctrlKey && !e.altKey && !e.metaKey;
    const tab = this.host.active();
    if (e.key === 'F2' && !e.ctrlKey && !e.altKey && !e.shiftKey && !inField && !this.open && tab?.path) {
      const at = this.doc.getSelection()?.anchorNode;
      const from = (at instanceof Element ? at : at?.parentElement) ?? this.doc.activeElement;
      let el = from?.closest<HTMLElement>('.md-block') ?? null;
      if (el?.parentElement !== tab.root) el = blocksOf(tab.root).find((b) => b.getBoundingClientRect().bottom > 0) ?? null;
      if (el) { e.preventDefault(); void this.start(tab, el, ''); }
    } else if (mod && !e.shiftKey && e.key.toLowerCase() === 's' && tab?.path) {
      e.preventDefault();
      this.save(tab.path);
    } else if (mod && !inField && !this.open && tab?.path && (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y')) {
      const redo = e.key.toLowerCase() === 'y' || e.shiftKey;
      if (this.step(tab.path, redo)) e.preventDefault();
    }
  }

  private async start(tab: Tab, el: HTMLElement, word: string, caret?: number): Promise<void> {
    // The page must show the whole text it would edit (not a large file's first-paint prefix, not a held write).
    if (!this.whole(tab)) return;
    const i = blocksOf(tab.root).indexOf(el);
    const b = tab.blocks[i];
    if (i < 0 || !b || blocksOf(tab.root).length !== tab.blocks.length) return;
    if (b.derived) {
      showNotice(t('The footnotes are gathered from their definitions: edit a definition where it is written ([^1]: …).'));
      return;
    }
    const original = tab.markdown.slice(b.sourceStart, b.sourceEnd);
    // Task 94: the editor takes the block's place exactly — its spacing and width (from the wrapper), and, for a
    // paragraph or heading, a shallow copy of that element to type in, so the font, size and line height are its own.
    const box = this.doc.createElement('div');
    box.className = `block-edit block-edit-${b.type}`;
    const cs = getComputedStyle(el);
    for (const p of ['marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'maxWidth', 'width'] as const) box.style[p] = cs[p];
    const first = el.firstElementChild;
    const host = first && /^(P|H[1-6])$/.test(first.tagName) ? first.cloneNode(false) as HTMLElement : this.doc.createElement('div');
    host.removeAttribute('id');
    host.classList.add('block-edit-host');
    box.append(host);
    const open: Open = { tab, el, index: i, type: b.type, box, start: b.sourceStart, end: b.sourceEnd, original, markdown: tab.markdown, sep: sepOf(original, tab.markdown) };
    box.style.minHeight = `${el.getBoundingClientRect().height}px`; // nothing below jumps while the editor loads
    el.before(box);
    el.hidden = true;
    await this.mount(open, host, caret ?? (word ? Math.max(0, original.indexOf(word)) : 0));
  }

  /** Task 95: an empty editor for a new block at `pos` (just after the block `after`). */
  private async startNew(tab: Tab, pos: number, after: HTMLElement | null, index: number): Promise<void> {
    const box = this.doc.createElement('div');
    box.className = 'block-edit block-edit-new';
    const host = this.doc.createElement('p');
    host.classList.add('block-edit-host');
    box.append(host);
    if (after) after.after(box); else tab.root.append(box);
    await this.mount({ tab, el: null, index, type: 'paragraph', box, start: pos, end: pos, original: '', markdown: tab.markdown, sep: sepOf('', tab.markdown) }, host, 0);
  }

  private whole(tab: Tab): boolean {
    const whole = this.drafts.get(tab.path) ?? this.disk.get(tab.path);
    return whole === undefined || tab.markdown === whole;
  }

  private async mount(open: Open, host: HTMLElement, cursor: number): Promise<void> {
    this.open = open;
    const { mountEditor } = await import('./blockedit');
    if (this.open !== open) return; // cancelled meanwhile
    const path = open.tab.path;
    const mine = (f: () => void) => () => { if (this.open === open) f(); }; // only while this editor is the open one
    open.editor = mountEditor(host, open.original, {
      sep: open.sep, cursor, label: t('Editing this block. Esc or a click outside finishes; Ctrl+Z undoes.'),
      commit: mine(() => this.commit()), cancel: mine(() => this.commit()), save: mine(() => { this.commit(); this.save(path); }), // Esc keeps what was typed, as a click outside does
      newBlock: (text) => mine(() => this.newBlock(text))(), mergeUp: mine(() => this.mergeUp()),
    });
    open.box.style.minHeight = '';
    open.editor.focus();
  }

  private close(): Open | null {
    const o = this.open;
    if (!o) return null;
    this.open = null;
    o.editor?.destroy();
    o.box.remove();
    if (o.el) o.el.hidden = false;
    return o;
  }

  cancel(): void {
    const o = this.close();
    if (!o) return;
    o.el?.focus?.();
    this.flushPending(o.tab.path);
  }

  /** A write held while an editor was open: merged into the draft now, or simply shown if there are no edits. */
  private flushPending(path: string): void {
    const p = this.pending.get(path);
    if (!p) return;
    this.pending.delete(path);
    if (this.isDirty(path)) this.mergeIn(path, p.markdown);
    else { this.disk.set(path, p.markdown); this.host.apply(path, p.markdown); }
  }

  /**
   * Task 96: the file changed while the draft had unsaved edits. Blocks only the file changed come in, blocks only the
   * draft changed stay, blocks both changed keep the draft's text and wait for the user (a dialog; saving is refused
   * until each is decided). The draft is now based on the new file; older undo steps (based on the old one) are dropped.
   */
  private mergeIn(path: string, theirs: string): void {
    const base = this.disk.get(path) ?? theirs;
    const mine = this.drafts.get(path) ?? base;
    const r = merge3(base, mine, theirs);
    this.disk.set(path, theirs);
    this.undos.delete(path);
    this.redos.delete(path);
    if (r.text === theirs) this.drafts.delete(path); else this.drafts.set(path, r.text);
    if (r.conflicts.length) this.conflicts.set(path, r.conflicts); else this.conflicts.delete(path);
    this.host.apply(path, r.text);
    this.report(path);
    if (r.conflicts.length) this.showConflicts(path);
    else showNotice(t('{name} changed on disk; its changes were merged with your edits (not saved yet).', { name: nameOf(path) }));
  }

  /** Task 96: each block changed on both sides, the two versions side by side; pick one (and edit it afterwards). */
  showConflicts(path: string): void {
    this.doc.querySelector('dialog.merge')?.remove();
    const list = this.conflicts.get(path);
    if (!list?.length) return;
    const d = this.doc.createElement('dialog');
    d.className = 'export merge';
    const el = (tag: string, cls: string, text = '') => { const e = this.doc.createElement(tag); e.className = cls; e.textContent = text; return e; };
    const paint = () => {
      const left = this.conflicts.get(path) ?? [];
      if (!left.length) { d.close(); d.remove(); showNotice(t('All decided. Ctrl+S saves.')); return; }
      const body = el('div', 'merge-body');
      left.forEach((c) => {
        const pick = (theirs: boolean) => () => { this.resolve(path, c, theirs); paint(); };
        const keep = el('button', '', t('Keep mine')) as HTMLButtonElement;
        const take = el('button', '', t('Use the file’s')) as HTMLButtonElement;
        keep.type = take.type = 'button';
        keep.addEventListener('click', pick(false));
        take.addEventListener('click', pick(true));
        body.append(el('div', 'merge-pair'));
        const pair = body.lastElementChild!;
        pair.append(
          el('div', 'merge-side', ''), el('div', 'merge-side', ''),
        );
        const [mine, theirs] = pair.children;
        mine.append(el('h3', '', t('Your version')), el('pre', 'merge-text', c.mine.trim()), keep);
        theirs.append(el('h3', '', t('In the file')), el('pre', 'merge-text', c.theirs.trim() || t('(removed)')), take);
      });
      const later = el('button', '', t('Decide later')) as HTMLButtonElement;
      later.type = 'button';
      later.addEventListener('click', () => { d.close(); d.remove(); });
      const actions = el('div', 'actions');
      actions.append(later);
      d.replaceChildren(el('h2', '', t('Changed on disk while you were editing')),
        el('p', 'hint', t('These blocks were changed both by you and in the file. Pick one for each; you can edit it afterwards.')), body, actions);
    };
    paint();
    d.addEventListener('cancel', () => d.remove());
    this.doc.body.append(d);
    d.showModal();
  }

  private resolve(path: string, c: Conflict, theirs: boolean): void {
    const list = (this.conflicts.get(path) ?? []).filter((x) => x !== c);
    const draft = this.drafts.get(path);
    if (theirs && draft !== undefined && draft.slice(c.start, c.end) === c.mine) {
      const delta = c.theirs.length - c.mine.length;
      for (const x of list) if (x.start >= c.end) { x.start += delta; x.end += delta; }
      const next = draft.slice(0, c.start) + c.theirs + draft.slice(c.end);
      if (next === this.disk.get(path)) this.drafts.delete(path); else this.drafts.set(path, next);
      this.host.apply(path, next);
      this.report(path);
    }
    if (list.length) this.conflicts.set(path, list); else this.conflicts.delete(path);
  }

  commit(given?: string): string | null {
    const path = this.open?.tab.path;
    const r = this.commitBlock(given);
    if (path !== undefined) this.flushPending(path);
    return r;
  }

  private commitBlock(given?: string): string | null {
    const o = this.open;
    if (!o) return null;
    const text = this.fix(o, given ?? o.editor?.text() ?? o.original);
    this.close();
    if (text === o.original || o.tab.markdown !== o.markdown) return o.tab.markdown === o.markdown ? o.markdown : null;
    let next: string;
    if (o.el) next = splice(o.markdown, { sourceStart: o.start, sourceEnd: o.end }, text);
    else if (!text.trim()) return o.markdown; // a new block left empty: nothing to add
    else { const sep = o.sep ?? '\n'; next = o.markdown.slice(0, o.start) + sep + sep + text + o.markdown.slice(o.start); }
    this.change(o.tab.path, o.markdown, next);
    blocksOf(o.tab.root)[o.index]?.focus?.();
    return next;
  }

  /** A block that mixed line-break kinds was edited with "\n": give it the document's. */
  private fix(o: Open, text: string): string {
    return o.sep === undefined && /\r\n/.test(o.markdown) ? text.replace(/\r?\n/g, '\r\n') : text;
  }

  /** Task 95: Enter on an empty last line — apply the block as typed (without that line), then a new block below. */
  private newBlock(text: string): void {
    const o = this.open;
    if (!o) return;
    const typed = this.fix(o, text);
    const next = this.commit(typed);
    if (next === null) return;
    const pos = o.el ? o.start + typed.length : o.start + (typed.trim() ? 2 * (o.sep ?? '\n').length + typed.length : 0);
    const k = o.tab.blocks.findIndex((b) => !b.derived && b.sourceEnd === pos);
    void this.startNew(o.tab, pos, k >= 0 ? blocksOf(o.tab.root)[k] : null, k + 1);
  }

  /**
   * Task 95: Backspace at the very start of a paragraph joins it to the paragraph or heading above (directly, as a
   * split made it: split then join gives back every byte). Not across anything but blank lines: a link reference or
   * footnote definition in between stays where it is, and nothing is joined.
   */
  private mergeUp(): void {
    const o = this.open;
    if (!o || !o.el || o.type !== 'paragraph') return;
    const prev = o.tab.blocks[o.index - 1];
    if (!prev || prev.derived || (prev.type !== 'paragraph' && prev.type !== 'heading')) return;
    if (o.markdown.slice(prev.sourceEnd, o.start).trim()) {
      showNotice(t('Something sits between these two blocks (a link reference or footnote definition), so they are not joined.'));
      return;
    }
    const text = this.fix(o, o.editor?.text() ?? o.original);
    const caret = prev.sourceEnd - prev.sourceStart;
    this.close();
    const next = o.markdown.slice(0, prev.sourceEnd) + text + o.markdown.slice(o.end);
    this.change(o.tab.path, o.markdown, next);
    const el = blocksOf(o.tab.root)[o.index - 1];
    if (el) void this.start(o.tab, el, '', caret);
  }

  /** The draft goes from `old` to `next` (an edit, an undo, a redo). */
  private change(path: string, old: string, next: string, kind: 'edit' | 'undo' | 'redo' = 'edit'): void {
    const base = this.host.baselines.get(path);
    if (base !== undefined) this.host.baselines.set(path, rebase(base, old, next) ?? base);
    if (kind !== 'undo') (this.undos.get(path) ?? this.undos.set(path, []).get(path)!).push(old);
    if (kind === 'edit') this.redos.delete(path);
    if (kind === 'undo') (this.redos.get(path) ?? this.redos.set(path, []).get(path)!).push(old);
    if (next === this.disk.get(path)) this.drafts.delete(path); // undone back to what's on disk
    else this.drafts.set(path, next);
    // Undecided conflicts follow their text; one the user has edited away counts as decided.
    const open = this.conflicts.get(path);
    if (open) {
      const kept = open.filter((c) => { const at = next.indexOf(c.mine); if (at < 0) return false; c.start = at; c.end = at + c.mine.length; return true; });
      if (kept.length) this.conflicts.set(path, kept); else this.conflicts.delete(path);
    }
    this.host.apply(path, next);
    this.report(path);
  }

  private step(path: string, redo: boolean): boolean {
    const tab = this.host.tab(path);
    const prev = (redo ? this.redos : this.undos).get(path)?.pop();
    if (!tab || prev === undefined) return false;
    this.change(path, tab.markdown, prev, redo ? 'redo' : 'undo');
    return true;
  }

  save(path: string): void {
    if (this.open?.tab.path === path) this.commit();
    if (this.conflicts.get(path)?.length) {
      showNotice(t('Decide the blocks changed on both sides first.'));
      this.showConflicts(path);
      return;
    }
    const text = this.drafts.get(path);
    if (text === undefined || !this.isDirty(path)) return;
    this.saving.set(path, text);
    postEvent('doc-save', JSON.stringify({ path, text, base: this.disk.get(path) }));
  }

  /**
   * Task 97: write `next` — the file with one change (or all) from the review put back — after asking. Unlike an edit,
   * the review's baseline stays, so what was undone leaves the review. Not over unsaved edits of the user's own. A
   * refused save (a burst, a conflict) puts the page back; a done one offers undoing the undo, once.
   */
  revert(path: string, next: string, question: string, then?: () => void): void {
    const tab = this.host.tab(path);
    if (!tab) return;
    if (this.open || this.isDirty(path) || !this.whole(tab)) { showNotice(t('Save or undo your own edits first.')); return; }
    if (next === tab.markdown) return;
    this.ask(question, [[t('Cancel'), () => {}], [t('Undo'), () => this.write(path, tab.markdown, next, true, then), true]]);
  }

  private write(path: string, old: string, next: string, back: boolean, then?: () => void): void {
    this.reverts.set(path, { old, back, then });
    this.drafts.set(path, next);
    this.host.apply(path, next);
    this.report(path);
    this.saving.set(path, next);
    postEvent('doc-save', JSON.stringify({ path, text: next, base: this.disk.get(path), keep: true }));
  }

  saveAll(): void {
    for (const path of [...this.disk.keys()]) if (this.isDirty(path) || this.open?.tab.path === path) this.save(path);
  }

  saved(m: SavedMessage): void {
    const text = this.saving.get(m.path);
    this.saving.delete(m.path);
    if (m.ok && text !== undefined) {
      this.disk.set(m.path, text);
      if (this.drafts.get(m.path) === text) this.drafts.delete(m.path);
    }
    const r = this.reverts.get(m.path);
    this.reverts.delete(m.path);
    if (r && !m.ok) { this.drafts.delete(m.path); this.host.apply(m.path, this.disk.get(m.path) ?? r.old); } // the host said why
    this.report(m.path);
    if (!r && m.ok && text !== undefined) showNotice(t('Saved.'));
    if (r && m.ok && text !== undefined) {
      r.then?.();
      if (r.back) showNotice(t('Change undone.'), { label: t('Undo'), run: () => {
        if (this.host.tab(m.path)?.markdown === text && !this.isDirty(m.path) && !this.open) this.write(m.path, text, r.old, false);
      } });
    }
    const then = this.afterSave.get(m.path);
    this.afterSave.delete(m.path);
    if (m.ok && then) then();
  }

  /** Tell the host when a tab gains or loses unsaved edits (the title's dot; closing asks). */
  private report(path: string): void {
    const dirty = this.isDirty(path);
    if ((this.reported.get(path) ?? false) === dirty) return;
    this.reported.set(path, dirty);
    postEvent('doc-dirty', JSON.stringify({ path, dirty }));
    this.host.dirty?.(path);
  }

  /**
   * Closing a tab: with unsaved edits, ask Save / Don't save / Cancel first. Returns true to close now; otherwise
   * `close(path)` is called again once the answer allows it.
   */
  canClose(path: string, close: (path: string) => void): boolean {
    if (this.open?.tab.path === path) this.commit();
    if (!this.isDirty(path)) { this.forget(path); return true; }
    this.ask(t('Save your edits to {names}?', { names: nameOf(path) }), [
      [t('Cancel'), () => {}],
      [t("Don't save"), () => { this.drafts.delete(path); this.report(path); this.forget(path); close(path); }],
      [t('Save'), () => { this.afterSave.set(path, () => { this.forget(path); close(path); }); this.save(path); }, true],
    ]);
    return false;
  }

  /** A small modal question; the last button marked true is the default look. */
  private ask(question: string, buttons: Array<[string, () => void, boolean?]>): void {
    const d = this.doc.createElement('dialog');
    d.className = 'export confirm-close';
    const p = this.doc.createElement('p');
    p.textContent = question;
    const actions = this.doc.createElement('div');
    actions.className = 'actions';
    for (const [label, run, primary] of buttons) {
      const b = this.doc.createElement('button');
      b.type = 'button';
      b.textContent = label;
      if (primary) b.className = 'primary';
      b.addEventListener('click', () => { d.close(); d.remove(); run(); });
      actions.append(b);
    }
    d.append(p, actions);
    d.addEventListener('cancel', () => d.remove());
    this.doc.body.append(d);
    d.showModal();
  }

  private forget(path: string): void {
    for (const m of [this.disk, this.drafts, this.conflicts, this.undos, this.redos, this.reported, this.saving, this.pending, this.afterSave, this.reverts] as Map<string, unknown>[]) m.delete(path);
  }
}
