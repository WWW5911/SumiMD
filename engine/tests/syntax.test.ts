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
