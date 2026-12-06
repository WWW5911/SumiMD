/**
 * Task 60: every shortcut on one sheet, grouped by what you want to do — F1, Ctrl+/ or ⋯ > Keyboard shortcuts
 * ({"type":"help"}). A native modal <dialog> (focus trapped, Esc closes). Text only. tests/help.test.ts checks that
 * every chord the engine binds is listed here.
 */
export const SHORTCUTS: ReadonlyArray<{ group: string; items: ReadonlyArray<[keys: string, what: string]> }> = [
  { group: 'Open and close', items: [
    ['Ctrl+O', 'Open a Markdown file'],
    ['Ctrl+W', 'Close the document in front'],
    ['Ctrl+Tab / Ctrl+Shift+Tab', 'Next / previous document (also Ctrl+PageDown / Ctrl+PageUp)'],
  ] },
  { group: 'Find your way', items: [
    ['Ctrl+F', 'Find in the document (Enter / Shift+Enter or F3: next / previous, Esc: close)'],
    ['Ctrl+Shift+O', 'Show or hide the outline (the list of headings)'],
    ['Ctrl+Shift+F', 'Show or hide related files (links, backlinks, this folder)'],
    ['F7 / Shift+F7', 'Next / previous change since you last read'],
    ['Ctrl+F7', 'Open the newest file that changed in this folder'],
    ['Ctrl+Shift+H', 'Show only the changes (fold the rest away) / everything'],
  ] },
  { group: 'Read', items: [
    ['Ctrl+= / Ctrl+-', 'Bigger / smaller text (also Ctrl+mouse wheel)'],
    ['Ctrl+0', 'Text at actual size'],
    ['Ctrl+Shift+M', 'Math: exact layout (slower) or fast'],
  ] },
  { group: 'Share and act', items: [
    ['Ctrl+P', 'Print'],
    ['Ctrl+Shift+E', 'Export as PDF'],
    ['Ctrl+Shift+C', 'Copy the selected text as Markdown'],
    ['Ctrl+Shift+A', 'Comment on the selected text (or the paragraph in view)'],
    ['Ctrl+E', 'Open in VS Code at this place (when VS Code is installed)'],
  ] },
  { group: 'Help', items: [
    ['F1 / Ctrl+/', 'This list'],
  ] },
];

/** Task 74: what the review's marks mean, by shape. */
export const MARKS: ReadonlyArray<[mark: string, what: string]> = [
  ['▌ +', 'New: a bar and a "+" in the margin'],
  ['┆', 'Changed: a bar and a dashed frame (and the changed words marked)'],
  ['−', 'Removed: a "−" in the margin — click it for the old text'],
  ['‖ ↷', 'Moved: a double bar; "↷" where it was'],
  ['underlined', 'Words added'],
  ['struck', 'Words removed'],
];

export function showShortcuts(doc: Document = document): HTMLDialogElement {
  const open = doc.querySelector<HTMLDialogElement>('dialog.shortcuts');
  if (open) return open;
  const dialog = doc.createElement('dialog');
  dialog.className = 'shortcuts';
  dialog.setAttribute('aria-labelledby', 'shortcuts-title');
  const h = doc.createElement('h2');
  h.id = 'shortcuts-title';
  h.textContent = 'Keyboard shortcuts';
  dialog.append(h);
  for (const { group, items } of SHORTCUTS) {
    const g = doc.createElement('h3');
    g.textContent = group;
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
      dd.textContent = what;
      dl.append(dt, dd);
    }
    dialog.append(g, dl);
  }
  const mh = doc.createElement('h3');
  mh.textContent = 'Change marks';
  const ml = doc.createElement('dl');
  ml.className = 'marks';
  for (const [mark, what] of MARKS) {
    const dt = doc.createElement('dt');
    dt.textContent = mark;
    const dd = doc.createElement('dd');
    dd.textContent = what;
    ml.append(dt, dd);
  }
  dialog.append(mh, ml);
  const close = doc.createElement('button');
  close.type = 'button';
  close.className = 'shortcuts-close';
  close.textContent = 'Close';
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
