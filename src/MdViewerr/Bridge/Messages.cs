using System.Text.Json;
using System.Text.Json.Serialization;

namespace MdViewerr.Bridge;

// The only crossing between the C# shell and the web engine (spec: Boundaries).
// Mirrors engine/src/bridge.ts. Pure: no MAUI types, so tests can link this file directly.

/// <summary>C# → JS: {"type":"load","path":...,"markdown":...,"base"?:url,"focus"?:true}</summary>
/// <param name="Base">The document's folder as a host-mapped https origin (relative images); null = none.</param>
/// <param name="Focus">The user opened it: bring its tab to the front (false for a background live reload).</param>
public sealed record LoadDocument(string Path, string Markdown,
	[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Base = null,
	[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] bool Focus = false,
	[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Baseline = null,
	[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Notes = null,
	[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Seen = null,
	[property: JsonIgnore] string? Encoding = null) // host only (Task 50): the decoded encoding when not UTF-8
{
	public string Type => "load";
}

/// <summary>
/// C# → JS (Task 51): the answer to a "transclude" request — the embedded note's text (decoded, inside the tab's root),
/// its own image base, or Error ("not found", "too large") for the placeholder.
/// </summary>
public sealed record Transclusion(int Id,
	[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Path = null,
	[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Markdown = null,
	[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Base = null,
	[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Error = null)
{
	public string Type => "transclusion";
}

/// <summary>C# → JS: {"type":"copy","format":"markdown"|"html"|"tex"} — the engine answers with "copy-text".</summary>
public sealed record CopyRequest(string Format)
{
	public string Type => "copy";
}

/// <summary>
/// C# → JS: the related-files panel for the front document (Task 18c). Backlinks is null while the
/// background scan runs; a second message fills it in.
/// </summary>
public sealed record RelatedMessage(string Path, IReadOnlyList<MdViewerr.Services.RelatedEntry> Links,
	IReadOnlyList<MdViewerr.Services.RelatedEntry>? Backlinks, IReadOnlyList<MdViewerr.Services.RelatedEntry> Folder,
	[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<MdViewerr.Services.RelatedEntry>? Changed = null)
{
	public string Type => "related";
}

/// <summary>C# → JS: {"type":"editor"} — the engine answers "open-in-editor" with the line on top of the view.</summary>
public sealed record EditorRequest
{
	public string Type => "editor";
}

/// <summary>C# → JS (Task 92): closing the window with unsaved edits, the user chose Save — the engine sends "doc-save"
/// for every tab with unsaved edits.</summary>
public sealed record SaveAllRequest
{
	public string Type => "save-all";
}

/// <summary>C# → JS: {"type":"close"} — ⋯ > Close (Task 53): the engine closes its front tab, as on Ctrl+W.</summary>
public sealed record CloseRequest
{
	public string Type => "close";
}

/// <summary>C# → JS: {"type":"notice","text"[,"action","path"]} — a short message (Task 55), as text; with an action
/// (Task 57: "Show in folder") its button answers "show-in-folder" with the path.</summary>
public sealed record Notice(string Text,
	[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Action = null,
	[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Path = null)
{
	public string Type => "notice";
}

/// <summary>C# → JS (Task 91): the answer to "doc-save" — saved, or why not (plain words, already shown as a notice).</summary>
public sealed record SavedMessage(string Path, bool Ok,
	[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Error = null)
{
	public string Type => "saved";
}

/// <summary>C# → JS: {"type":"help"} — ⋯ > Keyboard shortcuts (Task 60): the engine shows its sheet.</summary>
public sealed record HelpRequest
{
	public string Type => "help";
}

/// <summary>Task 45: one thing a document in git can be compared with — "HEAD", a full commit hash or "branch:&lt;name&gt;"; the
/// host only accepts back the ids it listed.</summary>
public sealed record GitRevision(string Id, string Label);

/// <summary>C# → JS: {"type":"git","path":…,"revisions":[{id,label}]} — the document's git history (Task 45).</summary>
public sealed record GitMessage(string Path, IReadOnlyList<GitRevision> Revisions)
{
	public string Type => "git";
}

/// <summary>C# → JS: {"type":"git-text","path":…,"id":…,"text":…|null} — the document at one revision (null: not in it).</summary>
public sealed record GitText(string Path, string Id, string? Text)
{
	public string Type => "git-text";
}

/// <summary>C# → JS: {"type":"lang","lang":"en"|"zh-TW"|"zh-CN"|"ja"} — the UI language (Task 77), at start and on ⋯ > Language.</summary>
public sealed record LangMessage(string Lang)
{
	public string Type => "lang";
}

/// <summary>C# → JS (Task 88): the reading settings — on ready, and with ⋯ > Settings… (Open, with the installed fonts).</summary>
public sealed record SettingsMessage(MdViewerr.Services.ReadingSettings Settings,
	[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] List<string>? Fonts = null,
	[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] bool Open = false,
	[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] List<MdViewerr.Services.StyleFile>? Styles = null, // Task 86
	[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Assoc = null) // Task 89: Markdown files open with SuzuriMD (not sent when packaged)
{
	public string Type => "settings";
}

/// <summary>C# → JS: {"type":"zoom","step":1|-1|0} — ⋯ > Zoom in / out / Actual size (Task 59); the engine zooms.</summary>
public sealed record ZoomRequest(int Step)
{
	public string Type => "zoom";
}

/// <summary>C# → JS: {"type":"math-toggle"} — switch fast (KaTeX) / strict (MathJax); the engine answers "math-mode".</summary>
public sealed record MathToggle
{
	public string Type => "math-toggle";
}

/// <summary>One entry of the welcome screen's recent files.</summary>
public sealed record RecentEntry(string Path, string Name, string Folder);

/// <summary>
/// C# → JS: the screen shown when no document is (Task 26): {"type":"screen","screen":"welcome","recent":[…]} or
/// {"type":"screen","screen":"error","path":…,"message":…}. The engine designs these; no Markdown involved.
/// </summary>
public sealed record ScreenMessage(string Screen,
	[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<RecentEntry>? Recent = null,
	[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Path = null,
	[property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Message = null)
{
	public string Type => "screen";
}

/// <summary>C# → JS: a file is being dragged over the window ("over" / "leave" / "drop"); sentAt = Unix ms (latency).</summary>
public sealed record DragMessage(string State, long SentAt)
{
	public string Type => "drag";
}

/// <summary>
/// C# → JS: the image at <paramref name="Src"/> (the URL the engine asked for) was not served (Task 30). The engine
/// shows a placeholder with <paramref name="Path"/>; <paramref name="CanAllow"/> = a local file outside the root (Load /
/// Trust offered), false = network / device / stream (never).
/// </summary>
public sealed record ImageBlocked(string Src, string Path, bool CanAllow)
{
	public string Type => "image-blocked";
}

/// <summary>C# → JS: open the export dialog with the remembered settings (Task 30a).</summary>
public sealed record ExportDialog(string Format, MdViewerr.Services.PdfSettings Settings)
{
	public string Type => "export-dialog";
}

/// <summary>C# → JS: get the page ready for Page.printToPDF (TOC, title, theme); the engine answers 'export-ready'.</summary>
public sealed record ExportPrepare(bool Toc, string Theme, bool Shot = false)
{
	public string Type => "export-prepare";
}

/// <summary>C# → JS: Export ▸ HTML — answer 'export-html-data' with the standalone page (Task 30b).</summary>
public sealed record ExportHtml
{
	public string Type => "export-html";
}

/// <summary>C# → JS: Export ▸ Word — answer 'export-docx-data' with the block model (Task 30d).</summary>
public sealed record ExportDocx
{
	public string Type => "export-docx";
}

/// <summary>C# → JS: the PDF is written (or failed): undo the preparation.</summary>
public sealed record ExportDone
{
	public string Type => "export-done";
}

/// <summary>C# → JS: trust changed (a folder trusted, an image allowed): reload the blocked images.</summary>
public sealed record ImageRetry
{
	public string Type => "image-retry";
}

/// <summary>JS → C#: {"kind":"ready"} | {"kind":"open-requested"} | {"kind":"link-clicked","data":url} | {"kind":"doc-link","data":relativeHref}</summary>
public sealed record WebEvent(string Kind, string? Data = null);

public static class BridgeJson
{
	static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);

	public static string Serialize(LoadDocument doc) => JsonSerializer.Serialize(doc, Options);

	public static string Serialize(CopyRequest request) => JsonSerializer.Serialize(request, Options);

	public static string Serialize(Transclusion t) => JsonSerializer.Serialize(t, Options);

	public static string Serialize(RelatedMessage related) => JsonSerializer.Serialize(related, Options);

	public static string Serialize(EditorRequest request) => JsonSerializer.Serialize(request, Options);

	public static string Serialize(HelpRequest request) => JsonSerializer.Serialize(request, Options);

	public static string Serialize(ZoomRequest request) => JsonSerializer.Serialize(request, Options);

	public static string Serialize(LangMessage message) => JsonSerializer.Serialize(message, Options);

	public static string Serialize(SettingsMessage message) => JsonSerializer.Serialize(message, Options);

	public static string Serialize(GitMessage message) => JsonSerializer.Serialize(message, Options);

	public static string Serialize(GitText message) => JsonSerializer.Serialize(message, Options);

	public static string Serialize(Notice notice) => JsonSerializer.Serialize(notice, Options);

	public static string Serialize(SavedMessage message) => JsonSerializer.Serialize(message, Options);

	public static string Serialize(CloseRequest request) => JsonSerializer.Serialize(request, Options);

	public static string Serialize(SaveAllRequest request) => JsonSerializer.Serialize(request, Options);

	public static string Serialize(MathToggle toggle) => JsonSerializer.Serialize(toggle, Options);

	public static string Serialize(ScreenMessage screen) => JsonSerializer.Serialize(screen, Options);

	public static string Serialize(DragMessage drag) => JsonSerializer.Serialize(drag, Options);

	public static string Serialize(ImageBlocked blocked) => JsonSerializer.Serialize(blocked, Options);

	public static string Serialize(ImageRetry retry) => JsonSerializer.Serialize(retry, Options);

	public static string Serialize(ExportDialog dialog) => JsonSerializer.Serialize(dialog, Options);

	public static string Serialize(ExportPrepare prepare) => JsonSerializer.Serialize(prepare, Options);

	public static string Serialize(ExportDone done) => JsonSerializer.Serialize(done, Options);

	public static string Serialize(ExportHtml html) => JsonSerializer.Serialize(html, Options);

	public static string Serialize(ExportDocx docx) => JsonSerializer.Serialize(docx, Options);

	/// <summary>Malformed or kind-less messages → null (the web view is a trust boundary).</summary>
	public static WebEvent? ParseEvent(string raw)
	{
		try
		{
			var e = JsonSerializer.Deserialize<WebEvent>(raw, Options);
			return string.IsNullOrEmpty(e?.Kind) ? null : e;
		}
		catch (JsonException)
		{
			return null;
		}
	}
}
