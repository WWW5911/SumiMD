using MdViewerr.Bridge;

namespace MdViewerr.Services;

// Pure System.IO (no MAUI types) so the test project can link this file directly.
public static class DocumentLoader
{
	public static readonly string[] Extensions = [".md", ".markdown", ".mdown", ".mkd", ".txt"];

	/// <summary>
	/// Reads a Markdown file. UTF-8 by default; a BOM (UTF-8/16/32) is detected and STRIPPED,
	/// so it can't hide a leading "# heading" from the parser. Line endings are preserved —
	/// the engine's block source ranges point into this exact text.
	/// ponytail: no legacy-encoding (Big5/CP950) sniffing; add if such files show up.
	/// </summary>
	public static async Task<LoadDocument> ReadAsync(string path, CancellationToken ct = default) =>
		new(path, await File.ReadAllTextAsync(path, ct));
}
