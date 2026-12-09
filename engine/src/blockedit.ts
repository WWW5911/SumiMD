/**
 * Task 93: the editor for one block — CodeMirror 6 on exactly that block's Markdown. Loaded only when editing starts
 * (edit.ts imports it dynamically), so reading never pays for it. IME, selection and in-block undo are CodeMirror's.
 */
import { EditorState, Prec } from '@codemirror/state';
import { drawSelection, EditorView, keymap } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language';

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
        syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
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
