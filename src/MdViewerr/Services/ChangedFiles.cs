namespace MdViewerr.Services;

/// <summary>
/// Task 67: the Markdown files under a document's root that an agent (or anyone) changed — those that differ from what
/// the reader last read (their review baseline), and those written while the folder has been open in MdViewerr. Same
/// bounds as the backlink scan (files, size, node_modules / hidden skipped). Newest write first. Pure System.IO.
/// </summary>
public static class ChangedFiles
{
	/// <param name="baseline">The text last read for a file, or null (never read here).</param>
	/// <param name="written">Files written this session (watched while open), with the time.</param>
	public static List<RelatedEntry> Find(string root, string current, Func<string, string?> baseline,
		IReadOnlyDictionary<string, DateTime> written, Func<string, string?> read, CancellationToken ct = default)
	{
		var options = new EnumerationOptions { RecurseSubdirectories = true, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.Hidden | FileAttributes.System };
		var found = new List<(RelatedEntry Entry, DateTime At)>();
		IEnumerable<string> files;
		try
		{
			files = Directory.EnumerateFiles(root, "*", options)
				.Where(f => DocumentLoader.Extensions.Contains(Path.GetExtension(f), StringComparer.OrdinalIgnoreCase))
				.Where(f => !f.Contains($"{Path.DirectorySeparatorChar}node_modules{Path.DirectorySeparatorChar}"))
				.Take(RelatedFiles.MaxScanFiles).ToList();
		}
		catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return []; }
		foreach (var file in files)
		{
			ct.ThrowIfCancellationRequested();
			if (file.Equals(Path.GetFullPath(current), StringComparison.OrdinalIgnoreCase)) continue;
			FileInfo info;
			try { info = new FileInfo(file); if (info.Length > RelatedFiles.MaxScanBytes) continue; }
			catch (IOException) { continue; }
			var old = baseline(file);
			string? detail = null;
			if (old is not null)
			{
				if (read(file) is not { } now || now == old) continue;
				detail = Counts(old, now);
			}
			else if (written.ContainsKey(file)) detail = L.T("new to you");
			else continue;
			var label = Path.GetRelativePath(root, file).Replace('\\', '/');
			found.Add((new RelatedEntry(file, label, "changed") { Detail = detail }, written.TryGetValue(file, out var at) ? at : info.LastWriteTimeUtc));
		}
		return [.. found.OrderByDescending(f => f.At).Select(f => f.Entry)];
	}

	/// <summary>"+3 −1": lines added / removed (by count of each distinct line: cheap, order-blind, fine for a summary).</summary>
	public static string Counts(string old, string now)
	{
		var bag = new Dictionary<string, int>(StringComparer.Ordinal);
		foreach (var l in Lines(old)) bag[l] = bag.GetValueOrDefault(l) + 1;
		int added = 0;
		foreach (var l in Lines(now))
		{
			if (bag.GetValueOrDefault(l) > 0) bag[l]--;
			else added++;
		}
		var removed = bag.Values.Sum();
		return added + removed == 0 ? L.T("changed") : string.Join(" ", new[] { added > 0 ? $"+{added}" : null, removed > 0 ? $"−{removed}" : null }.Where(s => s is not null));
	}

	static IEnumerable<string> Lines(string s) => s.Replace("\r\n", "\n").Split('\n').Where(l => l.Trim().Length > 0);
}
