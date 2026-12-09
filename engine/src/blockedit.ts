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
}

export function mountEditor(parent: HTMLElement, doc: string, o: EditorOptions): BlockEditor {
  // CodeMirror counts a line break as one position whatever its spelling.
  const pos = Math.min(doc.slice(0, o.cursor).replace(/\r\n?/g, '\n').length, doc.replace(/\r\n?/g, '\n').length);
  const view = new EditorView({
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
            else return false;
            e.preventDefault();
            e.stopPropagation();
            return true;
          },
          blur() {
            // Leaving the editor applies the edit; the window losing focus (Alt+Tab) doesn't.
            setTimeout(() => { if (document.hasFocus() && !parent.contains(document.activeElement)) o.commit(); });
            return false;
          },
        })),
      ],
    }),
  });
  return {
    text: () => view.state.doc.toString(),
    focus: () => view.focus(),
    destroy: () => view.destroy(),
  };
}
