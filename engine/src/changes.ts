import { still } from './reading';
import { readingY } from './spine';
import { showNotice } from './screens';
import { t } from './i18n';

/**
 * Task 43: the review's changes (Task 42) as a list — a "Changes" section at the top of the related panel, one
 * entry per changed / new / removed place (first-line preview), F7 / Shift+F7 to the next / previous one — and
 * follow mode: on a live reload, go to what just changed (off by default, remembered; never while the reader is
 * selecting text or holding the mouse).
 */
export type ChangeKind = 'changed' | 'added' | 'removed' | 'moved';
export interface Change { kind: ChangeKind; text: string; el: Element; key: string }

const MARKS = ':scope > .review-changed, :scope > .review-added, :scope > .review-deleted, :scope > .review-moved';
const KEY = 'mdv.follow';

export function changesIn(root: Element | null | undefined): Change[] {
  if (!root) return [];
  // A ghost right before its replacement is part of that change: listed once, as the change.
  return [...root.querySelectorAll(MARKS)].filter((el) => !(el.matches('.review-deleted') && el.nextElementSibling?.matches('.review-changed'))).map((el) => {
    const kind: ChangeKind = el.matches('.review-deleted') ? 'removed' : el.matches('.review-added') ? 'added' : el.matches('.review-moved') ? 'moved' : 'changed';
    const source = el.matches('.review-deleted') ? el.querySelector('.review-old') ?? el : el;
    const plain = source.cloneNode(true) as Element;
    for (const d of plain.querySelectorAll('.rv-del, .code-head, .rv-code-sum, .katex-mathml')) d.remove(); // the new text: not struck words, a code block's header (Task 63 / 64)
    const text = (plain.textContent ?? '').replace(/\s+/g, ' ').trim();
    // A replacement listed once: its key is the new block's (seen follows what's on screen now).
    const key = el.getAttribute('data-review-key') ?? '';
    return { kind, text: text.length > 60 ? `${text.slice(0, 59)}…` : text || t('(empty)'), el, key };
  });
}

/**
 * Task 70: the heading of the section each change is in (the nearest heading block before it), or null — and, per
 * heading, how many changes its section holds (up to the next heading of any level).
 */
export function sectionsOf(root: Element | null | undefined): { of: Map<Element, HTMLElement | null>; counts: Map<HTMLElement, number> } {
  const of = new Map<Element, HTMLElement | null>();
  const counts = new Map<HTMLElement, number>();
  if (!root) return { of, counts };
  const marks = new Set(changesIn(root).map((c) => c.el));
  let heading: HTMLElement | null = null;
  for (const c of root.children) {
    const h = c.classList.contains('md-block') ? c.querySelector<HTMLElement>(':scope > :is(h1, h2, h3, h4, h5, h6)') : null;
    if (h) heading = h;
    if (!marks.has(c)) continue;
    of.set(c, heading);
    if (heading) counts.set(heading, (counts.get(heading) ?? 0) + 1);
  }
  return { of, counts };
}

/** Put a change at the reading line (the line the outline and spine use). */
export function goTo(el: Element): void {
  const top = el.getBoundingClientRect().top + scrollY - Math.min(innerHeight * 0.25, readingY());
  scrollTo({ top: Math.max(0, top), behavior: still() ? 'auto' : 'smooth' });
  (el as HTMLElement).tabIndex = -1; // Task 66: the change in focus is the current one (Space ticks it off)
  (el as HTMLElement).focus({ preventScroll: true });
  el.classList.remove('change-flash');
  void (el as HTMLElement).offsetWidth; // restart the flash
  el.classList.add('change-flash');
  el.addEventListener('animationend', () => el.classList.remove('change-flash'), { once: true });
}

/** Task 66: per-change "seen", owned by main.ts (per document, stored beside the baseline). */
export interface SeenHooks {
  isSeen(key: string): boolean; toggle(key: string): void; copy?(): void;
  /** Task 97: "Undo this change", when it can be undone here (Settings > Editing on); null hides the button. */
  undo?(c: Change): (() => void) | null;
}

export function bindChanges(root: () => Element | null | undefined, doc: Document = document, seen?: SeenHooks) {
  let follow = localStorage.getItem(KEY) === '1';
  let pressed = false;
  doc.addEventListener('pointerdown', () => { pressed = true; }, true);
  doc.addEventListener('pointerup', () => { pressed = false; }, true);

  /** F7 / Shift+F7: the next change below the reading line, the previous one above it. */
  const step = (dir: 1 | -1) => {
    const list = changesIn(root());
    if (!list.length) return;
    const line = readingY() + 2;
    const tops = list.map((c) => c.el.getBoundingClientRect().top);
    let i = -1;
    if (dir > 0) i = tops.findIndex((t) => t > line);
    else for (let k = tops.length - 1; k >= 0 && i < 0; k--) if (tops[k] < line - 4) i = k;
    goTo(list[i >= 0 ? i : dir > 0 ? 0 : list.length - 1].el); // wraps around
  };
  // Task 66: Space on the current change (where F7 put the focus) ticks it off and goes on to the next.
  doc.addEventListener('keydown', (e) => {
    if (e.key !== ' ' || e.ctrlKey || e.altKey || e.metaKey || !seen) return;
    const here = doc.activeElement;
    const list = changesIn(root());
    const i = here ? list.findIndex((x) => x.el === here) : -1;
    if (i < 0 || !list[i].key) return;
    e.preventDefault();
    if (!seen.isSeen(list[i].key)) seen.toggle(list[i].key);
    // Task 85: the next unseen one in document order (not "below the reading line": F7's smooth scroll may still be on
    // its way), wrapping; the focus stays in the document.
    afterTick(list[i].key, (c) => goTo(c.el), null);
  });
  doc.addEventListener('keydown', (e) => {
    if (e.key !== 'F7' || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    step(e.shiftKey ? -1 : 1);
  });

  /**
   * Task 85: after a tick, the next change not yet seen after it (wrapping to the first one before it) — jumped to the
   * way the list jumps, and, in a list, its ✓ focused so Space walks on. None left: a notice offering Mark as read.
   */
  const afterTick = (key: string, jump: (c: Change) => void, scope: Element | null) => {
    const list = changesIn(root());
    const i = list.findIndex((c) => c.key === key);
    const next = [...list.slice(i + 1), ...list.slice(0, Math.max(0, i))].find((c) => c.key && !seen?.isSeen(c.key));
    if (!next) {
      showNotice(t('All changes seen'), { label: t('Mark as read'), run: () => root()?.querySelector<HTMLElement>('.review-mark-read')?.click() }, doc);
      return;
    }
    jump(next);
    if (!scope) return;
    const entry = [...scope.querySelectorAll<HTMLElement>('button.change')].find((b) => b.dataset.key === next.key);
    entry?.parentElement?.querySelector<HTMLElement>('.change-seen')?.focus({ preventScroll: true });
  };

  /** The entries — under their section's heading, with a ✓ each (Task 66) — jumping where `jump` says (the document
   *  here; side by side's rows in Task 84). */
  const items = (list: Change[], jump: (c: Change) => void): HTMLUListElement => {
    const ul = doc.createElement('ul');
    const { of } = sectionsOf(root()); // Task 70: entries under the heading of their section
    let section: HTMLElement | null | undefined;
    if (!list.length) {
      const none = doc.createElement('li');
      none.className = 'rel-empty';
      none.textContent = t('No changes against this version');
      ul.append(none);
    }
    for (const c of list) {
      const h = of.get(c.el) ?? null;
      if (h !== section && h) {
        const head = doc.createElement('li');
        head.className = 'change-section';
        head.setAttribute('role', 'presentation');
        head.textContent = (h.textContent ?? '').trim();
        ul.append(head);
      }
      section = h;
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = `rel change change-${c.kind}`;
      b.title = { changed: t('Changed · F7 / Shift+F7'), added: t('Added · F7 / Shift+F7'), removed: t('Removed · F7 / Shift+F7'), moved: t('Moved · F7 / Shift+F7') }[c.kind];
      b.textContent = c.text;
      b.addEventListener('click', () => jump(c));
      b.dataset.key = c.key;
      const li = doc.createElement('li');
      li.append(b);
      if (seen && c.key) { // Task 66: tick it off
        const on = seen.isSeen(c.key);
        const tick = doc.createElement('button');
        tick.type = 'button';
        tick.className = 'change-seen';
        tick.textContent = '\u2713';
        tick.title = on ? t('Seen — click to show it as new again') : t('Mark this change as seen (Space, after F7)');
        tick.setAttribute('aria-label', t('Seen: {text}', { text: c.text }));
        tick.setAttribute('aria-pressed', String(on));
        tick.addEventListener('click', () => {
          const was = seen.isSeen(c.key);
          const scope = tick.closest('nav'); // the panel stays; its list is rebuilt by the tick
          seen.toggle(c.key);
          if (!was) afterTick(c.key, jump, scope); // Task 85: ticking moves on; unticking never does
        });
        if (on) li.classList.add('seen');
        li.append(tick);
      }
      const undo = seen?.undo?.(c);
      if (undo) {
        const u = doc.createElement('button');
        u.type = 'button';
        u.className = 'change-undo';
        u.textContent = '\u21B6';
        u.title = t('Undo this change (writes the earlier text back to the file)');
        u.setAttribute('aria-label', t('Undo: {text}', { text: c.text }));
        u.addEventListener('click', undo);
        li.append(u);
      }
      ul.append(li);
    }
    return ul;
  };

  /** The "Changes" section for the related panel, or null when there's nothing to list (Task 65: the version
   *  choice keeps it, even when the chosen comparison shows nothing). */
  const section = (versions?: HTMLElement | null): HTMLElement | null => {
    const list = changesIn(root());
    if (!list.length && !versions) return null;
    const box = doc.createElement('section');
    box.className = 'rel-changes';
    const head = doc.createElement('div');
    head.className = 'changes-head';
    const h = doc.createElement('h2');
    h.textContent = t('Changes · {n}', { n: list.length });
    const toggle = doc.createElement('button');
    toggle.type = 'button';
    toggle.className = 'follow-toggle';
    toggle.textContent = t('Follow');
    toggle.title = t('Follow: on a live reload, go to what changed');
    toggle.setAttribute('aria-pressed', String(follow));
    toggle.addEventListener('click', () => {
      follow = !follow;
      localStorage.setItem(KEY, follow ? '1' : '0');
      toggle.setAttribute('aria-pressed', String(follow));
    });
    head.append(h, toggle);
    if (seen?.copy && list.length) { // Task 72: the review as text, for a PR / a chat / the agent
      const c = doc.createElement('button');
      c.type = 'button';
      c.className = 'copy-changes';
      c.textContent = t('Copy changes');
      c.title = t('Every change with its section, lines, before and after, as text');
      c.addEventListener('click', () => seen.copy!());
      head.insertBefore(c, toggle);
    }
    const ul = items(list, (c) => goTo(c.el));
    box.append(head);
    if (versions) box.append(versions);
    box.append(ul);
    return box;
  };

  /** After a live reload: in follow mode, go to the first block that just changed — unless the reader is busy. */
  let last: { el: Element; at: number } | undefined;
  const busy = () => pressed || doc.getSelection()?.type === 'Range';
  const followed = (changed: Element[]) => {
    if (!follow || !changed.length || busy()) return false;
    goTo(changed[0]);
    last = { el: changed[0], at: performance.now() };
    return true;
  };
  /** The review (bar, ghosts) lands above a followed change after the paint: aim at it again. */
  const refollow = () => {
    if (last && last.el.isConnected && performance.now() - last.at < 2000 && !busy()) goTo(last.el);
    last = undefined;
  };

  /** Task 84: the same entries for another view (side by side), jumping where it says. */
  const list = (jump: (c: Change) => void): HTMLUListElement => items(changesIn(root()), jump);

  return { section, list, followed, refollow, step, get follow() { return follow; } };
}
