using System.Xml.Linq;

namespace MdViewerr.Services;

/// <summary>
/// MathML (KaTeX's, Presentation MathML) → Office Math (OMML) for Word export (Task 30d), so formulas stay editable
/// equations. Covers the common constructs: identifiers / numbers / operators / text, rows, fractions (and binomials),
/// sub / superscripts, roots, large operators with limits, accents and over / under scripts, matrices, fences,
/// boxed. Anything else → null, and the exporter uses a picture of the rendered formula instead. Pure .NET (tested).
/// </summary>
public static class Omml
{
	public static readonly XNamespace M = "http://schemas.openxmlformats.org/officeDocument/2006/math";

	sealed class Unsupported(string what) : Exception(what);

	/// <summary>The &lt;m:oMath&gt; for <paramref name="mathml"/> (wrapped in &lt;m:oMathPara&gt; when <paramref name="display"/>), or null.</summary>
	public static XElement? Convert(string mathml, bool display)
	{
		if (string.IsNullOrWhiteSpace(mathml)) return null;
		try
		{
			var root = XElement.Parse(mathml.Replace("&nbsp;", "&#160;")); // outerHTML is HTML-serialized
			var math = new XElement(M + "oMath", Children(root));
			return display ? new XElement(M + "oMathPara", math) : math;
		}
		catch (Exception e) when (e is Unsupported or System.Xml.XmlException) { return null; }
	}

	static string Name(XElement e) => e.Name.LocalName;
	static IEnumerable<XElement> Kids(XElement e) => e.Elements();

	static IEnumerable<XElement> Children(XElement e) => Kids(e).SelectMany(Node);

	/// <summary>An OMML argument (m:e / m:num / …) holding the conversion of <paramref name="e"/>.</summary>
	static XElement Arg(string name, XElement? e) => new(M + name, e is null ? [] : Node(e));

	static readonly HashSet<string> LargeOps = ["∑", "∏", "∐", "∫", "∬", "∭", "∮", "⋃", "⋂", "⨁", "⨂", "⨀", "⋁", "⋀"];

	static IEnumerable<XElement> Node(XElement e)
	{
		switch (Name(e))
		{
			case "math" or "mrow" or "mstyle" or "mpadded" or "mphantom":
				// A fenced row ( … ), [ … ], { … }, | … |: KaTeX writes the fences as mo fence="true".
				var k = Kids(e).ToList();
				if (Name(e) == "mrow" && k.Count >= 2 && IsFence(k[0]) && IsFence(k[^1]))
					return [new XElement(M + "d",
						new XElement(M + "dPr", new XElement(M + "begChr", new XAttribute(M + "val", k[0].Value)), new XElement(M + "endChr", new XAttribute(M + "val", k[^1].Value))),
						new XElement(M + "e", k.Skip(1).Take(k.Count - 2).SelectMany(Node)))];
				return k.SelectMany(Node);
			case "semantics":
				return Kids(e).Take(1).SelectMany(Node); // the presentation, not the TeX annotation
			case "annotation" or "annotation-xml" or "none" or "mprescripts":
				return [];
			case "mi" or "mn" or "mo" or "mtext" or "ms":
				return [Run(e)];
			case "mspace":
				return [Text(" ", plain: true)];
			case "mfrac":
			{
				var (num, den) = Two(e);
				var noBar = e.Attribute("linethickness")?.Value is "0" or "0px" or "0em";
				return [new XElement(M + "f",
					noBar ? new XElement(M + "fPr", new XElement(M + "type", new XAttribute(M + "val", "noBar"))) : null,
					Arg("num", num), Arg("den", den))];
			}
			case "msup":
			{
				var (b, s) = Two(e);
				if (IsLargeOp(b)) return [Nary(b, null, s)];
				return [new XElement(M + "sSup", Arg("e", b), Arg("sup", s))];
			}
			case "msub":
			{
				var (b, s) = Two(e);
				if (IsLargeOp(b)) return [Nary(b, s, null)];
				return [new XElement(M + "sSub", Arg("e", b), Arg("sub", s))];
			}
			case "msubsup":
			{
				var k3 = Three(e);
				if (IsLargeOp(k3.Base)) return [Nary(k3.Base, k3.A, k3.B)];
				return [new XElement(M + "sSubSup", Arg("e", k3.Base), Arg("sub", k3.A), Arg("sup", k3.B))];
			}
			case "munder":
			{
				var (b, u) = Two(e);
				if (IsLargeOp(b)) return [Nary(b, u, null, limits: true)];
				return [new XElement(M + "limLow", Arg("e", b), Arg("lim", u))];
			}
			case "mover":
			{
				var (b, o) = Two(e);
				if (IsLargeOp(b)) return [Nary(b, null, o, limits: true)];
				if (e.Attribute("accent")?.Value == "true" && Name(o) == "mo" && o.Value.Trim().Length == 1)
					return [new XElement(M + "acc", new XElement(M + "accPr", new XElement(M + "chr", new XAttribute(M + "val", o.Value.Trim()))), Arg("e", b))];
				return [new XElement(M + "limUpp", Arg("e", b), Arg("lim", o))];
			}
			case "munderover":
			{
				var k3 = Three(e);
				if (IsLargeOp(k3.Base)) return [Nary(k3.Base, k3.A, k3.B, limits: true)];
				return [new XElement(M + "limUpp", new XElement(M + "e", new XElement(M + "limLow", Arg("e", k3.Base), Arg("lim", k3.A))), Arg("lim", k3.B))];
			}
			case "msqrt":
				return [new XElement(M + "rad", new XElement(M + "radPr", new XElement(M + "degHide", new XAttribute(M + "val", "1"))), new XElement(M + "deg"), new XElement(M + "e", Children(e)))];
			case "mroot":
			{
				var (b, d) = Two(e);
				return [new XElement(M + "rad", Arg("deg", d), Arg("e", b))];
			}
			case "mtable":
				return [new XElement(M + "m", Kids(e).Where(r => Name(r) is "mtr" or "mlabeledtr").Select(r =>
					new XElement(M + "mr", Kids(r).Where(c => Name(c) == "mtd").Select(c => new XElement(M + "e", Children(c))))))];
			case "mfenced":
				return [new XElement(M + "d",
					new XElement(M + "dPr", new XElement(M + "begChr", new XAttribute(M + "val", e.Attribute("open")?.Value ?? "(")), new XElement(M + "endChr", new XAttribute(M + "val", e.Attribute("close")?.Value ?? ")"))),
					Kids(e).Select(c => new XElement(M + "e", Node(c))))];
			case "menclose":
				return [new XElement(M + "borderBox", new XElement(M + "e", Children(e)))];
			default:
				throw new Unsupported(Name(e));
		}
	}

	static bool IsFence(XElement e) => Name(e) == "mo" && (e.Attribute("fence")?.Value == "true" || e.Attribute("stretchy")?.Value == "true") && e.Value.Trim().Length <= 1;
	static bool IsLargeOp(XElement e) => Name(e) == "mo" && LargeOps.Contains(e.Value.Trim());

	static XElement Nary(XElement op, XElement? sub, XElement? sup, bool limits = false) =>
		new(M + "nary",
			new XElement(M + "naryPr",
				new XElement(M + "chr", new XAttribute(M + "val", op.Value.Trim())),
				new XElement(M + "limLoc", new XAttribute(M + "val", limits ? "undOvr" : "subSup")),
				sub is null ? new XElement(M + "subHide", new XAttribute(M + "val", "1")) : null,
				sup is null ? new XElement(M + "supHide", new XAttribute(M + "val", "1")) : null),
			Arg("sub", sub), Arg("sup", sup), new XElement(M + "e"));

	static (XElement, XElement) Two(XElement e)
	{
		var k = Kids(e).ToList();
		if (k.Count != 2) throw new Unsupported(Name(e));
		return (k[0], k[1]);
	}

	static (XElement Base, XElement A, XElement B) Three(XElement e)
	{
		var k = Kids(e).ToList();
		if (k.Count != 3) throw new Unsupported(Name(e));
		return (k[0], k[1], k[2]);
	}

	/// <summary>A math run. Identifiers are italic by default in OMML (single letters), like TeX; mtext and
	/// multi-letter mi (function names: sin, max) are upright.</summary>
	static XElement Run(XElement e)
	{
		var text = e.Value;
		var plain = Name(e) == "mtext" || (Name(e) == "mi" && (text.Length > 1 || e.Attribute("mathvariant")?.Value == "normal"));
		var bold = e.Attribute("mathvariant")?.Value is "bold" or "bold-italic";
		return Text(text, plain, bold);
	}

	static XElement Text(string text, bool plain = false, bool bold = false) =>
		new(M + "r",
			plain || bold ? new XElement(M + "rPr", new XElement(M + "sty", new XAttribute(M + "val", bold ? (plain ? "b" : "bi") : "p"))) : null,
			new XElement(M + "t", new XAttribute(XNamespace.Xml + "space", "preserve"), text));
}
