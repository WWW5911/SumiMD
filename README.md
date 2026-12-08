# SumiMD

A Markdown reader for Windows that shows what changed since you last read a file: for plans, specs and notes that AI
agents, colleagues or commits keep rewriting. Math, citations and Chinese / Japanese typography render properly, and
nothing ever leaves your computer.

- **What it does:** [docs/features.md](docs/features.md)
- **Privacy:** [docs/PRIVACY.md](docs/PRIVACY.md): no network access, no telemetry; what it keeps and where.
- **Accessibility:** [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md)
- **Showing an agent's documents in SumiMD:** [docs/agents.md](docs/agents.md)

## Install

- **Microsoft Store:** [SumiMD](https://apps.microsoft.com/detail/9NVDT7DMN3VJ) (no SmartScreen warning).
- **Installer:** `SumiMD-Setup-<version>-x64.exe` (for you or for everyone on the PC; adds "Open with" for Markdown files).
- **Portable:** `MdViewerr-<version>-win-x64.zip`. Unzip and run `MdViewerr.exe`; its data stays in the `data` folder beside it.

To open Markdown files with SumiMD by double-click: Settings > Files > *Open Markdown files with SumiMD* (the installer
does this for you), then choose SumiMD in Windows' *Default apps* — Windows doesn't let an app make itself the default.

Windows 10 1809 or later, x64, with Microsoft Edge WebView2 Runtime (built into Windows 11).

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

The program file is still called `MdViewerr.exe` (the project's first name), so existing scripts and agent
instructions keep working.
