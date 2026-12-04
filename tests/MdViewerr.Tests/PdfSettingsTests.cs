using MdViewerr.Services;

namespace MdViewerr.Tests;

// Task 30a: the export dialog's settings come from the web view — validated, remembered, turned into Chromium templates.
public class PdfSettingsTests
{
	[Fact]
	public void Defaults_A4_15mm_footer_with_page_numbers_light()
	{
		var s = new PdfSettings();
		Assert.Equal((210, 297), PdfSettings.Papers[s.Paper]);
		Assert.Equal(15, s.MarginMm);
		Assert.True(s.Footer);
		Assert.Equal("light", s.Theme);
	}

	[Theory]
	[InlineData("narrow", 0, 8)]
	[InlineData("none", 0, 0)]
	[InlineData("custom", 22.5, 22.5)]
	[InlineData("custom", 900, 50)]   // clamped
	[InlineData("custom", -3, 0)]
	[InlineData("bogus", 7, 15)]      // unknown preset → default
	public void Margins(string preset, double custom, double expected) =>
		Assert.Equal(expected, new PdfSettings(Margins: preset, CustomMm: custom).Validated().MarginMm);

	[Fact]
	public void A_header_or_footer_gets_room_at_its_edge()
	{
		var (top, bottom, side) = new PdfSettings(Margins: "none", Header: true, Footer: false).MarginsMm;
		Assert.Equal((12, 0, 0), (top, bottom, side));
	}

	[Fact]
	public void Untrusted_json_is_validated()
	{
		var s = PdfSettings.Parse("""{"paper":"A0","margins":"x","customMm":"NaN","theme":"<script>","headerText":"%s"}""");
		Assert.Equal(new PdfSettings(HeaderText: "%s"), s with { CustomMm = 15 });
		Assert.Equal(new PdfSettings(), PdfSettings.Parse("not json"));
		Assert.Equal(200, PdfSettings.Parse($$"""{"footerText":"{{new string('x', 5000)}}"}""").FooterText.Length);
	}

	[Fact]
	public void Template_escapes_the_text_and_maps_the_placeholders()
	{
		var html = new PdfSettings().Template("<b>{title}</b> — {page}/{total} · {date}");
		Assert.Contains("&lt;b&gt;<span class=\"title\"></span>&lt;/b&gt;", html);
		Assert.Contains("<span class=\"pageNumber\"></span>/<span class=\"totalPages\"></span>", html);
		Assert.Contains("<span class=\"date\"></span>", html);
		Assert.DoesNotContain("<b>", html);
	}

	[Fact]
	public void Round_trips_through_its_file()
	{
		var file = Path.Combine(Path.GetTempPath(), $"mdv-export-{Guid.NewGuid():N}", "export.json");
		var s = new PdfSettings(Paper: "Legal", Margins: "custom", CustomMm: 20, Toc: true, Theme: "follow");
		s.Save(file);
		Assert.Equal(s, PdfSettings.Load(file));
		Directory.Delete(Path.GetDirectoryName(file)!, true);
	}
}
