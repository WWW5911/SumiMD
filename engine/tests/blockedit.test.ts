// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { htmlToMarkdown } from '../src/blockedit';

// Task 95: pasting from a web page or Word.
describe('HTML paste as Markdown', () => {
  it('headings, emphasis, links, lists and code come out as Markdown', () => {
    const md = htmlToMarkdown('<h2>Plan</h2><p>Ship <strong>today</strong>, <em>maybe</em>. See <a href="https://x.test/">the doc</a>.</p><ul><li>one</li><li>two</li></ul><pre><code>let x = 1;</code></pre>');
    expect(md).toContain('## Plan');
    expect(md).toContain('**today**');
    expect(md).toContain('*maybe*');
    expect(md).toContain('[the doc](https://x.test/)');
    expect(md).toMatch(/^-\s+one$/m);
    expect(md).toContain('```\nlet x = 1;\n```');
  });

  it('a script in the pasted HTML is not carried over as markup', () => {
    expect(htmlToMarkdown('<p>hi</p><script>alert(1)</script>')).not.toContain('<script');
  });
});
