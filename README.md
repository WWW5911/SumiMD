# SumiMD

**A Markdown reader for Windows that shows you what changed.** It's made for plans, specs and notes that AI agents,
colleagues or commits keep rewriting. Open a file, let the agent work, and SumiMD marks every word it changed, live,
while keeping your place. Math, diagrams and Chinese / Japanese typography render properly, and nothing ever leaves
your computer.

<p align="center"><img src="docs/media/hero.gif" alt="An agent edits plan.md while it is open in SumiMD: changed words are underlined and struck, a moved paragraph is marked, the config change shows +1 −1, the other files it touched are listed, and a burst of writes settles into one review" width="100%"></p>

<p align="center">
  <a href="https://apps.microsoft.com/detail/9NVDT7DMN3VJ"><b>Microsoft Store</b></a> ·
  <a href="https://github.com/WWW5911/SumiMD/releases/latest"><b>Installer / portable zip</b></a> ·
  <a href="docs/features.md">Every feature</a> ·
  <a href="docs/PRIVACY.md">Privacy</a>
</p>

## See what changed, not just the new text

- **Live, without losing your place.** An outside edit re-renders only the blocks that changed.
- **Changed words:** new words are underlined and old ones struck through beside them, character by character in
  Chinese and Japanese. Code changes are marked by line (`+1 −1`), and a moved paragraph shows as a move, not a
  deletion plus an insertion.
- **Since you last read:** reopen a file tomorrow and you see everything that changed since you last read it.
- **Any version:** compare with the write before (what did the *last* edit do?), any earlier version from this
  session, or the file's last git commit or another branch.
- **Across the folder:** *Changed files* lists the other Markdown files the agent touched; Ctrl+F7 opens the newest.
- **While it's still writing:** a burst of writes shows a "Being written…" pill and settles into one review when the
  writing stops.

## Walk the review with the keyboard

<p align="center"><img src="docs/media/walk.gif" alt="F7 steps from change to change, Space ticks each one off, Only changes folds the rest away, Side by side shows old and new text in two columns, and Compare with switches to the write before" width="100%"></p>

**F7 / Shift+F7** step through the changes and **Space** ticks one off ("2 of 5 seen"). *Only changes* (Ctrl+Shift+H)
folds the unchanged parts away, and *Side by side* lines up the old and new text. When you're done, *Mark as read*:
the next review starts from here.

**Answer back:** comment on any block (Ctrl+Shift+A), then **Copy as prompt** gives you the file name, exact line
ranges, the quoted source and your comment, ready to paste back to the agent. *Copy changes* puts the whole review
into text for a PR or a chat. Comments are kept beside the review data, never in your file.

## Reads technical writing properly

<table>
  <tr>
    <td width="50%"><img src="docs/media/math.png" alt="Equations numbered (1) and (2), referenced from the text, and a numbered table caption"></td>
    <td width="50%"><img src="docs/media/diagrams.png" alt="A Mermaid flowchart and sequence diagram in the dark theme"></td>
  </tr>
  <tr>
    <td><b>Math:</b> KaTeX, or MathJax for full LaTeX (Ctrl+Shift+M). Equations, figures and tables are numbered and
    cross-referenced (<code>{#eq:…}</code>, <code>@eq:…</code>).</td>
    <td><b>Diagrams:</b> Mermaid flowcharts, sequence, class, state, Gantt and ER diagrams in light, dark and High
    Contrast. Syntax highlighting for code, with a Copy button on each block.</td>
  </tr>
  <tr>
    <td><img src="docs/media/cjk.png" alt="Mixed Chinese and English text with automatic spacing and correct punctuation"></td>
    <td><img src="docs/media/vault.png" alt="An Obsidian note with wikilinks, an embedded section, a callout and the related-files panel"></td>
  </tr>
  <tr>
    <td><b>Chinese / Japanese:</b> automatic spacing between CJK and Latin text, punctuation trimming, strict line
    breaks, and Big5 / GB18030 / Shift-JIS detection.</td>
    <td><b>Obsidian vaults (read-only):</b> wikilinks, <code>![[note#section]]</code> embeds, callouts, tags and
    backlinks.</td>
  </tr>
</table>

Also GitHub-flavoured Markdown, footnotes, front matter, alerts, task lists and definition lists, plus an outline,
find, tabs, and files of any size.

## Make it yours

<p align="center"><img src="docs/media/styles.gif" alt="The ⋯ menu switches the page between the Sumi, GitHub and Book styles, Ctrl+Shift+W narrows the text to a column, and Settings shows the fonts, sizes, spacing and styles" width="80%"></p>

Four built-in styles (Default, Sumi, GitHub, Book) or your own as a small JSON file. Fonts (including a separate
Chinese / Japanese font), size, line and paragraph spacing, full width or a reading column, light or dark following
Windows. English, 繁體中文 and 简体中文.

<p align="center"><img src="docs/media/review-dark.png" alt="The review in the dark theme" width="80%"></p>

## Share it

Print, **PDF**, standalone **HTML**, a long **PNG**, or **Word (.docx)** with native equations, all with no Pandoc.
**Copy for Word / Outlook** keeps formulas, coloured code and tables. **Open in VS Code** (Ctrl+E) jumps to the line
you're reading.

## Private and safe

- **No network access, no telemetry.** Web images aren't fetched; a link opens in your browser only when you click it.
- **Never modifies your files.** It's a reader: what it remembers (recent files, what you last read, comments) is
  listed in [docs/PRIVACY.md](docs/PRIVACY.md), with how to clear each.
- Every block is sanitized, behind a strict content security policy, and tested against hostile Markdown and TeX.
- Keyboard use of every panel, screen readers, Windows High Contrast and reduced motion:
  [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md).

## Let your agent show you its documents

SumiMD keeps one window: `MdViewerr.exe plan.md` while it's open adds a tab and brings it to the front. Tell your
agent (in `CLAUDE.md`, `AGENTS.md` or similar):

```markdown
When you write or substantially change a Markdown document I should read, open it for me with SumiMD
instead of pasting it into the chat:  MdViewerr.exe "<absolute path to the .md file>"
SumiMD shows me what changed since I last read it, so you don't need to summarise your edits.
```

The Store version registers `MdViewerr.exe` as a command that works from any terminal. With the installer, it's on
your PATH if you ticked that option; with the zip, use the full path.

## Install

- **Microsoft Store:** [SumiMD](https://apps.microsoft.com/detail/9NVDT7DMN3VJ) (no SmartScreen warning).
- **Installer:** `SumiMD-Setup-<version>-x64.exe` from [Releases](https://github.com/WWW5911/SumiMD/releases/latest)
  (for you or for everyone on the PC; adds "Open with" for Markdown files).
- **Portable:** `MdViewerr-<version>-win-x64.zip` from [Releases](https://github.com/WWW5911/SumiMD/releases/latest).
  Unzip and run `MdViewerr.exe`; its data stays in the `data` folder beside it.

To open Markdown files with SumiMD by double-click: Settings > Files > *Open Markdown files with SumiMD* (the installer
does this for you), then choose SumiMD in Windows' *Default apps*. Windows doesn't let an app make itself the default.

Needs Windows 10 1809 or later, x64, with the Microsoft Edge WebView2 Runtime (built into Windows 11).

## Build

Requirements: the .NET 10 SDK with the MAUI workload, Node.js (for the web engine), and Windows 10/11.

```powershell
dotnet build src\MdViewerr\MdViewerr.csproj -c Debug     # also builds the engine (npm ci + npm run build)
dotnet test tests\MdViewerr.Tests                         # host tests
cd engine; npm test                                       # engine tests
powershell -ExecutionPolicy Bypass -File tools\e2e\run-all.ps1   # end-to-end checks against a built app
```

Packages:

```powershell
powershell -ExecutionPolicy Bypass -File tools\publish.ps1            # dist\MdViewerr + the portable zip
powershell -ExecutionPolicy Bypass -File tools\installer\build.ps1    # the installer (needs Inno Setup 6)
powershell -ExecutionPolicy Bypass -File tools\msix\build.ps1         # the Store package (needs the Windows SDK)
```

Publishing a GitHub release (tag `v1.2.3`) builds the installer and the zip and attaches them to the release.

The program file is still called `MdViewerr.exe` (the project's first name), so existing scripts and agent
instructions keep working.
