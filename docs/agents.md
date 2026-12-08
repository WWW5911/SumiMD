# Showing an agent's documents in SumiMD

*SumiMD was called MdViewerr until 2026-12-07, then Sumi; the program file is still `MdViewerr.exe` and its data folder
`%LOCALAPPDATA%\MdViewerr`, so existing scripts keep working.*

SumiMD is a reader for Markdown that an AI agent (Claude Code, Codex, Cursor, …) writes. It needs no plugin or
server: it watches the files it has open, and the folder around them.

## Let the agent open a document for you

SumiMD keeps **one window**: running `MdViewerr.exe <file>` while it's open adds the file as a tab in that window
and brings it to the front (the second launch exits at once). So an agent can show you its plan the moment it writes it.

Add something like this to the project's `CLAUDE.md` / `AGENTS.md` (adjust the path to where SumiMD is):

```markdown
## Showing documents to me
When you create or substantially change a Markdown document I should read (a plan, a design note, a report),
open it for me with SumiMD — don't paste it into the chat:

    & "C:\Tools\MdViewerr\MdViewerr.exe" "<absolute path to the .md file>"

SumiMD shows me what changed since I last read the file, so you don't need to summarise your edits.
```

Installed from the Microsoft Store (SumiMD), the command is just `MdViewerr.exe "<file>"`: the package registers
`MdViewerr.exe` as an app execution alias, so it runs from any terminal without a path.

## What you see when the agent writes

- **Live:** the document re-renders as the agent writes; changed words are marked, removed ones struck, moved paragraphs
  shown as moves; *Follow* keeps the newest change in view.
- **Since you last read:** reopening a file shows everything that changed since you last read it; *Compare with* picks
  the write before, or any earlier version from this session.
- **Across the folder:** *Changed files* in the side panel lists the other Markdown files the agent touched (Ctrl+F7
  opens the newest).
- **Reviewing:** F7 / Space walk the changes and tick them off; *Only changes* folds the rest away; *Side by side* shows
  old and new in two columns.
- **Answering back:** comment on blocks (Ctrl+Shift+A) and *Copy as prompt*, or *Copy changes* for a summary of the
  whole review — then paste it to the agent.

SumiMD never writes your files, and nothing leaves your computer (docs/PRIVACY.md).
