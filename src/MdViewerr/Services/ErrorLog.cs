namespace MdViewerr.Services;

/// <summary>
/// What went wrong, kept on this computer only: <c>errors.log</c> in the data folder. Unhandled host exceptions and
/// the page's uncaught errors are appended; nothing is ever sent. ⋯ > Copy diagnostic info puts its tail on the
/// clipboard for a bug report. Capped: past <see cref="Cap"/> bytes the older half is dropped.
/// Pure System.IO (the test project links it).
/// </summary>
public static class ErrorLog
{
	public const int Cap = 256 * 1024;
	static readonly object Gate = new();

	public static string DefaultFile() => Path.Combine(DataFolder.Current.Path, "errors.log");

	/// <summary>Appends one entry. Never throws: logging an error must not become the next one.</summary>
	public static void Write(string source, string text, string? file = null)
	{
		try
		{
			file ??= DefaultFile();
			lock (Gate)
			{
				Directory.CreateDirectory(Path.GetDirectoryName(file)!);
				File.AppendAllText(file, $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] {source}: {text.TrimEnd()}\n\n");
				var info = new FileInfo(file);
				if (info.Length > Cap)
				{
					var all = File.ReadAllText(file);
					var keep = all[(all.Length / 2)..];
					var cut = keep.IndexOf("\n[", StringComparison.Ordinal); // start at a whole entry
					File.WriteAllText(file, cut >= 0 ? keep[(cut + 1)..] : keep);
				}
			}
		}
		catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
	}

	/// <summary>The last <paramref name="max"/> characters, from a whole entry on; "" when there is no log.</summary>
	public static string Tail(int max = 16 * 1024, string? file = null)
	{
		try
		{
			var all = File.ReadAllText(file ?? DefaultFile());
			if (all.Length <= max) return all;
			var tail = all[^max..];
			var cut = tail.IndexOf("\n[", StringComparison.Ordinal);
			return cut >= 0 ? tail[(cut + 1)..] : tail;
		}
		catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return ""; }
	}
}
