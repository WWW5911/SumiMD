import { MARK_SVG } from './brand';
import { postEvent } from './bridge';
import { t, tx } from './i18n';

/**
 * The screens shown when no document is (Task 26): welcome and error, plus the full-window drop overlay.
 * Built with DOM APIs only (file names and error messages are text, never markup). Almost no words: the
 * drop target and the key glyphs carry the meaning.
 */

export interface RecentEntry {
  path: string;
  name: string;
  folder: string;
}

export interface ScreenMessage {
  type: 'screen';
  screen: 'welcome' | 'error';
  recent?: RecentEntry[];
  path?: string;
  message?: string;
}

export interface DragMessage {
  type: 'drag';
  state: 'over' | 'leave' | 'drop';
  sentAt: number;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

const keys = (...k: string[]) => {
  const span = el('span', 'keys');
  span.append(...k.map((x) => el('kbd', undefined, x)));
  return span;
};

/** Welcome: laid out on the reading column — masthead (the spine motif + wordmark), one open/drop row (also a
 *  button: click = Open; the whole window takes drops), and recent files. */
export function welcomeScreen(recent: RecentEntry[]): HTMLElement {
  const root = el('article', 'screen welcome');
  const head = el('div', 'welcome-head');
  // Task 80: the Suzuri lockup — the mark, the wordmark "Suzurı" (its dot a vermilion square), the tagline.
  const logo = el('span', 'welcome-mark');
  logo.innerHTML = MARK_SVG; // static, ours
  const mark = el('h1', 'wordmark');
  mark.setAttribute('aria-label', 'SuzuriMD');
  const i = el('span', 'wordmark-i', 'ı');
  i.append(el('span', 'wordmark-dot'));
  mark.append(el('span', 'wordmark-sum', 'Suzur'), i, el('span', 'wordmark-md', 'MD')); // the user, 2026-12-08: SuzuriMD
  mark.querySelectorAll('span').forEach((s) => s.setAttribute('aria-hidden', 'true'));
  const words = el('div', 'welcome-words');
  words.append(mark, el('p', 'wordmark-tagline', t('Ink · the review reader')));
  head.append(logo, words);
  const drop = el('button', 'drop-target');
  drop.type = 'button';
  drop.setAttribute('aria-label', t('Open a Markdown file'));
  const glyph = el('span', 'drop-glyph');
  glyph.setAttribute('aria-hidden', 'true');
  drop.append(glyph, el('span', 'drop-label', t('Open a Markdown file — or drop it here')), keys('Ctrl', 'O')); // Task 60: it's a button too
  drop.addEventListener('click', () => postEvent('open-requested'));
  root.append(head, drop);
  if (recent.length) {
    const head = el('div', 'recent-head');
    const clear = el('button', 'recent-clear', t('Clear list'));
    clear.type = 'button';
    clear.title = t('Forget every file in this list (the files stay where they are)');
    clear.addEventListener('click', () => postEvent('recent-clear'));
    head.append(el('h2', 'recent-label', t('Recent')), clear);
    root.append(head);
    const list = el('ul', 'recent');
    list.setAttribute('aria-label', t('Recent files'));
    const oneFolder = new Set(recent.map((r) => r.folder)).size === 1; // then the folder says nothing
    const folders = folderLabels(recent);
    recent.forEach((r, i) => {
      const b = el('button', 'recent-item');
      b.type = 'button';
      b.title = r.path;
      b.append(el('span', 'recent-name', r.name));
      if (!oneFolder || recent.length === 1) b.append(el('span', 'recent-folder', folders[i]));
      b.addEventListener('click', () => postEvent('open-recent', r.path));
      b.addEventListener('keydown', (e) => { if (e.key === 'Delete') { e.preventDefault(); postEvent('recent-remove', r.path); } });
      const x = el('button', 'recent-remove', '×');
      x.type = 'button';
      x.title = t('Remove from this list (the file stays where it is)');
      x.setAttribute('aria-label', t('Remove {name} from recent files', { name: r.name }));
      x.addEventListener('click', () => postEvent('recent-remove', r.path));
      const li = el('li');
      li.append(b, x);
      list.append(li);
    });
    root.append(list);
  }
  return root;
}

/**
 * Task 62: each recent file's folder, as short as still tells same-named files apart — "proj" normally, "…\\a\\docs" vs
 * "…\\b\\docs" for two README.md in two docs folders (the full path is the tooltip).
 */
export function folderLabels(recent: readonly RecentEntry[]): string[] {
  const segs = recent.map((r) => r.folder.split(/[\\/]/).filter(Boolean));
  return recent.map((r, i) => {
    const same = recent.map((o, j) => (o.name.toLowerCase() === r.name.toLowerCase() && j !== i ? j : -1)).filter((j) => j >= 0);
    const tail = (k: number, s: string[]) => s.slice(-k).join('\\').toLowerCase();
    let k = 1;
    while (k < segs[i].length && same.some((j) => tail(k, segs[j]) === tail(k, segs[i]))) k++;
    return (k > 1 && k < segs[i].length ? '…\\' : '') + segs[i].slice(-k).join('\\');
  });
}

/** Error: which file, why (in plain words — the host's DocumentLoader.Explain), and the way out. */
export function errorScreen(path: string, message: string): HTMLElement {
  const root = el('article', 'screen error-screen');
  root.setAttribute('role', 'alert');
  const glyph = el('span', 'error-glyph');
  glyph.setAttribute('aria-hidden', 'true');
  const name = path.split(/[\\/]/).pop() || path;
  const title = el('h1', 'error-title');
  // The space: the tab label reads the heading's text ("Couldn’t open guide.md"); a flex column doesn't show it.
  title.append(el('span', 'error-verb', t('Couldn’t open')), ' ', el('span', 'error-file', name));
  const again = el('button', 'error-again');
  again.type = 'button';
  again.append(el('span', undefined, t('Open another')), keys('Ctrl', 'O'));
  again.addEventListener('click', () => postEvent('open-requested'));
  root.append(glyph, title, el('p', 'error-why', message), el('p', 'error-path', path), again);
  return root;
}

/**
 * A short message at the bottom of the window (Task 55): something happened that changed no document — a drop
 * with no Markdown file. Text only; a polite live region, so screen readers say it too. One at a time.
 */
export function showNotice(text: string, action?: { label: string; run: () => void }, doc: Document = document): HTMLElement {
  let box = doc.querySelector<HTMLElement>('.notice');
  if (!box) {
    box = el('div', 'notice');
    box.setAttribute('role', 'status');
    doc.body.append(box);
  }
  box.replaceChildren(el('span', undefined, text));
  if (action) { // Task 57: one button, e.g. "Show in folder"; it closes the notice
    const b = el('button', 'notice-action', action.label);
    b.type = 'button';
    b.addEventListener('click', () => { box!.hidden = true; action.run(); });
    box.append(b);
  }
  box.hidden = false;
  clearTimeout(Number(box.dataset.timer));
  box.dataset.timer = String(setTimeout(() => { box!.hidden = true; }, action ? 10000 : 5000));
  return box;
}

/**
 * Full-window drop overlay, driven by the host (the web view never sees external drags). The host stamps
 * each message, so the time from its DragEnter to the overlay showing is measurable (Task 26: < 100 ms).
 */
export function bindDropOverlay(doc: Document = document): { drag(m: DragMessage): void; latencies: number[] } {
  const overlay = el('div', 'drop-overlay');
  overlay.hidden = true;
  overlay.setAttribute('aria-hidden', 'true');
  const card = el('div', 'drop-overlay-card');
  const glyph = el('span', 'drop-glyph');
  card.append(glyph, tx(el('span', 'drop-label'), 'Drop to open'));
  overlay.append(card);
  doc.body.append(overlay);
  const latencies: number[] = [];
  return {
    latencies,
    drag(m) {
      const show = m.state === 'over';
      if (show && overlay.hidden) latencies.push(Date.now() - m.sentAt);
      overlay.hidden = !show;
      doc.body.classList.toggle('dragging', show);
    },
  };
}

export function parseScreen(m: unknown): ScreenMessage | null {
  const s = m as Partial<ScreenMessage> | null;
  if (s?.type !== 'screen' || (s.screen !== 'welcome' && s.screen !== 'error')) return null;
  const recent = Array.isArray(s.recent)
    ? s.recent.filter((r): r is RecentEntry => !!r && typeof r.path === 'string' && typeof r.name === 'string' && typeof r.folder === 'string')
    : [];
  return { type: 'screen', screen: s.screen, recent, path: typeof s.path === 'string' ? s.path : '', message: typeof s.message === 'string' ? s.message : '' };
}

export function parseDrag(m: unknown): DragMessage | null {
  const d = m as Partial<DragMessage> | null;
  return d?.type === 'drag' && (d.state === 'over' || d.state === 'leave' || d.state === 'drop') && typeof d.sentAt === 'number'
    ? { type: 'drag', state: d.state, sentAt: d.sentAt }
    : null;
}
