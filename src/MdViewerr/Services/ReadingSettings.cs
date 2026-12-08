using System.Text.Json;

namespace MdViewerr.Services;

/// <summary>
/// Task 88: reading settings (⋯ > Settings…), kept in <c>settings.json</c> in the data folder. The page applies them
/// (engine/src/reading.ts parses them the same way); Appearance the host applies (WebView2's colour scheme and the
/// app's theme). Anything out of range, or a file that won't parse, falls back to the defaults.
/// Pure System.* (the test project links it).
/// </summary>
public sealed record ReadingSettings(
	string Body = "", string Cjk = "", string Code = "",
	double Size = 18, double Leading = 1.72, double Para = 0.9, double Measure = 40,
	string Appearance = "follow",
	// Detailed settings
	double Tracking = 0, bool Indent = false, bool Justify = false, string Heading = "", double CodeSize = 0.84, int Tab = 8,
	bool Ligatures = false, double ImgMax = 100, string Underline = "always", bool Autospace = true, bool Motion = true)
{
	static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

	public static string DefaultFile() => Path.Combine(DataFolder.Current.Path, "settings.json");

	/// <summary>Font names as CSS can quote them; numbers inside their ranges; a known appearance.</summary>
	public ReadingSettings Clean()
	{
		static string Font(string? f)
		{
			var s = new string((f ?? "").Where(c => c is not ('"' or '\\') && !char.IsControl(c)).ToArray()).Trim();
			return s.Length > 100 ? s[..100] : s;
		}
		static double In(double v, double lo, double hi, double fallback) => double.IsFinite(v) ? Math.Clamp(v, lo, hi) : fallback;
		return new(Font(Body), Font(Cjk), Font(Code),
			In(Size, 12, 28, 18), In(Leading, 1.4, 2, 1.72), In(Para, 0.3, 2, 0.9), In(Measure, 30, 60, 40),
			Appearance is "light" or "dark" ? Appearance : "follow",
			In(Tracking, -0.05, 0.15, 0), Indent, Justify, Font(Heading), In(CodeSize, 0.7, 1.1, 0.84), Tab is 2 or 4 or 8 ? Tab : 8,
			Ligatures, In(ImgMax, 30, 100, 100), Underline == "hover" ? "hover" : "always", Autospace, Motion);
	}

	public static ReadingSettings Parse(string? json)
	{
		try { return (JsonSerializer.Deserialize<ReadingSettings>(json ?? "", Json) ?? new()).Clean(); }
		catch (JsonException) { return new(); }
	}

	public static ReadingSettings Load(string file)
	{
		try { return Parse(File.ReadAllText(file)); }
		catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return new(); }
	}

	public void Save(string file)
	{
		try
		{
			Directory.CreateDirectory(Path.GetDirectoryName(file)!);
			File.WriteAllText(file, JsonSerializer.Serialize(this, Json));
		}
		catch (Exception e) when (e is IOException or UnauthorizedAccessException) { } // read-only: applied for this session only
	}
}
