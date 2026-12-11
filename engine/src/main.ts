import 'katex/dist/katex.min.css'; // KaTeX fonts ship as local assets (CSP: 'self')
import './tokens.css';
import './styles.css';
import { connect, postEvent, type HostMessage, type LoadDocument } from './bridge';
import { bindCopy, copyText, type CopyFormat } from './copy';
import { renderDocument } from './core';
import { mathMode, setMathMode, typesetStrict } from './core/render/math';
import { bindDiagrams, redrawDiagrams, renderDiagrams } from './core/render/diagram';
import { matchBlock, type Rendered } from './core/anchor';
import { patchBlocks } from './core/patch';
import { hasLateDefinitions, PROGRESSIVE_MIN, safePrefixEnd } from './core/progressive';
import { topLine } from './editor';
import { bindFind } from './find';
import { bindLinks, markMissingLinks } from './links';
import { bindOutline } from './outline';
import { bindRelated } from './related';
import { docxModel } from './docx';
import { bindDropOverlay, errorScreen, showNotice, welcomeScreen, type ScreenMessage } from './screens';
import { finishExport, prepareExport, showExportDialog, standaloneHtml } from './exporter';
import { retryBlocked, showBlocked, bindMissingImages } from './images';
import { applyReview, applyUndo, clearReview, undoOf } from './review';
import { bindChanges, changesIn } from './changes';
import { numberXrefs } from './core/crossref';
import { officeHtml } from './office';
import { fillEmbed, requestEmbeds } from './embeds';

/** Task 47: number figures / tables / equations and fill references — only documents that use them pay for it. */
const XREF_HINT = /\{#(?:fig|tbl|eq):|@(?:fig|tbl|eq):/;
// After every render / patch: figure numbers, and the host asked for embeds not asked for yet (Task 51).
const missingLinks = new Map<string, string[]>(); // Task 57: per document, the link targets the host found missing
const numbered = (root: Element, markdown: string, path = '') => {
  if (missingLinks.get(path)?.length) markMissingLinks(root, path, missingLinks.get(path)!); // a fresh root has no marks to clear
  root.classList.toggle('plain-text', /\.txt$/i.test(path)); // Task 55: a .txt keeps its line breaks (CSS)
  if (XREF_HINT.test(markdown)) numberXrefs(root);
  if (path && markdown.includes('![[')) requestEmbeds(root, path);
};
import { askComment, decorate, newNote, parseNotes, place, promptText, saveNotes, sourceOf, type Note } from './annotations';
import { blockSpan } from './copy';
import { goTo } from './changes';
import { bindShortcuts } from './shortcuts';
import { Editing } from './edit';
import { bindSpine } from './spine';
import { bindPanes } from './panes';
import { wake } from './wake';
import { restore, Tabs, topOf } from './tabs';
import { bindZoom, currentZoom, setZoom, stepZoom } from './zoom';
import { applyReading, showSettings, still, type Reading } from './reading';
import { applyStyle, BUILT_IN, firstFamily, loadTemplates, type StyleTemplate } from './style';
import { bindHelp, showShortcuts } from './help';
import { gitShort, versionControl, Versions, type Compare, type GitRev } from './versions';
import { clearFolds, foldUnchanged } from './fold';
import { bindSideBySide, closeSideBySide, openSideBySide, refreshSideList } from './sbs';
import { changeReport } from './report';
import { onLang, setLang, t, tn } from './i18n';

bindSideBySide(); // Task 71
const tabs = new Tabs(document.getElementById('doc')!, (fresh) => {
  closeSideBySide(); // another document: the two columns were this one's
  document.querySelector('.writing-pill')?.remove(); // Task 75: that was the other document's writing
  find.refresh();
  if (!fresh && tabs.active) wake(tabs.active.root, ':scope > .md-block'); // a tab detached mid-wake finishes now
  if (!fresh) outline.refresh(); // a new document builds its outline after its first paint (show)
  spine.refresh();
  showChanges(); // the new tab's change list (Task 43)
  syncEditButton();
});
const active = () => tabs.active;
// Task 59: zoom first (panels read html.narrow); a change keeps the block at the top where it was.
const keepPlace = (apply: () => void) => {
  const root = active()?.root;
  const at = root?.isConnected ? topOf(root) : undefined;
  apply();
  if (root && at) void restore(root, at);
};
bindZoom(keepPlace);
bindHelp(); // Task 60: F1 / Ctrl+/
const find = bindFind(() => active()?.root ?? null);
bindMissingImages(); // Task 56
const outline = bindOutline(() => active()?.root ?? null);
const copy = bindCopy();
const related = bindRelated();
// Task 67: Ctrl+F7 opens the newest file the agent touched (under this document's root).
document.addEventListener('keydown', (e) => {
  if (e.key !== 'F7' || !e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  const next = related.nextChanged();
  if (next) postEvent('open-related', next);
});
const spine = bindSpine(() => active()?.root ?? null, { outline: () => outline.toggle(), related: () => related.toggle() });
// Panel widths (dividers) and the edge tabs that open a closed panel (the user, 2026-12-07).
bindPanes({ outline: () => outline.toggle(), related: () => related.toggle() }, {
  outline: () => (active()?.root?.querySelectorAll(':scope > .md-block > :is(h1, h2, h3, h4, h5, h6)').length ?? 0) > 1,
  related: () => { const r = active()?.root; return !!r && !r.matches('.screen'); },
});
const drop = bindDropOverlay();
(window as unknown as { __mdvDrop: typeof drop }).__mdvDrop = drop; // tools/e2e reads the overlay latency

/** Welcome / error: the placeholder tab (path ''), replaced by the first real document. */
let lastScreen: ScreenMessage | undefined; // Task 77: shown again in a new language
function showScreen(m: ScreenMessage): void {
  lastScreen = m;
  const root = m.screen === 'welcome' ? welcomeScreen(m.recent ?? []) : errorScreen(m.path ?? '', m.message ?? '');
  tabs.add({ path: '', markdown: '', blocks: [], root });
}

/** Copy via the host's clipboard (the page may not write it without a permission prompt). */
function copyAs(format: CopyFormat | 'office'): void {
  if (format === 'office') { // Task 48: inline-styled HTML + plain text; the host inlines images and sets CF_HTML
    const tab = active();
    const sel = getSelection();
    if (tab?.path) postEvent('copy-office', JSON.stringify(officeHtml(tab, sel && sel.rangeCount ? sel.getRangeAt(0) : null)));
    return;
  }
  const text = copyText(format, active(), copy.target());
  if (text) postEvent('copy-text', text);
}
/** "Open in VS Code" at the block on top of the view; the host owns the path and the launch. */
const openInEditor = () => postEvent('open-in-editor', String(topLine(active())));
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'c') {
    e.preventDefault(); // (also keeps WebView2's DevTools "inspect" chord away)
    copyAs('markdown');
  } else if (e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'm') {
    e.preventDefault();
    toggleMath();
  } else if (e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'e') {
    e.preventDefault();
    openInEditor();
  }
});

/** First block visible at the top of the viewport, and where its top sits on screen. */
function topAnchor(root: HTMLElement): { index: number; el: Element; top: number } | undefined {
  const blocks = root.children;
  for (let i = 0; i < blocks.length; i++) {
    const top = blocks[i].getBoundingClientRect();
    if (top.bottom > 0) return { index: i, el: blocks[i], top: top.top };
  }
  return undefined;
}

/**
 * After a live reload, briefly tint exactly the blocks the diff inserted (changed or new). A background
 * fade only — no size change, so no layout shift. Off under prefers-reduced-motion.
 */
function markChanged(blocks: Element[]): void {
  if (still()) return; // Task 88: Settings > Animations off too
  for (const b of blocks) {
    b.classList.add('md-changed');
    b.addEventListener('animationend', () => b.classList.remove('md-changed'), { once: true });
  }
}

// Math channel (Task 22): FAST = KaTeX (default), STRICT = MathJax, loaded on first use. Remembered.
let mode = mathMode();
const typeset = (root: Element) => {
  if (mode === 'strict') void typesetStrict(root).then(() => root === active()?.root && find.refresh());
  void renderDiagrams(root).then((n) => n && root === active()?.root && find.refresh()); // Task 82: mermaid, after paint
};
// Task 82: diagrams follow light / dark / High Contrast; the Source / Diagram toggle.
bindDiagrams();
for (const q of ['(prefers-color-scheme: dark)', '(forced-colors: active)']) {
  matchMedia(q).addEventListener?.('change', () => { for (const tab of tabs.list) void redrawDiagrams(tab.root); void redrawDiagrams(document.querySelector('.sbs')); });
}

/** Switch channels: every tab re-renders (the reader keeps their place), the host's menu follows. */
function toggleMath(): void {
  mode = mode === 'fast' ? 'strict' : 'fast';
  setMathMode(mode);
  for (const tab of tabs.list) {
    const view = renderDocument(tab.markdown, mode, tab.base);
    numbered(view.root, tab.markdown, tab.path);
    const at = tabs.replaceRoot(tab, view.root, view.blocks);
    if (baselines.has(tab.path)) review(tab.path);
    if (mode === 'strict') {
      // MathJax changes formula heights after the swap: put the reader back once it's done.
      void typesetStrict(view.root).then(() => {
        if (at && tab === tabs.active && tab.root === view.root) void restore(view.root, at);
        find.refresh();
      });
    }
  }
  find.refresh();
  outline.refresh();
  postEvent('math-mode', mode);
}

/**
 * @param quiet  the second half of a progressive first load: no change fade, measured as 'mdv:complete'.
 * @param since  when the load started (so 'mdv:complete' covers the whole load).
 */
// Task 42: per file, the source last read (from the host). Reviewed once the complete document has painted.
const baselines = new Map<string, string>();
// Task 66: the changes ticked off, per document (block keys; stored beside the baseline, cleared with it).
const seen = new Map<string, Set<string>>();
const saveSeen = (path: string) => postEvent('seen-save', JSON.stringify({ path, seen: [...(seen.get(path) ?? [])] }));
const changes = bindChanges(() => active()?.root, document, {
  copy: () => { // Task 72: Copy changes (the comments too, if any)
    const tab = active();
    if (!tab?.path) return;
    const since = tab.root.querySelector('.review-bar span')?.textContent?.split(' \u00B7 ')[0] ?? 'Since you last read';
    const list = notes.get(tab.path);
    const comments = list?.length ? promptText(tab.path, tab.markdown, tab.blocks, place(list, tab.blocks)) : undefined;
    postEvent('copy-text', changeReport({ path: tab.path, markdown: tab.markdown, blocks: tab.blocks, root: tab.root }, since, comments));
  },
  isSeen: (k) => !!active() && (seen.get(active()!.path)?.has(k) ?? false),
  toggle: (k) => {
    const tab = active();
    if (!tab?.path) return;
    const set = seen.get(tab.path) ?? new Set<string>();
    if (!set.delete(k)) set.add(k);
    seen.set(tab.path, set);
    saveSeen(tab.path);
    paintSeen(tab.path);
    showChanges();
    refreshSideList(); // Task 84: the same tick in side by side's list
  },
  undo: (c) => { // Task 97: put one change back (written through the host), then on to the next one
    const tab = active();
    const edits = undoOf.get(c.el);
    if (!tab?.path || reading?.editing !== true || !edits) return null;
    return () => {
      const i = changesIn(tab.root).findIndex((x) => x.el === c.el);
      const name = tab.path.split(/[\\/]/).pop()!;
      edit.revert(tab.path, applyUndo(tab.markdown, edits), t('Undo this change? The earlier text is written back to {name}.', { name }),
        () => requestAnimationFrame(() => setTimeout(() => { const list = changesIn(tab.root); const next = list[i] ?? list.at(-1); if (next) goTo(next.el); })));
    };
  },
});

/** Seen changes fade on the page; the pill counts them and, all seen, offers Mark as read. */
// Task 68: "Only changes" — one switch for the session; re-applied after every review. Toggling keeps the reader on
// the block at the top (or, turning it on with that block folded away, goes to the first change).
let onlyChanges = false;
function toggleOnly(): void {
  const tab = active();
  if (!tab?.path || !tab.root.querySelector('.review-changed, .review-added, .review-deleted, .review-moved')) return;
  onlyChanges = !onlyChanges;
  const top = [...tab.root.children].find((c) => c.classList.contains('md-block') && !c.classList.contains('rv-fold-hidden') && c.getBoundingClientRect().bottom > 0);
  const was = top?.getBoundingClientRect().top ?? 0;
  if (onlyChanges) foldUnchanged(tab.root); else clearFolds(tab.root);
  tab.root.querySelector('.review-only')?.setAttribute('aria-pressed', String(onlyChanges));
  if (top && !top.classList.contains('rv-fold-hidden')) window.scrollBy(0, top.getBoundingClientRect().top - was);
  else { const first = tab.root.querySelector('.review-changed, .review-added, .review-deleted, .review-moved'); if (first) first.scrollIntoView({ block: 'center' }); }
  spine.refresh();
}
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'h')) return;
  e.preventDefault();
  toggleOnly();
});

function paintSeen(path: string): void {
  const tab = tabs.get(path);
  if (!tab) return;
  const set = seen.get(path) ?? new Set<string>();
  const list = changesIn(tab.root);
  let n = 0;
  for (const c of list) {
    const on = set.has(c.key);
    c.el.classList.toggle('review-seen', on);
    if (c.el.previousElementSibling?.matches('.review-deleted')) c.el.previousElementSibling.classList.toggle('review-seen', on);
    if (on) n++;
  }
  const bar = tab.root.querySelector('.review-bar');
  if (!bar) return;
  let count = bar.querySelector('.review-seen-count');
  if (!count) {
    count = document.createElement('span');
    count.className = 'review-seen-count';
    bar.querySelector('span')?.after(count);
  }
  count.textContent = n ? t('{n} of {total} seen', { n, total: list.length }) : '';
  bar.classList.toggle('all-seen', list.length > 0 && n === list.length);
}
// Task 44: comments per file (from the host on open; saved back through it).
const notes = new Map<string, Note[]>();

/** The active tab's changes and comments: the related panel's lists, the spine's marks, the margin bars. */
// Task 65: the versions seen this session, and what each document is compared with (default: what you last read).
const versions = new Versions();
const compare = new Map<string, Compare>();
// Task 45: per document, the git revisions the host listed and the texts fetched (null: the file isn't in that revision).
const gitRevs = new Map<string, GitRev[]>();
const gitText = new Map<string, string | null>();
const gitKey = (path: string, id: string) => `${path}\n${id}`;

function showChanges(): void {
  const tab = active();
  const control = tab?.path ? versionControl(document, versions.list(tab.path), compare.get(tab.path) ?? { kind: 'read' }, (c) => {
    compare.set(tab.path, c);
    if (c.kind === 'git' && !gitText.has(gitKey(tab.path, c.id))) postEvent('git-show', JSON.stringify({ path: tab.path, id: c.id })); // reviewed when it arrives
    else review(tab.path);
  }, gitRevs.get(tab.path)) : null;
  related.setChanges(changes.section(control), commentsSection());
  outline.marks(); // Task 70
  spine.refresh();
}

function commentsSection(): HTMLElement | null {
  const tab = active();
  const list = tab && notes.get(tab.path);
  if (!tab || !list?.length) return null;
  const placed = place(list, tab.blocks);
  decorate(tab.root, placed);
  const box = document.createElement('section');
  box.className = 'rel-notes';
  const head = document.createElement('div');
  head.className = 'changes-head';
  const h = document.createElement('h2');
  h.textContent = t('Comments · {n}', { n: list.length });
  const copy = Object.assign(document.createElement('button'), { type: 'button', className: 'follow-toggle', textContent: t('Copy as prompt') });
  copy.title = t('Every comment with its lines and quoted source, for an agent');
  copy.addEventListener('click', () => postEvent('copy-text', promptText(tab.path, tab.markdown, tab.blocks, placed)));
  head.append(h, copy);
  const ul = document.createElement('ul');
  placed.sort((a, b) => (a.outdated === b.outdated ? a.first - b.first : a.outdated ? 1 : -1)).forEach((p) => {
    const li = document.createElement('li');
    li.className = 'note-entry';
    const go = Object.assign(document.createElement('button'), { type: 'button', className: `rel note${p.outdated ? ' note-outdated' : ''}` });
    const [a, b] = p.outdated ? p.note.lines : sourceOf(tab.markdown, tab.blocks, p.first, p.last).lines;
    const at = a === b ? `L${a}` : `L${a}–${b}`;
    go.textContent = p.outdated ? t('{lines} (changed) · {comment}', { lines: at, comment: p.note.comment }) : `${at} · ${p.note.comment}`;
    if (!p.outdated) {
      const blocks = [...tab.root.children].filter((c) => c.classList.contains('md-block'));
      go.addEventListener('click', () => blocks[p.first] && goTo(blocks[p.first]));
    }
    go.title = p.note.comment;
    const del = Object.assign(document.createElement('button'), { type: 'button', className: 'note-delete', textContent: '×' });
    del.setAttribute('aria-label', t('Delete comment: {comment}', { comment: p.note.comment }));
    del.title = t('Delete this comment'); // Task 61
    del.addEventListener('click', () => {
      const next = list.filter((n) => n !== p.note);
      notes.set(tab.path, next);
      saveNotes(tab.path, next);
      if (!next.length) decorate(tab.root, []);
      showChanges();
    });
    li.append(go, del);
    ul.append(li);
  });
  box.append(head, ul);
  return box;
}

/** Ctrl+Shift+A: comment on the selected blocks (or the block at the reading line). */
async function annotate(): Promise<void> {
  const tab = active();
  if (!tab || !tab.path) return;
  const sel = getSelection();
  let span = sel && sel.rangeCount && !sel.isCollapsed ? blockSpan(sel.getRangeAt(0), tab) : null;
  if (!span) {
    const blocks = [...tab.root.children].filter((c) => c.classList.contains('md-block'));
    const i = blocks.findIndex((b) => b.getBoundingClientRect().bottom > innerHeight * 0.25);
    if (i < 0 || tab.blocks[i]?.derived) return;
    span = [i, i];
  }
  const draft = newNote(tab.markdown, tab.blocks, span[0], span[1], '');
  const text = await askComment(draft.quote);
  if (!text) return;
  const list = [...(notes.get(tab.path) ?? []), { ...draft, comment: text }];
  notes.set(tab.path, list);
  saveNotes(tab.path, list);
  related.reveal();
  showChanges();
}
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'a') {
    e.preventDefault();
    void annotate();
  }
});

/** A floating "Comment" button at the top-right of the current selection; clicking it runs annotate(). */
let selBtn: HTMLButtonElement | null = null;
function updateCommentButton(): void {
  const tab = active();
  const sel = getSelection();
  const range = sel && sel.rangeCount && !sel.isCollapsed ? sel.getRangeAt(0) : null;
  if (!tab?.path || !range || !blockSpan(range, tab)) { if (selBtn) selBtn.style.display = 'none'; return; }
  if (!selBtn) {
    selBtn = Object.assign(document.createElement('button'), { type: 'button', className: 'sel-comment', textContent: t('Comment') });
    selBtn.title = t('Comment on the selected text (or the paragraph in view)');
    selBtn.addEventListener('mousedown', (e) => e.preventDefault()); // keep the selection alive
    selBtn.addEventListener('click', () => { if (selBtn) selBtn.style.display = 'none'; void annotate(); });
    document.body.append(selBtn);
  }
  const r = range.getBoundingClientRect();
  selBtn.style.display = 'block';
  selBtn.style.left = `${Math.max(8, Math.min(r.right - selBtn.offsetWidth, innerWidth - selBtn.offsetWidth - 8))}px`;
  selBtn.style.top = `${Math.max(8, r.top - selBtn.offsetHeight - 6)}px`;
}
document.addEventListener('selectionchange', updateCommentButton);
document.addEventListener('scroll', () => { if (selBtn) selBtn.style.display = 'none'; }, true);
function review(path: string): void {
  const tab = tabs.get(path);
  const mode = compare.get(path) ?? { kind: 'read' };
  // Task 45: a git revision's text once the host sent it ('' when the file isn't in that revision: all of it is new)
  const fromGit = mode.kind === 'git' && gitText.has(gitKey(path, mode.id)) ? gitText.get(gitKey(path, mode.id)) ?? '' : undefined;
  const chosen = mode.kind === 'read' ? undefined : mode.kind === 'git' ? fromGit : versions.base(path, mode);
  if ((mode.kind === 'last' || mode.kind === 'version') && chosen === undefined) compare.delete(path); // that version is no longer kept
  const baseline = chosen ?? baselines.get(path);
  if (!tab) return;
  // Task 63: struck old words take room, so a changed paragraph above the screen can grow — hold the first visible block.
  const top = tab === tabs.active && !changes.follow ? [...tab.root.children].find((c) => c.classList.contains('md-block') && c.getBoundingClientRect().bottom > 0) : undefined;
  const was = top?.getBoundingClientRect().top;
  const nth = versions.list(path).findIndex((v) => mode.kind === 'version' && v.at === mode.at) + 1;
  const sinceText = chosen === undefined ? undefined : mode.kind === 'git' ? t('Since {rev}', { rev: gitShort(mode.id) }) : mode.kind === 'last' ? t('Since the write before') : t('Since version {n}', { n: nth });
  const sinceLabel = chosen === undefined ? undefined : mode.kind === 'git' ? mode.label : mode.kind === 'last' ? t('The write before') : t('Version {n}', { n: nth });
  if (baseline === undefined || baseline === tab.markdown) clearReview(tab.root);
  else applyReview(tab.root, tab.blocks, baseline, path, tab.base, {
    read: () => { baselines.set(path, tab.markdown); compare.delete(path); seen.delete(path); showChanges(); }, // this version is now "read"
    list: () => related.reveal(),
    only: { on: onlyChanges, toggle: toggleOnly },
    sideBySide: () => openSideBySide(baseline, tab.markdown, sinceLabel ?? t('What you last read'), tab.base, document, changes.list),
    since: sinceText,
    undoAll: reading?.editing === true ? () => edit.revert(path, baseline, t('Undo every change in {name}? The file is put back as it was in the compared version.', { name: path.split(/[\\/]/).pop()! })) : undefined,
  });
  const moved = top?.isConnected && was !== undefined ? top.getBoundingClientRect().top - was : 0;
  if (Math.abs(moved) >= 1) window.scrollBy(0, moved); // only when something grew: a scroll would stop a smooth one in flight
  paintSeen(path);
  // Task 71: open side by side follows the document (a live reload, another comparison).
  if (tab === tabs.active && document.querySelector('.sbs')) {
    if (baseline === undefined || baseline === tab.markdown) closeSideBySide();
    else openSideBySide(baseline, tab.markdown, sinceLabel ?? t('What you last read'), tab.base, document, changes.list);
  }
  if (onlyChanges && tab === tabs.active && tab.root.querySelector('.review-bar')) foldUnchanged(tab.root); // Task 68
  if (tab === tabs.active) { showChanges(); changes.refollow(); }
}

// Task 75: an agent streaming a file writes many times a second. Writes closer than BURST_MS are a burst: the text
// follows live, the pill says "Being written…", and the review waits until the writing stops. A write that empties the
// file or halves it (truncate-then-write) is held back for BURST_MS and shown only if nothing replaces it.
const BURST_MS = 1500;
const bursts = new Map<string, { last: number; n: number; hold: number; settle: number }>();
const burstOf = (path: string) => {
  let b = bursts.get(path);
  if (!b) bursts.set(path, (b = { last: -Infinity, n: 0, hold: 0, settle: 0 }));
  return b;
};
function writing(path: string, n: number): void {
  if (active()?.path !== path) return;
  let pill = document.querySelector<HTMLElement>('.writing-pill');
  if (!pill) {
    pill = document.createElement('div');
    pill.className = 'writing-pill';
    pill.setAttribute('role', 'status');
    document.body.append(pill);
  }
  pill.textContent = tn(n, 'Being written… ({n} write)', 'Being written… ({n} writes)');
}
const doneWriting = () => document.querySelector('.writing-pill')?.remove();
/** Review now, or — in a burst — once the writing has stopped. */
function reviewSettled(path: string): void {
  const b = burstOf(path);
  clearTimeout(b.settle);
  if (b.n > 1 && performance.now() - b.last < BURST_MS) {
    b.settle = window.setTimeout(() => { b.n = 0; doneWriting(); review(path); }, BURST_MS);
    return;
  }
  // (b.n is left alone: the next write within BURST_MS makes it 2 — resetting it here kept every burst at 1)
  doneWriting();
  review(path);
}

function show(doc: LoadDocument, quiet = false, since?: number, settled = false): void {
  const host = document.getElementById('doc');
  if (!host) return;
  if (!settled && !quiet && doc.path && !doc.focus && tabs.get(doc.path)) { // a live reload (Task 75)
    const b = burstOf(doc.path);
    const now = performance.now();
    b.n = now - b.last < BURST_MS ? b.n + 1 : 1;
    b.last = now;
    clearTimeout(b.hold);
    if (doc.markdown.length < tabs.get(doc.path)!.markdown.length * 0.5) { // likely mid-write: wait and see
      writing(doc.path, b.n);
      b.hold = window.setTimeout(() => show(doc, false, undefined, true), BURST_MS);
      return;
    }
    if (b.n > 1) writing(doc.path, b.n);
  }
  if (doc.path) {
    // The host's baseline (last read on this machine), else — for a document just opened — this version: changes
    // made while it's open (an agent writing to it) count from here. A live reload keeps the baseline it has.
    if (doc.baseline !== undefined) baselines.set(doc.path, doc.baseline);
    else if (!tabs.get(doc.path)) baselines.set(doc.path, doc.markdown);
    if (!tabs.get(doc.path) && doc.notes !== undefined) notes.set(doc.path, parseNotes(doc.notes)); // Task 44
    if (!tabs.get(doc.path) && doc.seen !== undefined) { // Task 66
      try { const a = JSON.parse(doc.seen); if (Array.isArray(a)) seen.set(doc.path, new Set(a.filter((x): x is string => typeof x === 'string'))); } catch { /* ignore */ }
    }
    if (owning) versions.amend(doc.path, doc.markdown); // an own edit is this version, changed: no "Changes · 0" panel
    else versions.push(doc.path, doc.markdown); // Task 65: every version seen while open (an unchanged save isn't one)
  }
  // After the frame that paints this document (rAF, then a task): measure load → painted (tools/e2e,
  // Task 20), then build the outline — built in the same frame it added ~0.3 s to a 1 MB first paint
  // (measured: median ~0.97 s vs ~0.67 s; after the paint: ~0.69 s vs ~0.67 s).
  const start = since ?? performance.now();
  requestAnimationFrame(() => setTimeout(() => {
    performance.measure(quiet ? 'mdv:complete' : 'mdv:show', { start });
    outline.refresh();
    spine.refresh();
    if (tabs.active) wake(tabs.active.root, ':scope > .md-block'); // smooth scrolling once painted (wake.ts)
    // The review needs the whole document (not a progressive prefix): after the paint, off the first frame.
    if (doc.path && tabs.get(doc.path)?.markdown === doc.markdown) reviewSettled(doc.path);
  }));
  const tab = tabs.get(doc.path);

  if ((!tab || doc.path === '') && doc.path !== '' && doc.markdown.length >= PROGRESSIVE_MIN) {
    // Large file (Task 20): paint a safe prefix now; render the whole thing once that has painted, as a
    // quiet reload — the prefix's blocks are kept (same keys), so what's on screen doesn't move.
    const cut = safePrefixEnd(doc.markdown);
    if (cut < doc.markdown.length) {
      const prefix = doc.markdown.slice(0, cut);
      const first = renderDocument(prefix, mode, doc.base);
      numbered(first.root, prefix, doc.path);
      // Definitions further down can change how prefix links/footnotes render: then keep nothing.
      const late = hasLateDefinitions(doc.markdown, cut);
      const blocks = late ? first.blocks.map((b) => ({ ...b, key: `partial:${b.key}` })) : first.blocks;
      tabs.add({ markdown: prefix, blocks, path: doc.path, root: first.root, base: doc.base });
      typeset(first.root);
      requestAnimationFrame(() => setTimeout(() => {
        if (tabs.get(doc.path)?.markdown === prefix) show({ ...doc, focus: false }, true, start); // not superseded
      }));
      return;
    }
  }
  const view = renderDocument(doc.markdown, mode, doc.base);
  numbered(view.root, doc.markdown, doc.path);

  if (!tab || doc.path === '') {
    // A document not open yet (or the welcome / error page): a new tab, from the top.
    tabs.add({ markdown: doc.markdown, blocks: view.blocks, path: doc.path, root: view.root, base: doc.base });
    typeset(view.root);
    return;
  }

  // Live reload of an open file — active or in the background: patch only the changed blocks.
  const isActive = tab === tabs.active;
  clearReview(tab.root); // the root's children must be just the blocks (patch, anchor); reviewed again after the paint
  const anchor = isActive ? topAnchor(tab.root) : undefined;
  const prev: Rendered = { markdown: tab.markdown, blocks: tab.blocks };
  const { changed } = patchBlocks(tab.root, prev, view, doc.markdown);
  numbered(tab.root, doc.markdown, doc.path); // kept blocks may hold stale numbers (a figure inserted above)
  if (!quiet) markChanged(changed); // in a background tab the fade plays when the tab is shown again
  if (!quiet && !isActive) { tab.updated = true; tabs.paint(); } // Task 43: a dot until it's viewed
  const followed = isActive && !quiet && changes.followed(changed); // Task 43 follow mode
  const next: Rendered = { markdown: doc.markdown, blocks: view.blocks };
  tab.markdown = next.markdown;
  tab.blocks = next.blocks;
  tab.base = doc.base;
  typeset(tab.root);
  if (!isActive && tab.saved) {
    // Block indexes moved: keep the reader on the same content (same rule as the active tab's anchor).
    const j = matchBlock(prev, tab.saved.index, next);
    tab.saved = j >= 0 ? { index: j, top: tab.saved.top } : undefined;
  }

  if (followed) {
    // Follow mode already went to the change: don't pull the reader back.
  } else if (anchor && anchor.el.isConnected) {
    window.scrollBy(0, anchor.el.getBoundingClientRect().top - anchor.top); // same node: exact
  } else if (anchor) {
    const j = matchBlock(prev, anchor.index, next); // the anchor block itself was edited
    if (j >= 0) {
      tab.root.children[j].scrollIntoView({ block: 'start' });
      window.scrollBy(0, -anchor.top);
    }
  }
  if (doc.focus) tabs.activate(doc.path);
  if (tab === tabs.active) find.refresh();
}

// Task 77: a language change. tx() has re-labelled the chrome and the panels re-paint themselves; what each document
// shows is rebuilt through the usual paths: the welcome / error screen, every review (bar, marks, side by side), the tab
// strip, the change list and comments, the spine.
onLang(() => {
  if (active()?.path === '' && lastScreen) showScreen(lastScreen);
  for (const tab of tabs.list) if (tab.path && tab.root.querySelector('.review-bar')) review(tab.path);
  tabs.paint();
  showChanges();
  spine.refresh();
});

bindShortcuts();
bindLinks();
let styles: StyleTemplate[] = BUILT_IN; // Task 86
let template: StyleTemplate = BUILT_IN[0];
let owning = false; // show() is putting up the user's own edit
let reading: Reading | null = null; // Task 87: what Ctrl+Shift+W toggles (null until the host sent the settings)
// Task 93: editing a block in place (only with Settings > Editing on).
const edit = new Editing({
  enabled: () => reading?.editing === true,
  active: () => tabs.active,
  tab: (p) => tabs.get(p),
  apply: (path, markdown) => { // the user's own edit: shown, and not a new version (Task 65 lists outside writes)
    const base = tabs.get(path)?.base;
    owning = true;
    try { show({ type: 'load', path, markdown, ...(base ? { base } : {}) }, true); } finally { owning = false; }
  },
  dirty: () => syncEditButton(),
  activate: (p) => tabs.activate(p),
  baselines,
});
tabs.beforeClose = (p, close) => edit.canClose(p, close);
// The edit switch, bottom right of the reading column (Settings > Editing, one click away), and beside it, while the
// tab has unsaved edits, Save. On, the block under the pointer is outlined: double-click edits it.
const editBar = document.createElement('div');
editBar.className = 'edit-bar';
editBar.hidden = true;
const saveButton = document.createElement('button');
saveButton.className = 'edit-save';
saveButton.addEventListener('click', () => { const p = active()?.path; if (p) edit.save(p); });
const editButton = document.createElement('button');
editButton.className = 'toggle-edit';
editButton.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 13l.8-3.2 7-7a1.4 1.4 0 012 2l-7 7L3 13zM9.6 4l2.4 2.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg><span></span>'; // static, ours
editBar.append(saveButton, editButton);
document.body.append(editBar);
function syncEditButton(): void {
  const tab = active();
  editBar.hidden = !reading || !tab?.path || tab.root.matches('.screen'); // welcome / error: nothing to edit
  const on = reading?.editing === true;
  document.body.classList.toggle('editing-on', on);
  editButton.setAttribute('aria-pressed', String(on));
  editButton.querySelector('span')!.textContent = on ? t('Done editing') : t('Edit');
  editButton.title = on ? t('Double-click a block to edit it. Click here when you are done.') : t('Turn on editing, then double-click a block to edit it');
  saveButton.hidden = !on || !tab?.path || !edit.isDirty(tab.path);
  saveButton.textContent = t('Save');
  saveButton.title = t('Save to the file (Ctrl+S)');
}
editButton.addEventListener('click', () => {
  if (!reading) return;
  if (reading.editing) {
    if (edit.editing) edit.commit(); // the block being edited is kept, as a click anywhere else keeps it
    if (tabs.list.some((x) => x.path && edit.isDirty(x.path))) return void showNotice(t('You have unsaved edits.'), { label: t('Save'), run: () => edit.saveAll() });
  }
  reading = { ...reading, editing: !reading.editing };
  applyReading(reading);
  postEvent('settings-save', JSON.stringify(reading));
  syncEditButton();
  const path = active()?.path;
  if (path) review(path); // the review's undo buttons come and go with editing
  showNotice(reading.editing ? t('Editing on: double-click a block to edit it. Esc or a click outside finishes; Ctrl+S saves.') : t('Editing off'));
});
// Task 87: Ctrl+Shift+W — full width / column, the top block kept in place, remembered like any setting.
document.addEventListener('keydown', (e) => {
  if (!e.ctrlKey || !e.shiftKey || e.altKey || e.metaKey || e.key.toLowerCase() !== 'w' || !reading) return;
  e.preventDefault();
  const r: Reading = { ...reading, width: reading.width === 'full' ? 'column' : 'full' };
  keepPlace(() => { reading = r; applyReading(r); });
  postEvent('settings-save', JSON.stringify(r));
  showNotice(r.width === 'full' ? t('Full width') : t('Column'));
});
// Ctrl+Shift+L: light / dark by hand — the other one of what the page shows now (the host applies and remembers it).
document.addEventListener('keydown', (e) => {
  if (!e.ctrlKey || !e.shiftKey || e.altKey || e.metaKey || e.key.toLowerCase() !== 'l' || !reading) return;
  e.preventDefault();
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  reading = { ...reading, appearance: dark ? 'light' : 'dark' };
  postEvent('settings-save', JSON.stringify(reading));
  showNotice(dark ? t('Light') : t('Dark'));
});
const named = new Set<string>(); // broken templates already shown in a notice
// Uncaught errors go to the host's errors.log (local only; ⋯ > Copy diagnostic info).
addEventListener('error', (e) => postEvent('error', `${e.message} (${e.filename}:${e.lineno}:${e.colno})\n${(e.error as Error | undefined)?.stack ?? ''}`));
addEventListener('unhandledrejection', (e) => postEvent('error', `unhandled rejection: ${(e.reason as Error | undefined)?.stack ?? String(e.reason)}`));

const hosted = connect((m: HostMessage) => {
  if (m.type === 'math-toggle') return toggleMath();
  if (m.type === 'close') return tabs.closeActive();
  if (m.type === 'help') return void showShortcuts();
  if (m.type === 'lang') return setLang(m.lang); // Task 77
  if (m.type === 'settings') { // Task 88: on ready (applied before the documents), and ⋯ > Settings… (open)
    if (m.styles) { // Task 86: own templates, as the host read them; a broken one is named once
      const { list, broken } = loadTemplates(m.styles);
      styles = list;
      const fresh = broken.filter((b) => !named.has(b));
      fresh.forEach((b) => named.add(b));
      if (fresh.length) showNotice(t('A style template was skipped: {list}', { list: fresh.join('; ') }));
    }
    const apply = (r: Reading) => keepPlace(() => { reading = r; template = applyStyle(styles, r.style); applyReading(r); syncEditButton(); });
    apply(m.settings);
    if (m.open) {
      let timer = 0;
      showSettings(m.settings, m.fonts ?? [], (r) => {
        apply(r);
        clearTimeout(timer);
        timer = window.setTimeout(() => postEvent('settings-save', JSON.stringify(r)), 250); // a slider fires per step
      }, document, styles, () => postEvent('styles-folder'),
      m.assoc === undefined ? undefined : { on: m.assoc, set: (on) => postEvent('assoc-set', on ? 'on' : 'off'), defaults: () => postEvent('default-apps') });
    }
    return;
  }
  if (m.type === 'git') { // Task 45: what this file can be compared with in git
    gitRevs.set(m.path, m.revisions);
    if (active()?.path === m.path) showChanges();
    return;
  }
  if (m.type === 'git-text') {
    gitText.set(gitKey(m.path, m.id), m.text);
    const c = compare.get(m.path);
    if (c?.kind === 'git' && c.id === m.id) review(m.path);
    return;
  }
  if (m.type === 'zoom') return setZoom(stepZoom(currentZoom(), m.step), keepPlace);
  if (m.type === 'notice') return void showNotice(m.text, m.action && m.path ? { label: m.action, run: () => postEvent('show-in-folder', m.path) } : undefined);
  if (m.type === 'screen') return showScreen(m);
  if (m.type === 'drag') return drop.drag(m);
  if (m.type === 'image-blocked') return showBlocked(m);
  if (m.type === 'image-retry') return retryBlocked();
  if (m.type === 'transclusion') {
    const el = fillEmbed(m, mode);
    if (el?.dataset.tab) { requestEmbeds(el, el.dataset.tab); typeset(el); if (active()?.root.contains(el)) find.refresh(); }
    return;
  }
  if (m.type === 'export-dialog') return void showExportDialog(m.settings);
  if (m.type === 'export-prepare') return prepareExport(m, active()?.root ?? null, active()?.path ?? '');
  if (m.type === 'export-done') return finishExport();
  if (m.type === 'export-docx') {
    const tab = active();
    if (!tab) return;
    const title = tab.root.querySelector('h1')?.textContent?.trim() || tab.path.split(/[\\/]/).pop() || 'Document';
    // Task 86: Word takes the template's fonts (Settings' own still win, host-side).
    const f = { body: firstFamily(template.tokens['--font-read']), heading: firstFamily(template.tokens['--font-display']), code: firstFamily(template.tokens['--font-mono']) };
    return postEvent('export-docx-data', JSON.stringify({ ...docxModel(tab.root, title), fonts: f }));
  }
  if (m.type === 'export-html') {
    const tab = active();
    if (!tab) return;
    const title = tab.root.querySelector('h1')?.textContent?.trim() || tab.path.split(/[\\/]/).pop() || 'Document';
    return void standaloneHtml(tab.root, title).then((html) => postEvent('export-html-data', html));
  }
  if (m.type === 'saved') return edit.saved(m); // the host already showed any reason
  if (m.type === 'save-all') return edit.saveAll();
  if (m.type === 'load') { if (!edit.intercept(m)) show(m); }
  else if (m.type === 'copy') copyAs(m.format);
  else if (m.type === 'editor') openInEditor();
  else {
    related.show(m);
    missingLinks.set(m.path, m.links.filter((e) => e.missing).map((e) => e.path));
    const root = tabs.get(m.path)?.root;
    if (root) markMissingLinks(root, m.path, missingLinks.get(m.path)!);
  }
});
if (hosted) postEvent('math-mode', mode); // the host's View menu shows the current channel
if (!hosted) {
  // Plain-browser dev loop (`npm run dev`): no MAUI host, so render a sample.
  show({
    type: 'load',
    path: 'dev-sample.md',
    markdown: '# Dev sample\n\nNo host — running in a browser.\n\n- [x] engine\n- [ ] shell',
  });
}
