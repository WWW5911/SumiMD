using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Xml.Linq;

namespace MdViewerr.Services;

/// <summary>The engine's block model (engine/src/docx.ts) as it arrives over the bridge.</summary>
public sealed record DocxRect(double X, double Y, double W, double H);
public sealed record DocxMath(string Mathml, string Tex, int? Display, DocxRect Rect);
public sealed record DocxImg(string Src, string Alt, DocxRect Rect);
public sealed record DocxRun(string? T = null, int? B = null, int? I = null, int? S = null, int? Code = null, int? Mark = null,
	int? Sup = null, int? Sub = null, int? Br = null, string? Href = null, string? Color = null, DocxMath? Math = null, DocxImg? Img = null);
public sealed record DocxList(int Num, int Level);
public sealed record DocxBlock(string K, string? Style = null, List<DocxRun>? Runs = null, int? Quote = null, DocxList? List = null,
	string? Alert = null, string? Bookmark = null, string? Align = null, List<string>? Cols = null, List<List<List<DocxRun>>>? Rows = null, int? Header = null);
public sealed record DocxListKind(bool Ordered);
/// <summary>Task 86: the style template's fonts (first family of each; empty = none).</summary>
public sealed record DocxTemplateFonts(string? Body = null, string? Heading = null, string? Code = null);

public sealed record DocxDoc(string Title, List<DocxListKind> Lists, List<DocxBlock> Blocks, DocxTemplateFonts? Fonts = null)
{
	static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

	/// <summary>From the page (untrusted): malformed → null.</summary>
	public static DocxDoc? Parse(string json)
	{
		try { return JsonSerializer.Deserialize<DocxDoc>(json, Json) is { Blocks: not null, Lists: not null } d ? d with { Title = d.Title ?? "" } : null; }
		catch (JsonException) { return null; }
	}
}

/// <summary>A picture for the document: bytes (PNG / JPEG / GIF), its extension, its size on the page in CSS px.</summary>
public sealed record DocxPicture(byte[] Bytes, string Ext, double W, double H);

/// <summary>
/// Word (.docx) written by hand (Task 30d): System.IO.Compression + XML, no library. Heading 1–6 styles (Word's
/// navigation pane), numbering for lists (a fresh count per ordered list), hyperlinks and in-document links to
/// heading bookmarks, code with its token colours, tables with header row and column alignment, images, and math as
/// Office Math (Omml) — or, where that can't be done, the picture the host captured. Pure .NET (tested).
/// </summary>
/// <summary>Task 88: the Word file's fonts and body size, from Settings (Word's own defaults when none were chosen:
/// Georgia, Microsoft JhengHei, Consolas, Segoe UI headings; 11 pt for the screen's 18 px).</summary>
public sealed record DocxFonts(string Body = "Georgia", string EastAsia = "Microsoft JhengHei", string Code = "Consolas", string Heading = "Segoe UI", int HalfPt = 22)
{
	/// <summary>Settings' own fonts win; then the style template's (Task 86); then Word's defaults.</summary>
	public static DocxFonts From(ReadingSettings r, DocxTemplateFonts? t = null) => new(
		Pick(r.Body, t?.Body, "Georgia"), Pick(r.Cjk, null, "Microsoft JhengHei"),
		Pick(r.Code, t?.Code, "Consolas"), Pick(r.Heading, t?.Heading, "Segoe UI"),
		(int)Math.Round(22 * r.Size / 18));

	static string Pick(string? setting, string? template, string fallback)
	{
		// The template's name comes from the page: as Settings' fonts, no quotes, backslashes or control characters.
		var t = new string((template ?? "").Where(c => c is not ('"' or '\\') && !char.IsControl(c)).ToArray()).Trim();
		return setting is { Length: > 0 } ? setting : t.Length is > 0 and <= 100 ? t : fallback;
	}
}

public static class DocxWriter
{
	static readonly XNamespace W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
	static readonly XNamespace R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
	static readonly XNamespace WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
	static readonly XNamespace A = "http://schemas.openxmlformats.org/drawingml/2006/main";
	static readonly XNamespace PIC = "http://schemas.openxmlformats.org/drawingml/2006/picture";
	const string Rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
	const long EmuPerPx = 9525;           // 96 dpi
	const long MaxWidthEmu = 5_940_000;   // A4 text width (6.5 in less a little)

	/// <param name="pictures">By run: images, and math that has no Office Math form (keyed by the run object).</param>
	public static byte[] Write(DocxDoc doc, IReadOnlyDictionary<DocxRun, DocxPicture> pictures, DocxFonts? fonts = null)
	{
		var f = fonts ?? new DocxFonts();
		var rels = new List<(string Id, string Type, string Target, bool External)>
		{
			("rIdStyles", Rel + "/styles", "styles.xml", false),
			("rIdNumbering", Rel + "/numbering", "numbering.xml", false),
		};
		var media = new List<(string Name, byte[] Bytes)>();
		var bookmarks = doc.Blocks.Where(b => b.Bookmark is { Length: > 0 }).Select((b, i) => (b.Bookmark!, $"h{i + 1}"))
			.GroupBy(p => p.Item1).ToDictionary(g => g.Key, g => g.First().Item2);
		var drawingId = 0;
		var emitted = new HashSet<string>();

		XElement RunProps(DocxRun r, bool inLink) => new(W + "rPr",
			inLink ? new XElement(W + "rStyle", new XAttribute(W + "val", "Hyperlink")) : null,
			r.Code == 1 ? new XElement(W + "rFonts", new XAttribute(W + "ascii", f.Code), new XAttribute(W + "hAnsi", f.Code), new XAttribute(W + "cs", f.Code)) : null,
			r.B == 1 ? new XElement(W + "b") : null,
			r.I == 1 ? new XElement(W + "i") : null,
			r.S == 1 ? new XElement(W + "strike") : null,
			Hex(r.Color) is { } c ? new XElement(W + "color", new XAttribute(W + "val", c)) : null,
			r.Code == 1 ? new XElement(W + "sz", new XAttribute(W + "val", "19")) : null,
			r.Mark == 1 ? new XElement(W + "highlight", new XAttribute(W + "val", "yellow")) : null,
			r.Code == 1 ? new XElement(W + "shd", new XAttribute(W + "val", "clear"), new XAttribute(W + "color", "auto"), new XAttribute(W + "fill", "F1EDE5")) : null,
			r.Sup == 1 ? new XElement(W + "vertAlign", new XAttribute(W + "val", "superscript")) : r.Sub == 1 ? new XElement(W + "vertAlign", new XAttribute(W + "val", "subscript")) : null);

		IEnumerable<XElement> Picture(DocxPicture p, string alt)
		{
			var name = $"image{media.Count + 1}.{p.Ext}";
			media.Add((name, p.Bytes));
			var id = $"rIdImg{media.Count}";
			rels.Add((id, Rel + "/image", "media/" + name, false));
			long cx = Math.Max(1, (long)(p.W * EmuPerPx)), cy = Math.Max(1, (long)(p.H * EmuPerPx));
			if (cx > MaxWidthEmu) { cy = cy * MaxWidthEmu / cx; cx = MaxWidthEmu; }
			var n = ++drawingId;
			yield return new XElement(W + "r", new XElement(W + "drawing",
				new XElement(WP + "inline", new XAttribute("distT", 0), new XAttribute("distB", 0), new XAttribute("distL", 0), new XAttribute("distR", 0),
					new XElement(WP + "extent", new XAttribute("cx", cx), new XAttribute("cy", cy)),
					new XElement(WP + "docPr", new XAttribute("id", n), new XAttribute("name", $"Picture {n}"), new XAttribute("descr", alt)),
					new XElement(A + "graphic", new XElement(A + "graphicData", new XAttribute("uri", PIC.NamespaceName),
						new XElement(PIC + "pic",
							new XElement(PIC + "nvPicPr", new XElement(PIC + "cNvPr", new XAttribute("id", n), new XAttribute("name", name)), new XElement(PIC + "cNvPicPr")),
							new XElement(PIC + "blipFill", new XElement(A + "blip", new XAttribute(R + "embed", id)), new XElement(A + "stretch", new XElement(A + "fillRect"))),
							new XElement(PIC + "spPr",
								new XElement(A + "xfrm", new XElement(A + "off", new XAttribute("x", 0), new XAttribute("y", 0)), new XElement(A + "ext", new XAttribute("cx", cx), new XAttribute("cy", cy))),
								new XElement(A + "prstGeom", new XAttribute("prst", "rect"), new XElement(A + "avLst")))))))));
		}

		IEnumerable<XElement> Runs(IEnumerable<DocxRun> runs)
		{
			foreach (var group in Group(runs))
			{
				var href = group[0].Href;
				var content = group.SelectMany(r => One(r, href is not null)).ToList();
				if (href is null) { foreach (var c in content) yield return c; continue; }
				if (href.StartsWith('#'))
				{
					if (bookmarks.TryGetValue(href[1..], out var bm)) yield return new XElement(W + "hyperlink", new XAttribute(W + "anchor", bm), content);
					else foreach (var c in content) yield return c;
					continue;
				}
				var id = $"rIdLink{rels.Count + 1}";
				rels.Add((id, Rel + "/hyperlink", href, true));
				yield return new XElement(W + "hyperlink", new XAttribute(R + "id", id), content);
			}
		}

		IEnumerable<XElement> One(DocxRun r, bool inLink)
		{
			if (r.Br == 1) return [new XElement(W + "r", new XElement(W + "br"))];
			if (r.Math is { } m)
			{
				if (!pictures.ContainsKey(r) && Omml.Convert(m.Mathml, m.Display == 1) is { } omml) return [omml];
				return pictures.TryGetValue(r, out var mp) ? Picture(mp, m.Tex) : [Plain(m.Tex, new DocxRun(Code: 1))];
			}
			if (r.Img is { } img)
				return pictures.TryGetValue(r, out var ip) ? Picture(ip, img.Alt) : (img.Alt.Length > 0 ? [Plain($"[{img.Alt}]", r)] : []);
			return [new XElement(W + "r", RunProps(r, inLink), new XElement(W + "t", new XAttribute(XNamespace.Xml + "space", "preserve"), r.T ?? ""))];
		}

		XElement Plain(string text, DocxRun fmt) => new(W + "r", RunProps(fmt, false), new XElement(W + "t", new XAttribute(XNamespace.Xml + "space", "preserve"), text));

		XElement Para(DocxBlock b)
		{
			var quote = b.Quote ?? 0;
			var alert = Hex(b.Alert);
			var pPr = new XElement(W + "pPr",
				new XElement(W + "pStyle", new XAttribute(W + "val", b.Style ?? "Normal")),
				b.List is { } l ? new XElement(W + "numPr", new XElement(W + "ilvl", new XAttribute(W + "val", Math.Clamp(l.Level, 0, 8))), new XElement(W + "numId", new XAttribute(W + "val", l.Num + 1))) : null,
				alert is not null || quote > 0
					? new XElement(W + "pBdr", new XElement(W + "left", new XAttribute(W + "val", "single"), new XAttribute(W + "sz", alert is null ? 12 : 18), new XAttribute(W + "space", 8), new XAttribute(W + "color", alert ?? "BFB9AE")))
					: null,
				alert is not null ? new XElement(W + "shd", new XAttribute(W + "val", "clear"), new XAttribute(W + "color", "auto"), new XAttribute(W + "fill", Tint(alert))) : null,
				quote > 0 || alert is not null ? new XElement(W + "ind", new XAttribute(W + "left", 240 + 360 * Math.Max(0, quote - (alert is null ? 1 : 0)))) : null,
				b.Align == "center" ? new XElement(W + "jc", new XAttribute(W + "val", "center")) : null);
			var p = new XElement(W + "p", pPr);
			if (b.Bookmark is { } id && bookmarks.TryGetValue(id, out var bm) && emitted.Add(bm))
			{
				var n = int.Parse(bm[1..]);
				p.Add(new XElement(W + "bookmarkStart", new XAttribute(W + "id", n), new XAttribute(W + "name", bm)));
				p.Add(Runs(b.Runs ?? []));
				p.Add(new XElement(W + "bookmarkEnd", new XAttribute(W + "id", n)));
			}
			else p.Add(Runs(b.Runs ?? []));
			return p;
		}

		XElement Table(DocxBlock b)
		{
			var rows = b.Rows ?? [];
			var cols = Math.Max(1, rows.Count == 0 ? 1 : rows.Max(r => r.Count));
			var colW = 9000 / cols;
			XElement Border(string side, int sz) => new(W + side, new XAttribute(W + "val", "single"), new XAttribute(W + "sz", sz), new XAttribute(W + "space", 0), new XAttribute(W + "color", "BFB9AE"));
			return new XElement(W + "tbl",
				new XElement(W + "tblPr",
					new XElement(W + "tblW", new XAttribute(W + "w", 0), new XAttribute(W + "type", "auto")),
					(b.Quote ?? 0) > 0 ? new XElement(W + "tblInd", new XAttribute(W + "w", 360 * b.Quote!.Value), new XAttribute(W + "type", "dxa")) : null,
					new XElement(W + "tblBorders", Border("top", 8), Border("bottom", 8), Border("insideH", 4)),
					new XElement(W + "tblCellMar", new XElement(W + "left", new XAttribute(W + "w", 100), new XAttribute(W + "type", "dxa")), new XElement(W + "right", new XAttribute(W + "w", 100), new XAttribute(W + "type", "dxa")))),
				new XElement(W + "tblGrid", Enumerable.Range(0, cols).Select(_ => new XElement(W + "gridCol", new XAttribute(W + "w", colW)))),
				rows.Select((row, ri) => new XElement(W + "tr",
					ri < (b.Header ?? 0) ? new XElement(W + "trPr", new XElement(W + "tblHeader")) : null,
					Enumerable.Range(0, cols).Select(ci => new XElement(W + "tc",
						new XElement(W + "tcPr", new XElement(W + "tcW", new XAttribute(W + "w", colW), new XAttribute(W + "type", "dxa"))),
						new XElement(W + "p",
							new XElement(W + "pPr", new XElement(W + "spacing", new XAttribute(W + "before", 40), new XAttribute(W + "after", 40)),
								(b.Cols?.ElementAtOrDefault(ci)) is "right" or "center" ? new XElement(W + "jc", new XAttribute(W + "val", b.Cols![ci])) : null),
							Runs(ci < row.Count ? row[ci] : [])))))));
		}

		var body = new XElement(W + "body",
			doc.Blocks.Select(b => b.K == "table" ? Table(b) : Para(b)),
			new XElement(W + "sectPr",
				new XElement(W + "pgSz", new XAttribute(W + "w", 11906), new XAttribute(W + "h", 16838)),
				new XElement(W + "pgMar", new XAttribute(W + "top", 1134), new XAttribute(W + "right", 1134), new XAttribute(W + "bottom", 1134), new XAttribute(W + "left", 1134),
					new XAttribute(W + "header", 567), new XAttribute(W + "footer", 567), new XAttribute(W + "gutter", 0))));
		var document = new XElement(W + "document",
			new XAttribute(XNamespace.Xmlns + "w", W), new XAttribute(XNamespace.Xmlns + "r", R), new XAttribute(XNamespace.Xmlns + "m", Omml.M),
			new XAttribute(XNamespace.Xmlns + "wp", WP), new XAttribute(XNamespace.Xmlns + "a", A), new XAttribute(XNamespace.Xmlns + "pic", PIC),
			body);

		using var ms = new MemoryStream();
		using (var zip = new ZipArchive(ms, ZipArchiveMode.Create, leaveOpen: true))
		{
			void Put(string name, string text)
			{
				using var w = new StreamWriter(zip.CreateEntry(name, CompressionLevel.Optimal).Open(), new UTF8Encoding(false));
				w.Write(text);
			}
			string Xml(XElement e) => "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\r\n" + e.ToString(SaveOptions.DisableFormatting);
			var exts = media.Select(m => Path.GetExtension(m.Name)[1..]).Distinct().ToList();
			XNamespace CT = "http://schemas.openxmlformats.org/package/2006/content-types";
			Put("[Content_Types].xml", Xml(new XElement(CT + "Types",
				new XElement(CT + "Default", new XAttribute("Extension", "rels"), new XAttribute("ContentType", "application/vnd.openxmlformats-package.relationships+xml")),
				new XElement(CT + "Default", new XAttribute("Extension", "xml"), new XAttribute("ContentType", "application/xml")),
				exts.Select(x => new XElement(CT + "Default", new XAttribute("Extension", x), new XAttribute("ContentType", x == "jpg" ? "image/jpeg" : "image/" + x))),
				new XElement(CT + "Override", new XAttribute("PartName", "/word/document.xml"), new XAttribute("ContentType", "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml")),
				new XElement(CT + "Override", new XAttribute("PartName", "/word/styles.xml"), new XAttribute("ContentType", "application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml")),
				new XElement(CT + "Override", new XAttribute("PartName", "/word/numbering.xml"), new XAttribute("ContentType", "application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml")),
				new XElement(CT + "Override", new XAttribute("PartName", "/docProps/core.xml"), new XAttribute("ContentType", "application/vnd.openxmlformats-package.core-properties+xml")))));
			XNamespace PR = "http://schemas.openxmlformats.org/package/2006/relationships";
			Put("_rels/.rels", Xml(new XElement(PR + "Relationships",
				new XElement(PR + "Relationship", new XAttribute("Id", "rId1"), new XAttribute("Type", Rel + "/officeDocument"), new XAttribute("Target", "word/document.xml")),
				new XElement(PR + "Relationship", new XAttribute("Id", "rId2"), new XAttribute("Type", "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties"), new XAttribute("Target", "docProps/core.xml")))));
			Put("word/document.xml", Xml(document)); // rels are complete only once the body is built
			Put("word/_rels/document.xml.rels", Xml(new XElement(PR + "Relationships", rels.Select(r => new XElement(PR + "Relationship",
				new XAttribute("Id", r.Id), new XAttribute("Type", r.Type), new XAttribute("Target", r.Target), r.External ? new XAttribute("TargetMode", "External") : null)))));
			Put("word/styles.xml", Styles(f));
			Put("word/numbering.xml", Numbering(doc.Lists));
			Put("docProps/core.xml", "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\r\n<cp:coreProperties xmlns:cp=\"http://schemas.openxmlformats.org/package/2006/metadata/core-properties\" xmlns:dc=\"http://purl.org/dc/elements/1.1/\"><dc:title>"
				+ System.Security.SecurityElement.Escape(doc.Title) + "</dc:title><dc:creator>SuzuriMD</dc:creator></cp:coreProperties>");
			foreach (var (name, bytes) in media)
			{
				using var s = zip.CreateEntry("word/media/" + name, CompressionLevel.NoCompression).Open();
				s.Write(bytes);
			}
		}
		return ms.ToArray();
	}

	/// <summary>Consecutive runs with the same link become one hyperlink.</summary>
	static List<List<DocxRun>> Group(IEnumerable<DocxRun> runs)
	{
		var groups = new List<List<DocxRun>>();
		foreach (var r in runs)
		{
			if (groups.Count > 0 && groups[^1][0].Href == r.Href) groups[^1].Add(r);
			else groups.Add([r]);
		}
		return groups;
	}

	static string? Hex(string? c) => c is { Length: 7 } && c[0] == '#' && c[1..].All(Uri.IsHexDigit) ? c[1..].ToUpperInvariant() : null;

	/// <summary>An alert's tint: its colour at ~10 % on white.</summary>
	static string Tint(string hex)
	{
		int Mix(int i) => 255 - (255 - System.Convert.ToInt32(hex.Substring(i, 2), 16)) / 10;
		return $"{Mix(0):X2}{Mix(2):X2}{Mix(4):X2}";
	}

	static string Styles(DocxFonts f)
	{
		static string X(string s) => System.Security.SecurityElement.Escape(s);
		string body = X(f.Body), east = X(f.EastAsia), code = X(f.Code), head = X(f.Heading);
		string Heading(int n, int halfPt) =>
			$"<w:style w:type=\"paragraph\" w:styleId=\"Heading{n}\"><w:name w:val=\"heading {n}\"/><w:basedOn w:val=\"Normal\"/><w:next w:val=\"Normal\"/><w:uiPriority w:val=\"9\"/><w:qFormat/>"
			+ $"<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before=\"{(n <= 2 ? 360 : 240)}\" w:after=\"120\"/><w:outlineLvl w:val=\"{n - 1}\"/></w:pPr>"
			+ $"<w:rPr><w:rFonts w:ascii=\"{head}\" w:hAnsi=\"{head}\" w:eastAsia=\"{east}\"/><w:b/><w:color w:val=\"1F1D1A\"/><w:sz w:val=\"{halfPt}\"/></w:rPr></w:style>";
		return "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\r\n<w:styles xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\">"
			+ $"<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii=\"{body}\" w:hAnsi=\"{body}\" w:eastAsia=\"{east}\" w:cs=\"{body}\"/><w:sz w:val=\"{f.HalfPt}\"/><w:lang w:val=\"en-US\" w:eastAsia=\"zh-TW\"/></w:rPr></w:rPrDefault>"
			+ "<w:pPrDefault><w:pPr><w:spacing w:after=\"160\" w:line=\"300\" w:lineRule=\"auto\"/></w:pPr></w:pPrDefault></w:docDefaults>"
			+ "<w:style w:type=\"paragraph\" w:default=\"1\" w:styleId=\"Normal\"><w:name w:val=\"Normal\"/><w:qFormat/></w:style>"
			+ Heading(1, 40) + Heading(2, 32) + Heading(3, 28) + Heading(4, 24) + Heading(5, 22) + Heading(6, 20)
			+ "<w:style w:type=\"paragraph\" w:styleId=\"Code\"><w:name w:val=\"Code\"/><w:basedOn w:val=\"Normal\"/><w:pPr><w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"F4F1EA\"/><w:spacing w:after=\"0\" w:line=\"240\" w:lineRule=\"auto\"/><w:ind w:left=\"120\" w:right=\"120\"/></w:pPr>"
			+ $"<w:rPr><w:rFonts w:ascii=\"{code}\" w:hAnsi=\"{code}\" w:cs=\"{code}\"/><w:noProof/><w:sz w:val=\"19\"/></w:rPr></w:style>"
			+ "<w:style w:type=\"paragraph\" w:styleId=\"Meta\"><w:name w:val=\"Meta\"/><w:basedOn w:val=\"Normal\"/><w:rPr><w:rFonts w:ascii=\"Segoe UI\" w:hAnsi=\"Segoe UI\"/><w:color w:val=\"6B665D\"/><w:sz w:val=\"18\"/></w:rPr></w:style>"
			+ "<w:style w:type=\"paragraph\" w:styleId=\"Term\"><w:name w:val=\"Term\"/><w:basedOn w:val=\"Normal\"/><w:next w:val=\"Definition\"/><w:pPr><w:keepNext/><w:spacing w:after=\"0\"/></w:pPr><w:rPr><w:b/></w:rPr></w:style>"
			+ "<w:style w:type=\"paragraph\" w:styleId=\"Definition\"><w:name w:val=\"Definition\"/><w:basedOn w:val=\"Normal\"/><w:pPr><w:ind w:left=\"480\"/></w:pPr></w:style>"
			+ "<w:style w:type=\"paragraph\" w:styleId=\"Rule\"><w:name w:val=\"Rule\"/><w:basedOn w:val=\"Normal\"/><w:pPr><w:pBdr><w:bottom w:val=\"single\" w:sz=\"6\" w:space=\"1\" w:color=\"BFB9AE\"/></w:pBdr></w:pPr></w:style>"
			+ "<w:style w:type=\"character\" w:styleId=\"Hyperlink\"><w:name w:val=\"Hyperlink\"/><w:rPr><w:color w:val=\"0B6B61\"/><w:u w:val=\"single\"/></w:rPr></w:style>"
			+ "</w:styles>";
	}

	static string Numbering(List<DocxListKind> lists)
	{
		static string Levels(bool ordered) => string.Concat(Enumerable.Range(0, 9).Select(l =>
			$"<w:lvl w:ilvl=\"{l}\"><w:start w:val=\"1\"/><w:numFmt w:val=\"{(ordered ? (l % 3 == 1 ? "lowerLetter" : l % 3 == 2 ? "lowerRoman" : "decimal") : "bullet")}\"/>"
			+ $"<w:lvlText w:val=\"{(ordered ? $"%{l + 1}." : (l % 3 == 0 ? "•" : l % 3 == 1 ? "◦" : "▪"))}\"/><w:lvlJc w:val=\"left\"/>"
			+ $"<w:pPr><w:ind w:left=\"{360 * (l + 1) + 120}\" w:hanging=\"360\"/></w:pPr></w:lvl>"));
		var sb = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\r\n<w:numbering xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\">");
		sb.Append("<w:abstractNum w:abstractNumId=\"0\"><w:multiLevelType w:val=\"hybridMultilevel\"/>").Append(Levels(false)).Append("</w:abstractNum>");
		sb.Append("<w:abstractNum w:abstractNumId=\"1\"><w:multiLevelType w:val=\"hybridMultilevel\"/>").Append(Levels(true)).Append("</w:abstractNum>");
		for (var i = 0; i < lists.Count; i++) // one instance per list: each ordered list counts from 1
			sb.Append($"<w:num w:numId=\"{i + 1}\"><w:abstractNumId w:val=\"{(lists[i].Ordered ? 1 : 0)}\"/>")
				.Append(lists[i].Ordered ? string.Concat(Enumerable.Range(0, 9).Select(l => $"<w:lvlOverride w:ilvl=\"{l}\"><w:startOverride w:val=\"1\"/></w:lvlOverride>")) : "")
				.Append("</w:num>");
		return sb.Append("</w:numbering>").ToString();
	}
}
