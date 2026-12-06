// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderDocument } from '../src/core';
import { applyReview, clearReview } from '../src/review';
import { changesIn } from '../src/changes';
import { addedLines, clearWords, markWords } from '../src/worddiff';

const block = (md: string) => renderDocument(md).root.firstElementChild!;
const marks = (el: Element) => ({
  ins: [...el.querySelectorAll('ins.rv-ins')].map((e) => e.textContent),
  del: [...el.querySelectorAll('.rv-del')].map((e) => e.textContent),
});

describe('changed words (Task 63)', () => {
  it('one word changed in a long paragraph: only that word, the old one struck beside it', () => {
    const was = block('The nightly export moves from the old scheduler to the job queue without changing its output.');
    const now = block('The nightly export moves from the old scheduler to the job queue without changing its format.');
    expect(markWords(was, now)).toBe(true);
    expect(marks(now)).toEqual({ ins: ['format'], del: ['output'] });
    expect(now.textContent!.trim()).toBe('The nightly export moves from the old scheduler to the job queue without changing its outputformat.');
  });

  it('additions and removals across inline markup; whitespace isn\u2019t marked', () => {
    const was = block('Run **both** jobs for a week and compare.');
    const now = block('Run **both** jobs for two weeks and compare the files.');
    expect(markWords(was, now)).toBe(true);
    const m = marks(now);
    expect(m.del).toEqual(['a week']);
    expect(m.ins).toEqual(['two weeks', 'the files']);
  });

  it('CJK: character by character', () => {
    const was = block('這是一段中文說明，用來測試。');
    const now = block('這是一段新的中文說明，用來測試。');
    expect(markWords(was, now)).toBe(true);
    expect(marks(now)).toEqual({ ins: ['新的'], del: [] });
  });

  it('a formula is one token', () => {
    const was = block('Energy is $E = mc^2$ here.');
    const now = block('Energy is $E = mc^3$ here.');
    expect(markWords(was, now)).toBe(true);
    expect(now.querySelectorAll('ins.rv-ins .katex')).toHaveLength(1);
    expect(now.querySelectorAll('.rv-del .katex')).toHaveLength(1);
  });

  it('mostly rewritten: no word marks (the block-level mark stays)', () => {
    const was = block('Ship the viewer first.');
    const now = block('Completely different sentence about other things.');
    expect(markWords(was, now)).toBe(false);
    expect(marks(now)).toEqual({ ins: [], del: [] });
  });

  it('lists item by item; tables cell by cell', () => {
    const was = block('- alpha\n- beta gamma\n- delta');
    const now = block('- alpha\n- beta epsilon gamma\n- delta\n- zeta');
    expect(markWords(was, now)).toBe(true);
    expect(marks(now).ins).toEqual(['epsilon']);
    expect([...now.querySelectorAll('li.rv-ins-item')].map((l) => l.textContent)).toEqual(['zeta']);
    const t1 = block('| a | b |\n|---|---|\n| one | two three |');
    const t2 = block('| a | b |\n|---|---|\n| one | two four three |');
    expect(markWords(t1, t2)).toBe(true);
    expect(marks(t2).ins).toEqual(['four']);
    const t3 = block('| a | b |\n|---|---|\n| port | Ana |'), t4 = block('| a | b |\n|---|---|\n| port | Ben |');
    expect(markWords(t3, t4)).toBe(true);
    expect(marks(t4)).toEqual({ ins: ['Ben'], del: ['Ana'] }); // a short unit: old → new, even when all of it changed
  });

  it('code fences line by line (Task 64): added lines painted, removed ones struck in place, a +n −m summary', () => {
    const code = (lines: string[]) => block('```\n' + lines.join('\n') + '\n```');
    const was = code(['const a = 1;', 'const b = 2;', 'const c = 3;', 'log(a, b, c);']);
    const now = code(['const a = 1;', 'const b = 20;', 'const c = 3;', 'log(a, b, c);', 'done();']);
    document.body.replaceChildren(now);
    expect(markWords(was, now)).toBe(true);
    expect(addedLines()).toEqual(['const b = 20;', 'done();']);
    expect([...now.querySelectorAll('.rv-del-line')].map((d) => d.textContent)).toEqual(['const b = 2;\n']);
    expect(now.querySelector('.rv-code-sum')!.textContent).toBe('+2 \u22121');
    const lines = now.querySelector('code')!.textContent!.split('\n');
    expect(lines.indexOf('const b = 2;')).toBe(lines.indexOf('const b = 20;') - 1); // the old line right above its replacement
    clearWords(document.body);
    expect(addedLines()).toEqual([]);
    expect(now.querySelectorAll('.rv-del-line, .rv-code-sum')).toHaveLength(0);
    expect(markWords(code(['a', 'b']), code(['x', 'y', 'z', 'w', 'v']))).toBe(false); // mostly rewritten
  });

  it('clearWords restores the text exactly', () => {
    const now = block('Run both jobs for two weeks.');
    const before = now.innerHTML;
    markWords(block('Run both jobs for a week.'), now);
    clearWords(now);
    expect(now.innerHTML).toBe(before);
  });

  it('in the review: no ghost for a word-marked replacement, the change list shows the new text', () => {
    const md = '# Plan\n\nKeep the old scheduler for a week.\n\nUnchanged.\n';
    const view = renderDocument(md.replace('a week', 'two weeks'));
    document.body.replaceChildren(view.root);
    const sum = applyReview(view.root, view.blocks, md, 'C:\\d\\plan.md');
    expect(sum).toEqual({ changed: 1, added: 0, removed: 0, moved: 0 });
    expect(view.root.querySelectorAll('.review-deleted')).toHaveLength(0);
    expect(marks(view.root)).toEqual({ ins: ['two weeks'], del: ['a week'] });
    expect(changesIn(view.root).map((c) => c.text)).toEqual(['Keep the old scheduler for two weeks.']);
    expect(view.root.querySelector('.review-words')?.textContent).toBe('Hide removed words');
    clearReview(view.root);
    expect(view.root.querySelectorAll('.rv-ins, .rv-del')).toHaveLength(0);
  });
});
