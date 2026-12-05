using System.Collections.Concurrent;
using System.Text.RegularExpressions;

namespace MdViewerr.Services;

/// <summary>
/// Obsidian-style wikilinks (Task 51): <c>[[name]]</c>, <c>[[name#heading|alias]]</c>, <c>![[name]]</c>. A name resolves
/// like Obsidian: relative to the note, then from the root, then any file of that name under the root (shortest path
/// first). Only ever inside the root (the same trust boundary as relative links). Pure System.IO (test-linked).
/// </summary>
public static partial class WikiLinks
{
	public const int MaxIndexFiles = 50_000;
	static readonly TimeSpan IndexAge = TimeSpan.FromSeconds(10);

	[GeneratedRegex(@"!?\[\[([^\[\]|#^\n]+)")] private static partial Regex Target();

	/// <summary>The names in a Markdown text (the caller strips code first): "note", "sub/note", "pic.png".</summary>
	public static IEnumerable<string> NamesIn(string text) =>
		Target().Matches(text).Select(m => m.Groups[1].Value.Trim()).Where(n => n.Length > 0);

	/// <summary>The file a name means: ".md" is implied unless it names a Markdown file or an image.</summary>
	public static string FileName(string name)
	{
		var ext = Path.GetExtension(name);
		return DocumentLoader.Extensions.Contains(ext, StringComparer.OrdinalIgnoreCase) || LinkPolicy.ImageTypes.ContainsKey(ext) ? name : name + ".md";
	}

	/// <summary><paramref name="name"/> as written in <paramref name="current"/> → the existing file under the root, or null.</summary>
	public static string? Resolve(string root, string current, string name)
	{
		var file = FileName(name.Trim());
		if (file.Contains('\0') || file.Contains(':')) return null; // no drive letters, streams or schemes
		foreach (var dir in new[] { Path.GetDirectoryName(Path.GetFullPath(current)) ?? root, root })
			if (LinkPolicy.ResolveInside(root, dir, file) is { } p && File.Exists(p)) return p;
		return Find(root, file);
	}

	/// <summary>Any file of that name under the root; with a folder ("sub/note.md"), the path must end with it.</summary>
	static string? Find(string root, string file)
	{
		var key = file.Replace('\\', '/').TrimStart('/');
		if (!Index(root).TryGetValue(Path.GetFileName(key), out var paths)) return null;
		var hit = paths
			.Where(p => !key.Contains('/') || ("/" + Path.GetRelativePath(root, p).Replace('\\', '/')).EndsWith("/" + key, StringComparison.OrdinalIgnoreCase))
			.OrderBy(p => p.Length).ThenBy(p => p, StringComparer.OrdinalIgnoreCase)
			.FirstOrDefault();
		return hit is not null && PathGuard.Canonical(hit) is { } canon && PathGuard.Inside(PathGuard.Canonical(root) ?? root, canon) ? canon : null;
	}

	// ponytail: a whole-root listing cached for 10 s per root (clicks, embeds, images and the backlink scan share it);
	// a file watcher would keep it exact, add one if 10 s of staleness shows up.
	static readonly ConcurrentDictionary<string, (DateTime At, Dictionary<string, List<string>> Files)> Cache = new(StringComparer.OrdinalIgnoreCase);

	static Dictionary<string, List<string>> Index(string root)
	{
		if (Cache.TryGetValue(root, out var c) && DateTime.UtcNow - c.At < IndexAge) return c.Files;
		var files = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
		var options = new EnumerationOptions { RecurseSubdirectories = true, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.Hidden | FileAttributes.System | FileAttributes.ReparsePoint };
		var sep = Path.DirectorySeparatorChar;
		try
		{
			foreach (var f in Directory.EnumerateFiles(root, "*", options)
				.Where(f => (sep + Path.GetRelativePath(root, f)) is var rel && !rel.Contains($"{sep}.") && !rel.Contains($"{sep}node_modules{sep}")) // .obsidian, .git, .trash
				.Take(MaxIndexFiles))
			{
				var name = Path.GetFileName(f);
				if (!files.TryGetValue(name, out var list)) files[name] = list = [];
				list.Add(f);
			}
		}
		catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
		Cache[root] = (DateTime.UtcNow, files);
		return files;
	}
}
