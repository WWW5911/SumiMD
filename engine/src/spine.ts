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
    b.title = label;
    b.setAttribute('aria-label', label);
    b.innerHTML = svg; // static, ours
    b.addEventListener('click', run);
    return b;
  };
  const icon = (d: string) => `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;
  const outlineBtn = button('toggle-outline', 'Outline (Ctrl+Shift+O)', icon('M3 4h10M5.5 8h7.5M5.5 12h7.5'), () => panels.outline());
  const relatedBtn = button('toggle-related', 'Related files', icon('M6.5 9.5l3-3M5 7.5L3.8 8.7a2.3 2.3 0 003.5 3.5L8.5 11M11 8.5l1.2-1.2a2.3 2.3 0 00-3.5-3.5L7.5 5'), () => panels.related());
  const here = doc.createElement('div');
  here.className = 'spine-here';
  const label = doc.createElement('div');
  label.className = 'spine-label';
  label.hidden = true;
  map.append(here, label);
  spine.append(outlineBtn, map);
  doc.body.append(spine, relatedBtn);

  const canvas = doc.createElement('canvas');
  let timer = 0;
  let sections: { at: number; title: string }[] = []; // fraction of the document, heading text
  const measure = () => {
    timer = 0;
    const r = root();
    const height = doc.documentElement.scrollHeight;
    const blocks = r ? [...r.querySelectorAll(':scope > .md-heading')].filter((b) => /^H[12]$/.test(b.firstElementChild?.tagName ?? '')) : [];
    // Worth a map: a document longer than ~1.5 screens with at least two sections.
    const show = blocks.length >= 2 && height > innerHeight * 1.5;
    spine.hidden = !show;
    relatedBtn.hidden = !r || r.matches('.screen'); // welcome / error (the screen is the tab's root): no panels
    if (!show) return;
    const h = Math.max(1, map.clientHeight);
    canvas.width = 4;
    canvas.height = h;
    const ctx = canvas.getContext?.('2d');
    if (!ctx) return;
    ctx.fillStyle = '#000';
    sections = blocks.map((b) => ({ at: (b as HTMLElement).offsetTop / height, title: b.textContent?.trim() ?? '' }));
    const ys = sections.map((x) => Math.round(x.at * h));
    ys.push(h);
    ctx.fillRect(0, 0, 4, Math.max(0, ys[0] - 2)); // text before the first section
    for (let i = 0; i < ys.length - 1; i++) {
      const y0 = ys[i] + 1;
      const y1 = ys[i + 1] - 1; // 2 px gap between sections
      if (y1 > y0) ctx.fillRect(0, y0, 4, y1 - y0);
    }
    map.style.setProperty('--segments', `url(${canvas.toDataURL()})`);
    position();
  };
  const later = () => { if (!timer) timer = window.setTimeout(measure, 150); };

  let pending = false;
  const position = () => {
    pending = false;
    const height = doc.documentElement.scrollHeight || 1;
    const h = map.clientHeight;
    map.style.setProperty('--p', `${(((scrollY + innerHeight * 0.3) / height) * 100).toFixed(2)}%`);
    // The thumb = the part of the document on screen.
    map.style.setProperty('--here-y', `${((scrollY / height) * h).toFixed(1)}px`);
    map.style.setProperty('--here-h', `${((innerHeight / height) * h).toFixed(1)}px`);
  };
  addEventListener('scroll', () => { if (!pending) { pending = true; requestAnimationFrame(position); } }, { passive: true });
  addEventListener('resize', later);
  const host = doc.getElementById('doc');
  if (host && typeof ResizeObserver === 'function') new ResizeObserver(later).observe(host);

  // Hover: which section is there.
  map.addEventListener('mousemove', (e) => {
    const y = e.clientY - map.getBoundingClientRect().top;
    const f = y / map.clientHeight;
    let i = -1;
    while (i + 1 < sections.length && sections[i + 1].at <= f) i++;
    label.hidden = i < 0;
    if (i >= 0) {
      label.textContent = sections[i].title;
      map.style.setProperty('--label-y', `${y.toFixed(0)}px`);
    }
  });
  map.addEventListener('mouseleave', () => { label.hidden = true; });

  map.addEventListener('click', (e) => {
    const f = (e.clientY - map.getBoundingClientRect().top) / map.clientHeight;
    scrollTo({ top: f * doc.documentElement.scrollHeight - innerHeight * 0.3, behavior: 'smooth' });
  });

  return { refresh: later };
}
