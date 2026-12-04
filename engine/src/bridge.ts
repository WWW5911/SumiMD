// The only crossing between the C# shell and the engine (spec: Boundaries).
// C# → JS: {"type":"load","path":...,"markdown":...}
// JS → C#: {"kind":"ready"} | {"kind":"open-requested"} | {"kind":"link-clicked","data":url} | {"kind":"doc-link","data":relativeHref}

export interface LoadDocument {
  type: 'load';
  path: string;
  markdown: string;
  /** Document folder as a host-mapped https origin; relative images resolve against it. */
  base?: string;
}

export type WebEventKind = 'ready' | 'open-requested' | 'export-pdf-requested' | 'link-clicked' | 'doc-link';

declare global {
  interface Window {
    // Provided by MAUI's _framework/hybridwebview.js; absent in a plain browser.
    HybridWebView?: { SendRawMessage(message: string): void };
  }
}

/** Parse a raw host message. Anything not a well-formed load → null. */
export function parseHostMessage(raw: string): LoadDocument | null {
  try {
    const m = JSON.parse(raw);
    return m?.type === 'load' && typeof m.path === 'string' && typeof m.markdown === 'string'
      ? { type: 'load', path: m.path, markdown: m.markdown, ...(typeof m.base === 'string' && m.base ? { base: m.base } : {}) }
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
export function connect(onLoad: (doc: LoadDocument) => void): boolean {
  if (!window.HybridWebView) return false;
  window.addEventListener('HybridWebViewMessageReceived', (e) => {
    const doc = parseHostMessage((e as CustomEvent<{ message: string }>).detail?.message ?? '');
    if (doc) onLoad(doc);
  });
  postEvent('ready');
  return true;
}
