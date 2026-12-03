import { postEvent } from './bridge';

/**
 * Ctrl+O while the web view has focus. WebView2 consumes the keystroke, so the host's
 * menu accelerator never sees it — ask the host to open instead. (The host ignores a
 * second request while its picker is open, so both paths firing is harmless.)
 */
export function bindShortcuts(doc: Document = document): void {
  doc.addEventListener('keydown', (e) => {
    if (e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      postEvent('open-requested');
    }
  });
}
