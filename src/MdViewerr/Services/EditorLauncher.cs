using System.Diagnostics;

namespace MdViewerr.Services;

/// <summary>
/// "Open in VS Code" (Task 21). Starts Code.exe itself — never code.cmd, which runs through cmd.exe where a
/// crafted file name (&amp;, ^, %) could inject commands. Arguments go in ArgumentList (one each, quoted by
/// .NET), no shell. The path is the host's own record of the open file; the web view only sends a line.
/// Pure System.* so the test project can link it.
/// </summary>
public static class EditorLauncher
{
	/// <summary>VS Code's executable (user install, then machine-wide; stable, then Insiders), or null.</summary>
	public static string? FindVsCode(Func<string, bool>? exists = null)
	{
		exists ??= File.Exists;
		string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
			pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
		return new[]
		{
			Path.Combine(local, "Programs", "Microsoft VS Code", "Code.exe"),
			Path.Combine(pf, "Microsoft VS Code", "Code.exe"),
			Path.Combine(local, "Programs", "Microsoft VS Code Insiders", "Code - Insiders.exe"),
			Path.Combine(pf, "Microsoft VS Code Insiders", "Code - Insiders.exe"),
		}.FirstOrDefault(exists);
	}

	/// <summary>"code -g file:line" without a shell. Null for a line that isn't a positive number.</summary>
	public static ProcessStartInfo? StartInfo(string exe, string file, string? line)
	{
		if (!int.TryParse(line, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var n) || n < 1)
			return null;
		var info = new ProcessStartInfo(exe) { UseShellExecute = false };
		info.ArgumentList.Add("--goto");
		info.ArgumentList.Add($"{Path.GetFullPath(file)}:{n}");
		return info;
	}
}
