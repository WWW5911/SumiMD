// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderDocument } from '../src/core';
import { bindCopy } from '../src/copy';
import { highlightInto } from '../src/core/render/code';

const codeEl = () => document.createElement('code');

describe('fenced code — synchronous render', () => {
  it('renders plain text immediately, with the language class, inside its block', () => {
    const { root } = renderDocument('```js\nlet x = 1;\n```');
    const code = root.querySelector('[data-block-id] > .code-block > pre > code')!;
    expect(code.className).toBe('language-js');
    expect(code.textContent).toBe('let x = 1;\n');
  });

  it('a header carries the language and a Copy button that sends the code as written', () => {
    const send = vi.fn();
    window.HybridWebView = { SendRawMessage: send };
    bindCopy();
    const { root } = renderDocument('```ts\nconst a = "<b>";\n```');
    document.body.replaceChildren(root);
    expect(root.querySelector('.code-lang')!.textContent).toBe('ts');
    const btn = root.querySelector('.code-copy') as HTMLButtonElement;
    btn.click();
    expect(JSON.parse(send.mock.calls[0][0])).toEqual({ kind: 'copy-text', data: 'const a = "<b>";\n' });
    expect(btn.textContent).toBe('Copied');
  });

  it('no language → plain pre/code, no class', () => {
    const code = renderDocument('```\nplain\n```').root.querySelector('pre code')!;
    expect(code.className).toBe('');
    expect(code.textContent).toBe('plain\n');
  });
});

describe('highlightInto — CodeMirror grammars', () => {
  it.each([
    ['js', 'const a = 1; // hi\n'],
    ['ts', 'let n: number = 2;\n'],
    ['python', 'def f(x):\n    return x\n'],
    ['csharp', 'public record Doc(string Path);\n'],
    ['cs', 'var x = 1;\n'],
    ['json', '{"a": [1, true]}\n'],
    ['sql', 'SELECT id FROM t WHERE x = 1;\n'],
  ])('%s: produces highlight spans and loses no text', async (lang, src) => {
    const el = codeEl();
    expect(await highlightInto(el, src, lang)).toBe(true);
    expect(el.querySelectorAll('span[class]').length).toBeGreaterThan(0);
    expect(el.textContent).toBe(src); // exact text preserved, incl. newlines
  });

  it('unknown language → false, target untouched', async () => {
    const el = codeEl();
    el.textContent = 'x';
    expect(await highlightInto(el, 'x', 'not-a-language')).toBe(false);
    expect(el.innerHTML).toBe('x');
  });

  it('HTML in code is text, never markup', async () => {
    const el = codeEl();
    const src = '<script>alert(1)</script><img src=x onerror=alert(1)>\n';
    await highlightInto(el, src, 'html');
    expect(el.querySelector('script, img')).toBeNull();
    expect(el.textContent).toBe(src);
  });
});
