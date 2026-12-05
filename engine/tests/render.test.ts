// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderDocument } from '../src/core';

const render = (md: string) => renderDocument(md).root;

describe('rendering — CommonMark + GFM', () => {
  it('headings, paragraphs, emphasis, strikethrough, inline code', () => {
    const root = render('# Title\n\nSome *em*, **strong**, ~~gone~~, `code`.');
    expect(root.querySelector('h1')?.textContent).toBe('Title');
    expect(root.querySelector('em')?.textContent).toBe('em');
    expect(root.querySelector('strong')?.textContent).toBe('strong');
    expect(root.querySelector('s')?.textContent).toBe('gone');
    expect(root.querySelector('p code')?.textContent).toBe('code');
  });

  it('GFM table with header and body cells', () => {
    const root = render('| a | b |\n|---|--:|\n| 1 | 2 |');
    expect([...root.querySelectorAll('th')].map((c) => c.textContent)).toEqual(['a', 'b']);
    expect([...root.querySelectorAll('td')].map((c) => c.textContent)).toEqual(['1', '2']);
  });

  it('GFM autolinks a bare URL', () => {
    expect(render('see https://example.test now').querySelector('a')?.getAttribute('href')).toBe(
      'https://example.test',
    );
  });

  it('nested lists and blockquotes', () => {
    const root = render('- a\n  - a1\n- b\n\n> quoted');
    expect(root.querySelectorAll('ul ul li')).toHaveLength(1);
    expect(root.querySelector('blockquote p')?.textContent).toBe('quoted');
  });

  it('fenced code renders as pre > code with its language class', () => {
    const code = render('```js\nlet x = 1;\n```').querySelector('pre code');
    expect(code?.className).toContain('language-js');
    expect(code?.textContent).toBe('let x = 1;\n');
  });

  it('allows benign inline HTML', () => {
    expect(render('Press <kbd>Ctrl</kbd>').querySelector('kbd')?.textContent).toBe('Ctrl');
  });
});

describe('block wrappers carry their type (styling hook, replaces a slow :has() rule)', () => {
  it('heading / paragraph / fence wrappers are tagged', () => {
    const kids = [...render('# H\n\np\n\n```\nc\n```').children];
    expect(kids.map((k) => k.className)).toEqual(['md-block md-heading', 'md-block md-paragraph', 'md-block md-fence']);
  });
});

describe('rendering — GFM task lists', () => {
  it('tight list: checkboxes, disabled, state from [ ]/[x], marker removed', () => {
    const root = render('- [x] done\n- [ ] todo\n- plain');
    const boxes = [...root.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
    expect(boxes.map((b) => [b.checked, b.disabled, b.getAttribute('aria-label')])).toEqual([
      [true, true, 'done'], // named by the item (Task 52): "done, checkbox, checked"
      [false, true, 'todo'],
    ]);
    const items = [...root.querySelectorAll('li')].map((li) => li.textContent);
    expect(items).toEqual(['done', 'todo', 'plain']);
    expect(root.querySelector('ul')?.classList.contains('contains-task-list')).toBe(true);
  });

  it('loose list (items in <p>) and ordered lists', () => {
    const root = render('1. [X] one\n\n2. [ ] two');
    expect(root.querySelectorAll('li p input[type=checkbox]')).toHaveLength(2);
  });

  it('"[x]" not at item start is left alone', () => {
    expect(render('- see [x] here').querySelector('input')).toBeNull();
  });

  it('task item containing inline HTML (sanitized path) keeps its checkbox', () => {
    const root = render('- [x] press <kbd>Ctrl</kbd>\n- [ ] <span onclick="alert(1)">x</span>');
    expect(root.querySelectorAll('input[type=checkbox][disabled]')).toHaveLength(2);
    expect(root.querySelector('kbd')?.textContent).toBe('Ctrl');
    expect(root.querySelector('[onclick]')).toBeNull();
  });
});

describe('security — every payload neutralized', () => {
  const payloads: [string, string][] = [
    ['script block', '<script>window.__x = 1</script>'],
    ['img onerror', 'hi <img src="x" onerror="window.__x = 1">'],
    ['markdown javascript: link', '[click](javascript:alert(1))'],
    ['raw javascript: href', '<a href="javascript:alert(1)">x</a>'],
    ['mixed-case javascript:', '<a href=" JaVaScRiPt:alert(1)">x</a>'],
    ['iframe', '<iframe src="https://evil.test"></iframe>'],
    ['svg script', '<svg><script>alert(1)</script></svg>'],
    ['object / embed', '<object data="x.swf"></object><embed src="x.swf">'],
    ['event handler on div', '<div onclick="alert(1)" onmouseover="alert(1)">x</div>'],
    ['block-id spoof', '<div data-block-id="b0">spoof</div>'],
    ['wrapper breakout', '</div></div><div data-block-id="b9">escaped</div>'],
  ];

  it.each(payloads)('%s', (_label, md) => {
    const view = renderDocument(md);
    const root = view.root;

    expect(root.querySelector('script, iframe, object, embed')).toBeNull();
    for (const el of root.querySelectorAll('*')) {
      for (const attr of el.attributes) {
        expect(attr.name.startsWith('on'), `${el.tagName} has ${attr.name}`).toBe(false);
        if (['href', 'src', 'action', 'xlink:href'].includes(attr.name)) {
          expect(attr.value.replace(/\s/g, '').toLowerCase().startsWith('javascript:')).toBe(false);
        }
      }
    }
    // Ids exist only on engine wrappers, one per block, never on user HTML.
    const tagged = [...root.querySelectorAll('[data-block-id]')];
    expect(tagged.every((el) => el.parentElement === root && el.classList.contains('md-block'))).toBe(true);
    expect(tagged.map((el) => (el as HTMLElement).dataset.blockId)).toEqual(view.blocks.map((b) => b.id));
  });
});

describe('WYSIWYG-readiness invariant (spec success criterion 5)', () => {
  const md = [
    '# H',
    '',
    'para with **bold** and <kbd>html</kbd>',
    '',
    '- [x] task',
    '  - nested',
    '',
    '| a | b |',
    '|---|---|',
    '| 1 | 2 |',
    '',
    '```ts',
    'const a = 1;',
    '```',
    '',
    '> quote',
    '',
    '<div>raw</div>',
  ].join('\r\n'); // CRLF on purpose: ranges must point into the original text

  it('every rendered element resolves to a block whose range slices the original Markdown', () => {
    const { root, blocks } = renderDocument(md);
    const byId = new Map(blocks.map((b) => [b.id, b]));

    // Root children are exactly the block wrappers, in source order.
    expect([...root.children].map((el) => (el as HTMLElement).dataset.blockId)).toEqual(blocks.map((b) => b.id));

    const elements = [...root.querySelectorAll('*')];
    expect(elements.length).toBeGreaterThan(blocks.length);
    for (const el of elements) {
      const owner = el.closest<HTMLElement>('[data-block-id]');
      expect(owner, `<${el.tagName}> has no owning block`).not.toBeNull();
      const block = byId.get(owner!.dataset.blockId!);
      expect(block).toBeDefined();
      expect(md.slice(block!.sourceStart, block!.sourceEnd).length).toBeGreaterThan(0);
    }

    // Spot-check: the table wrapper's range is exactly the table source.
    const table = root.querySelector('table')!.closest<HTMLElement>('[data-block-id]')!;
    const tb = byId.get(table.dataset.blockId!)!;
    expect(md.slice(tb.sourceStart, tb.sourceEnd)).toBe('| a | b |\r\n|---|---|\r\n| 1 | 2 |');
  });
});
