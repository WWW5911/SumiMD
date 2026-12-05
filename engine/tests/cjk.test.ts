import { describe, expect, it } from 'vitest';
import { createParser } from '../src/core/parse';

// Task 49: a soft line break between two CJK characters renders as nothing (CSS Text segment-break rule).
const html = (md: string) => createParser().render(md);

describe('CJK soft breaks', () => {
  it('joins CJK lines without a space, also across emphasis', () => {
    expect(html('右括號，\n這是避頭尾')).toBe('<p>右括號，這是避頭尾</p>\n');
    expect(html('**粗體**\n文字')).toBe('<p><strong>粗體</strong>文字</p>\n');
    expect(html('ちょっと\n待って')).toBe('<p>ちょっと待って</p>\n');
  });

  it('keeps the break next to Latin, digits and Hangul, and hard breaks', () => {
    expect(html('中文\nEnglish')).toBe('<p>中文\nEnglish</p>\n');
    expect(html('word\n中文')).toBe('<p>word\n中文</p>\n');
    expect(html('한국어\n문장')).toBe('<p>한국어\n문장</p>\n');
    expect(html('中文  \n中文')).toBe('<p>中文<br>\n中文</p>\n');
  });
});
