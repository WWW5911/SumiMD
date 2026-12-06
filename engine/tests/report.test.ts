// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderDocument } from '../src/core';
import { applyReview } from '../src/review';
import { changeReport } from '../src/report';

describe('copy changes (Task 72)', () => {
  it('sections, kinds, exact lines (CRLF), before / after, word changes as ~~old~~ **new**', () => {
    const before = ['# Plan', '', '## Steps', '', 'Keep the old scheduler for a week.', '', 'Middle stays.', '', 'This paragraph goes away.', '', '## Risks', '', 'Queues may be slow.', ''].join('\r\n');
    const after = ['# Plan', '', '## Steps', '', 'Keep the old scheduler for two weeks.', '', 'Middle stays.', '', '## Risks', '', 'Queues may be slow.', '', 'A brand new risk appears here.', ''].join('\r\n');
    const view = renderDocument(after);
    document.body.replaceChildren(view.root);
    applyReview(view.root, view.blocks, before, 'C:\\d\\plan.md');
    const text = changeReport({ path: 'C:\\d\\plan.md', markdown: after, blocks: view.blocks, root: view.root }, 'Since you last read', 'Review comments on C:\\d\\plan.md\n1. Line 5:\n> x\nfix it');
    const lines = text.split('\n');
    expect(lines[0]).toBe('Changes in C:\\d\\plan.md (since you last read): 3 changes');
    expect(text).toContain('## Steps\n\n1. Changed (line 5)\n   Keep the old scheduler for ~~a week~~ **two weeks**.');
    expect(text).toContain('2. Removed (was line 9)\n> This paragraph goes away.');
    expect(text).toContain('## Risks\n\n3. New (line 13)\n> A brand new risk appears here.');
    expect(text.trimEnd().endsWith('fix it')).toBe(true);
  });

  it('a block rewritten beyond word marks: Before and After quoted', () => {
    const before = '# T\n\nShip the viewer first.\n';
    const after = '# T\n\nCompletely different sentence about other things.\n';
    const view = renderDocument(after);
    document.body.replaceChildren(view.root);
    applyReview(view.root, view.blocks, before, 'p');
    const text = changeReport({ path: 'p', markdown: after, blocks: view.blocks, root: view.root }, 'Since the write before');
    expect(text).toContain('(since the write before): 1 change');
    expect(text).toContain('1. Changed (line 3)\n   Before:\n> Ship the viewer first.\n   After:\n> Completely different sentence about other things.');
  });
});
