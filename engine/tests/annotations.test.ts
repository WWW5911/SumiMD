// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseBlocks } from '../src/core';
import { newNote, parseNotes, place, promptText, sourceOf } from '../src/annotations';

// Task 44: comments anchor to their blocks, survive edits elsewhere, and become a prompt with exact lines.
const v1 = '# Spec\r\n\r\nIntro.\r\n\r\nThe API returns 200\r\non success.\r\n\r\n- one\r\n- two\r\n';
const blocks1 = parseBlocks(v1);
const para = blocks1.findIndex((b) => v1.slice(b.sourceStart, b.sourceEnd).startsWith('The API'));

describe('comments', () => {
  it('line ranges are exact in CRLF files; the quote is the block source', () => {
    const { quote, lines } = sourceOf(v1, blocks1, para, para);
    expect(lines).toEqual([5, 6]);
    expect(quote).toBe('The API returns 200\r\non success.');
    expect(sourceOf(v1, blocks1, 0, 0).lines).toEqual([1, 1]);
  });

  it('re-anchored after edits elsewhere; outdated when its own text changed', () => {
    const note = newNote(v1, blocks1, para, para, 'Say which status codes.');
    const v2 = '# Spec\r\n\r\nA new paragraph above.\r\n\r\nIntro.\r\n\r\nThe API returns 200\r\non success.\r\n\r\n- one\r\n- two\r\n';
    const b2 = parseBlocks(v2);
    const [moved] = place([note], b2);
    expect(moved.outdated).toBe(false);
    expect(sourceOf(v2, b2, moved.first, moved.last).lines).toEqual([7, 8]); // followed its text down
    const v3 = v1.replace('returns 200', 'returns 201');
    const [stale] = place([note], parseBlocks(v3));
    expect(stale.outdated).toBe(true);
  });

  it('the prompt: path, lines, quoted source, comment; outdated ones say so and keep their original quote', () => {
    const a = newNote(v1, blocks1, para, para, 'Say which status codes.');
    const list = blocks1.findIndex((b) => b.type === 'bullet_list');
    const b = newNote(v1, blocks1, list, list, 'Add a third item.\nAnd sort them.');
    const v3 = v1.replace('- two', '- TWO');
    const b3 = parseBlocks(v3);
    const text = promptText('C:\\docs\\spec.md', v3, b3, place([b, a], b3));
    expect(text).toBe([
      'Review comments on C:\\docs\\spec.md',
      '',
      '1. Lines 5-6:',
      '   > The API returns 200',
      '   > on success.',
      '   Say which status codes.',
      '',
      '2. Lines 8-9 (the text has changed since this comment; quoted as it was):',
      '   > - one',
      '   > - two',
      '   Add a third item.',
      '   And sort them.',
      '',
    ].join('\n'));
  });

  it('notes from storage are validated', () => {
    const ok = newNote(v1, blocks1, 0, 0, 'x');
    expect(parseNotes(JSON.stringify([ok, { keys: 'no' }, null, { ...ok, lines: [1] }]))).toEqual([ok]);
    expect(parseNotes('not json')).toEqual([]);
    expect(parseNotes(JSON.stringify(Array(600).fill(ok)))).toHaveLength(500);
  });
});
