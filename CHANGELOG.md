# Changelog

Every release of SuzuriMD, newest first. Versions follow [Semantic Versioning](https://semver.org); a `-beta.N` version
is a preview for testing and may change before the release it leads to.

## [1.1.0] - 2026-12-11

### Added
- Comments now show in the margin: a commented block's comment appears in the empty space to the right of the text
  when there is room, and hovering the block shows it too.
- Select text and a **Comment** button appears by the selection; one click opens the comment box (Ctrl+Shift+A still works).

## [1.0.2] - 2026-12-11

### Changed
- Renamed to **SuzuriMD** (was SumiMD, which clashed with an existing product). It is the same app: the Microsoft
  Store install updates in place and keeps your data, and the desktop installer upgrades in place. The program file
  is now `SuzuriMD.exe`.

## [1.0.1] - 2026-12-09

### Fixed
- Figure and table captions and references follow the UI language (表 1, 図 1), not always "Table 1".

## [1.0.0] - 2026-12-09

The first release.

### Change review
- Changed words are underlined, removed words struck through beside them; Chinese and Japanese per character, code
  per line, moved paragraphs shown as moved. Only the changed blocks re-render; the scroll position stays.
- Changes since you last read a file are marked when you reopen it. Compare with the previous write, an earlier
  version from this session, the last git commit or another branch.
- F7 / Shift+F7 step through changes, Space marks one as seen, Only changes, Side by side, Mark as read, and
  ↶ to write one change (or all of them) back.
- Changed files lists the other Markdown files in the folder that changed.

### Reading
- Tabs, outline, find, related files, live reload, zoom, text width, reading styles and style templates.
- Math (KaTeX, or exact layout with MathJax), Mermaid diagrams, footnotes, alerts, front matter, Obsidian
  `[[links]]` and `![[embeds]]`, cross-references.
- Light / dark following Windows, or by hand (Ctrl+Shift+L, ⋯ > Appearance).
- English, 繁體中文, 简体中文 and 日本語, following Windows or chosen in ⋯ > Language.

### Writing
- Comments on blocks, Copy as prompt and Copy changes for agents.
- Editing (off by default): Edit, double-click a block, Save. Encoding and line endings are kept; a write from
  elsewhere during unsaved edits is merged by block.
- Export to PDF, HTML, PNG and Word; Copy for Word / Outlook.

### Product
- Works offline; no telemetry. Errors are recorded in `errors.log` in the data folder, on this computer only;
  ⋯ > Copy diagnostic info copies the version, Windows and recent errors for a bug report.
- The program file is now `SuzuriMD.exe` (was `MdViewerr.exe`).
- Installer (English, 繁體中文, 简体中文, 日本語), portable zip and Microsoft Store package. Release builds are trimmed
  (about 140 MB unpacked, was 253 MB).

[1.0.2]: https://github.com/WWW5911/SuzuriMD/releases/tag/v1.0.2
[1.0.1]: https://github.com/WWW5911/SuzuriMD/releases/tag/v1.0.1
[1.0.0]: https://github.com/WWW5911/SuzuriMD/releases/tag/v1.0.0
