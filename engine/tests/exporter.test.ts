// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { finishExport, parseExportMessage, prepareExport, readSettings, showExportDialog, type PdfSettings } from '../src/exporter';

const sent: unknown[] = [];
beforeEach(() => {
  sent.length = 0;
  window.HybridWebView = { SendRawMessage: (m: string) => void sent.push(JSON.parse(m)) };
  document.body.innerHTML = '<div id="doc"></div>';
  document.title = 'md_viewerr';
});

const settings: PdfSettings = { paper: 'Legal', margins: 'custom', customMm: 22, header: true, headerText: '{title}', footer: true, footerText: '{page} / {total}', toc: true, theme: 'follow' };

describe('export dialog (Task 30a)', () => {
  it('shows the remembered settings; Export posts them back', () => {
    const dialog = showExportDialog(settings);
    const form = dialog.querySelector('form')!;
    expect(readSettings(form)).toEqual(settings);
    expect(document.activeElement?.textContent).toBe('Export'); // Enter = export as remembered
    dialog.returnValue = 'export';
    dialog.dispatchEvent(new Event('close'));
    expect(sent).toEqual([{ kind: 'export-pdf', data: JSON.stringify(settings) }]);
    expect(document.querySelector('dialog.export')).toBeNull();
  });

  it('Cancel posts nothing; the custom margin is only editable for Custom', () => {
    const dialog = showExportDialog({ ...settings, margins: 'narrow' });
    expect((dialog.querySelector('input[name="customMm"]') as HTMLInputElement).disabled).toBe(true);
    dialog.returnValue = 'cancel';
    dialog.dispatchEvent(new Event('close'));
    expect(sent).toEqual([]);
  });

  it('lists images the preview is not showing; Include asks the host to trust (same step as the placeholder)', () => {
    document.getElementById('doc')!.innerHTML = '<span class="img-blocked"><code>C:\\pics\\a.png</code><button>Load this image</button></span>'
      + '<span class="img-blocked"><code>\\\\server\\x.png</code></span>'; // network: never, not offered
    const dialog = showExportDialog(settings);
    expect(dialog.textContent).toContain('1 image not included');
    [...dialog.querySelectorAll('button')].find((b) => b.textContent === 'Include…')!.click();
    expect(sent).toEqual([{ kind: 'image-trust', data: 'C:\\pics\\a.png' }]);
  });

  it('host messages are validated', () => {
    const m = parseExportMessage({ type: 'export-dialog', format: 'pdf', settings: { paper: 'A0', margins: 'x', theme: '<b>' } });
    expect(m).toMatchObject({ settings: { paper: 'A4', margins: 'default', theme: 'light', footer: true } });
    expect(parseExportMessage({ type: 'export-dialog', format: 'exe' })).toBeNull();
  });
});

describe('preparing the page', () => {
  const root = () => document.getElementById('doc')!;
  beforeEach(() => {
    root().innerHTML = '<div class="md-block md-heading"><h1 id="user-content-t">Title</h1></div>'
      + '<div class="md-block md-heading"><h2 id="user-content-a">A</h2></div>'
      + '<div class="md-block md-heading"><h4 id="user-content-deep">Deep</h4></div>';
  });

  it('a table of contents (H1–H3, links to the headings) and the title, both undone after', () => {
    prepareExport({ type: 'export-prepare', toc: true, theme: 'light' }, root(), 'C:\\d\\doc.md');
    const links = [...root().querySelectorAll('.export-toc a')].map((a) => [a.getAttribute('href'), a.textContent, a.parentElement!.className]);
    expect(links).toEqual([['#user-content-t', 'Title', 'l1'], ['#user-content-a', 'A', 'l2']]);
    expect(document.title).toBe('Title');
    expect(sent).toEqual([{ kind: 'export-ready', data: 'light' }]);
    finishExport();
    expect(root().querySelector('.export-toc')).toBeNull();
    expect(document.title).toBe('md_viewerr');
  });

  it('shot mode: the app chrome hidden (one class), the scroll position put back after', () => {
    prepareExport({ type: 'export-prepare', toc: false, theme: 'follow', shot: true }, root(), 'C:\\d\\doc.md');
    expect(document.documentElement.classList.contains('export-shot')).toBe(true);
    expect(sent).toEqual([{ kind: 'export-ready', data: 'shot' }]);
    finishExport();
    expect(document.documentElement.classList.contains('export-shot')).toBe(false);
  });

  it('no TOC unless asked; the file name when there is no H1', () => {
    root().querySelector('h1')!.parentElement!.remove();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    prepareExport({ type: 'export-prepare', toc: false, theme: 'follow' }, root(), 'C:\\d\\notes.md');
    expect(root().querySelector('.export-toc')).toBeNull();
    expect(document.title).toBe('notes.md');
    expect(document.documentElement.classList.contains('export-dark')).toBe(false); // light screen: nothing to freeze
    finishExport();
    vi.unstubAllGlobals();
  });
});

describe('standalone HTML (Task 30b)', () => {
  it('the document without app chrome, no script, a closed CSP, CSS inlined with app paths', async () => {
    const { standaloneHtml } = await import('../src/exporter');
    const style = document.createElement('style');
    style.textContent = 'h1 { color: red; } .x { background: url("/assets/a.png"); } .y { content: "</style><script>alert(1)</script>"; }';
    document.head.append(style);
    const root = document.createElement('article');
    root.className = 'md-doc enter';
    root.innerHTML = '<div class="md-block md-heading changed"><h1 id="user-content-t">T &amp; <b>x</b></h1></div>'
      + '<div class="md-block md-fence"><figure class="code-block"><button class="code-copy">Copy</button><pre>code</pre></figure></div>'
      + '<p><span class="img-blocked"><code>C:\\x.png</code></span><img hidden src="https://mdv-local.example/i?b=1&amp;h=x"><img alt="ok" src="https://mdv-local.example/i?b=1&amp;h=y"></p>';
    const html = await standaloneHtml(root, 'T & "x"');
    style.remove();
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain(`content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"`);
    expect(html).toContain('<title>T &amp; &quot;x&quot;</title>');
    expect(html).not.toMatch(/<script/i);                 // even the one inside a CSS string is escaped
    expect(html).not.toMatch(/\son[a-z]+=/i);
    expect(html).not.toContain('code-copy');
    expect(html).not.toContain('img-blocked');
    expect(html).not.toMatch(/<img[^>]*hidden/);
    expect(html).toContain('alt="ok"');
    expect(html).toContain('url("/assets/a.png")');
    expect(html).toContain('id="user-content-t"');
    expect(html).not.toMatch(/class="[^"]*\b(changed|enter)\b/);
  });
});
