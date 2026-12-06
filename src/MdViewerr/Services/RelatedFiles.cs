using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace MdViewerr.Services;

/// <summary>One entry of the related-files panel. Label = path relative to the root.</summary>
public sealed record RelatedEntry(string Path, string Label, string Kind)
{
	[JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] public bool Missing { get; init; }
	/// <summary>Already listed higher up (a cycle or a second link): not expanded again.</summary>
	[JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] public bool Seen { get; init; }
	[JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public List<RelatedEntry>? Children { get; init; }
	/// <summary>Task 67: for a changed file, "+3 −1" or "new to you".</summary>
	[JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? Detail { get; init; }
}

/// <summary>
/// The related-files panel (Task 18c, decided by the user): top — what this document links to (relative
/// Markdown + images), expanded through linked Markdown, plus backlinks (files under the root that link
/// here); bottom — every Markdown file in the document's folder. Everything stays inside the root
/// (LinkPolicy) and every walk is bounded. Pure System.IO so the test project can link it.
/// </summary>
public static partial class RelatedFiles
{
	public const int MaxDepth = 6, MaxNodes = 400, MaxScanFiles = 3000;
	public const long MaxScanBytes = 2 * 1024 * 1024;

	// Inline links/images "](dest" and reference definitions "[x]: dest". Code is stripped first.
	[GeneratedRegex(@"\]\(\s*<?([^)\s>]+)")] private static partial Regex Inline();
	[GeneratedRegex(@"^ {0,3}\[[^\]]+\]:\s*<?(\S+?)>?(?:\s|$)", RegexOptions.Multiline)] private static partial Regex RefDef();
	[GeneratedRegex(@"^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[^\n]*$|`[^`\n]+`", RegexOptions.Multiline)] private static partial Regex Code();

	/// <summary>Every link destination in a Markdown text, in order (fenced and inline code ignored).</summary>
	public static IEnumerable<string> LinksIn(string markdown) => HrefsIn(Code().Replace(markdown, ""));

	static IEnumerable<string> HrefsIn(string text) =>
		Inline().Matches(text).Concat(RefDef().Matches(text)).OrderBy(m => m.Index).Select(m => m.Groups[1].Value);

	/// <summary>
	/// What a text links to, resolved: relative links and images (LinkPolicy), then wikilinks and embeds (Task 51).
	/// <paramref name="only"/>: a backlink scan skips wikilinks whose file name can't be that file (no lookup).
	/// </summary>
	static IEnumerable<(string Path, bool Md)> TargetsIn(string root, string from, string text, string? only = null)
	{
		var stripped = Code().Replace(text, ""); // once: on a 5 MB file it's the scan's main cost (bigfile-20)
		foreach (var href in HrefsIn(stripped))
		{
			if (LinkPolicy.DocumentLink(root, from, href) is { } md) yield return (md, true);
			else if (LinkPolicy.DocumentImage(root, from, href) is { } img) yield return (img, false);
		}
		if (!stripped.Contains("[[", StringComparison.Ordinal)) yield break;
		foreach (var name in WikiLinks.NamesIn(stripped))
		{
			if (only is not null && !System.IO.Path.GetFileName(WikiLinks.FileName(name)).Equals(only, StringComparison.OrdinalIgnoreCase)) continue;
			if (WikiLinks.Resolve(root, from, name) is { } p)
				yield return (p, DocumentLoader.Extensions.Contains(System.IO.Path.GetExtension(p), StringComparer.OrdinalIgnoreCase));
		}
	}

	static string Label(string root, string path) => System.IO.Path.GetRelativePath(root, path).Replace('\\', '/');

	/// <summary>What <paramref name="doc"/> links to, expanded through linked Markdown (cycle-safe, bounded).</summary>
	public static List<RelatedEntry> Links(string root, string doc, string markdown, Func<string, string?> read)
	{
		var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { System.IO.Path.GetFullPath(doc) };
		var count = 0;
		List<RelatedEntry> Walk(string from, string text, int depth)
		{
			var list = new List<RelatedEntry>();
			foreach (var (target, isMd) in TargetsIn(root, from, text))
			{
				if (count >= MaxNodes) break;
				if (list.Any(e => e.Path.Equals(target, StringComparison.OrdinalIgnoreCase))) continue;
				count++;
				var kind = isMd ? "md" : "image";
				var exists = File.Exists(target);
				var first = kind == "md" && exists && seen.Add(target);
				if (first && depth < MaxDepth)
				{
					var children = read(target) is { } body ? Walk(target, body, depth + 1) : [];
					list.Add(new RelatedEntry(target, Label(root, target), kind) { Children = children.Count > 0 ? children : null });
				}
				else
				{
					list.Add(new RelatedEntry(target, Label(root, target), kind) { Missing = !exists, Seen = kind == "md" && exists && !first });
				}
			}
			return list;
		}
		return Walk(doc, markdown, 0);
	}

	/// <summary>Markdown files under the root that link to <paramref name="doc"/> (bounded scan).</summary>
	public static List<RelatedEntry> Backlinks(string root, string doc, Func<string, string?> read, CancellationToken ct = default)
	{
		var target = System.IO.Path.GetFullPath(doc);
		var options = new EnumerationOptions { RecurseSubdirectories = true, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.Hidden | FileAttributes.System };
		var found = new List<RelatedEntry>();
		foreach (var file in Directory.EnumerateFiles(root, "*", options)
			.Where(f => DocumentLoader.Extensions.Contains(System.IO.Path.GetExtension(f), StringComparer.OrdinalIgnoreCase))
			.Where(f => !f.Contains($"{System.IO.Path.DirectorySeparatorChar}node_modules{System.IO.Path.DirectorySeparatorChar}"))
			.Take(MaxScanFiles))
		{
			ct.ThrowIfCancellationRequested();
			if (file.Equals(target, StringComparison.OrdinalIgnoreCase)) continue;
			try { if (new FileInfo(file).Length > MaxScanBytes) continue; } catch (IOException) { continue; }
			if (read(file) is not { } text) continue;
			if (TargetsIn(root, file, text, System.IO.Path.GetFileName(target)).Any(t => t.Md && t.Path.Equals(target, StringComparison.OrdinalIgnoreCase)))
				found.Add(new RelatedEntry(file, Label(root, file), "md"));
		}
		return [.. found.OrderBy(e => e.Label, StringComparer.OrdinalIgnoreCase)];
	}

	/// <summary>Every Markdown file in the document's own folder (not recursive), by name.</summary>
	public static List<RelatedEntry> Folder(string root, string doc)
	{
		var dir = System.IO.Path.GetDirectoryName(System.IO.Path.GetFullPath(doc))!;
		try
		{
			return [.. Directory.EnumerateFiles(dir)
				.Where(f => DocumentLoader.Extensions.Contains(System.IO.Path.GetExtension(f), StringComparer.OrdinalIgnoreCase))
				.OrderBy(f => System.IO.Path.GetFileName(f), StringComparer.OrdinalIgnoreCase)
				.Take(MaxNodes)
				.Select(f => new RelatedEntry(f, Label(root, f), "md"))];
		}
		catch (Exception e) when (e is IOException or UnauthorizedAccessException)
		{
			return [];
		}
	}

	/// <summary>Reads a file for scanning; null if it can't be read (locked, gone, denied).</summary>
	public static string? TryRead(string path)
	{
		try { return File.ReadAllText(path); }
		catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
	}
}
