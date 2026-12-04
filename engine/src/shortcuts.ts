import { postEvent } from './bridge';

/**
 * Host shortcuts (Ctrl+O, Ctrl+Shift+E) while the web view has focus. WebView2 consumes the keystroke, so the host's
 * menu accelerator never sees it — ask the host to open instead. (The host ignores a
 * second request while its picker is open, so both paths firing is harmless.)
 */
export function bindShortcuts(doc: Document = document): void {
  doc.addEventListener('keydown', (e) => {
    if (!e.ctrlKey || e.altKey || e.metaKey) return;
    const key = e.key.toLowerCase();
    if (!e.shiftKey && key === 'o') {
      e.preventDefault();
      postEvent('open-requested');
    } else if (e.shiftKey && key === 'e') {
      e.preventDefault();
      postEvent('export-pdf-requested');
    }
    // Ctrl+P: WebView2's own print preview (same dialog as File > Print).
  });
}
