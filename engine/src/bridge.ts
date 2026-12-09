// The only crossing between the C# shell and the engine (spec: Boundaries).
// C# → JS: {"type":"load","path":...,"markdown":...} | {"type":"copy","format":"markdown"|"html"|"tex"}
// JS → C#: {"kind":"ready"} | {"kind":"open-requested"} | {"kind":"link-clicked","data":url} | {"kind":"doc-link","data":relativeHref}

import { parseSettingsMessage, type SettingsMessage } from './reading';
import { parseExportMessage, type ExportMessage } from './exporter';
import { parseImageMessage, type ImageBlocked, type ImageRetry } from './images';
import { parseRelated, type RelatedMessage } from './related';
import { parseTransclusion, type Transclusion } from './embeds';
import { parseDrag, parseScreen, type DragMessage, type ScreenMessage } from './screens';

export interface LoadDocument {
  type: 'load';
  path: string;
  markdown: string;
  /** Document folder as a host-mapped https origin; relative images resolve against it. */
  base?: string;
  /** The user opened it (bring its tab to the front); absent for a background live reload. */
  focus?: boolean;
  /** Task 42: the source the reader last saw, when it differs (this machine only). */
  baseline?: string;
  /** Task 44: the file's comments (JSON, validated by annotations.parseNotes). */
  notes?: string;
  /** Task 66: the keys of the changes the reader ticked off (JSON array of strings). */
  seen?: string;
}

export interface CopyRequest {
  type: 'copy';
  format: 'markdown' | 'html' | 'tex' | 'office';
}

/** The host's "Open in VS Code" menu item: answer with 'open-in-editor' and the top line. */
export interface EditorRequest {
  type: 'editor';
}

/** The host's ⋯ > Close (Task 53): close the front tab, as Ctrl+W does. */
export interface CloseRequest {
  type: 'close';
}

/** A short message from the host (Task 55: a drop with no Markdown file); shown as text for a few seconds. */
export interface NoticeMessage {
  type: 'notice';
  text: string;
  action?: string; // Task 57: a button ("Show in folder") that answers 'show-in-folder' with `path`
  path?: string;
}

/** The host's ⋯ > Keyboard shortcuts (Task 60): show the sheet. */
export interface HelpRequest {
  type: 'help';
}

/** The host's ⋯ > Text size items (Task 59): one step bigger / smaller, or actual size (0). */
/** Task 77: the page's language — Windows' display language or ⋯ > Language (the host decides). */
export interface LangMessage {
  type: 'lang';
  lang: 'en' | 'zh-TW' | 'zh-CN' | 'ja';
}
const LANGS: ReadonlyArray<LangMessage['lang']> = ['en', 'zh-TW', 'zh-CN', 'ja'];

export interface ZoomRequest {
  type: 'zoom';
  step: -1 | 0 | 1;
}

/** Task 45: the document is in a git repository — what it can be compared with (HEAD, commits that touched it, branches). */
export interface GitRevision { id: string; label: string }
export interface GitMessage {
  type: 'git';
  path: string;
  revisions: GitRevision[];
}
/** Task 45: the document's text at one of those revisions; null when the file isn't in it. */
export interface GitText {
  type: 'git-text';
  path: string;
  id: string;
  text: string | null;
}

/** Task 91: the host's answer to "doc-save": saved, or why not (the host has already shown the reason). */
export interface SavedMessage {
  type: 'saved';
  path: string;
  ok: boolean;
  error?: string;
}

/** Task 92: closing the window with unsaved edits, the user chose Save: send "doc-save" for each unsaved tab. */
export interface SaveAllRequest {
  type: 'save-all';
}

/** The host's View > Strict math menu item. */
export interface MathToggle {
  type: 'math-toggle';
}

export type HostMessage = SettingsMessage | LoadDocument | CopyRequest | RelatedMessage | EditorRequest | CloseRequest | NoticeMessage | ZoomRequest | HelpRequest | MathToggle | LangMessage | ScreenMessage | DragMessage | ImageBlocked | ImageRetry | ExportMessage | Transclusion | GitMessage | GitText | SavedMessage | SaveAllRequest;

export type WebEventKind = 'ready' | 'open-requested' | 'export-pdf-requested' | 'link-clicked' | 'doc-link' | 'copy-text' | 'tab-activated' | 'tab-closed' | 'open-related' | 'open-in-editor' | 'math-mode' | 'open-recent' | 'image-load' | 'image-trust' | 'export-pdf' | 'export-ready' | 'export-html-data' | 'export-docx-data' | 'review-read' | 'notes-save' | 'copy-office' | 'wiki-link' | 'transclude' | 'show-in-folder' | 'recent-remove' | 'recent-clear' | 'seen-save' | 'git-show' | 'settings-save' | 'styles-folder' | 'assoc-set' | 'default-apps' | 'doc-save' | 'doc-dirty' | 'error';

declare global {
  interface Window {
    // Provided by MAUI's _framework/hybridwebview.js; absent in a plain browser.
    HybridWebView?: { SendRawMessage(message: string): void };
  }
}

const FORMATS = ['markdown', 'html', 'tex', 'office'];

/** Parse a raw host message. Anything not a well-formed load / copy request → null. */
export function parseHostMessage(raw: string): HostMessage | null {
  try {
    const m = JSON.parse(raw);
    if (m?.type === 'copy') return FORMATS.includes(m.format) ? { type: 'copy', format: m.format } : null;
    if (m?.type === 'related') return parseRelated(m);
    if (m?.type === 'editor') return { type: 'editor' };
    if (m?.type === 'close') return { type: 'close' };
    if (m?.type === 'help') return { type: 'help' };
    if (m?.type === 'lang' && LANGS.includes(m.lang)) return { type: 'lang', lang: m.lang };
    if (m?.type === 'settings') return parseSettingsMessage(m); // Task 88
    if (m?.type === 'zoom' && (m.step === 1 || m.step === -1 || m.step === 0)) return { type: 'zoom', step: m.step };
    if (m?.type === 'notice' && typeof m.text === 'string') {
      return typeof m.action === 'string' && typeof m.path === 'string'
        ? { type: 'notice', text: m.text, action: m.action, path: m.path }
        : { type: 'notice', text: m.text };
    }
    if (m?.type === 'transclusion') return parseTransclusion(m);
    if (m?.type === 'math-toggle') return { type: 'math-toggle' };
    if (m?.type === 'git' && typeof m.path === 'string' && Array.isArray(m.revisions)) {
      const revisions = m.revisions.filter((r: unknown): r is GitRevision =>
        !!r && typeof (r as GitRevision).id === 'string' && typeof (r as GitRevision).label === 'string');
      return { type: 'git', path: m.path, revisions };
    }
    if (m?.type === 'git-text' && typeof m.path === 'string' && typeof m.id === 'string' && (typeof m.text === 'string' || m.text === null)) {
      return { type: 'git-text', path: m.path, id: m.id, text: m.text };
    }
    if (m?.type === 'saved' && typeof m.path === 'string' && typeof m.ok === 'boolean') {
      return { type: 'saved', path: m.path, ok: m.ok, ...(typeof m.error === 'string' ? { error: m.error } : {}) };
    }
    if (m?.type === 'save-all') return { type: 'save-all' };
    if (m?.type === 'screen') return parseScreen(m);
    if (m?.type === 'drag') return parseDrag(m);
    if (m?.type === 'image-blocked' || m?.type === 'image-retry') return parseImageMessage(m);
    if (typeof m?.type === 'string' && m.type.startsWith('export-')) return parseExportMessage(m);
    return m?.type === 'load' && typeof m.path === 'string' && typeof m.markdown === 'string'
      ? { type: 'load', path: m.path, markdown: m.markdown, ...(typeof m.base === 'string' && m.base ? { base: m.base } : {}), ...(m.focus === true ? { focus: true } : {}), ...(typeof m.baseline === 'string' ? { baseline: m.baseline } : {}), ...(typeof m.notes === 'string' ? { notes: m.notes } : {}), ...(typeof m.seen === 'string' ? { seen: m.seen } : {}) }
      : null;
  } catch {
    return null;
  }
}

export function postEvent(kind: WebEventKind, data?: string): void {
  window.HybridWebView?.SendRawMessage(JSON.stringify(data === undefined ? { kind } : { kind, data }));
}

/**
 * Listen for documents from the host, then announce readiness (host replies with a load).
 * Returns false in a plain browser (dev loop), where there is no host.
 */
export function connect(onMessage: (m: HostMessage) => void): boolean {
  if (!window.HybridWebView) return false;
  window.addEventListener('HybridWebViewMessageReceived', (e) => {
    const m = parseHostMessage((e as CustomEvent<{ message: string }>).detail?.message ?? '');
    if (m) onMessage(m);
  });
  postEvent('ready');
  return true;
}
