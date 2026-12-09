// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { renderDocument } from '../src/core';
import { applyReview, clearReview } from '../src/review';
import { markdownOf } from '../src/copy';
import { standaloneHtml } from '../src/exporter';
import { docxModel } from '../src/docx';

// Task 42: what changed since the reader last read the file.
const sent: unknown[] = [];
beforeEach(() => {
  sent.length = 0;
  window.HybridWebView = { SendRawMessage: (m: string) => void sent.push(JSON.parse(m)) };
});

const before = '# Title\n\nKept paragraph.\n\nOld wording here.\n\nWill be removed.\n\nAlso kept.\n';
const after = '# Title\n\nKept paragraph.\n\nNew wording here.\n\nAlso kept.\n\nA brand new ending.\n';

function reviewed() {
  const view = renderDocument(after, 'fast');
  document.body.replaceChildren(view.root);
  const sum = applyReview(view.root, view.blocks, before, 'C:\\d\\a.md');
  return { view, sum };
}

describe('changes since last read', () => {
  it('marks exactly the new and changed blocks; removed ones become a collapsed ghost where they were', () => {
    const { view, sum } = reviewed();
    expect(sum).toEqual({ changed: 1, added: 1, removed: 0, moved: 0 }); // the replaced blocks are the change's old text
    const kids = [...view.root.children];
    expect(kids[kids.length - 1].className).toBe('review-bar'); // last: fixed pill, no layout
    expect(kids[kids.length - 1].textContent).toContain('1 changed · 1 new');
    const marked = kids.filter((k) => k.matches('.review-added, .review-changed')).map((k) => [k.className.match(/review-\w+/)![0], k.textContent!.trim()]);
    expect(marked).toEqual([['review-changed', 'New wording here.'], ['review-added', 'A brand new ending.']]);
    const ghost = view.root.querySelector(':scope > details.review-deleted')!;
    expect(ghost.textContent).toContain('Old wording here.');
    expect(ghost.textContent).toContain('Will be removed.');
    expect(ghost.nextElementSibling!.textContent!.trim()).toBe('New wording here.'); // shown before what replaced it
    expect(ghost.hasAttribute('open')).toBe(false);
  });

  it('nothing changed → no bar, no marks; ghosts never duplicate heading anchors', () => {
    const view = renderDocument(after, 'fast');
    expect(applyReview(view.root, view.blocks, after, 'p')).toEqual({ changed: 0, added: 0, removed: 0, moved: 0 });
    expect(view.root.querySelector('.review-bar')).toBeNull();
    const v2 = renderDocument('# A\n\nx\n', 'fast');
    applyReview(v2.root, v2.blocks, '# A\n\n# Gone\n\nx\n', 'p');
    expect(v2.root.querySelectorAll('#user-content-gone')).toHaveLength(0);
    expect(v2.root.querySelectorAll('.review-deleted h1')).toHaveLength(0); // a ghost has no real headings
    expect(v2.root.querySelector('.review-deleted .ghost-h1')!.textContent).toBe('Gone');
  });

  it('Mark as read clears the review and tells the host', () => {
    const { view } = reviewed();
    view.root.querySelector<HTMLButtonElement>('.review-bar button')!.click();
    expect(view.root.querySelector('.review-bar, .review-deleted, .review-added, .review-changed')).toBeNull();
    expect(sent).toEqual([{ kind: 'review-read', data: 'C:\\d\\a.md' }]);
  });

  it('clearReview leaves exactly the document blocks (what live reload patches)', () => {
    const { view } = reviewed();
    clearReview(view.root);
    expect([...view.root.children].every((c) => c.matches('.md-block:not(.review-added):not(.review-changed)'))).toBe(true);
    expect(view.root.children).toHaveLength(view.blocks.length);
  });

  it('copy, the HTML export and the Word export leave the review out', async () => {
    const { view } = reviewed();
    const r = document.createRange();
    r.selectNodeContents(view.root);
    expect(markdownOf(r, { root: view.root, blocks: view.blocks, markdown: after } as never)).not.toContain('Will be removed');
    const html = await standaloneHtml(view.root, 'T');
    expect(html).not.toContain('Will be removed');
    expect(html).not.toMatch(/review-(added|changed|bar|deleted)/);
    const words = JSON.stringify(docxModel(view.root, 'T'));
    expect(words).not.toContain('Will be removed');
    expect(words).not.toContain('Since you last read');
  });
});

describe('moved blocks (Task 69)', () => {
  const md = (order: string[]) => '# Plan\n\n## One\n\n' + order.join('\n\n') + '\n\n## Two\n\nThe second section has its own text.\n';
  const a = 'Alpha paragraph explains the first point in some detail.';
  const b = 'Beta paragraph explains the second point in some detail.';
  const c = 'Gamma paragraph explains the third point in some detail.';

  it('a paragraph moved to another section is one move, not a removal and an addition', () => {
    const before = md([a, b, c]);
    const after = '# Plan\n\n## One\n\n' + [a, c].join('\n\n') + '\n\n## Two\n\nThe second section has its own text.\n\n' + b + '\n';
    const view = renderDocument(after, 'fast');
    document.body.replaceChildren(view.root);
    const sum = applyReview(view.root, view.blocks, before, 'p');
    expect(sum).toEqual({ changed: 0, added: 0, removed: 0, moved: 1 });
    const moved = view.root.querySelector('.review-moved')!;
    expect(moved.textContent!.trim()).toBe(b);
    expect(moved.getAttribute('title')).toBe('Moved from “One”');
    const marker = view.root.querySelector('.review-moved-from')!;
    expect(marker.getAttribute('aria-label')).toBe('Moved to “Two”');
    expect(view.root.querySelectorAll('.review-deleted')).toHaveLength(0);
    expect(view.root.querySelector('.review-bar span')!.textContent).toContain('1 moved');
  });

  it('moved and edited: a move with word marks', () => {
    const before = md([a, b, c]);
    const edited = b.replace('second', 'other');
    const after = '# Plan\n\n## One\n\n' + [a, c].join('\n\n') + '\n\n## Two\n\nThe second section has its own text.\n\n' + edited + '\n';
    const view = renderDocument(after, 'fast');
    document.body.replaceChildren(view.root);
    const sum = applyReview(view.root, view.blocks, before, 'p');
    expect(sum.moved).toBe(1);
    expect(sum.added + sum.removed).toBe(0);
    const moved = view.root.querySelector('.review-moved')!;
    expect([...moved.querySelectorAll('ins.rv-ins')].map((e) => e.textContent)).toEqual(['other']);
    expect([...moved.querySelectorAll('.rv-del')].map((e) => e.textContent)).toEqual(['second']);
  });
});

describe('moved beside another edit (Task 69, found in the Phase 9 session)', () => {
  it('an edited paragraph moved in next to an edited list is still a move', () => {
    const before = '# P\n\n## Steps\n\n1. one\n2. run for a week\n\n## Risks\n\nThe old scheduler retries silently; the queue does not.\n\nLoad may spike.\n';
    const after = '# P\n\n## Steps\n\n1. one\n2. run for two weeks\n\nThe old scheduler retries silently; the queue does not, so the port adds explicit retries.\n\n## Risks\n\nLoad may spike.\n';
    const view = renderDocument(after, 'fast');
    document.body.replaceChildren(view.root);
    const sum = applyReview(view.root, view.blocks, before, 'p');
    expect(sum).toEqual({ changed: 1, added: 0, removed: 0, moved: 1 });
    expect(view.root.querySelector('.review-moved')!.textContent).toContain('so the port adds');
    expect(view.root.querySelector('.review-changed ins.rv-ins')!.textContent).toBe('two weeks');
  });
});

// Task 97: undo one change from the review — the edits that put it back, byte for byte, leaving the others.
import { applyUndo, undoOf } from '../src/review';
import { changesIn } from '../src/changes';

describe('undo one change', () => {
  const undoAt = (baseline: string, current: string, n: number) => {
    const view = renderDocument(current, 'fast');
    document.body.replaceChildren(view.root);
    applyReview(view.root, view.blocks, baseline, 'p');
    const list = changesIn(view.root);
    return { count: list.length, text: applyUndo(current, undoOf.get(list[n].el)!) };
  };
  const undoAll = (baseline: string, current: string) => {
    let text = current;
    for (let guard = 0; guard < 20 && text !== baseline; guard++) text = undoAt(baseline, text, 0).text;
    return text;
  };

  it('each of three changes alone: only that one comes back; all of them in turn give the baseline exactly', () => {
    for (const nl of ['\n', '\r\n']) {
      const j = (...xs: string[]) => xs.join(nl + nl) + nl;
      const base = j('# T', 'Alpha.', 'Bravo.', 'Charlie.', 'Delta.', 'Foxtrot.');
      const now = j('# T', 'Alpha.', 'Bravo, edited.', 'Charlie.', 'Foxtrot.', 'Echo is new.');
      expect(undoAt(base, now, 0)).toEqual({ count: 3, text: j('# T', 'Alpha.', 'Bravo.', 'Charlie.', 'Foxtrot.', 'Echo is new.') });
      expect(undoAt(base, now, 1).text).toBe(j('# T', 'Alpha.', 'Bravo, edited.', 'Charlie.', 'Delta.', 'Foxtrot.', 'Echo is new.'));
      expect(undoAt(base, now, 2).text).toBe(j('# T', 'Alpha.', 'Bravo, edited.', 'Charlie.', 'Foxtrot.'));
      expect(undoAll(base, now)).toBe(base);
    }
  });

  it('blocks replaced one for one are undone one at a time; a move is undone with the place it left', () => {
    const base = '# T\n\nOne.\n\nTwo.\n\nEnd.\n';
    expect(undoAt(base, '# T\n\nOne!\n\nTwo!\n\nEnd.\n', 1).text).toBe('# T\n\nOne!\n\nTwo.\n\nEnd.\n');
    const moved = '# T\n\nKept here.\n\nThe paragraph that moves somewhere else later.\n\nMiddle.\n\nLast.\n';
    const now = '# T\n\nKept here.\n\nMiddle.\n\nLast.\n\nThe paragraph that moves somewhere else later.\n';
    expect(undoAt(moved, now, 0)).toEqual({ count: 1, text: moved });
  });
});
