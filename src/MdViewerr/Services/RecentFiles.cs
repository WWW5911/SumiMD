namespace MdViewerr.Services;

/// <summary>
/// File > Open Recent: the last <see cref="Max"/> documents, most recent first, one path per line in
/// <c>recent.txt</c> under the app's data folder (MDV_DATA_DIR overrides it — the e2e suite must never
/// touch the user's list). Missing files are hidden when listed, and dropped on the next save.
/// Pure System.IO (no MAUI types) so the test project can link this file directly.
/// </summary>
public sealed class RecentFiles(string file, int max = 10)
{
	public int Max => max;

	public static string DefaultFile() => Path.Combine(
		Environment.GetEnvironmentVariable("MDV_DATA_DIR") is { Length: > 0 } dir
			? dir
			: Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MdViewerr"),
		"recent.txt");

	/// <summary>The list as saved (no existence check). A missing or unreadable file is an empty list.</summary>
	public List<string> Load()
	{
		try
		{
			return File.ReadAllLines(file).Where(l => l.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).Take(max).ToList();
		}
		catch (Exception e) when (e is IOException or UnauthorizedAccessException)
		{
			return [];
		}
	}

	/// <summary>What the menu shows: saved entries whose files still exist.</summary>
	public List<string> Existing() => Load().Where(File.Exists).ToList();

	/// <summary><paramref name="path"/> to the front (once), capped at Max; missing files dropped.</summary>
	public static List<string> Push(IEnumerable<string> list, string path, int max) =>
		[path, .. list.Where(p => !p.Equals(path, StringComparison.OrdinalIgnoreCase) && File.Exists(p)).Take(max - 1)];

	public void Add(string path) => Save(Push(Load(), Path.GetFullPath(path), max));

	public void Clear() => Save([]);

	/// <summary>Task 62: one entry off the list (the welcome screen's ×).</summary>
	public void Remove(string path) => Save(Load().Where(p => !p.Equals(path, StringComparison.OrdinalIgnoreCase)));

	void Save(IEnumerable<string> list)
	{
		try
		{
			Directory.CreateDirectory(Path.GetDirectoryName(file)!);
			var tmp = file + ".tmp";
			File.WriteAllLines(tmp, list);
			// A crash mid-write never leaves half a list. The replace is retried: a scanner or indexer
			// holding the old file for a moment made it fail now and then (e2e recent-18b, ~2 in 3).
			for (var attempt = 1; ; attempt++)
			{
				try { File.Move(tmp, file, overwrite: true); break; }
				catch (IOException) when (attempt < 10) { Thread.Sleep(30); }
				catch (UnauthorizedAccessException) when (attempt < 10) { Thread.Sleep(30); }
			}
		}
		catch (Exception e) when (e is IOException or UnauthorizedAccessException)
		{
			System.Diagnostics.Debug.WriteLine($"[recent] not saved: {e.Message}"); // a convenience, never an error
		}
	}
}
