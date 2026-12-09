import { describe, expect, it } from 'vitest';
import { merge3, units } from '../src/merge';

// Task 96: the file changes while the page holds unsaved edits.
const base = '# Plan\n\nGoal: ship.\n\nSteps: one.\n\n[r]: https://x.test/\n\nRisks: none.\n';

describe('three-way merge by block', () => {
  it('units are the document, byte for byte', () => {
    for (const md of [base, '---\nt: 1\n---\n\n# A\r\n\r\nb\r\n', '', 'one line']) expect(units(md).join('')).toBe(md);
  });

  it('blocks only one side changed take that side', () => {
    const mine = base.replace('Goal: ship.', 'Goal: ship today.');
    const theirs = base.replace('Risks: none.', 'Risks: the queue.');
    const r = merge3(base, mine, theirs);
    expect(r.conflicts).toEqual([]);
    expect(r.text).toBe(base.replace('Goal: ship.', 'Goal: ship today.').replace('Risks: none.', 'Risks: the queue.'));
  });

  it('a block both changed differently is a conflict; the result holds mine there', () => {
    const mine = base.replace('Steps: one.', 'Steps: one, two.');
    const theirs = base.replace('Steps: one.', 'Steps: one, three.').replace('Goal: ship.', 'Goal: ship it.');
    const r = merge3(base, mine, theirs);
    expect(r.conflicts).toHaveLength(1);
    const c = r.conflicts[0];
    expect(r.text.slice(c.start, c.end)).toBe(c.mine);
    expect(c.mine).toContain('one, two');
    expect(c.theirs).toContain('one, three');
    expect(r.text).toContain('Goal: ship it.'); // their other change still came in
  });

  it('the same change on both sides is not a conflict; no change on mine takes theirs', () => {
    const same = base.replace('Goal: ship.', 'Goal: done.');
    expect(merge3(base, same, same)).toEqual({ text: same, conflicts: [] });
    expect(merge3(base, base, same)).toEqual({ text: same, conflicts: [] });
  });

  it('a link reference in a gap travels with its block (added by them, kept)', () => {
    const mine = base.replace('Goal: ship.', 'Goal: ship [it][s].');
    const theirs = base.replace('Risks: none.', 'Risks: none.\n\n[s]: https://s.test/');
    const r = merge3(base, mine, theirs);
    expect(r.conflicts).toEqual([]);
    expect(r.text).toContain('[s]: https://s.test/');
    expect(r.text).toContain('Goal: ship [it][s].');
  });
});
