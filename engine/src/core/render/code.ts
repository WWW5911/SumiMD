import { defaultHighlightStyle, LanguageDescription } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { highlightCode } from '@lezer/highlight';
import { StyleModule } from 'style-mod';
import type { BlockRenderer } from './registry';

// ponytail: CodeMirror 6's grammars + highlighter WITHOUT an EditorView — static spans,
// ~free per block. V2 upgrades a fence to an EditorView on edit, reusing the same
// LanguageSupport and HighlightStyle, so nothing here is throwaway.

let styleMounted = false;

/**
 * Highlight `code` into `target` with CodeMirror's grammar for `lang` (loaded on demand).
 * Builds text nodes and spans only — code is never parsed as HTML.
 * Resolves false (target untouched, plain text) for an unknown language.
 */
export async function highlightInto(target: HTMLElement, code: string, lang: string): Promise<boolean> {
  const desc = LanguageDescription.matchLanguageName(languages, lang, true);
  if (!desc) return false;
  const support = await desc.load();
  const tree = support.language.parser.parse(code);

  if (!styleMounted && defaultHighlightStyle.module) {
    StyleModule.mount(target.ownerDocument, defaultHighlightStyle.module);
    styleMounted = true;
  }
  const doc = target.ownerDocument;
  const out = doc.createDocumentFragment();
  highlightCode(
    code,
    tree,
    defaultHighlightStyle,
    (text, classes) => {
      if (!classes) return void out.append(text);
      const span = doc.createElement('span');
      span.className = classes;
      span.textContent = text;
      out.append(span);
    },
    () => out.append('\n'),
  );
  target.replaceChildren(out);
  return true;
}

/** Fenced code: plain text immediately, highlighted once the grammar has loaded. */
export const codeRenderer: BlockRenderer = (block) => {
  const fence = block.tokens[0];
  const lang = fence.info.trim().split(/\s+/)[0] ?? '';
  const pre = document.createElement('pre');
  const code = document.createElement('code');
  if (lang) code.className = `language-${lang}`;
  code.textContent = fence.content;
  pre.append(code);
  // Grammar load can fail (missing chunk); the plain text already shown is the fallback.
  if (lang) highlightInto(code, fence.content, lang).catch(() => {});
  return pre;
};
