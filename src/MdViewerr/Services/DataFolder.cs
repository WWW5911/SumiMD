namespace MdViewerr.Services;

/// <summary>
/// Task 88 (the user, 2026-12-07: "everything in the program's folder"): where the app keeps all it remembers —
/// recent files, reading history (review\), trusted folders, encodings, language, export settings and the page's
/// WebView2 profile. Portable: <c>&lt;install folder&gt;\data</c>; where that can't be written (Program Files, a
/// read-only share) <c>%LOCALAPPDATA%\MdViewerr</c>, as before; MDV_DATA_DIR overrides both (the e2e suite).
/// Pure System.IO (the test project links it).
/// </summary>
public sealed record DataFolder(string Path, bool FellBack)
{
	static DataFolder? _current;

	/// <summary>This process's folder, decided once.</summary>
	public static DataFolder Current => _current ??= Resolve(
		Environment.GetEnvironmentVariable("MDV_DATA_DIR"), AppContext.BaseDirectory, Legacy(),
		PackageState(AppContext.BaseDirectory, Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)));

	/// <summary>Where every version up to Task 88 kept its data (and the fallback). MDV_LEGACY_DIR: tests only — the
	/// portable check migrates from a folder of its own, never the user's.</summary>
	public static string Legacy() => Environment.GetEnvironmentVariable("MDV_LEGACY_DIR") is { Length: > 0 } dir ? dir
		: System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MdViewerr");

	public static DataFolder Resolve(string? env, string installDir, string legacy, string? packageState = null)
	{
		if (!string.IsNullOrEmpty(env)) return new(env, false);
		if (packageState is not null) return new(packageState, true);
		var portable = System.IO.Path.Combine(installDir, "data");
		return Writable(portable) ? new(portable, false) : new(legacy, true);
	}

	/// <summary>
	/// Task 90: installed from the Store (MSIX) the install folder is read-only and %LOCALAPPDATA% is virtualised, so
	/// the data goes to the package's own LocalState — the real path, shown as it is. Recognised by where Windows puts
	/// packages: <c>…\WindowsApps\&lt;Name&gt;_&lt;Version&gt;_&lt;Arch&gt;_&lt;Resource&gt;_&lt;PublisherId&gt;\</c> →
	/// <c>%LOCALAPPDATA%\Packages\&lt;Name&gt;_&lt;PublisherId&gt;\LocalState</c>. Null when not packaged.
	/// </summary>
	public static string? PackageState(string installDir, string localAppData)
	{
		var dir = new DirectoryInfo(installDir.TrimEnd('\\', '/'));
		if (!string.Equals(dir.Parent?.Name, "WindowsApps", StringComparison.OrdinalIgnoreCase)) return null;
		var parts = dir.Name.Split('_');
		return parts.Length == 5 && parts[0].Length > 0 && parts[4].Length > 0
			? System.IO.Path.Combine(localAppData, "Packages", $"{parts[0]}_{parts[4]}", "LocalState") : null;
	}

	static bool Writable(string dir)
	{
		try
		{
			Directory.CreateDirectory(dir);
			var probe = System.IO.Path.Combine(dir, $".probe-{Environment.ProcessId}");
			File.WriteAllText(probe, "");
			File.Delete(probe);
			return true;
		}
		catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }
	}

	/// <summary>
	/// First start of a portable copy: when <paramref name="to"/> holds nothing yet and <paramref name="from"/> has
	/// data, copy it over — copy, never move (the old folder stays until the user deletes it). Browser caches are
	/// skipped (rebuilt on their own). True when something was copied.
	/// </summary>
	public static bool Migrate(string from, string to)
	{
		if (string.Equals(System.IO.Path.GetFullPath(from).TrimEnd('\\'), System.IO.Path.GetFullPath(to).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase)) return false;
		if (!Directory.Exists(from) || !Directory.EnumerateFileSystemEntries(from).Any()) return false;
		if (Directory.Exists(to) && Directory.EnumerateFileSystemEntries(to).Any()) return false;
		var copied = false;
		foreach (var file in Directory.EnumerateFiles(from, "*", SearchOption.AllDirectories))
		{
			var rel = System.IO.Path.GetRelativePath(from, file);
			if (rel.Split('\\').Any(p => p.EndsWith("Cache", StringComparison.OrdinalIgnoreCase))) continue; // Cache, Code Cache, GPUCache…
			var dest = System.IO.Path.Combine(to, rel);
			try
			{
				Directory.CreateDirectory(System.IO.Path.GetDirectoryName(dest)!);
				File.Copy(file, dest, overwrite: false);
				copied = true;
			}
			catch (Exception e) when (e is IOException or UnauthorizedAccessException) { } // a locked file: the rest still comes
		}
		return copied;
	}
}
