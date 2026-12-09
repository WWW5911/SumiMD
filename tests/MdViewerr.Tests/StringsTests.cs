using System.Globalization;
using System.Text.RegularExpressions;
using MdViewerr.Services;

namespace MdViewerr.Tests;

/// <summary>Task 77: the host's languages.</summary>
[Collection("language")] // StringsTests switches the static language; never alongside a test that reads it
public class StringsTests
{
	[Theory]
	[InlineData("zh-TW", "zh-TW")]
	[InlineData("zh-HK", "zh-TW")]
	[InlineData("zh-Hant-TW", "zh-TW")]
	[InlineData("zh-CN", "zh-CN")]
	[InlineData("zh-Hans", "zh-CN")]
	[InlineData("zh-SG", "zh-CN")]
	[InlineData("en-US", "en")]
	[InlineData("ja-JP", "ja")]
	[InlineData("ja", "ja")]
	[InlineData("ko-KR", "en")]
	[InlineData("", "en")]
	public void Windows_display_language_maps_to_ours(string culture, string expected) =>
		Assert.Equal(expected, L.FromCulture(new CultureInfo(culture)));

	[Fact]
	public void Translates_with_placeholders_and_falls_back_to_English()
	{
		try
		{
			L.Set("zh-TW");
			Assert.Equal("zh-TW", L.Lang);
			Assert.NotEqual("Open Recent", L.T("Open Recent"));
			Assert.Equal("No such key {x}", L.T("No such key {x}")); // a missing key is the English text
			Assert.Contains("a.md", L.T("Couldn't write {path}.", ("path", "a.md")));
			L.Set("xx");
			Assert.Equal("en", L.Lang);
			Assert.Equal("Couldn't write a.md.", L.T("Couldn't write {path}.", ("path", "a.md")));
		}
		finally { L.Set("en"); }
	}

	[Fact]
	public void Saved_choice_wins_over_Windows_and_survives_a_restart()
	{
		var dir = Path.Combine(Path.GetTempPath(), "mdv-lang-" + Guid.NewGuid().ToString("N")[..8]);
		var forced = Environment.GetEnvironmentVariable("MDV_LANG");
		Environment.SetEnvironmentVariable("MDV_LANG", null);
		try
		{
			Assert.Equal("zh-CN", L.Initial(dir, new CultureInfo("zh-CN")));
			L.Save(dir, "zh-TW");
			Assert.Equal("zh-TW", L.Initial(dir, new CultureInfo("en-US")));
			File.WriteAllText(Path.Combine(dir, "language.txt"), "klingon");
			Assert.Equal("en", L.Initial(dir, new CultureInfo("en-US"))); // an unknown saved value is ignored
		}
		finally { Environment.SetEnvironmentVariable("MDV_LANG", forced); Directory.Delete(dir, true); }
	}

	/// <summary>Every key the host uses — L.T("…") and the ⋯ menu's Command("…") — is in both Chinese dictionaries.</summary>
	[Fact]
	public void Every_host_key_is_translated()
	{
		var src = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "..", "src", "MdViewerr"));
		var keys = Directory.EnumerateFiles(src, "*.cs", SearchOption.AllDirectories)
			.Where(f => !f.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}") && !f.Contains($"{Path.DirectorySeparatorChar}bin{Path.DirectorySeparatorChar}"))
			.SelectMany(f => Regex.Matches(File.ReadAllText(f), @"(?:\bL\.T|\bCommand)\(\s*""((?:[^""\\]|\\.)*)""").Select(m => Regex.Unescape(m.Groups[1].Value)))
			.ToHashSet();
		Assert.True(keys.Count > 40, $"only {keys.Count} keys found — is the source path right? {src}");
		foreach (var lang in new[] { "zh-TW", "zh-CN" })
		{
			var dict = L.Load(lang, typeof(L).Assembly);
			var missing = keys.Where(k => !dict.ContainsKey(k)).ToList();
			Assert.True(missing.Count == 0, $"{lang} lacks: {string.Join(" | ", missing)}");
		}
	}
}
