namespace MdViewerr.Services;

/// <summary>
/// Folders the user explicitly trusted for images (Task 30, like VS Code's trusted folders): one canonical path per line
/// in <c>trusted.txt</c> under the app's data folder (MDV_DATA_DIR overrides it, as for recent.txt). Applies to preview
/// and export. Only an explicit user action adds one; a network folder is refused. Pure System.IO (test-linked).
/// </summary>
public sealed class TrustedFolders(string file)
{
	public static string DefaultFile() => Path.Combine(Path.GetDirectoryName(RecentFiles.DefaultFile())!, "trusted.txt");

	public List<string> Load()
	{
		try { return File.ReadAllLines(file).Where(l => l.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).ToList(); }
		catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return []; }
	}

	/// <summary>Adds the canonical form of <paramref name="folder"/>; false (nothing stored) for a network / device path.</summary>
	public bool Add(string folder)
	{
		if (PathGuard.Canonical(folder) is not { } canon) return false;
		Save([.. Load().Where(f => !f.Equals(canon, StringComparison.OrdinalIgnoreCase)), canon]);
		return true;
	}

	public void Remove(string folder) =>
		Save(Load().Where(f => !f.Equals(folder, StringComparison.OrdinalIgnoreCase)).ToList());

	/// <summary>True if the canonical <paramref name="path"/> is inside a trusted folder.</summary>
	public bool Covers(string path) => Load().Any(f => PathGuard.Inside(f, path));

	void Save(List<string> list)
	{
		Directory.CreateDirectory(Path.GetDirectoryName(file)!);
		File.WriteAllLines(file, list);
	}
}
