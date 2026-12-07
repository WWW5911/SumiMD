import { LanguageDescription } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { classHighlighter, highlightCode } from '@lezer/highlight';
import type { BlockRenderer } from './registry';
import { t, tx } from '../../i18n';

// ponytail: CodeMirror 6's grammars + highlighter WITHOUT an EditorView — static spans,
// ~free per block. V2 upgrades a fence to an EditorView on edit, reusing the same
// LanguageSupport, so nothing here is throwaway.
// Colours: classHighlighter emits stable classes (tok-keyword, tok-string…) that styles.css colours from the
// design tokens — so code is themed in light AND dark (defaultHighlightStyle was light-only, inline styles).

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

  const doc = target.ownerDocument;
  const out = doc.createDocumentFragment();
  highlightCode(
    code,
    tree,
    classHighlighter,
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

/** A fence's highlighting in flight (Task 64: the review marks lines once the spans are final). */
export const highlighting = new WeakMap<Element, Promise<unknown>>();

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
  if (lang) highlighting.set(code, highlightInto(code, fence.content, lang).catch(() => {}));
  // Task 27: language tag + copy, in one quiet header (built from text: the tag is never markup).
  const figure = document.createElement('div');
  figure.className = 'code-block';
  const head = document.createElement('div');
  head.className = 'code-head';
  const tag = document.createElement('span');
  tag.className = 'code-lang';
  tag.textContent = lang;
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'code-copy';
  tx(copy, 'Copy');
  if (lang) copy.setAttribute('aria-label', t('Copy {lang} code', { lang }));
  else tx(copy, 'Copy code', 'aria-label');
  head.append(tag, copy);
  figure.append(head, pre);
  return figure;
};
