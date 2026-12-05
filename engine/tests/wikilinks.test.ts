// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { renderDocument } from '../src/core';
import { fillEmbed, MAX_DEPTH, requestEmbeds } from '../src/embeds';

// Task 51: Obsidian syntax (read-only) and embeds.
const html = (md: string) => renderDocument(md, 'fast').root;

describe('wikilinks', () => {
  it('[[note]], alias, heading, block and this-note links; the host resolves the name', () => {
    const root = html('See [[Other note]], [[Other note|that one]], [[Other note#Some Heading]], [[Other note#^abc]] and [[#Local]].');
    const a = [...root.querySelectorAll('a.wikilink')];
    expect(a.map((x) => x.textContent)).toEqual(['Other note', 'that one', 'Other note > Some Heading', 'Other note > abc', 'Local']);
    expect(a[0].getAttribute('data-wiki')).toBe('Other note');
    expect(a[0].getAttribute('href')).toBe('Other%20note.md');
    expect(a[2].getAttribute('href')).toBe('Other%20note.md#user-content-some-heading');
    expect(a[3].getAttribute('href')).toBe('Other%20note.md#^abc');
    expect(a[4].hasAttribute('data-wiki')).toBe(false); // same note: an in-page jump
    expect(a[4].getAttribute('href')).toBe('#user-content-local');
  });

  it('![[note]] is an embed placeholder; ![[pic.png|120]] an image; nothing in code', () => {
    const root = html('![[Other#Part]]\n\n![[pic.png|120]]\n\n`[[not a link]]`');
    const e = root.querySelector<HTMLElement>('.wiki-embed')!;
    expect([e.dataset.name, e.dataset.sub, e.hasAttribute('data-block')]).toEqual(['Other', 'Part', false]);
    const img = root.querySelector('img')!;
    expect([img.getAttribute('src'), img.getAttribute('width'), img.getAttribute('alt')]).toEqual(['pic.png', '120', 'pic.png']);
    expect(root.querySelector('code')?.textContent).toBe('[[not a link]]');
    expect(root.querySelectorAll('a.wikilink')).toHaveLength(0);
  });

  it('#tags, but not C#, #12, url fragments or headings; ^block ids end a paragraph', () => {
    const root = html('# Heading\n\nA #project/alpha and #読書 tag, C# and issue #12, https://x.test/#frag.\n\nSome claim. ^claim-1');
    expect([...root.querySelectorAll('.tag')].map((t) => t.textContent)).toEqual(['#project/alpha', '#読書']);
    const p = root.querySelector('[id="^claim-1"]')!;
    expect(p.tagName).toBe('P');
    expect(p.textContent).toBe('Some claim.');
  });
});

describe('embeds', () => {
  const sent: Array<{ id: number; tab: string; from: string; name: string }> = [];
  window.HybridWebView = { SendRawMessage: (m: string) => { const e = JSON.parse(m); if (e.kind === 'transclude') sent.push(JSON.parse(e.data)); } };
  afterEach(() => { sent.length = 0; });
  const OTHER = '# Other\n\nIntro.\n\n## Part\n\nIn the part. ^b1\n\n### Deeper\n\nStill the part.\n\n## Next\n\nNot the part.\n';

  it('asks once per embed, then renders the note, its section or its block — not as blocks of this page', () => {
    const root = html('![[Other]]\n\n![[Other#Part]]\n\n![[Other#^b1]]');
    requestEmbeds(root, 'C:/v/index.md');
    requestEmbeds(root, 'C:/v/index.md'); // already asked
    expect(sent.map((s) => [s.name, s.from])).toEqual([['Other', 'C:/v/index.md'], ['Other', 'C:/v/index.md'], ['Other', 'C:/v/index.md']]);
    const [whole, part, block] = sent.map((s) => fillEmbed({ type: 'transclusion', id: s.id, path: 'C:/v/Other.md', markdown: OTHER }, 'fast')!);
    expect(whole.textContent).toContain('Not the part.');
    expect(part.textContent).toContain('Still the part.');
    expect(part.textContent).not.toContain('Not the part.');
    expect(block.textContent?.trim()).toBe('In the part.');
    expect(root.querySelectorAll(':scope > .md-block')).toHaveLength(3);
    expect(whole.querySelector('.md-block, [id]')).toBeNull();
  });

  it('a cycle and depth > 3 are not rendered; a missing note says so', () => {
    const root = html('![[A]]\n\n![[Gone]]');
    requestEmbeds(root, 'C:/v/index.md');
    const [a, gone] = sent.splice(0);
    let el = fillEmbed({ type: 'transclusion', id: a.id, path: 'C:/v/A.md', markdown: '![[index]]' }, 'fast')!;
    requestEmbeds(el, 'C:/v/index.md');
    expect(sent[0].from).toBe('C:/v/A.md'); // nested names start from the embedded note
    expect(fillEmbed({ type: 'transclusion', id: sent[0].id, path: 'C:/v/index.md', markdown: 'loop' }, 'fast')).toBeNull();
    expect(root.textContent).toContain('cycle');
    fillEmbed({ type: 'transclusion', id: gone.id, error: 'not found' }, 'fast');
    expect([...root.querySelectorAll('.wiki-embed-missing')].map((e) => e.textContent)).toEqual(['index (cycle: already embedded above)', 'Gone (not found)']);

    // A chain of distinct notes stops at the depth limit.
    sent.length = 0;
    const deep = html('![[N0]]');
    requestEmbeds(deep, 'C:/v/top.md');
    for (let d = 0; d < MAX_DEPTH; d++) {
      el = fillEmbed({ type: 'transclusion', id: sent[sent.length - 1].id, path: `C:/v/N${d}.md`, markdown: `![[N${d + 1}]]` }, 'fast')!;
      requestEmbeds(el, 'C:/v/top.md');
    }
    expect(sent).toHaveLength(MAX_DEPTH);
    expect(deep.textContent).toContain(`more than ${MAX_DEPTH} deep`);
  });
});
