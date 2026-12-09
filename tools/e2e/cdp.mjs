// Minimal Chrome DevTools Protocol client for the app's WebView2 page.
// The app must be started with --remote-debugging-port (see lib.ps1 Start-App).
//
//   node cdp.mjs <port> eval  <base64 JS>     -> {"ok":true,"value":...}
//   node cdp.mjs <port> click <base64 CSS>    -> trusted mouse click on the element's centre
//   node cdp.mjs <port> ctrl-o                -> trusted Ctrl+O keystroke inside the page
//   node cdp.mjs <port> rclick <b64 css>     -> trusted right-click (opens the native context menu)
//   node cdp.mjs <port> key <b64 chord>     -> trusted chord, e.g. ctrl+shift+o
//   node cdp.mjs <port> mouse <b64 "move x y; down x y; up x y"> -> trusted mouse steps in page px (hover, drag)
//   node cdp.mjs <port> eval-as <b64 "WxH scheme -- js"> -> evaluate under emulated viewport/colour scheme
//   node cdp.mjs <port> shot <b64 path[|WxH dark|light [reduce]]> -> viewport screenshot (PNG), optionally emulated
//   node cdp.mjs <port> errors                -> reload; uncaught exceptions + console/log errors
//   node cdp.mjs <port> dblclick <b64 css>    -> trusted double-click on the element's first word (Task 93)
//   node cdp.mjs <port> type <b64 text>       -> text typed at the caret (Input.insertText)
//   node cdp.mjs <port> ime <b64 "a|b|final"> -> an IME composition through each step, then committed as final
//   node cdp.mjs <port> ax                    -> the accessibility tree as [role, name] pairs
//   node cdp.mjs <port> fonts <b64 css>       -> fonts that drew the element's text [{familyName, glyphCount}]
//   (eval-as / shot: a third word "forced" emulates Windows High Contrast; "reduce" reduced motion)
//
// Arguments are base64 so callers never fight shell quoting (PowerShell 5.1 strips quotes).
const [port, cmd, arg] = process.argv.slice(2);
const decode = (b64) => Buffer.from(b64 ?? '', 'base64').toString('utf8');
const out = (o) => { console.log(JSON.stringify(o)); process.exit(o.ok === false ? 1 : 0); };

let page;
for (let i = 0; i < 80 && !page; i++) {
  try {
    const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    page = targets.find((t) => t.type === 'page');
  } catch { /* not listening yet */ }
  if (!page) await new Promise((r) => setTimeout(r, 250));
}
if (!page) out({ ok: false, error: 'no page target (is the app running with the debug port?)' });

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let nextId = 1;
const call = (method, params = {}) => new Promise((resolve) => {
  const id = nextId++;
  const onMsg = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id === id) { ws.removeEventListener('message', onMsg); resolve(m); }
  };
  ws.addEventListener('message', onMsg);
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) => {
  const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.error) return { ok: false, error: r.error.message };
  if (r.result.exceptionDetails) return { ok: false, error: r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text };
  return { ok: true, value: r.result.result.value };
};

// Wait for the APP page (not the initial about:blank) to have rendered blocks.
if (cmd !== 'errors') {
  for (let i = 0; i < 100; i++) {
    const r = await evaluate('location.href.startsWith("https://0.0.0.1/") && document.querySelectorAll(".md-block").length > 0');
    if (r.ok && r.value) break;
    await new Promise((res) => setTimeout(res, 100));
  }
}

if (cmd === 'eval') {
  let r;
  for (let attempt = 0; attempt < 3; attempt++) { // a reload can destroy the context mid-call
    r = await evaluate(decode(arg));
    if (r.ok || !/context was destroyed|Cannot find context/i.test(r.error)) break;
    await new Promise((res) => setTimeout(res, 300));
  }
  ws.close(); out(r);
} else if (cmd === 'click' || cmd === 'rclick') {
  const sel = JSON.stringify(decode(arg));
  const r = await evaluate(`(() => { const el = document.querySelector(${sel}); if (!el) return null;
    el.scrollIntoView({ block: 'center' }); const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
  if (!r.ok || !r.value) { ws.close(); out({ ok: false, error: 'element not found: ' + decode(arg) }); }
  for (const type of ['mousePressed', 'mouseReleased']) {
    await call('Input.dispatchMouseEvent', { type, x: r.value.x, y: r.value.y, button: cmd === 'rclick' ? 'right' : 'left', clickCount: 1 });
  }
  ws.close(); out({ ok: true, value: r.value });
} else if (cmd === 'dblclick') {
  const sel = JSON.stringify(decode(arg));
  const r = await evaluate(`(() => { const el = document.querySelector(${sel}); if (!el) return null;
    el.scrollIntoView({ block: 'center' }); const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const n = w.nextNode(); const g = document.createRange(); if (n) { g.setStart(n, 0); g.setEnd(n, Math.min(1, n.length)); }
    const b = (n ? g : el).getBoundingClientRect(); return { x: b.x + Math.max(1, b.width / 2), y: b.y + b.height / 2 }; })()`);
  if (!r.ok || !r.value) { ws.close(); out({ ok: false, error: 'element not found: ' + decode(arg) }); }
  for (const clickCount of [1, 2]) for (const type of ['mousePressed', 'mouseReleased']) {
    await call('Input.dispatchMouseEvent', { type, x: r.value.x, y: r.value.y, button: 'left', clickCount });
  }
  ws.close(); out({ ok: true, value: r.value });
} else if (cmd === 'type') {
  await call('Input.insertText', { text: decode(arg) });
  ws.close(); out({ ok: true, value: decode(arg) });
} else if (cmd === 'ime') {
  const steps = decode(arg).split('|');
  const final = steps.pop();
  for (const s of steps) await call('Input.imeSetComposition', { text: s, selectionStart: s.length, selectionEnd: s.length });
  await call('Input.insertText', { text: final });
  ws.close(); out({ ok: true, value: final });
} else if (cmd === 'mouse') {
  let down = false;
  for (const step of decode(arg).split(';').map((x) => x.trim()).filter(Boolean)) {
    const [what, x, y] = step.split(/\s+/);
    const type = { move: 'mouseMoved', down: 'mousePressed', up: 'mouseReleased' }[what];
    if (what === 'down') down = true;
    if (what === 'up') down = false;
    await call('Input.dispatchMouseEvent', { type, x: Number(x), y: Number(y), button: type === 'mouseMoved' && !down ? 'none' : 'left',
      buttons: down || what === 'up' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
  }
  ws.close(); out({ ok: true });
} else if (cmd === 'ctrl-o') {
  const key = { modifiers: 2, key: 'o', code: 'KeyO', windowsVirtualKeyCode: 79 };
  await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key });
  await call('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
  ws.close(); out({ ok: true, value: 'Ctrl+O' });
} else if (cmd === 'key') {
  // Trusted chord, e.g. "ctrl+shift+o", "ctrl+tab", "f3" (letters, Enter, Escape, Tab, PageUp/Down, F1-F12).
  const parts = decode(arg).toLowerCase().split('+');
  const name = parts.pop();
  const modifiers = (parts.includes('alt') ? 1 : 0) | (parts.includes('ctrl') ? 2 : 0) | (parts.includes('shift') ? 8 : 0);
  const named = { enter: ['Enter', 'Enter', 13], escape: ['Escape', 'Escape', 27], tab: ['Tab', 'Tab', 9],
    pageup: ['PageUp', 'PageUp', 33], pagedown: ['PageDown', 'PageDown', 34], home: ['Home', 'Home', 36], end: ['End', 'End', 35],
    arrowleft: ['ArrowLeft', 'ArrowLeft', 37], arrowup: ['ArrowUp', 'ArrowUp', 38], arrowright: ['ArrowRight', 'ArrowRight', 39],
    arrowdown: ['ArrowDown', 'ArrowDown', 40], delete: ['Delete', 'Delete', 46], backspace: ['Backspace', 'Backspace', 8], space: [' ', 'Space', 32] };
  const [key, code, vk] = named[name] ?? (/^f\d+$/.test(name) ? [name.toUpperCase(), name.toUpperCase(), 111 + Number(name.slice(1))]
    : [modifiers & 8 ? name.toUpperCase() : name, `Key${name.toUpperCase()}`, name.toUpperCase().charCodeAt(0)]);
  const ev = { modifiers, key, code, windowsVirtualKeyCode: vk };
  await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...ev });
  await call('Input.dispatchKeyEvent', { type: 'keyUp', ...ev });
  ws.close(); out({ ok: true, value: decode(arg) });
} else if (cmd === 'eval-as') {
  // "WxH dark|light|-- expression": evaluate under an emulated viewport / colour scheme (same session).
  const text = decode(arg);
  const cut = text.indexOf('--');
  const [size, scheme = 'none', motion = ''] = text.slice(0, cut).trim().split(' ');
  const [width, height] = size.split('x').map(Number);
  await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const features = scheme === 'none' ? [] : [{ name: 'prefers-color-scheme', value: scheme }];
  if (motion === 'reduce') features.push({ name: 'prefers-reduced-motion', value: 'reduce' });
  if (motion === 'forced') features.push({ name: 'forced-colors', value: 'active' }); // Windows High Contrast, emulated
  await call('Emulation.setEmulatedMedia', { features });
  await new Promise((r) => setTimeout(r, 400));
  const r = await evaluate(text.slice(cut + 2));
  ws.close(); out(r);
} else if (cmd === 'eval-metrics') {
  // Evaluate an expression and return Chromium's main-thread time spent meanwhile (ms): task, script, layout,
  // style. One session: the counters are per DevTools session.
  await call('Performance.enable', {});
  const read = async () => Object.fromEntries(((await call('Performance.getMetrics', {})).result?.metrics ?? []).map((m) => [m.name, m.value]));
  const a = await read();
  const r = await evaluate(decode(arg));
  const b = await read();
  const d = (k) => Math.round((b[k] - a[k]) * 1000);
  ws.close(); out({ ok: true, value: { result: r.value, taskMs: d('TaskDuration'), scriptMs: d('ScriptDuration'), layoutMs: d('LayoutDuration'),
    styleMs: d('RecalcStyleDuration'), layouts: b.LayoutCount - a.LayoutCount, styles: b.RecalcStyleCount - a.RecalcStyleCount } });
} else if (cmd === 'shot') {
  // PNG of the viewport → path. "path|1280x900 dark [reduce]" first emulates that viewport and
  // prefers-color-scheme / prefers-reduced-motion (emulation lives only as long as this session).
  const [path, spec] = decode(arg).split('|');
  if (spec) {
    const [size, scheme = 'none', motion = ''] = spec.trim().split(' ');
    const [width, height] = size.split('x').map(Number);
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const features = [];
    if (scheme !== 'none') features.push({ name: 'prefers-color-scheme', value: scheme });
    if (motion === 'reduce') features.push({ name: 'prefers-reduced-motion', value: 'reduce' });
    if (motion === 'forced') features.push({ name: 'forced-colors', value: 'active' }); // Windows High Contrast, emulated
    await call('Emulation.setEmulatedMedia', { features });
    // Task 74: "deuteranopia" / "protanopia" / "tritanopia" / "achromatopsia" simulate colour vision deficiencies.
    if (['deuteranopia', 'protanopia', 'tritanopia', 'achromatopsia'].includes(motion)) await call('Emulation.setEmulatedVisionDeficiency', { type: motion });
    await new Promise((r) => setTimeout(r, 600)); // relayout + re-anchor
  }
  const r = await call('Page.captureScreenshot', { format: 'png' });
  const { writeFileSync } = await import('node:fs');
  writeFileSync(path, Buffer.from(r.result.data, 'base64'));
  ws.close(); out({ ok: true, value: path });
} else if (cmd === 'fonts') {
  // Task 88: the fonts that actually drew an element's text, with glyph counts (which font each script fell to).
  await call('DOM.enable'); await call('CSS.enable');
  const root = await call('DOM.getDocument', { depth: 0 });
  const q = await call('DOM.querySelector', { nodeId: root.result.root.nodeId, selector: decode(arg) });
  const f = q.result?.nodeId ? await call('CSS.getPlatformFontsForNode', { nodeId: q.result.nodeId }) : { result: { fonts: [] } };
  ws.close(); out({ ok: true, value: f.result?.fonts ?? [] });
} else if (cmd === 'ax') {
  // Chromium's accessibility tree (what Narrator / UI Automation get): [role, name] of every named or structural node.
  await call('Accessibility.enable', {});
  const r = await call('Accessibility.getFullAXTree', {});
  const nodes = (r.result?.nodes ?? []).filter((n) => !n.ignored).map((n) => [n.role?.value ?? '', String(n.name?.value ?? '').slice(0, 80)]);
  ws.close(); out({ ok: true, value: nodes });
} else if (cmd === 'errors') {
  const errors = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      errors.push('exception: ' + (d.exception?.description ?? d.text).split('\n')[0]);
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push('console.error: ' + m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 200));
    } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') {
      errors.push('log: ' + m.params.entry.text.slice(0, 160) + (m.params.entry.url ? ' [' + m.params.entry.url.slice(0, 100) + ']' : ''));
    }
  });
  await call('Runtime.enable'); await call('Log.enable'); await call('Page.enable');
  await call('Page.reload', { ignoreCache: true });
  await new Promise((r) => setTimeout(r, 3000));
  ws.close(); out({ ok: true, value: errors });
} else {
  ws.close(); out({ ok: false, error: 'unknown command: ' + cmd });
}
