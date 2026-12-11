# Privacy

SuzuriMD reads files on your computer and shows them. It has no account, no telemetry, no analytics, no update
check, and sends nothing anywhere. The only network requests are the ones a document itself asks for — web images
(`https://…`) and links you click, which open in your browser. Network file paths (`\\server\…`, mapped network
drives) are never opened from a document.

## What it keeps, and where

Everything lives in one folder: **`data` beside `SuzuriMD.exe`**, in the folder you unzipped SuzuriMD into. Where that
folder can't be written (for example under `C:\Program Files`, or on a read-only share), SuzuriMD uses
`%LOCALAPPDATA%\MdViewerr` instead (the folder keeps the app's first name). Tests use `MDV_DATA_DIR`.

Installed from the Microsoft Store (as SuzuriMD), the program's folder is read-only, so the data lives in the
package's own folder, `%LOCALAPPDATA%\Packages\<SuzuriMD package>\LocalState`; Windows deletes it when you uninstall
the app. The Store version connects to nothing either — the Store, not the app, handles updates.

**The data travels with the folder.** Copy or zip SuzuriMD's folder and the copy carries your recent files, your
reading history (the last-read text of documents) and your comments with it. Delete `data` to start fresh; give
someone a copy of SuzuriMD without its `data` folder. Two unzipped copies are two separate apps, each with its own data
and its own window.

Versions before this kept everything in `%LOCALAPPDATA%\MdViewerr`. The first time a copy of SuzuriMD starts with an
empty `data` folder, it **copies** that folder over (never moves it) and says so; the old folder stays until you
delete it.

| File | What | How to remove it |
|---|---|---|
| `recent.txt` | the last 10 documents you opened (paths) | delete the file |
| `trusted.txt` | folders you chose to trust for images ("Trust this folder") | ⋯ > Image folders you allowed… |
| `language.txt` | the language you chose in ⋯ > Language (only once you choose one; otherwise Windows' display language is used) | delete the file |
| `encodings.txt` | files you reopened with a specific encoding (code page + path) | ⋯ > Fix garbled text… > Auto-detect |
| `export.json` | your last PDF export settings | delete the file |
| `settings.json` | ⋯ > Settings… (fonts, sizes, spacing, appearance) and the style you picked | Settings > Reset all, or delete the file |
| `errors.log` | errors SuzuriMD ran into (what failed and where in its code; a file name can appear in a message), at most 256 KB. Never sent: ⋯ > Copy diagnostic info copies its end for you to paste into a bug report yourself | delete the file |
| `styles\*.json` | style templates you add yourself (⋯ > Style > Open styles folder); colours, fonts and sizes only | delete the file |
| `review\*.notes.json` | **comments you add** ("Copy as prompt"), per document, beside its last-read text; never written into the document | delete a comment in the panel, or ⋯ > Forget what I've read… |
| `review\*.md` | **for "Changes since last read":** the text of each document as you last read it, so the next time you open it the changes can be shown. One file per document, named by a hash of its path (no paths stored). At most 200 documents / 64 MB; the least recently read are dropped first; documents over 8 MB aren't kept. | ⋯ > Forget what I've read… |

A document counts as "read" when you leave it — switch to another tab, close it, or quit — or when you press
**Mark as read**.

The web view keeps its own cache in the same folder (`WebView2`), as Microsoft Edge WebView2 does for any app.

Nothing above is uploaded, synced or shared by SuzuriMD. If SuzuriMD's folder (or `%LOCALAPPDATA%`) is part of a synced
folder, a roaming profile or a backup, those copies follow your system's settings, not SuzuriMD's.
