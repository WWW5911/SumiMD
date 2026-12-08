namespace MdViewerr.Services;

/// <summary>
/// Task 88: the installed font families for ⋯ > Settings… — the page can't list them offline without a permission
/// prompt. Read from the registry's font lists (all users, then this user), where each value names a font file's
/// faces: "Microsoft JhengHei &amp; Microsoft JhengHei UI (TrueType)", "Arial Bold Italic (TrueType)".
/// ponytail: names parsed from those values (style words dropped); DirectWrite's family enumeration if a family ever
/// comes out wrong. Pure System.* apart from <see cref="Read"/> (the test project links it).
/// </summary>
public static class InstalledFonts
{
	static readonly HashSet<string> Styles = new(StringComparer.OrdinalIgnoreCase)
	{
		"Regular", "Bold", "Italic", "Oblique", "Light", "Semilight", "SemiLight", "Semibold", "SemiBold", "Demibold", "Black",
		"Thin", "ExtraLight", "UltraLight", "ExtraBold", "UltraBold", "Medium", "Heavy", "Book", "BoldItalic", "BoldOblique",
	};

	/// <summary>Families from registry value names, distinct, sorted; '@' (vertical CJK) and odd names dropped.</summary>
	public static List<string> Families(IEnumerable<string> names)
	{
		var set = new SortedSet<string>(StringComparer.OrdinalIgnoreCase);
		foreach (var raw in names)
		{
			var name = raw;
			var paren = name.LastIndexOf(" (", StringComparison.Ordinal);
			if (paren > 0) name = name[..paren]; // "(TrueType)", "(OpenType)", "(All res)"
			foreach (var part in name.Split(" & "))
			{
				var words = part.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries).ToList();
				while (words.Count > 1 && Styles.Contains(words[^1])) words.RemoveAt(words.Count - 1);
				var family = string.Join(' ', words);
				if (family.Length is > 0 and <= 100 && family[0] != '@' && !family.Any(c => c is '"' or '\\' || char.IsControl(c)))
					set.Add(family);
			}
		}
		return [.. set];
	}

	public static List<string> Read()
	{
		if (!OperatingSystem.IsWindows()) return [];
		const string key = @"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts";
		var names = new List<string>();
		foreach (var hive in new[] { Microsoft.Win32.Registry.LocalMachine, Microsoft.Win32.Registry.CurrentUser })
		{
			try { using var k = hive.OpenSubKey(key); if (k is not null) names.AddRange(k.GetValueNames()); }
			catch (Exception e) when (e is System.Security.SecurityException or UnauthorizedAccessException or IOException) { }
		}
		return Families(names);
	}
}
