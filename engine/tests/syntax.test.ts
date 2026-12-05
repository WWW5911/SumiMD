// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderDocument } from '../src/core';
import { patchBlocks } from '../src/core/patch';

const render = (md: string) => renderDocument(md);
const html = (md: string) => render(md).root;

describe('YAML front matter', () => {
  const doc = '---\ntitle: "Spec v2"\ndate: 2026-12-03\ntags:\n  - math\n  - 中文\n---\n\n# Body';

  it('becomes a metadata card, out of the reading flow, with an exact source range', () => {
    const { root, blocks } = render(doc);
    expect(blocks.map((b) => b.type)).toEqual(['front_matter', 'heading']);
    expect(doc.slice(blocks[0].sourceStart, blocks[0].sourceEnd)).toBe(doc.slice(0, doc.indexOf('---', 3) + 3));
    const rows = [...root.querySelectorAll('dl.front-matter > div')].map((d) => [d.querySelector('dt')!.textContent, d.querySelector('dd')!.textContent]);
    expect(rows).toEqual([['title', 'Spec v2'], ['date', '2026-12-03'], ['tags', 'math, 中文']]);
    expect(root.querySelector('hr')).toBeNull();
  });

  it('a title that repeats the H1 is left out; a different one stays', () => {
    const keys = (md: string) => [...html(md).querySelectorAll('dl.front-matter dt')].map((d) => d.textContent);
    expect(keys('---\ntitle: "Spec v2"\ndate: 2026\n---\n\n# Spec *v2*\n')).toEqual(['date']);
    expect(keys('---\ntitle: Other\ndate: 2026\n---\n\n# Spec v2\n')).toEqual(['title', 'date']);
    expect(html('---\ntitle: Spec\n---\n\n# Spec\n').querySelector('.front-matter')).toBeNull();
  });

  it('CRLF documents too', () => {
    expect(html(doc.replace(/\n/g, '\r\n')).querySelector('dl.front-matter')).not.toBeNull();
  });

  it('a document that merely STARTS with a horizontal rule is not swallowed', () => {
    const root = html('---\n\n# Real heading\n\nSome *text*.\n\n---\n\nmore');
    expect(root.querySelector('dl.front-matter, pre.front-matter')).toBeNull();
    expect(root.querySelector('h1')?.textContent).toBe('Real heading');
    expect(root.querySelectorAll('hr')).toHaveLength(2);
  });

  it('only at the very top', () => {
    expect(html('# Title\n\n---\nkey: value\n---').querySelector('.front-matter')).toBeNull();
  });

  it('values are text, never markup', () => {
    const root = html('---\ntitle: <img src=x onerror=alert(1)>\n---');
    expect(root.querySelector('img')).toBeNull();
    expect(root.querySelector('dd')?.textContent).toBe('<img src=x onerror=alert(1)>');
  });
});

describe('footnotes', () => {
  const doc = 'Claim[^a] and another[^b].\n\n[^a]: First note.\n\nMiddle.\n\n[^b]: Second note.\n';

  it('references + a footnotes section that is NOT dropped (derived block at the end)', () => {
    const { root, blocks } = render(doc);
    expect(root.querySelectorAll('sup.footnote-ref')).toHaveLength(2);
    expect(root.querySelector('sup.footnote-ref a')!.textContent).toBe('1'); // a numeral, not "[1]"
    const section = root.querySelector('section.footnotes')!;
    expect(section).not.toBeNull();
    expect([...section.querySelectorAll('li')].map((li) => li.textContent!.replace(/↩︎/g, '').trim())).toEqual(['First note.', 'Second note.']);
    const last = blocks[blocks.length - 1];
    expect(last.derived).toBe(true);
    expect([last.sourceStart, last.sourceEnd]).toEqual([doc.length, doc.length]);
    expect(section.closest('[data-block-id]')!.getAttribute('data-block-id')).toBe(last.id);
  });

  it('live reload replaces the footnotes section when a definition changes', () => {
    const first = render(doc);
    const nextMd = doc.replace('Second note.', 'Second note, edited.');
    const next = render(nextMd);
    patchBlocks(first.root, { markdown: doc, blocks: first.blocks }, next, nextMd);
    expect(first.root.querySelector('section.footnotes')!.textContent).toContain('edited');
    expect(first.root.innerHTML).toBe(render(nextMd).root.innerHTML);
  });
});

describe('GitHub alerts', () => {
  it.each(['NOTE', 'TIP', 'IMPORTANT', 'WARNING', 'CAUTION'])('> [!%s]', (kind) => {
    const root = html(`> [!${kind}]\n> Body **text**.`);
    const box = root.querySelector(`div.markdown-alert.markdown-alert-${kind.toLowerCase()}`)!;
    expect(box).not.toBeNull();
    expect(box.querySelector('.markdown-alert-title')!.textContent).toBe(kind[0] + kind.slice(1).toLowerCase());
    expect(box.textContent).not.toContain('[!');
    expect(box.querySelector('strong')?.textContent).toBe('text');
  });

  it('case-insensitive, multi-paragraph bodies keep their structure', () => {
    const box = html('> [!warning]\n> First.\n>\n> - a list').querySelector('.markdown-alert-warning')!;
    expect(box.querySelectorAll('p:not(.markdown-alert-title)').length).toBe(1);
    expect(box.querySelector('ul li')?.textContent).toBe('a list');
  });

  it('ordinary quotes and a marker with text on the same line stay blockquotes (GitHub rule)', () => {
    expect(html('> just a quote').querySelector('blockquote')).not.toBeNull();
    expect(html('> [!NOTE] same line').querySelector('.markdown-alert')).toBeNull();
  });

  it('Obsidian callouts: any type, a title, folding (Task 51)', () => {
    const titled = html('> [!note] My title\n> body');
    expect(titled.querySelector('.markdown-alert-note .markdown-alert-title')?.textContent).toBe('My title');
    expect(html('> [!bug]\n> x').querySelector('.markdown-alert-caution .markdown-alert-title')?.textContent).toBe('Bug');
    expect(html('> [!whatever]\n> x').querySelector('.markdown-alert-note')).not.toBeNull();
    const folded = html('> [!tip]- Closed\n> hidden');
    expect(folded.querySelector('details.markdown-alert-tip:not([open]) > summary')?.textContent).toBe('Closed');
    expect(html('> [!warning]+ Open\n> shown').querySelector('details[open].markdown-alert-warning')).not.toBeNull();
    expect(html('> [!info] <b>x</b>\n> y').querySelector('.markdown-alert-title b')).toBeNull(); // the title is text
  });
});

describe('inline extensions', () => {
  it('==highlight==, H~2~O, x^2^', () => {
    const root = html('a ==marked== b, H~2~O, x^2^');
    expect(root.querySelector('mark')?.textContent).toBe('marked');
    expect(root.querySelector('sub')?.textContent).toBe('2');
    expect(root.querySelector('sup')?.textContent).toBe('2');
  });

  it('strikethrough still works next to subscript', () => {
    expect(html('~~gone~~ and H~2~O').querySelector('s')?.textContent).toBe('gone');
  });

  it('emoji shortcodes, but no ":)" -> emoji surprises in technical text', () => {
    const root = html(':smile: :rocket: and a:) b :-)');
    expect(root.textContent).toContain('😄');
    expect(root.textContent).toContain('🚀');
    expect(root.textContent).toContain('a:) b :-)');
  });

  it('math is untouched by ^ and ~ rules', () => {
    const root = html('$x^2 + y_1$ and ~text~');
    expect(root.querySelector('annotation')?.textContent).toBe('x^2 + y_1');
  });
});

describe('definition lists', () => {
  it('Term / : definition', () => {
    const root = html('Term\n: The definition.\n\nOther\n: Another.');
    expect([...root.querySelectorAll('dt')].map((d) => d.textContent)).toEqual(['Term', 'Other']);
    expect(root.querySelector('dd')?.textContent?.trim()).toBe('The definition.');
  });
});

describe('everything together keeps the block invariant', () => {
  it('one tagged wrapper per block, real blocks slice their source, derived last', () => {
    const md = '---\ntitle: T\n---\n\n> [!TIP]\n> Tip.\n\nText[^1] ==hi== :smile:\n\nTerm\n: def\n\n[^1]: Note.\n';
    const { root, blocks } = render(md);
    expect([...root.children].map((c) => (c as HTMLElement).dataset.blockId)).toEqual(blocks.map((b) => b.id));
    for (const b of blocks.filter((x) => !x.derived)) expect(md.slice(b.sourceStart, b.sourceEnd)).toBe(b.key);
    expect(blocks.at(-1)!.derived).toBe(true);
    expect(blocks.map((b) => b.type)).toEqual(['front_matter', 'blockquote', 'paragraph', 'dl', 'footnote_block']);
  });
});

describe('heading ids (GitHub slugs)', () => {
  const ids = (md: string) => [...html(md).querySelectorAll('h1,h2,h3')].map((h) => h.id);

  it('lowercase, punctuation dropped, spaces → "-", CJK kept, prefixed', () => {
    expect(ids("# Hello, World!\n## C++ & C# `code` here\n### 中文 標題（說明）\n## Foo_bar -- baz")).toEqual([
      'user-content-hello-world', 'user-content-c--c-code-here', 'user-content-中文-標題說明', 'user-content-foo_bar----baz',
    ]);
  });

  it('duplicates get -1, -2 — also when a heading is literally "x-1"', () => {
    expect(ids('# A\n# A\n# A-1\n# A')).toEqual(['user-content-a', 'user-content-a-1', 'user-content-a-1-1', 'user-content-a-2']);
  });

  it('adding a duplicate above changes the identity of the heading below (live reload re-renders it)', () => {
    const before = render('## Intro\n\ntext');
    const after = render('## Intro\n\nnew\n\n## Intro\n\ntext');
    expect(after.root.querySelectorAll('h2')[1].id).toBe('user-content-intro-1');
    expect(after.blocks[2].key).not.toBe(before.blocks[0].key);
  });
});

describe('file images go to the host image server with the document base (Task 30)', () => {
  const base = 'https://mdv-0123abcd.example/docs/';
  const srcs = (md: string, b?: string) => [...renderDocument(md, 'fast', b).root.querySelectorAll('img')].map((i) => i.getAttribute('src'));
  const local = (href: string) => `https://mdv-local.example/i?b=${encodeURIComponent(base)}&h=${encodeURIComponent(href)}`;

  it('markdown and raw-HTML images; web, data: and fragments unchanged', () => {
    expect(srcs('![a](img/a.png) ![b](../b.png) ![c](/c.png) ![d](https://x.test/d.png) ![e](data:image/png;base64,AA==)', base)).toEqual([
      local('img/a.png'), local('../b.png'), local('/c.png'), 'https://x.test/d.png', 'data:image/png;base64,AA==',
    ]);
    expect(srcs('<p><img src="logo%20x.png" width="10"></p>', base)).toEqual([local('logo%20x.png')]);
  });

  it('absolute, escaping and network references too — the host decides, the engine never resolves them', () => {
    const got = srcs(String.raw`![a](C:\pics\a.png) ![b](file:///C:/pics/b.png) ![c](\\server\share\c.png) ![d](//server/d.png) ![e](../../../../x.png)`, base);
    expect(got).toHaveLength(5);
    expect(got.every((s) => s!.startsWith('https://mdv-local.example/i?b='))).toBe(true);
  });

  it('no base (non-Windows host, welcome page) → left as written', () => {
    expect(srcs('![a](img/a.png)')).toEqual(['img/a.png']);
  });
});
