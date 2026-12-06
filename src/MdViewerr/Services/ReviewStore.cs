using System.Security.Cryptography;
using System.Text;

namespace MdViewerr.Services;

/// <summary>
/// "Changes since last read" (Task 42): per file, the source the reader last saw — in the app's data folder,
/// <c>review\</c> (MDV_DATA_DIR overrides it, like recent.txt). Never leaves the machine (docs/PRIVACY.md).
/// Size-capped: files over <see cref="MaxFileBytes"/> aren't kept; beyond <see cref="MaxFiles"/> files or
/// <see cref="MaxTotalBytes"/> the least recently read go first. Pure System.IO (test-linked).
/// </summary>
public sealed class ReviewStore(string dir)
{
	public const int MaxFiles = 200;
	public const long MaxFileBytes = 8 * 1024 * 1024, MaxTotalBytes = 64 * 1024 * 1024;

	public static string DefaultDir() => Path.Combine(Path.GetDirectoryName(RecentFiles.DefaultFile())!, "review");

	/// <summary>One file per document, named by a hash of its full path (case-insensitive): no paths on disk.</summary>
	string FileFor(string path) =>
		Path.Combine(dir, Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(Path.GetFullPath(path).ToLowerInvariant())))[..32] + ".md");

	/// <summary>Task 67: is there a baseline for <paramref name="path"/> (cheap: no read, no exception)?</summary>
	public bool Has(string path) => File.Exists(FileFor(path));

	public string? Load(string path)
	{
		try { return File.ReadAllText(FileFor(path)); }
		catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
	}

	/// <summary>Remember <paramref name="markdown"/> as read for <paramref name="path"/>; then keep the store within its caps.</summary>
	public void Save(string path, string markdown)
	{
		if (Encoding.UTF8.GetByteCount(markdown) > MaxFileBytes) return;
		try
		{
			Directory.CreateDirectory(dir);
			var file = FileFor(path);
			if (Load(path) != markdown) File.Delete(Path.ChangeExtension(file, ".seen.json")); // Task 66: seen marks belong to a baseline
			var tmp = file + ".tmp";
			File.WriteAllText(tmp, markdown, new UTF8Encoding(false));
			File.Move(tmp, file, overwrite: true);
			Prune();
		}
		catch (Exception e) when (e is IOException or UnauthorizedAccessException) { /* a review baseline is a convenience */ }
	}

	void Prune()
	{
		var files = new DirectoryInfo(dir).GetFiles("*.md").OrderByDescending(f => f.LastWriteTimeUtc).ToList();
		long total = 0;
		for (var i = 0; i < files.Count; i++)
		{
			total += files[i].Length;
			if (i >= MaxFiles || total > MaxTotalBytes) files[i].Delete();
		}
	}

	/// <summary>Task 44: a file's comments (JSON from the page — the engine validates it on load), beside its baseline.</summary>
	public string? LoadNotes(string path)
	{
		try { return File.ReadAllText(Path.ChangeExtension(FileFor(path), ".notes.json")); }
		catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
	}

	public const int MaxNotesBytes = 512 * 1024;

	/// <summary>Store <paramref name="json"/> if it is a JSON array within the cap; an empty array removes the file.</summary>
	public bool SaveNotes(string path, string json)
	{
		if (json.Length > MaxNotesBytes) return false;
		try
		{
			using var d = System.Text.Json.JsonDocument.Parse(json);
			if (d.RootElement.ValueKind != System.Text.Json.JsonValueKind.Array) return false;
			var file = Path.ChangeExtension(FileFor(path), ".notes.json");
			if (d.RootElement.GetArrayLength() == 0) { File.Delete(file); return true; }
			Directory.CreateDirectory(dir);
			File.WriteAllText(file, json, new UTF8Encoding(false));
			return true;
		}
		catch (Exception e) when (e is System.Text.Json.JsonException or IOException or UnauthorizedAccessException) { return false; }
	}

	/// <summary>Task 66: which changes the reader ticked off (block keys, JSON from the page), beside the baseline.</summary>
	public string? LoadSeen(string path)
	{
		try { return File.ReadAllText(Path.ChangeExtension(FileFor(path), ".seen.json")); }
		catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
	}

	public const int MaxSeenBytes = 64 * 1024;

	/// <summary>Store <paramref name="json"/> if it is a JSON array of strings within the cap; an empty array removes the file.</summary>
	public bool SaveSeen(string path, string json)
	{
		if (json.Length > MaxSeenBytes) return false;
		try
		{
			using var d = System.Text.Json.JsonDocument.Parse(json);
			if (d.RootElement.ValueKind != System.Text.Json.JsonValueKind.Array
				|| d.RootElement.EnumerateArray().Any(e => e.ValueKind != System.Text.Json.JsonValueKind.String)) return false;
			var file = Path.ChangeExtension(FileFor(path), ".seen.json");
			if (d.RootElement.GetArrayLength() == 0) { File.Delete(file); return true; }
			Directory.CreateDirectory(dir);
			File.WriteAllText(file, json, new UTF8Encoding(false));
			return true;
		}
		catch (Exception e) when (e is System.Text.Json.JsonException or IOException or UnauthorizedAccessException) { return false; }
	}

	/// <summary>⋯ > Clear review history.</summary>
	public void Clear()
	{
		try { if (Directory.Exists(dir)) foreach (var f in Directory.GetFiles(dir)) File.Delete(f); }
		catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
	}
}
