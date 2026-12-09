/**
 * Task 60: every shortcut on one sheet, grouped by what you want to do — F1, Ctrl+/ or ⋯ > Keyboard shortcuts
 * ({"type":"help"}). A native modal <dialog> (focus trapped, Esc closes). Text only. tests/help.test.ts checks that
 * every chord the engine binds is listed here.
 */
import { N_, t } from './i18n';

export const SHORTCUTS: ReadonlyArray<{ group: string; items: ReadonlyArray<[keys: string, what: string]> }> = [
  { group: N_('Open and close'), items: [
    ['Ctrl+O', N_('Open a Markdown file')],
    ['Ctrl+W', N_('Close the document in front')],
    ['Ctrl+Tab / Ctrl+Shift+Tab', N_('Next / previous document (also Ctrl+PageDown / Ctrl+PageUp)')],
  ] },
  { group: N_('Find your way'), items: [
    ['Ctrl+F', N_('Find in the document (Enter / Shift+Enter or F3: next / previous, Esc: close)')],
    ['Ctrl+Shift+O', N_('Show or hide the outline (the list of headings)')],
    ['Ctrl+Shift+F', N_('Show or hide related files (links, backlinks, this folder)')],
    ['F7 / Shift+F7', N_('Next / previous change since you last read')],
    ['Ctrl+F7', N_('Open the newest file that changed in this folder')],
    ['Ctrl+Shift+H', N_('Show only the changes (fold the rest away) / everything')],
  ] },
  { group: N_('Read'), items: [
    ['Ctrl+= / Ctrl+-', N_('Bigger / smaller text (also Ctrl+mouse wheel)')],
    ['Ctrl+0', N_('Text at actual size')],
    ['Ctrl+Shift+L', N_('Light / dark')],
    ['Ctrl+Shift+W', N_('Text across the window, or in a column')],
    ['Ctrl+Shift+M', N_('Math: exact layout (slower) or fast')],
  ] },
  { group: N_('Share and act'), items: [
    ['Ctrl+P', N_('Print')],
    ['Ctrl+Shift+E', N_('Export as PDF')],
    ['Ctrl+Shift+C', N_('Copy the selected text as Markdown')],
    ['Ctrl+Shift+A', N_('Comment on the selected text (or the paragraph in view)')],
    ['Ctrl+E', N_('Open in VS Code at this place (when VS Code is installed)')],
  ] },
  { group: N_('Edit (when Settings > Editing is on)'), items: [
    ['F2', N_('Edit the paragraph in view (or double-click it)')],
    ['Esc / Ctrl+Enter', N_('Finish editing the block (a click elsewhere does too)')],
    ['Ctrl+S', N_('Save')],
    ['Ctrl+Z / Ctrl+Y', N_('Undo / redo an edit')],
  ] },
  { group: N_('Help'), items: [
    ['F1 / Ctrl+/', N_('This list')],
  ] },
];

/** Task 74: what the review's marks mean, by shape. */
export const MARKS: ReadonlyArray<[mark: string, what: string]> = [
  ['▌ +', N_('New: a bar and a "+" in the margin')],
  ['┆', N_('Changed: a bar and a dashed frame (and the changed words marked)')],
  ['−', N_('Removed: a "−" in the margin — click it for the old text')],
  ['‖ ↷', N_('Moved: a double bar; "↷" where it was')],
  [N_('underlined'), N_('Words added')],
  [N_('struck'), N_('Words removed')],
];

export function showShortcuts(doc: Document = document): HTMLDialogElement {
  const open = doc.querySelector<HTMLDialogElement>('dialog.shortcuts');
  if (open) return open;
  const dialog = doc.createElement('dialog');
  dialog.className = 'shortcuts';
  dialog.setAttribute('aria-labelledby', 'shortcuts-title');
  const h = doc.createElement('h2');
  h.id = 'shortcuts-title';
  h.textContent = t('Keyboard shortcuts');
  dialog.append(h);
  for (const { group, items } of SHORTCUTS) {
    const g = doc.createElement('h3');
    g.textContent = t(group);
    const dl = doc.createElement('dl');
    for (const [keys, what] of items) {
      const dt = doc.createElement('dt');
      for (const [i, chord] of keys.split(' / ').entries()) {
        if (i) dt.append(' / ');
        const kbd = doc.createElement('kbd');
        kbd.textContent = chord;
        dt.append(kbd);
      }
      const dd = doc.createElement('dd');
      dd.textContent = t(what);
      dl.append(dt, dd);
    }
    dialog.append(g, dl);
  }
  const mh = doc.createElement('h3');
  mh.textContent = t('Change marks');
  const ml = doc.createElement('dl');
  ml.className = 'marks';
  for (const [mark, what] of MARKS) {
    const dt = doc.createElement('dt');
    dt.textContent = t(mark); // the symbols have no entry: they stay as they are
    const dd = doc.createElement('dd');
    dd.textContent = t(what);
    ml.append(dt, dd);
  }
  dialog.append(mh, ml);
  const close = doc.createElement('button');
  close.type = 'button';
  close.className = 'shortcuts-close';
  close.textContent = t('Close');
  close.addEventListener('click', () => (typeof dialog.close === 'function' ? dialog.close() : dialog.remove())); // jsdom: no close()
  dialog.append(close);
  dialog.addEventListener('close', () => dialog.remove());
  doc.body.append(dialog);
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', ''); // jsdom
  close.focus();
  return dialog;
}

export function bindHelp(doc: Document = document): void {
  doc.addEventListener('keydown', (e) => {
    const f1 = e.key === 'F1' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey;
    const slash = e.key === '/' && e.ctrlKey && !e.altKey && !e.metaKey;
    if (!f1 && !slash) return;
    e.preventDefault();
    showShortcuts(doc);
  });
}
