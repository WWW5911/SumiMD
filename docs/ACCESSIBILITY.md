# Accessibility notes

Working notes for a future Accessibility Conformance Report (ACR / VPAT, WCAG 2.2 AA). They record what the app does,
how each point is checked, and what is not verified yet. Last pass: Task 52 (2026-12-05).

## What assistive technology gets

| Area | What's exposed | Checked by |
|---|---|---|
| Document | Real HTML: headings (h1–h6), lists, tables, links, `article` in `main` | e2e `a11y-52` (accessibility tree) |
| Formulas, KaTeX (default) | Hidden MathML beside the visual layer (which is `aria-hidden`) | e2e `a11y-52`: `MathMLMath` in the tree |
| Formulas, MathJax (strict) | Assistive MathML (`mjx-assistive-mml`) beside an `aria-hidden` SVG | unit `strict.test.ts` |
| Tabs | `tablist` "Open documents"; each tab a `tab` with `aria-selected`; one tab stop, ←/→/Home/End switch, Delete closes | unit `tabs.test.ts`, e2e `a11y-52` |
| Outline / Related files | `nav` landmarks named "Outline" / "Related files"; current section `aria-current="location"` (set once scrolling settles); folds `aria-expanded` | e2e `a11y-52` |
| Panel toggles | Named buttons with `aria-expanded` following the panel | code review |
| Find | `role="search"`, labelled field, match count `aria-live="polite"` | e2e `a11y-52` (Ctrl+F focuses, Esc closes) |
| Changes / review | Summary pill `role="status"`; removed blocks labelled "Removed since you last read"; follow toggle `aria-pressed` | code review |
| Task lists | Disabled checkboxes named by their item ("done, checkbox, checked") | unit `render.test.ts`, e2e `a11y-52` |
| Blocked images | `role="group"` with a label saying why | code review |
| Dialogs | Export / comment dialogs are `<dialog>` with labels | code review |
| Native chrome | Title bar, ⋯ menu, context menu, file pickers, confirmations: WinUI / Windows controls | platform |

Every button, link, tab, checkbox and text field in the tree has a name: e2e `a11y-52` fails on any unnamed control.

## Keyboard

Everything is reachable without a mouse (e2e `a11y-52` tabs through the page and asserts focus reaches the tab strip,
the outline, the related panel and the document). Shortcuts: Ctrl+O open, Ctrl+Tab / Ctrl+PageUp/Down switch tabs,
Ctrl+W close, Ctrl+F find (Enter / Shift+Enter, Esc), Ctrl+Shift+O outline, Ctrl+Shift+F related files, F7 next change,
Ctrl+Shift+A comment, Ctrl+E open in VS Code, Ctrl+Shift+C copy as Markdown, Ctrl+Shift+M strict math. The outline
supports ↑/↓ and ←/→ (fold). Focus is shown by a tint in the normal theme and by a 2px outline in High Contrast.

## Visual

- Contrast: every visible text element is gated at WCAG AA (4.5:1, 3:1 large) in light and dark by
  `tools/design/shots.ps1` (all scenes, 0 below AA at the last run).
- Windows High Contrast (`forced-colors`): focus outline, find matches (Mark / Highlight), selected tab, current outline
  entry, review / comment marks (outlines instead of the shadow bars the palette removes), tags and task boxes stay
  visible. Checked with the forced palette emulated (High Contrast Black and White): e2e `a11y-52`, screenshots in
  `tools/design/out/task52/`. The decorative spine and find ticks keep their own colours (`aria-hidden`; the outline
  is their accessible equivalent).
- Reduced motion: every animation and transition is off under `prefers-reduced-motion` (e2e `motion-28`).
- Change marks never rely on colour alone (Task 74): new = bar + "+" marker, changed = bar + dashed frame, removed =
  "−" marker, moved = double bar + "↷" marker, words underlined (added) / struck (removed). Legend: the review pill's
  tooltip and the shortcuts sheet (F1). Checked with DevTools' simulated deuteranopia, protanopia, tritanopia and
  achromatopsia in light and dark (e2e `colorblind-74`, screenshots `tools/design/out/task74/`).
- The reading column reflows with the window (wide tables and code scroll inside their block, the page doesn't).
- Zoom (Task 59): ⋯ > Text size, Ctrl+= / Ctrl+- / Ctrl+0 and Ctrl+wheel, 50–300 %, remembered between runs; the reader
  keeps their place. At 200 % (1440 px window) the side panels open over the text instead of squeezing it and nothing
  scrolls sideways (e2e `zoom-59`, screenshot `tools/design/out/task59/`). Windows text scaling at 200 % (a display
  setting) hasn't been checked on a real display.

## Not verified yet (needs a person)

- **Narrator walkthrough.** Not run: the unattended runs don't start a screen reader on this machine. The
  accessibility tree it reads is asserted instead. To do: read a document, a formula (KaTeX and strict), switch tabs,
  use find, the outline and the related panel with Narrator; note what it announces.
- **Narrator and MathML.** Formulas are exposed as MathML; how well Narrator reads MathML through WebView2 has not
  been listened to. NVDA + MathCAT is the usual fallback for math-heavy readers.
- **Real High Contrast themes.** Only emulated; the Windows theme was never switched by the tests.
- The spine (section map) is mouse-oriented by design and hidden from assistive technology; its functions are in the
  outline (keyboard and screen reader).
