# SumiMD — what it is and what it does

*As of 2026-12-06 (after Phase 9). Every item below is in the app today and covered by tests unless marked otherwise.*

**In one line:** a Windows Markdown reader for documents that change under you — written by AI agents, colleagues or
commits — that shows what changed, renders math, references and CJK properly, and never sends anything off the machine.

**What it is not:** a writing app (it never writes your Markdown unless you edit it; editing a block in place is off
until you turn it on, and *Open in VS Code* is one key away), a notes app, or a cloud service.

## 1. Reviewing changes (the core)

| Feature | What you get |
|---|---|
| Live reload that keeps your place | An outside edit re-renders only the blocks that changed; the reading position stays put. |
| Changes since you last read | Reopen a file and what changed since you last read it is marked — by shape as well as colour: new (bar + "+"), changed (dashed frame), removed ("−" marker that opens to the old text), moved (double bar, "↷" where it was). Kept per file on this computer only. |
| Changed words | Inside a changed paragraph, list item or table cell only the words are marked: new ones underlined, old ones struck beside them (CJK per character); code blocks by line ("+1 −1"). *Hide removed words* reads the new text alone. |
| Every write, compared | Each version written while a file is open is kept for the session: compare with what you last read, the write before (what did the *last* write do?), or any earlier version. |
| Compared with git | A file in a git repository can be compared with its last commit (HEAD), an earlier commit that touched it, or another branch — the same rendered review. Uses git if it's installed, a built-in library if not; read-only. |
| Still being written | While an agent writes in bursts, a "Being written…" pill; the review settles once the writing stops, and a momentarily empty file never shows as "everything removed". |
| The files it touched | *Changed files* in the side panel: the other Markdown files under the folder that changed since you read them, or were written while it was open — newest first; Ctrl+F7 opens the newest. |
| A file written while it's open | An agent writing to an open document shows up as changes against the version first shown. |
| Change list | "Changes · n" in the side panel, grouped by section; F7 / Shift+F7 step through them; the outline counts changes per section; changes plot on the spine. |
| Tick changes off | A ✓ per change (Space after F7 walks the review); seen changes fade; "3 of 7 seen". |
| Only changes / side by side | *Only changes* (Ctrl+Shift+H) folds the unchanged parts away; *Side by side* shows the old and new text in two aligned columns. |
| Follow | Keeps the newest change in view while an agent is still writing (off by default; never moves while you select). |
| Mark as read | Accepts what you've seen: the next review starts from this version. |
| Undo a change | With editing on: ↶ beside a change writes its earlier text back (exact bytes; the other changes stay), and the undo can be undone once; *Undo all* restores the compared version. Refused while the file is being written. |
| Comments → prompt | Comment on blocks (Ctrl+Shift+A), then **Copy as prompt**: file, exact line ranges, quoted source and comment for each — ready to paste back to the agent. Comments live beside the review data, never in the file; outdated ones are flagged. |
| Copy changes | The whole review as text — sections, lines, before / after, ~~old~~ **new** — for a PR, a chat or the agent. |
| One window | `MdViewerr.exe plan.md` while it's open adds a tab to that window: an agent can show you its document. |
| Background tabs | An "updated" dot until you look at them. |

## 2. Reading

- **Markdown:** CommonMark + GFM (tables, task lists, strikethrough, autolinks), footnotes, YAML front matter as a
  metadata card, GitHub alerts and Obsidian callouts (foldable), `==highlight==`, sub/superscript, emoji shortcodes,
  definition lists, heading anchors.
- **Code:** syntax highlighting (CodeMirror 6), a Copy button per block.
- **Diagrams:** Mermaid (flowchart, sequence, class, state, gantt, ER, …) drawn in light / dark / High Contrast, the
  source one click away; loaded only for documents that have a diagram; locked down (no scripts, no links out).
- **Math:** KaTeX by default; MathJax ("exact layout", Ctrl+Shift+M) for full LaTeX coverage; screen-reader MathML.
- **Cross-references:** pandoc-crossref style `{#eq:…}`, `{#fig:…}`, `{#tbl:…}` numbered, `@eq:…` linked.
- **CJK:** automatic CJK–Latin spacing, punctuation trimming, strict line breaks, no stray space at a line break inside
  a Chinese sentence; Big5 / GB18030 / Shift-JIS / UTF-16 detected (*Fix garbled text…* to choose, remembered per file).
- **Obsidian vaults (read-only):** wikilinks resolved Obsidian's way, `![[note#section]]` embeds that stay inside the
  vault, tags, backlinks.
- **Large files:** no size cap; a 5 MB file paints its first screen fast, then completes.
- **Navigation:** outline (Ctrl+Shift+O), related files — links, backlinks, this folder (Ctrl+Shift+F), find with
  match count and ticks (Ctrl+F), tabs (Ctrl+Tab, Ctrl+W), recent files on the welcome screen.
- **Comfort:** light / dark (follows Windows; Ctrl+Shift+L or ⋯ > Appearance by hand), text size 50–300 % (Ctrl+= / Ctrl+-), keyboard-shortcuts sheet (F1),
  side panels you can widen (drag the divider; remembered), and a closed panel offers itself at the window's edge.
- **Languages:** English, 繁體中文, 简体中文, 日本語 — follows Windows' display language; ⋯ > Language switches it live
  (remembered). Text copied for agents (Copy changes, Copy as prompt) follows it too.

## 3. Sharing out

- Print (Ctrl+P), **PDF** with a settings dialog, **standalone HTML** (works offline), **long PNG**, **Word (.docx)**
  with native equations — no Pandoc needed.
- **Copy for Word / Outlook:** formulas as MathML, coloured code, bordered tables, images inlined.
- Copy as Markdown (exact source slice), copy a formula as LaTeX.
- **Open in VS Code** at the line you're reading (Ctrl+E, when VS Code is installed).

## 4. Safe by default

- **No network access at all, no telemetry.** Web images aren't fetched; links open in your browser only on a click.
- Links and images stay inside the document's folder or project (repo / vault root); network paths are never read;
  an image outside is a placeholder until you load it once or trust its folder.
- Every block sanitized, a strict content security policy behind it, tested with hostile Markdown and TeX.
- **Never writes your Markdown unless you edit it.** Editing is off until **Edit** at the bottom right (or Settings > Editing) turns it on; a save
  keeps the file's encoding, BOM and line endings, replaces the file in one step, and is refused if the file changed
  on disk or is still being written. What it remembers (recent files, what you last read, comments, trusted folders,
  encodings) is listed in `docs/PRIVACY.md`, with how to clear each.

## 5. Friendly to beginners (Phase 8)

Plain-language errors and menu names, never a blank or silent window, a message for every link or drop it can't
handle (with *Show in folder* for local non-Markdown files), missing images and links named before you click,
many tabs that stay usable, recent files you can tell apart and tidy.

## 6. Accessibility

Keyboard-only use of every panel, the standard tab pattern, named controls, Windows High Contrast, reduced motion,
zoom with panels that become pop-overs. Notes for a conformance report: `docs/ACCESSIBILITY.md` (a Narrator
walkthrough is still to do).

## 7. Platform

Windows 10 1809+ / 11, x64; .NET MAUI + WinUI 3 with WebView2; self-contained zip (87 MB). Unsigned, no installer or
auto-update yet.

## Not yet

Citations (Task 46, new dependencies), editing as one continuous page (blocks are edited one at a time),
a folder tree, signing / installer / auto-update, macOS.
