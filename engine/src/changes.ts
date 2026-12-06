import { readingY } from './spine';

/**
 * Task 43: the review's changes (Task 42) as a list — a "Changes" section at the top of the related panel, one
 * entry per changed / new / removed place (first-line preview), F7 / Shift+F7 to the next / previous one — and
 * follow mode: on a live reload, go to what just changed (off by default, remembered; never while the reader is
 * selecting text or holding the mouse).
 */
export type ChangeKind = 'changed' | 'added' | 'removed';
export interface Change { kind: ChangeKind; text: string; el: Element }

const MARKS = ':scope > .review-changed, :scope > .review-added, :scope > .review-deleted';
const KEY = 'mdv.follow';

export function changesIn(root: Element | null | undefined): Change[] {
  if (!root) return [];
  // A ghost right before its replacement is part of that change: listed once, as the change.
  return [...root.querySelectorAll(MARKS)].filter((el) => !(el.matches('.review-deleted') && el.nextElementSibling?.matches('.review-changed'))).map((el) => {
    const kind: ChangeKind = el.matches('.review-deleted') ? 'removed' : el.matches('.review-added') ? 'added' : 'changed';
    const source = el.matches('.review-deleted') ? el.querySelector('.review-old') ?? el : el;
    const plain = source.cloneNode(true) as Element;
    for (const d of plain.querySelectorAll('.rv-del')) d.remove(); // Task 63: the new text, not the struck old words
    const text = (plain.textContent ?? '').replace(/\s+/g, ' ').trim();
    return { kind, text: text.length > 60 ? `${text.slice(0, 59)}…` : text || '(empty)', el };
  });
}

/** Put a change at the reading line (the line the outline and spine use). */
export function goTo(el: Element): void {
  const top = el.getBoundingClientRect().top + scrollY - Math.min(innerHeight * 0.25, readingY());
  scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  el.classList.remove('change-flash');
  void (el as HTMLElement).offsetWidth; // restart the flash
  el.classList.add('change-flash');
  el.addEventListener('animationend', () => el.classList.remove('change-flash'), { once: true });
}

export function bindChanges(root: () => Element | null | undefined, doc: Document = document) {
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
  doc.addEventListener('keydown', (e) => {
    if (e.key !== 'F7' || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    step(e.shiftKey ? -1 : 1);
  });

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
    h.textContent = `Changes · ${list.length}`;
    const toggle = doc.createElement('button');
    toggle.type = 'button';
    toggle.className = 'follow-toggle';
    toggle.textContent = 'Follow';
    toggle.title = 'Follow: on a live reload, go to what changed';
    toggle.setAttribute('aria-pressed', String(follow));
    toggle.addEventListener('click', () => {
      follow = !follow;
      localStorage.setItem(KEY, follow ? '1' : '0');
      toggle.setAttribute('aria-pressed', String(follow));
    });
    head.append(h, toggle);
    const ul = doc.createElement('ul');
    if (!list.length) {
      const none = doc.createElement('li');
      none.className = 'rel-empty';
      none.textContent = 'No changes against this version';
      ul.append(none);
    }
    for (const c of list) {
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = `rel change change-${c.kind}`;
      b.title = `${c.kind[0].toUpperCase()}${c.kind.slice(1)} · F7 / Shift+F7`;
      b.textContent = c.text;
      b.addEventListener('click', () => goTo(c.el));
      const li = doc.createElement('li');
      li.append(b);
      ul.append(li);
    }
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

  return { section, followed, refollow, step, get follow() { return follow; } };
}
