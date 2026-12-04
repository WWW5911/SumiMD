// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderDocument } from '../src/core';
import { lineAt } from '../src/editor';

describe('lineAt', () => {
  it('counts LF, CRLF and lone CR as one break each', () => {
    const md = 'a\nb\r\nc\rd';
    expect([0, 2, 5, 7].map((o) => lineAt(md, o))).toEqual([1, 2, 3, 4]);
  });

  it("every block's source start maps to the line it starts on (CRLF document)", () => {
    const md = '# Title\r\n\r\nPara one\r\nstill one\r\n\r\n```js\r\nx\r\n```\r\n\r\n- item\r\n';
    const lines = md.split('\r\n');
    for (const b of renderDocument(md).blocks) {
      const line = lineAt(md, b.sourceStart);
      expect(md.slice(b.sourceStart).startsWith(lines[line - 1])).toBe(true);
    }
    expect(renderDocument(md).blocks.map((b) => lineAt(md, b.sourceStart))).toEqual([1, 3, 6, 10]);
  });
});
