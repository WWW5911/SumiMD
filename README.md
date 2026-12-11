<h1><img src="src/MdViewerr/Resources/AppIcon/appicon.svg" width="44" align="absmiddle" alt=""> SuzuriMD</h1>

**English** · [繁體中文](README.zh-TW.md) · [简体中文](README.zh-CN.md)

SuzuriMD is a Markdown reader for Windows. When a file changes while it is open, or since you last read it, SuzuriMD marks
what changed. It is meant for documents that AI agents, other people or commits edit often. It also renders math,
diagrams and Chinese / Japanese text, and it makes no network connections.

<p align="center"><img src="docs/media/hero.gif" alt="An agent edits plan.md while it is open in SuzuriMD: changed words are underlined and struck, a moved paragraph is marked, the config change shows +1 −1, the other files it touched are listed, and a burst of writes settles into one review" width="100%"></p>

<p align="center">
  <a href="https://apps.microsoft.com/detail/9NVDT7DMN3VJ"><b>Microsoft Store</b></a> ·
  <a href="https://github.com/WWW5911/SuzuriMD/releases/latest"><b>Installer / portable zip</b></a> ·
  <a href="docs/features.md">Feature list</a> ·
  <a href="docs/PRIVACY.md">Privacy</a>
</p>

## Change review

- When the file changes on disk, only the changed blocks are re-rendered. The scroll position stays where it was.
- Added words are underlined and removed words are struck through next to them. Chinese and Japanese text is compared
  per character. Code blocks are compared per line (`+1 −1`). A moved paragraph is shown as moved.
- When you reopen a file, the changes since you last read it are marked.
- You can compare with the previous write, any earlier version from this session, the last git commit, or another
  branch.
- *Changed files* lists other Markdown files in the folder that changed. Ctrl+F7 opens the most recent one.
- During a series of quick writes, a "Being written…" label is shown. The review updates when the writes stop.

## Keyboard review

<p align="center"><img src="docs/media/walk.gif" alt="F7 steps from change to change, Space marks each one as seen, Only changes hides the rest, Side by side shows old and new text in two columns, and Compare with switches to the previous write" width="100%"></p>

- **F7 / Shift+F7:** next / previous change. **Space:** mark the change as seen ("2 of 5 seen").
- **Only changes** (Ctrl+Shift+H) hides unchanged blocks. **Side by side** shows old and new text in two columns.
- **Mark as read** makes the current version the base for the next review.

## Comments

Add a comment to a block with Ctrl+Shift+A. **Copy as prompt** copies the file name, line ranges, quoted source and
your comments as text you can paste to an agent. **Copy changes** copies the whole review as text. Comments are stored
in SuzuriMD's data folder, not in the Markdown file.

## Editing (off by default)

Click **Edit** at the bottom right (or turn on **Settings > Editing**) to fix a paragraph without leaving the reader.
Double-click a block (or press F2) to edit it in place; press Esc or click elsewhere when done (Ctrl+Z takes it back), then
click **Save** (or press Ctrl+S). Only that block changes; the file's encoding and line endings stay as they
were. In the review, the ↶ button beside a change writes the earlier text back, and **Undo all** restores the whole
version. If an agent writes the file while you have unsaved edits, the two are merged block by block.

<p align="center"><img src="docs/media/edit.gif" alt="Edit turns editing on; a double-click opens the paragraph in place; typing adds a sentence; Esc finishes; Save writes it to the file and says Saved." width="80%"></p>

## Rendering

<table>
  <tr>
    <td width="50%"><img src="docs/media/math.png" alt="Equations numbered (1) and (2), referenced from the text, and a numbered table caption"></td>
    <td width="50%"><img src="docs/media/diagrams.png" alt="A Mermaid flowchart and sequence diagram in the dark theme"></td>
  </tr>
  <tr>
    <td><b>Math:</b> KaTeX by default, MathJax as an option (Ctrl+Shift+M). Numbered equations, figures and tables with
    cross-references (<code>{#eq:…}</code>, <code>@eq:…</code>).</td>
    <td><b>Diagrams:</b> Mermaid (flowchart, sequence, class, state, Gantt, ER) in light, dark and High Contrast.
    Syntax highlighting and a Copy button for code blocks.</td>
  </tr>
  <tr>
    <td><img src="docs/media/cjk.png" alt="Mixed Chinese and English text with automatic spacing and correct punctuation"></td>
    <td><img src="docs/media/vault.png" alt="An Obsidian note with wikilinks, an embedded section, a callout and the related-files panel"></td>
  </tr>
  <tr>
    <td><b>Chinese / Japanese:</b> spacing between CJK and Latin text, punctuation compression, line-break rules, and
    detection of Big5, GB18030 and Shift-JIS.</td>
    <td><b>Obsidian vaults (read-only):</b> wikilinks, <code>![[note#section]]</code> embeds, callouts, tags and
    backlinks.</td>
  </tr>
</table>

Also: GitHub-flavored Markdown, footnotes, front matter, alerts, task lists, definition lists, outline, find, tabs. No
file size limit.

## Appearance

<p align="center"><img src="docs/media/styles.gif" alt="The menu switches the page between the Sumi, GitHub and Book styles, Ctrl+Shift+W switches to a narrower column, and Settings shows the fonts, sizes, spacing and styles" width="80%"></p>

- Four built-in styles (Default, Sumi, GitHub, Book). You can add your own as a JSON file.
- Settings for font, Chinese / Japanese font, text size, line spacing, paragraph spacing, and full width or column.
- Light and dark themes, following Windows by default; Ctrl+Shift+L (or ⋯ > Appearance) switches by hand.
- Interface languages: English, Traditional Chinese, Simplified Chinese, Japanese.

<p align="center"><img src="docs/media/review-dark.png" alt="The review in the dark theme" width="80%"></p>

## Export

Print, PDF, standalone HTML, PNG, and Word (.docx) with equations. Pandoc is not needed. **Copy for Word / Outlook**
keeps formulas, code colors and tables. **Open in VS Code** (Ctrl+E) opens the file at the current line.

## Privacy and security

- No network connections and no telemetry. Web images are not loaded. Links open in your browser only when clicked.
- SuzuriMD never writes your Markdown unless you edit it (Settings > Editing, off by default). The data it stores
  (recent files, read positions, comments) is listed in [docs/PRIVACY.md](docs/PRIVACY.md), with instructions to clear it.
- Rendered content is sanitized and runs under a strict content security policy.
- Accessibility (keyboard use, screen readers, High Contrast, reduced motion): [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md).

## Install

- **Microsoft Store:** [SuzuriMD](https://apps.microsoft.com/detail/9NVDT7DMN3VJ).
- **Installer:** `SuzuriMD-Setup-<version>-x64.exe` from [Releases](https://github.com/WWW5911/SuzuriMD/releases/latest).
  It installs for the current user or for all users, and adds "Open with" entries for Markdown files.
- **Portable:** `SuzuriMD-<version>-win-x64.zip` from [Releases](https://github.com/WWW5911/SuzuriMD/releases/latest).
  Unzip and run `SuzuriMD.exe`. Its data is kept in the `data` folder next to it.

To open Markdown files with SuzuriMD by double-click, turn on Settings > Files > *Open Markdown files with SuzuriMD* (the
installer does this), then select SuzuriMD in Windows *Default apps*. Windows does not allow an app to set itself as the
default.

Requirements: Windows 10 1809 or later, x64, Microsoft Edge WebView2 Runtime (included in Windows 11).

## Reporting a problem

Open an [issue](https://github.com/WWW5911/SuzuriMD/issues/new/choose) and paste ⋯ > *Copy diagnostic info* (version,
Windows and recent errors; nothing is sent by SuzuriMD itself). Security problems: see [SECURITY.md](SECURITY.md).
Changes in each version: [CHANGELOG.md](CHANGELOG.md).

## License

SuzuriMD is proprietary software: free to use, not open source. The source is published for reference only; copying,
modifying or redistributing it is not permitted. See [LICENSE](LICENSE). Third-party components keep their own
licenses ([THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt)).
