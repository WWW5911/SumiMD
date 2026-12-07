/**
 * The document spine (Phase 5, round 6): one thin rail beside the reading column that IS the document — each
 * H1/H2 section a segment as long as the section, filled with the accent up to where you are reading. Find hits
 * plot on the same lane (find.ts positions its ticks here). Click anywhere on it to go there. Same object at every
 * width, so it is also how a narrow window shows that the document has a shape (and, via the two small toggles at
 * its head, where the outline and the related files are).
 *
 * Cost: segments are measured once per layout change (ResizeObserver on #doc, debounced) and drawn into a mask;
 * scrolling only updates one CSS variable (--p), no layout.
 */
import { N_, tx } from './i18n';
/** Where "the section you are reading" is decided: this fraction of the window from the top (outline + spine). */
export const READING_LINE = 0.25;

/** The reading line in window px; at the end of the document it drops to the bottom, so the last section becomes
 *  current and progress reaches 100 %. One rule for the outline and the spine. */
export function readingY(doc: Document = document): number {
  const h = doc.documentElement.scrollHeight;
  const atEnd = h > innerHeight + 2 && scrollY + innerHeight >= h - 2; // a page that fits isn't "at the end"
  return innerHeight * (atEnd ? 1 : READING_LINE);
}

export function bindSpine(
  root: () => Element | null,
  panels: { outline(): void; related(): void },
  doc: Document = document,
): { refresh(): void } {
  const spine = doc.createElement('div');
  spine.className = 'spine';
  spine.hidden = true;
  const map = doc.createElement('div');
  map.className = 'spine-map';
  map.setAttribute('aria-hidden', 'true');
  const button = (cls: string, label: string, svg: string, run: () => void) => {
    const b = doc.createElement('button');
    b.className = `panel-toggle ${cls}`;
    tx(b, label, 'title'); // N_-marked keys below
    tx(b, label, 'aria-label');
    b.innerHTML = svg; // static, ours
    b.addEventListener('click', run);
    return b;
  };
  const icon = (d: string) => `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;
  const outlineBtn = button('toggle-outline', N_('Outline (Ctrl+Shift+O)'), icon('M3 4h10M5.5 8h7.5M5.5 12h7.5'), () => panels.outline());
  const relatedBtn = button('toggle-related', N_('Related files (Ctrl+Shift+F)'), icon('M4 4.5a1.5 1.5 0 100-.01M12 4.5a1.5 1.5 0 100-.01M8 12a1.5 1.5 0 100-.01M5.2 5.4L7 10.6M10.8 5.4L9 10.6M5.5 4.5h5'), () => panels.related());
  const here = doc.createElement('div');
  here.className = 'spine-here';
  const label = doc.createElement('div');
  label.className = 'spine-label';
  label.hidden = true;
  const marks = doc.createElement('canvas'); // Task 43: changes since last read, on the rail's left
  marks.className = 'spine-changes';
  marks.setAttribute('aria-hidden', 'true');
  map.append(marks, here, label);
  spine.append(outlineBtn, map);
  doc.body.append(spine, relatedBtn);

  const canvas = doc.createElement('canvas');
  const notchCanvas = doc.createElement('canvas');
  let timer = 0;
  let sections: { at: number; title: string }[] = []; // H1–H3 (the outline's levels): fraction of the document, text
  let roomForLabel = false; // the label lives in the gutter, never over the text
  const measure = () => {
    timer = 0;
    const r = root();
    const height = doc.documentElement.scrollHeight;
    const heads = r ? [...r.querySelectorAll(':scope > .md-heading')].filter((b) => /^H[1-3]$/.test(b.firstElementChild?.tagName ?? '')) : [];
    const blocks = heads.filter((b) => b.firstElementChild!.tagName !== 'H3'); // notches: H1 / H2
    // Worth a map: a document longer than ~1.5 screens with at least two sections.
    const show = blocks.length >= 2 && height > innerHeight * 1.5;
    spine.hidden = !show;
    // The spine is the scrollbar while it's shown (styles.css: html.has-spine) — one position indicator, not two.
    doc.documentElement.classList.toggle('has-spine', show);
    relatedBtn.hidden = !r || r.matches('.screen'); // welcome / error (the screen is the tab's root): no panels
    if (!show) return;
    const h = Math.max(1, map.clientHeight);
    const first = r!.firstElementChild?.getBoundingClientRect();
    roomForLabel = !!first && first.left - spine.getBoundingClientRect().right >= 150;
    label.style.maxWidth = first ? `${Math.max(0, first.left - spine.getBoundingClientRect().right - 40)}px` : '';
    sections = heads.map((b) => ({ at: (b as HTMLElement).offsetTop / height, title: b.textContent?.trim() ?? '' }));
    // Two masks: the rail (6 px), and the notches that start each H1 / H2 section (drawn darker, across the rail).
    canvas.width = notchCanvas.width = 16;
    canvas.height = notchCanvas.height = h;
    const rail = canvas.getContext?.('2d');
    const notch = notchCanvas.getContext?.('2d');
    if (!rail || !notch) return;
    rail.fillStyle = notch.fillStyle = '#000';
    rail.fillRect(5, 0, 6, h);
    for (const b of blocks) {
      const y = Math.min(h - 3, Math.round(((b as HTMLElement).offsetTop / height) * h));
      if (b.firstElementChild!.tagName === 'H1') notch.fillRect(1, y, 14, 3);
      else notch.fillRect(3, y, 10, 2);
    }
    map.style.setProperty('--segments', `url(${canvas.toDataURL()})`);
    const changed = [...r!.querySelectorAll(':scope > .review-changed, :scope > .review-added, :scope > .review-deleted, :scope > .review-moved')];
    marks.hidden = !changed.length;
    if (changed.length) {
      marks.width = 4;
      marks.height = h;
      const m = marks.getContext?.('2d');
      const css = getComputedStyle(doc.documentElement);
      const color = (e: Element) => css.getPropertyValue(e.matches('.review-deleted') ? '--alert-caution' : e.matches('.review-added') ? '--alert-tip' : e.matches('.review-moved') ? '--alert-note' : '--alert-warning').trim();
      for (const e of changed) {
        if (!m) break;
        m.fillStyle = color(e) || 'gray';
        const y = ((e as HTMLElement).offsetTop / height) * h;
        m.fillRect(0, Math.min(h - 3, y), 3, Math.max(3, ((e as HTMLElement).offsetHeight / height) * h));
      }
    }
    map.style.setProperty('--notches', `url(${notchCanvas.toDataURL()})`);
    current = -1;
    position();
  };
  const later = () => { if (!timer) timer = window.setTimeout(measure, 150); };

  // The section under the reading line — the same rule the outline uses (READING_LINE).
  const sectionAt = (f: number) => {
    let i = -1;
    while (i + 1 < sections.length && sections[i + 1].at <= f) i++;
    return i;
  };
  let current = -1;
  let hovering = false;
  let fade = 0;
  const showLabel = (i: number, y: number) => {
    label.hidden = i < 0 || !roomForLabel;
    if (i < 0) return;
    if (label.textContent !== sections[i].title) label.textContent = sections[i].title;
    map.style.setProperty('--label-y', `${y.toFixed(0)}px`);
  };

  let pending = false;
  const position = () => {
    pending = false;
    if (spine.hidden) return;
    const height = doc.documentElement.scrollHeight || 1;
    const h = map.clientHeight;
    const reading = Math.min(1, (scrollY + readingY(doc)) / height);
    map.style.setProperty('--p', `${(reading * 100).toFixed(2)}%`);
    // The capsule = the part of the document on screen.
    const y = (scrollY / height) * h;
    map.style.setProperty('--here-y', `${y.toFixed(1)}px`);
    map.style.setProperty('--here-h', `${((innerHeight / height) * h).toFixed(1)}px`);
    // While scrolling, the current section's name rides beside the capsule, then fades (not when the docked outline
    // already says it).
    const i = sectionAt(reading);
    if (hovering || i === current || doc.body.classList.contains('outline-docked')) { current = i; return; }
    current = i;
    showLabel(i, reading * h);
    clearTimeout(fade);
    fade = window.setTimeout(() => { if (!hovering) label.hidden = true; }, 1000);
  };
  addEventListener('scroll', () => { if (!pending) { pending = true; requestAnimationFrame(position); } }, { passive: true });
  addEventListener('resize', later);
  const host = doc.getElementById('doc');
  if (host && typeof ResizeObserver === 'function') new ResizeObserver(later).observe(host);

  // Hover: which section is there.
  map.addEventListener('mousemove', (e) => {
    hovering = true;
    const y = e.clientY - map.getBoundingClientRect().top;
    showLabel(sectionAt(y / map.clientHeight), y);
  });
  map.addEventListener('mouseleave', () => { hovering = false; label.hidden = true; });

  // Click = jump there (smooth); press and drag = scroll with it, like a scrollbar.
  const jump = (e: PointerEvent, behavior: ScrollBehavior) => {
    const f = (e.clientY - map.getBoundingClientRect().top) / map.clientHeight;
    scrollTo({ top: f * doc.documentElement.scrollHeight - innerHeight * READING_LINE, behavior });
  };
  let press: { y: number; moved: boolean } | null = null;
  map.addEventListener('pointerdown', (e) => {
    press = { y: e.clientY, moved: false };
    map.setPointerCapture?.(e.pointerId);
    e.preventDefault(); // no text selection while dragging
  });
  map.addEventListener('pointermove', (e) => {
    if (!press) return;
    if (Math.abs(e.clientY - press.y) > 3) press.moved = true;
    if (press.moved) jump(e, 'auto');
  });
  map.addEventListener('pointerup', (e) => {
    if (press && !press.moved) jump(e, 'smooth');
    press = null;
  });

  return { refresh: later };
}
