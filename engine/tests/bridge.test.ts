import { describe, expect, it } from 'vitest';
import { parseHostMessage } from '../src/bridge';

describe('parseHostMessage', () => {
  it("Task 45: git revisions and a revision's text; anything malformed is dropped", () => {
    expect(parseHostMessage(JSON.stringify({ type: 'git', path: 'C:\\a.md', revisions: [{ id: 'HEAD', label: 'h' }, { id: 1 }, null] })))
      .toEqual({ type: 'git', path: 'C:\\a.md', revisions: [{ id: 'HEAD', label: 'h' }] });
    expect(parseHostMessage(JSON.stringify({ type: 'git-text', path: 'a', id: 'HEAD', text: null }))).toEqual({ type: 'git-text', path: 'a', id: 'HEAD', text: null });
    expect(parseHostMessage(JSON.stringify({ type: 'git-text', path: 'a', id: 'HEAD', text: 3 }))).toBeNull();
    expect(parseHostMessage(JSON.stringify({ type: 'git', path: 'a' }))).toBeNull();
  });

  it('accepts a well-formed load', () => {
    const raw = JSON.stringify({ type: 'load', path: 'a.md', markdown: '# hi' });
    expect(parseHostMessage(raw)).toEqual({ type: 'load', path: 'a.md', markdown: '# hi' });
  });

  it('drops extra fields', () => {
    const raw = JSON.stringify({ type: 'load', path: 'a.md', markdown: 'x', evil: '<script>' });
    expect(parseHostMessage(raw)).toEqual({ type: 'load', path: 'a.md', markdown: 'x' });
  });

  it('Task 91: the answer to a save, with the reason when it failed', () => {
    expect(parseHostMessage(JSON.stringify({ type: 'saved', path: 'a.md', ok: true }))).toEqual({ type: 'saved', path: 'a.md', ok: true });
    expect(parseHostMessage(JSON.stringify({ type: 'saved', path: 'a.md', ok: false, error: 'why' }))).toEqual({ type: 'saved', path: 'a.md', ok: false, error: 'why' });
    expect(parseHostMessage(JSON.stringify({ type: 'saved', path: 'a.md', ok: 'yes' }))).toBeNull();
  });

  it.each([
    ['not json', '{oops'],
    ['wrong type', JSON.stringify({ type: 'save', path: 'a.md', markdown: '' })],
    ['missing markdown', JSON.stringify({ type: 'load', path: 'a.md' })],
    ['non-string markdown', JSON.stringify({ type: 'load', path: 'a.md', markdown: 42 })],
    ['null', 'null'],
  ])('rejects %s', (_label, raw) => {
    expect(parseHostMessage(raw)).toBeNull();
  });
});
