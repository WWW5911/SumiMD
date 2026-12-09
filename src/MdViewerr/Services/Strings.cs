using System.Globalization;
using System.Reflection;
using System.Text.Json;

namespace MdViewerr.Services;

/// <summary>
/// Task 77: the host's words in English, 繁體中文, 简体中文 or 日本語 — the ⋯ menu, title bar, dialogs and messages it makes.
/// The same dictionaries as the page (engine/src/i18n/*.json, embedded), keyed by the English text; a missing key falls
/// back to it. The language: MDV_LANG (tests) › ⋯ > Language (saved) › Windows' display language › English.
/// </summary>
public static class L
{
	public static readonly string[] Languages = ["en", "zh-TW", "zh-CN", "ja"];
	/// <summary>Each language named in itself, for ⋯ > Language.</summary>
	public static readonly IReadOnlyDictionary<string, string> Names = new Dictionary<string, string>
	{
		["en"] = "English", ["zh-TW"] = "繁體中文", ["zh-CN"] = "简体中文", ["ja"] = "日本語",
	};

	static Dictionary<string, string> _dict = [];
	public static string Lang { get; private set; } = "en";

	public static string T(string en) => _dict.TryGetValue(en, out var s) ? s : en;

	/// <summary>With {name} placeholders: T("{n} files", ("n", 3)).</summary>
	public static string T(string en, params (string Name, object? Value)[] vars)
	{
		var s = T(en);
		foreach (var (name, value) in vars) s = s.Replace("{" + name + "}", Convert.ToString(value, CultureInfo.InvariantCulture));
		return s;
	}

	/// <summary>Windows' display language → ours: Traditional (zh-Hant, TW, HK, MO), Simplified (other zh), Japanese, else English.</summary>
	public static string FromCulture(CultureInfo c)
	{
		for (var x = c; !string.IsNullOrEmpty(x.Name); x = x.Parent)
		{
			if (x.Name is "zh-Hant" or "zh-TW" or "zh-HK" or "zh-MO" or "zh-CHT") return "zh-TW";
			if (x.Name is "zh-Hans" or "zh-CN" or "zh-SG" or "zh-CHS" or "zh") return "zh-CN";
			if (x.Name is "ja") return "ja";
		}
		return "en";
	}

	public static void Set(string lang)
	{
		Lang = Array.IndexOf(Languages, lang) >= 0 ? lang : "en";
		_dict = Lang == "en" ? [] : Load(Lang);
	}

	/// <summary>The dictionary embedded as MdViewerr.i18n.&lt;lang&gt;.json (empty if missing or unreadable).</summary>
	public static Dictionary<string, string> Load(string lang, Assembly? from = null)
	{
		try
		{
			using var s = (from ?? typeof(L).Assembly).GetManifestResourceStream($"MdViewerr.i18n.{lang}.json");
			return s is null ? [] : JsonSerializer.Deserialize<Dictionary<string, string>>(s) ?? [];
		}
		catch (JsonException) { return []; }
	}

	static string SettingFile(string dataDir) => Path.Combine(dataDir, "language.txt");

	/// <summary>The language to start in. <paramref name="dataDir"/>: where ⋯ > Language saved its choice.</summary>
	public static string Initial(string dataDir, CultureInfo ui)
	{
		if (Environment.GetEnvironmentVariable("MDV_LANG") is { Length: > 0 } forced) return forced;
		try { if (File.ReadAllText(SettingFile(dataDir)).Trim() is { Length: > 0 } saved && Array.IndexOf(Languages, saved) >= 0) return saved; }
		catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
		return FromCulture(ui);
	}

	/// <summary>⋯ > Language: remembered for the next start.</summary>
	public static void Save(string dataDir, string lang)
	{
		try { Directory.CreateDirectory(dataDir); File.WriteAllText(SettingFile(dataDir), lang); }
		catch (Exception e) when (e is IOException or UnauthorizedAccessException) { /* this run only */ }
	}
}
