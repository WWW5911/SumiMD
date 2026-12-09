using MdViewerr.Bridge;
using MdViewerr.Services;

namespace MdViewerr.Tests;

/// <summary>Task 88: reading settings kept in settings.json; the installed font families for the dialog.</summary>
public sealed class ReadingSettingsTests
{
	[Fact]
	public void ParseCleansAndFallsBack()
	{
		var r = ReadingSettings.Parse("""{"body":"Evil\", x","size":99,"leading":1.5,"para":-3,"appearance":"neon"}""");
		Assert.Equal(new ReadingSettings(Body: "Evil, x", Size: 28, Leading: 1.5, Para: 0.3), r);
		Assert.Equal(new ReadingSettings(), ReadingSettings.Parse("not json"));
		Assert.Equal(new ReadingSettings(), ReadingSettings.Parse(null));
	}

	[Fact]
	public void DetailedSettingsKeepTheirDefaultsWhenMissingAndAreCleaned()
	{
		var r = ReadingSettings.Parse("""{"size":20}""");
		Assert.True(r.Autospace && r.Motion && !r.Indent && r.Tab == 8 && r.CodeSize == 0.84 && r.Underline == "always");
		var d = ReadingSettings.Parse("""{"tab":3,"tracking":1,"underline":"hover","motion":false,"imgMax":10}""");
		Assert.Equal((8, 0.15, "hover", false, 30.0), (d.Tab, d.Tracking, d.Underline, d.Motion, d.ImgMax));
		Assert.Equal(("full", "column", "full"), (r.Width, ReadingSettings.Parse("""{"width":"column"}""").Width, ReadingSettings.Parse("""{"width":"wide"}""").Width)); // Task 87
	}

	[Fact]
	public void EditingIsOffUnlessTurnedOn() // Task 91 / 92
	{
		Assert.False(new ReadingSettings().Editing);
		Assert.False(ReadingSettings.Parse("""{"size":20}""").Editing);
		Assert.True(ReadingSettings.Parse("""{"editing":true}""").Editing);
	}

	[Fact]
	public void SavesAndLoads()
	{
		var file = Path.Combine(Path.GetTempPath(), "mdv-settings-" + Guid.NewGuid().ToString("N"), "settings.json");
		try
		{
			Assert.Equal(new ReadingSettings(), ReadingSettings.Load(file)); // none yet
			var r = new ReadingSettings(Body: "Georgia", Size: 20, Appearance: "dark");
			r.Save(file);
			Assert.Equal(r, ReadingSettings.Load(file));
		}
		finally { Directory.Delete(Path.GetDirectoryName(file)!, true); }
	}

	[Fact]
	public void TheBridgeMessage()
	{
		var json = BridgeJson.Serialize(new SettingsMessage(new ReadingSettings(Size: 20)));
		Assert.Contains("\"type\":\"settings\"", json);
		Assert.Contains("\"size\":20", json);
		Assert.DoesNotContain("fonts", json);
		Assert.DoesNotContain("open", json);
		Assert.Contains("\"open\":true", BridgeJson.Serialize(new SettingsMessage(new(), ["Georgia"], true)));
	}

	[Fact]
	public void StyleTemplatesAreReadAsTextForThePage() // Task 86
	{
		var dir = Path.Combine(Path.GetTempPath(), "mdv-styles-" + Guid.NewGuid().ToString("N"));
		try
		{
			Assert.Empty(ReadingSettings.ReadStyles(dir)); // no folder yet
			Directory.CreateDirectory(dir);
			File.WriteAllText(Path.Combine(dir, "b.json"), "{}");
			File.WriteAllText(Path.Combine(dir, "a.json"), "{\"name\":\"A\"}");
			File.WriteAllText(Path.Combine(dir, "big.json"), new string(' ', 70_000)); // over 64 KB: skipped
			File.WriteAllText(Path.Combine(dir, "README.txt"), "not a template");
			Assert.Equal(["a.json", "b.json"], ReadingSettings.ReadStyles(dir).Select(f => f.File));
			Assert.Equal("{\"name\":\"A\"}", ReadingSettings.ReadStyles(dir)[0].Text);
			var json = BridgeJson.Serialize(new SettingsMessage(new ReadingSettings(Style: "a.json"), Styles: ReadingSettings.ReadStyles(dir)));
			Assert.Contains("\"style\":\"a.json\"", json);
			Assert.Contains("\"styles\":[{\"file\":\"a.json\"", json);
			Assert.Equal("x", ReadingSettings.Parse("""{"style":"x\""}""").Style); // cleaned like a font name
		}
		finally { if (Directory.Exists(dir)) Directory.Delete(dir, true); }
	}

	[Fact]
	public void FamiliesFromRegistryNames()
	{
		Assert.Equal(["Arial", "Arial Narrow", "Microsoft JhengHei", "Microsoft JhengHei UI", "Segoe UI Variable"], InstalledFonts.Families([
			"Arial (TrueType)", "Arial Bold Italic (TrueType)", "Arial Narrow Bold (TrueType)",
			"Microsoft JhengHei & Microsoft JhengHei UI (TrueType)", "Microsoft JhengHei Bold & Microsoft JhengHei UI Bold (TrueType)",
			"Segoe UI Variable (TrueType)", "@MingLiU (TrueType)", "Bad\"Name (TrueType)",
		]));
	}
}
