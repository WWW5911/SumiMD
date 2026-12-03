import { describe, expect, it } from 'vitest';
import { parseHostMessage } from '../src/bridge';

describe('parseHostMessage', () => {
  it('accepts a well-formed load', () => {
    const raw = JSON.stringify({ type: 'load', path: 'a.md', markdown: '# hi' });
    expect(parseHostMessage(raw)).toEqual({ type: 'load', path: 'a.md', markdown: '# hi' });
  });

  it('drops extra fields', () => {
    const raw = JSON.stringify({ type: 'load', path: 'a.md', markdown: 'x', evil: '<script>' });
    expect(parseHostMessage(raw)).toEqual({ type: 'load', path: 'a.md', markdown: 'x' });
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
