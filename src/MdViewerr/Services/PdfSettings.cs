using System.Net;
using System.Text.Json;

namespace MdViewerr.Services;

/// <summary>
/// Export ▸ PDF settings (Task 30a), remembered in <c>export.json</c> beside recent.txt. The engine's dialog sends them
/// back; <see cref="Validated"/> is the trust boundary (unknown values fall back, numbers are clamped, texts capped).
/// Pure .NET (test-linked).
/// </summary>
public sealed record PdfSettings(
	string Paper = "A4",
	string Margins = "default",
	double CustomMm = 15,
	bool Header = false,
	string HeaderText = "{title}",
	bool Footer = true,
	string FooterText = "{page} / {total}",
	bool Toc = false,
	string Theme = "light")
{
	/// <summary>Paper sizes in mm (B5 = ISO 176 × 250).</summary>
	public static readonly IReadOnlyDictionary<string, (double W, double H)> Papers = new Dictionary<string, (double, double)>
	{
		["A4"] = (210, 297), ["Letter"] = (215.9, 279.4), ["Legal"] = (215.9, 355.6), ["B5"] = (176, 250),
	};

	public static readonly IReadOnlyDictionary<string, double> MarginPresets = new Dictionary<string, double>
	{
		["default"] = 15, ["narrow"] = 8, ["none"] = 0,
	};

	public double MarginMm => Margins == "custom" ? CustomMm : MarginPresets.GetValueOrDefault(Margins, 15);

	/// <summary>A header / footer needs room: at least 12 mm at that edge while it's on (Chromium draws it in the margin).</summary>
	public (double Top, double Bottom, double Side) MarginsMm =>
		(Header ? Math.Max(MarginMm, 12) : MarginMm, Footer ? Math.Max(MarginMm, 12) : MarginMm, MarginMm);

	public PdfSettings Validated() => this with
	{
		Paper = Papers.ContainsKey(Paper ?? "") ? Paper! : "A4",
		Margins = Margins is "custom" || MarginPresets.ContainsKey(Margins ?? "") ? Margins! : "default",
		CustomMm = double.IsFinite(CustomMm) ? Math.Clamp(Math.Round(CustomMm, 1), 0, 50) : 15,
		HeaderText = Cap(HeaderText),
		FooterText = Cap(FooterText),
		Theme = Theme is "follow" ? "follow" : "light",
	};

	static string Cap(string? s) => (s ?? "").Length > 200 ? s![..200] : s ?? "";

	/// <summary>
	/// A header / footer line → Chromium's template HTML: the user's text escaped, then {title} {page} {total} {date}
	/// become the spans Chromium fills in. Small, muted, inside the side margins.
	/// </summary>
	public string Template(string text, bool dark = false) =>
		$"<div style=\"width:100%;margin:0 {MarginsMm.Side.ToString(System.Globalization.CultureInfo.InvariantCulture)}mm;font:8px 'Segoe UI',sans-serif;color:{(dark ? "#a8a49c" : "#6b6b6b")};text-align:center\">" +
		WebUtility.HtmlEncode(text)
			.Replace("{title}", "<span class=\"title\"></span>")
			.Replace("{page}", "<span class=\"pageNumber\"></span>")
			.Replace("{total}", "<span class=\"totalPages\"></span>")
			.Replace("{date}", "<span class=\"date\"></span>") +
		"</div>";

	static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

	public static string DefaultFile() => Path.Combine(Path.GetDirectoryName(RecentFiles.DefaultFile())!, "export.json");

	public static PdfSettings Parse(string? json)
	{
		try { return (JsonSerializer.Deserialize<PdfSettings>(json ?? "", Json) ?? new()).Validated(); }
		catch (JsonException) { return new(); }
	}

	public string ToJson() => JsonSerializer.Serialize(this, Json);

	public static PdfSettings Load(string file)
	{
		try { return Parse(File.ReadAllText(file)); }
		catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return new(); }
	}

	public void Save(string file)
	{
		Directory.CreateDirectory(Path.GetDirectoryName(file)!);
		File.WriteAllText(file, ToJson());
	}
}
