using System.IO.Compression;
using System.Xml.Linq;
using MdViewerr.Services;

namespace MdViewerr.Tests;

// Task 30d: MathML → Office Math, and the .docx package itself (written by hand, so validated here).
public class OmmlTests
{
	static XElement? C(string mathml, bool display = false) => Omml.Convert(mathml, display);
	static string Names(XElement e) => string.Join(" ", e.DescendantsAndSelf().Where(x => x.Name.Namespace == Omml.M).Select(x => x.Name.LocalName).Distinct());
	const string Ns = "xmlns=\"http://www.w3.org/1998/Math/MathML\"";

	[Fact]
	public void Fraction_sup_sub_root()
	{
		var e = C($"<math {Ns}><semantics><mrow><mfrac><mn>1</mn><mi>x</mi></mfrac><msup><mi>e</mi><mn>2</mn></msup><msub><mi>a</mi><mi>i</mi></msub><msqrt><mi>y</mi></msqrt><mroot><mi>z</mi><mn>3</mn></mroot></mrow><annotation encoding=\"application/x-tex\">\\frac1x</annotation></semantics></math>")!;
		Assert.Equal("oMath f num r t den sSup e sup sSub sub rad radPr degHide deg", Names(e));
		Assert.DoesNotContain("frac1x", e.ToString()); // the TeX annotation isn't content
	}

	[Fact]
	public void Large_operators_with_limits_become_nary()
	{
		var e = C($"<math {Ns}><mrow><munderover><mo>∑</mo><mrow><mi>i</mi><mo>=</mo><mn>1</mn></mrow><mi>n</mi></munderover><msubsup><mo>∫</mo><mn>0</mn><mn>1</mn></msubsup></mrow></math>")!;
		var nary = e.Descendants(Omml.M + "nary").ToList();
		Assert.Equal(2, nary.Count);
		Assert.Equal("∑", nary[0].Descendants(Omml.M + "chr").First().Attribute(Omml.M + "val")!.Value);
		Assert.Equal("undOvr", nary[0].Descendants(Omml.M + "limLoc").First().Attribute(Omml.M + "val")!.Value);
		Assert.Equal("subSup", nary[1].Descendants(Omml.M + "limLoc").First().Attribute(Omml.M + "val")!.Value);
	}

	[Fact]
	public void Matrix_fences_accent_binomial_display()
	{
		var e = C($"<math {Ns} display=\"block\"><mrow><mo fence=\"true\">(</mo><mtable><mtr><mtd><mn>1</mn></mtd><mtd><mn>0</mn></mtd></mtr><mtr><mtd><mn>0</mn></mtd><mtd><mn>1</mn></mtd></mtr></mtable><mo fence=\"true\">)</mo></mrow><mover accent=\"true\"><mi>x</mi><mo>^</mo></mover><mfrac linethickness=\"0px\"><mi>n</mi><mi>k</mi></mfrac></math>", display: true)!;
		Assert.Equal("oMathPara", e.Name.LocalName);
		Assert.Single(e.Descendants(Omml.M + "m"));
		Assert.Equal(2, e.Descendants(Omml.M + "mr").Count());
		Assert.Equal("(", e.Descendants(Omml.M + "begChr").Single().Attribute(Omml.M + "val")!.Value);
		Assert.Single(e.Descendants(Omml.M + "acc"));
		Assert.Equal("noBar", e.Descendants(Omml.M + "type").Single().Attribute(Omml.M + "val")!.Value);
	}

	[Fact]
	public void Function_names_and_text_are_upright()
	{
		var e = C($"<math {Ns}><mi>sin</mi><mi>x</mi><mtext>if&nbsp;so</mtext></math>")!;
		var runs = e.Descendants(Omml.M + "r").ToList();
		Assert.Equal("p", runs[0].Descendants(Omml.M + "sty").Single().Attribute(Omml.M + "val")!.Value);
		Assert.Empty(runs[1].Descendants(Omml.M + "sty")); // a single letter: italic (OMML default)
		Assert.Equal("if\u00a0so", runs[2].Value);
	}

	[Theory]
	[InlineData("<math xmlns=\"http://www.w3.org/1998/Math/MathML\"><mmultiscripts><mi>x</mi></mmultiscripts></math>")]
	[InlineData("<math xmlns=\"http://www.w3.org/1998/Math/MathML\"><mfrac><mn>1</mn></mfrac></math>")]
	[InlineData("not xml")]
	[InlineData("")]
	public void Anything_else_is_null_so_the_exporter_uses_a_picture(string mathml) => Assert.Null(C(mathml));
}

public class DocxWriterTests
{
	static readonly XNamespace W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
	static readonly XNamespace PR = "http://schemas.openxmlformats.org/package/2006/relationships";

	static DocxDoc Sample() => DocxDoc.Parse("""
	{"title":"T & <x>","lists":[{"ordered":true},{"ordered":false}],"blocks":[
	  {"k":"p","style":"Heading1","bookmark":"user-content-t","runs":[{"t":"Title"}]},
	  {"k":"p","style":"Normal","runs":[{"t":"Bold","b":1},{"t":" "},{"t":"site","href":"https://x.test/a?b=1&c=2"},{"t":" back","href":"#user-content-t"},{"t":" dead","href":"#nowhere"},{"t":"x","code":1,"color":"#8b3a6d"}]},
	  {"k":"p","style":"Normal","list":{"num":0,"level":0},"runs":[{"t":"one"}]},
	  {"k":"p","style":"Normal","list":{"num":1,"level":1},"runs":[{"t":"inner"}]},
	  {"k":"p","style":"Normal","alert":"#8a5a00","quote":0,"runs":[{"t":"WARNING","b":1}]},
	  {"k":"p","style":"Code","runs":[{"t":"const a = 1;","code":1,"color":"#8b3a6d"}]},
	  {"k":"table","cols":["","right"],"header":1,"rows":[[[{"t":"a","b":1}],[{"t":"b","b":1}]],[[{"t":"x"}],[{"t":"1"}]],[[{"t":"short row"}]]]},
	  {"k":"p","style":"Normal","align":"center","runs":[{"math":{"mathml":"<math xmlns=\"http://www.w3.org/1998/Math/MathML\"><mfrac><mn>1</mn><mn>2</mn></mfrac></math>","tex":"\\frac12","display":1,"rect":{"x":0,"y":0,"w":10,"h":10}}}]},
	  {"k":"p","style":"Normal","runs":[{"math":{"mathml":"","tex":"\\weird","rect":{"x":0,"y":0,"w":40,"h":20}}},{"img":{"src":"https://mdv-local.example/i","alt":"dot","rect":{"x":0,"y":0,"w":2000,"h":100}}}]},
	  {"k":"p","style":"Rule","runs":[]}
	]}
	""")!;

	static Dictionary<string, XDocument> Open(byte[] docx, out ZipArchive zip)
	{
		zip = new ZipArchive(new MemoryStream(docx));
		return zip.Entries.Where(e => e.Name.EndsWith(".xml") || e.Name.EndsWith(".rels"))
			.ToDictionary(e => e.FullName, e => { using var s = e.Open(); return XDocument.Load(s); }); // throws if not well-formed
	}

	static byte[] Build(out DocxDoc doc)
	{
		doc = Sample();
		var picRuns = doc.Blocks[8].Runs!;
		var png = new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A };
		return DocxWriter.Write(doc, new Dictionary<DocxRun, DocxPicture> { [picRuns[0]] = new(png, "png", 40, 20), [picRuns[1]] = new(png, "png", 2000, 100) });
	}

	[Fact]
	public void Fonts_and_size_follow_Settings()
	{
		var fonts = DocxFonts.From(new ReadingSettings(Body: "Cambria", Cjk: "SimSun", Size: 24));
		Assert.Equal(new DocxFonts("Cambria", "SimSun", "Consolas", "Segoe UI", 29), fonts);
		var doc = Sample();
		var styles = Open(DocxWriter.Write(doc, new Dictionary<DocxRun, DocxPicture>(), fonts with { Code = "A&B Mono" }), out _)["word/styles.xml"].ToString();
		Assert.Contains("w:ascii=\"Cambria\"", styles);
		Assert.Contains("w:eastAsia=\"SimSun\"", styles);
		Assert.Contains("w:ascii=\"A&amp;B Mono\"", styles); // escaped, still well-formed
		Assert.Contains("<w:sz w:val=\"29\" />", styles);
		Assert.Equal(new DocxFonts(), DocxFonts.From(new ReadingSettings())); // nothing chosen: Word's own defaults
		// Task 86: the style template's fonts come next — Settings' own still win; a name from the page is cleaned.
		Assert.Equal(new DocxFonts("Cambria", "Microsoft JhengHei", "Cascadia Mono", "Segoe UI Variable Text", 22),
			DocxFonts.From(new ReadingSettings(Body: "Cambria"), new DocxTemplateFonts("Segoe UI", "Segoe UI Variable Text", "Cascadia\" Mono")));
		Assert.Equal(new DocxFonts(), DocxFonts.From(new ReadingSettings(), new DocxTemplateFonts("", null, new string('x', 200))));
		Assert.Equal("Segoe UI", DocxDoc.Parse("""{"title":"t","lists":[],"blocks":[],"fonts":{"body":"Segoe UI"}}""")!.Fonts!.Body);
	}

	[Fact]
	public void Package_is_complete_well_formed_and_every_relationship_resolves()
	{
		var parts = Open(Build(out _), out var zip);
		foreach (var name in new[] { "[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/_rels/document.xml.rels", "word/styles.xml", "word/numbering.xml", "docProps/core.xml" })
			Assert.True(parts.ContainsKey(name), name);
		var rels = parts["word/_rels/document.xml.rels"].Root!.Elements(PR + "Relationship").ToList();
		foreach (var r in rels.Where(r => r.Attribute("TargetMode") is null))
			Assert.NotNull(zip.GetEntry("word/" + r.Attribute("Target")!.Value));
		var ids = rels.Select(r => r.Attribute("Id")!.Value).ToHashSet();
		XNamespace R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
		var used = parts["word/document.xml"].Descendants().SelectMany(e => e.Attributes()).Where(a => a.Name.Namespace == R).Select(a => a.Value);
		Assert.All(used, id => Assert.Contains(id, ids));
		// Content types: every part's extension (or override) is declared.
		var ct = parts["[Content_Types].xml"].Root!;
		var defaults = ct.Elements().Where(e => e.Name.LocalName == "Default").Select(e => e.Attribute("Extension")!.Value).ToHashSet();
		Assert.All(zip.Entries, e => Assert.Contains(Path.GetExtension(e.Name).TrimStart('.'), defaults));
		Assert.Equal("T & <x>", parts["docProps/core.xml"].Descendants().First(e => e.Name.LocalName == "title").Value);
	}

	[Fact]
	public void Content_maps_to_word_structures()
	{
		var d = Open(Build(out _), out _)["word/document.xml"];
		var body = d.Root!.Element(W + "body")!;
		Assert.Equal("Heading1", body.Elements(W + "p").First().Descendants(W + "pStyle").First().Attribute(W + "val")!.Value);
		Assert.Equal("h1", d.Descendants(W + "bookmarkStart").Single().Attribute(W + "name")!.Value);
		var links = d.Descendants(W + "hyperlink").ToList();
		Assert.Equal(2, links.Count); // external + #anchor to an existing heading; "#nowhere" stays plain text
		Assert.Equal("h1", links[1].Attribute(W + "anchor")!.Value);
		Assert.Contains(d.Descendants(W + "color"), c => c.Attribute(W + "val")!.Value == "8B3A6D");
		Assert.Equal(2, d.Descendants(W + "numId").Count());
		var tbl = d.Descendants(W + "tbl").Single();
		Assert.All(tbl.Elements(W + "tr"), tr => Assert.Equal(2, tr.Elements(W + "tc").Count())); // short row padded
		Assert.Single(tbl.Descendants(W + "tblHeader"));
		Assert.Contains(tbl.Descendants(W + "jc"), j => j.Attribute(W + "val")!.Value == "right");
		Assert.Single(d.Descendants(Omml.M + "oMathPara"));           // convertible math: an equation
		Assert.Equal(2, d.Descendants().Count(e => e.Name.LocalName == "drawing")); // the rest: pictures
		var ext = d.Descendants().Where(e => e.Name.LocalName == "extent").Select(e => long.Parse(e.Attribute("cx")!.Value)).Max();
		Assert.True(ext <= 5_940_000, $"picture wider than the page: {ext}");
	}

	[Fact]
	public void Run_and_paragraph_properties_keep_schema_order()
	{
		string[] rOrder = ["rStyle", "rFonts", "b", "i", "strike", "color", "sz", "highlight", "shd", "vertAlign"];
		string[] pOrder = ["pStyle", "numPr", "pBdr", "shd", "spacing", "ind", "jc"];
		var d = Open(Build(out _), out _)["word/document.xml"];
		void Check(IEnumerable<XElement> props, string[] order) => Assert.All(props, p =>
		{
			var idx = p.Elements().Select(e => Array.IndexOf(order, e.Name.LocalName)).ToList();
			Assert.DoesNotContain(-1, idx);
			Assert.Equal(idx.OrderBy(i => i), idx);
		});
		Check(d.Descendants(W + "rPr"), rOrder);
		Check(d.Descendants(W + "pPr"), pOrder);
	}

	[Fact]
	public void Each_ordered_list_restarts_and_numbering_ids_exist()
	{
		var parts = Open(Build(out var doc), out _);
		var nums = parts["word/numbering.xml"].Descendants(W + "num").Select(n => n.Attribute(W + "numId")!.Value).ToHashSet();
		Assert.All(parts["word/document.xml"].Descendants(W + "numId"), n => Assert.Contains(n.Attribute(W + "val")!.Value, nums));
		var first = parts["word/numbering.xml"].Descendants(W + "num").First();
		Assert.NotEmpty(first.Descendants(W + "startOverride"));
		Assert.Equal(doc.Lists.Count, nums.Count);
	}

	[Fact]
	public void Malformed_models_are_refused() => Assert.Null(DocxDoc.Parse("{\"title\":1}"));
}
