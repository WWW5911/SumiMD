/**
 * Task 93: the editor for one block — CodeMirror 6 on exactly that block's Markdown. Loaded only when editing starts
 * (edit.ts imports it dynamically), so reading never pays for it. IME, selection and in-block undo are CodeMirror's.
 */
import { EditorState, Prec, RangeSetBuilder, type EditorSelection } from '@codemirror/state';
import { Decoration, drawSelection, EditorView, keymap, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { classHighlighter, tags } from '@lezer/highlight';
import TurndownService from 'turndown';

// classHighlighter has no class for these two: inline code and ~~struck~~ text, styled like the reading view.
const extra = HighlightStyle.define([{ tag: tags.monospace, class: 'tok-monospace' }, { tag: tags.strikethrough, class: 'tok-strikethrough' }]);

/**
 * Task 94: live preview. The Markdown markers are hidden — emphasis, inline code, link brackets and targets, heading
 * hashes, strikethrough — except in the span holding the cursor, so the block reads as it renders and its syntax
 * shows only where you are. Fences, list and quote marks, tables and images stay as typed.
 */
const HIDE = Decoration.replace({});
const OWNERS: Record<string, string[]> = { // a mark → the nodes whose range reveals it
  EmphasisMark: ['Emphasis', 'StrongEmphasis'], StrikethroughMark: ['Strikethrough'], CodeMark: ['InlineCode'],
  LinkMark: ['Link', 'Autolink'], URL: ['Link'], LinkLabel: ['Link'], LinkTitle: ['Link'],
  HeaderMark: ['ATXHeading1', 'ATXHeading2', 'ATXHeading3', 'ATXHeading4', 'ATXHeading5', 'ATXHeading6'],
};

function hidden(state: EditorState): DecorationSet {
  const sel: EditorSelection = state.selection;
  const touches = (from: number, to: number) => sel.ranges.some((r) => r.from <= to && r.to >= from);
  const b = new RangeSetBuilder<Decoration>();
  syntaxTree(state).iterate({
    enter(n) {
      const owners = OWNERS[n.name];
      if (!owners) return;
      const p = n.node.parent;
      if (!p || !owners.includes(p.name) || touches(p.from, p.to)) return;
      let to = n.to;
      if (n.name === 'HeaderMark' && state.sliceDoc(to, to + 1) === ' ') to++; // "## " → nothing
      if (to > n.from) b.add(n.from, to, HIDE);
    },
  });
  return b.finish();
}

const livePreview = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = hidden(view.state); }
  update(u: ViewUpdate) { if (u.docChanged || u.selectionSet || syntaxTree(u.state) !== syntaxTree(u.startState)) this.decorations = hidden(u.state); }
}, { decorations: (v) => v.decorations });

export interface BlockEditor {
  text(): string;
  focus(): void;
  destroy(): void;
}

export interface EditorOptions {
  /** The line break to split and join on; undefined = CodeMirror's default (any break, joined with "\n"). */
  sep?: string;
  /** Where the caret starts, as an offset into `doc`. */
  cursor: number;
  label: string;
  commit(): void;
  cancel(): void;
  save(): void;
  /** Task 95: Enter on an empty last line — apply this text (without that line) and start a new block below. */
  newBlock(text: string): void;
  /** Task 95: Backspace at the very start — join this block to the one above. */
  mergeUp(): void;
}

let turndown: TurndownService | undefined;
/** Task 95: HTML from a web page or Word, as Markdown (headings with #, fences for code, - for lists). */
export function htmlToMarkdown(html: string): string {
  turndown ??= new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-', emDelimiter: '*' });
  return turndown.turndown(html);
}

const atEmptyEnd = (v: EditorView) => {
  const s = v.state, sel = s.selection.main;
  return sel.empty && sel.head === s.doc.length && s.doc.lines > 1 && s.doc.line(s.doc.lines).length === 0;
};
const atStart = (v: EditorView) => { const sel = v.state.selection.main; return sel.empty && sel.head === 0; };

export function mountEditor(parent: HTMLElement, doc: string, o: EditorOptions): BlockEditor {
  // CodeMirror counts a line break as one position whatever its spelling.
  const pos = Math.min(doc.slice(0, o.cursor).replace(/\r\n?/g, '\n').length, doc.replace(/\r\n?/g, '\n').length);
  // eslint-disable-next-line prefer-const -- the key handlers below read it
  let view: EditorView;
  let gone = false; // destroyed: a blur that arrives afterwards (the view going away) applies nothing
  view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      selection: { anchor: pos },
      extensions: [
        ...(o.sep ? [EditorState.lineSeparator.of(o.sep)] : []),
        history(),
        drawSelection(),
        EditorView.lineWrapping,
        markdown({ codeLanguages: languages }),
        syntaxHighlighting(classHighlighter), // the reading view's tok-* classes: same colours as its code blocks
        syntaxHighlighting(extra),
        livePreview,
        // Hidden markers count as one stop for the arrow keys, not a run of invisible characters.
        EditorView.atomicRanges.of((v) => v.plugin(livePreview)?.decorations ?? Decoration.none),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        EditorView.contentAttributes.of({ 'aria-label': o.label }),
        // Our keys before CodeMirror's own (its default keymap binds Ctrl+Enter), and kept from the page's shortcuts
        // (Esc closes side by side, find, peek).
        Prec.highest(EditorView.domEventHandlers({
          keydown(e) {
            const mod = e.ctrlKey && !e.altKey && !e.metaKey;
            if (e.key === 'Escape' && !e.ctrlKey && !e.altKey) o.cancel();
            else if (mod && e.key === 'Enter') o.commit();
            else if (mod && !e.shiftKey && e.key.toLowerCase() === 's') o.save();
            else if (e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.shiftKey && atEmptyEnd(view)) {
              // Everything before the empty last line, without the blank lines that led to it.
              const d = view.state.doc;
              let last = d.lines - 1;
              while (last > 1 && d.line(last).length === 0) last--;
              o.newBlock(d.sliceString(0, d.line(last).to, o.sep ?? String.fromCharCode(10)));
            } else if (e.key === 'Backspace' && !e.ctrlKey && !e.altKey && atStart(view)) o.mergeUp();
            else return false;
            e.preventDefault();
            e.stopPropagation();
            return true;
          },
          paste(e) {
            // HTML from a browser or Word becomes Markdown; plain text, and anything pasted into a fence, goes in as is.
            const html = e.clipboardData?.getData('text/html');
            const head = view.state.selection.main.head;
            let inFence = false;
            for (let n: ReturnType<typeof syntaxTree>['topNode'] | null = syntaxTree(view.state).resolveInner(head, -1); n; n = n.parent) if (n.name === 'FencedCode' || n.name === 'CodeBlock') inFence = true;
            if (!html || inFence) return false;
            const text = htmlToMarkdown(html);
            if (!text) return false;
            view.dispatch(view.state.replaceSelection(text));
            e.preventDefault();
            return true;
          },
          blur() {
            // Leaving the editor applies the edit; the window losing focus (Alt+Tab) doesn't.
            setTimeout(() => { if (!gone && document.hasFocus() && !parent.contains(document.activeElement)) o.commit(); });
            return false;
          },
        })),
      ],
    }),
  });
  return {
    text: () => view.state.doc.toString(),
    focus: () => view.focus(),
    destroy: () => { gone = true; view.destroy(); },
  };
}
