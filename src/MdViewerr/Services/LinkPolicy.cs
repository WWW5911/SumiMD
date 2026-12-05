using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace MdViewerr.Services;

/// <summary>
/// Which links may leave the app. The web view is untrusted content, so this is a trust
/// boundary: only web and mail links are handed to the OS. Everything else is refused —
/// notably protocol handlers like search-ms:, ms-settings:, ms-msdt: or file:, which
/// Windows would happily launch from a crafted Markdown file.
/// Pure (no MAUI types) so the test project can link it.
/// </summary>
public static class LinkPolicy
{
	static readonly HashSet<string> Allowed = new(StringComparer.OrdinalIgnoreCase) { "http", "https", "mailto" };

	/// <summary>The URI to open in the OS browser / mail client, or null if the link must not leave the app.</summary>
	public static Uri? ExternalLink(string? link) =>
		Uri.TryCreate(link?.Trim(), UriKind.Absolute, out var uri) && Allowed.Contains(uri.Scheme) ? uri : null;

	static readonly Regex Scheme = new(@"^[a-zA-Z][a-zA-Z0-9+.-]*:|^[/\\]{2}");

	/// <summary>
	/// A relative link clicked in the document at <paramref name="current"/> → the Markdown file to
	/// open, or null. Only Markdown files, only inside <paramref name="root"/> (the folder of the
	/// file the user opened): a document can't make the viewer read outside it. "/x.md" means
	/// root-relative; "#fragment" and "?query" are ignored.
	/// </summary>
	public static string? DocumentLink(string root, string current, string? href) =>
		Resolve(root, Path.GetDirectoryName(current) ?? root, href) is { } full &&
		DocumentLoader.Extensions.Contains(Path.GetExtension(full), StringComparer.OrdinalIgnoreCase) ? full : null;

	/// <summary>Task 57: what a relative link in a document points at.</summary>
	public enum LinkTarget { Markdown, Missing, Other }

	/// <summary>
	/// Task 57, for the beginner's sake: a relative link under the root is a Markdown file (open it), not there (say so),
	/// or another local file / folder (offer Explorer — shown, never run). Null: outside the root, or not a local path.
	/// </summary>
	public static (LinkTarget Kind, string Path)? LocalLink(string root, string current, string? href,
		Func<string, bool>? fileExists = null, Func<string, bool>? dirExists = null)
	{
		if (Resolve(root, Path.GetDirectoryName(current) ?? root, href) is not { } full) return null;
		if ((fileExists ?? File.Exists)(full))
			return (DocumentLoader.Extensions.Contains(Path.GetExtension(full), StringComparer.OrdinalIgnoreCase) ? LinkTarget.Markdown : LinkTarget.Other, full);
		return ((dirExists ?? Directory.Exists)(full) ? LinkTarget.Other : LinkTarget.Missing, full);
	}

	/// <summary>Image types served to the web view from the document root (the allowlist doubles as Content-Type).</summary>
	public static readonly IReadOnlyDictionary<string, string> ImageTypes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
	{
		[".png"] = "image/png", [".jpg"] = "image/jpeg", [".jpeg"] = "image/jpeg", [".gif"] = "image/gif",
		[".webp"] = "image/webp", [".avif"] = "image/avif", [".bmp"] = "image/bmp", [".ico"] = "image/x-icon",
		[".svg"] = "image/svg+xml", // as <img>, SVG never runs script
	};

	/// <summary>
	/// The file behind a request for <paramref name="urlPath"/> (the path of a URL under the root's
	/// host), or null: images only, only inside <paramref name="root"/>.
	/// </summary>
	public static string? RootImage(string root, string urlPath) =>
		Resolve(root, root, "/" + urlPath.TrimStart('/')) is { } full && ImageTypes.ContainsKey(Path.GetExtension(full)) ? full : null;

	/// <summary>What the image server does with a document's image reference (Task 30).</summary>
	public enum ImageVerdict
	{
		/// <summary>Inside the root, a trusted folder, or allowed this session: serve it (after the magic-byte check).</summary>
		Serve,
		/// <summary>A local image outside the root: blocked, but the user may load it or trust its folder.</summary>
		Outside,
		/// <summary>Network / device / stream path (any spelling, or through a link): never, no override.</summary>
		Refused,
		/// <summary>Not an image type we serve.</summary>
		NotImage,
	}

	/// <summary>
	/// The image server's one decision for <paramref name="href"/> (as written in the document at <paramref name="fromDir"/>):
	/// relative ("/x" = root-relative, ".." may leave the root), absolute local (<c>C:\…</c>, <c>file:///C:/…</c>) or a
	/// network spelling. <paramref name="root"/> is canonical; <paramref name="allowed"/> = trusted folders + this
	/// session's "Load this image". Network spellings are refused before any file-system call.
	/// </summary>
	public static (ImageVerdict Verdict, string? Path) Image(string root, string fromDir, string href, Func<string, bool> allowed)
	{
		string decoded;
		try { decoded = Uri.UnescapeDataString(href.Trim().Split('#', '?')[0]); }
		catch (UriFormatException) { return (ImageVerdict.Refused, null); }
		if (decoded.Length == 0) return (ImageVerdict.NotImage, null);
		string full;
		if (PathGuard.LocalAbsolute(href) is { } abs) full = abs;
		else if (PathGuard.IsBlockedSpelling(decoded)) return (ImageVerdict.Refused, decoded); // \\host, file://host, a.png:ads…
		else
		{
			var rel = decoded.Replace('/', '\\');
			full = Path.Combine(rel.StartsWith('\\') ? root : fromDir, rel.TrimStart('\\'));
		}
		if (PathGuard.Canonical(full) is not { } canon) return (ImageVerdict.Refused, full); // e.g. a junction to a share
		if (!ImageTypes.ContainsKey(Path.GetExtension(canon))) return (ImageVerdict.NotImage, canon);
		return PathGuard.Inside(root, canon) || allowed(canon) ? (ImageVerdict.Serve, canon) : (ImageVerdict.Outside, canon);
	}

	/// <summary>A relative link in <paramref name="current"/> → the image it shows, inside the root, or null.</summary>
	public static string? DocumentImage(string root, string current, string? href) =>
		Resolve(root, Path.GetDirectoryName(current) ?? root, href) is { } full && ImageTypes.ContainsKey(Path.GetExtension(full)) ? full : null;

	/// <summary>A relative reference from <paramref name="fromDir"/> → its canonical path, only if inside the root (Task 51's wikilinks).</summary>
	public static string? ResolveInside(string root, string fromDir, string? href) => Resolve(root, fromDir, href);

	static string? Resolve(string root, string fromDir, string? href)
	{
		if (string.IsNullOrWhiteSpace(href) || Scheme.IsMatch(href.Trim())) return null;
		var rel = href.Trim().Split('#', '?')[0];
		if (rel.Length == 0) return null;
		try { rel = Uri.UnescapeDataString(rel); } catch (UriFormatException) { return null; }
		if (Scheme.IsMatch(rel) || rel.Contains('\0')) return null; // re-check after decoding (C%3A, %2F%2F, NUL)
		var from = rel.StartsWith('/') || rel.StartsWith('\\') ? root : fromDir;
		string full;
		try { full = Path.GetFullPath(Path.Combine(from, rel.TrimStart('/', '\\'))); } catch (Exception e) when (e is ArgumentException or NotSupportedException or PathTooLongException) { return null; }
		// Canonical on both sides (Task 30): a junction inside the root can't lead a link outside it, nor to a share.
		if (PathGuard.Canonical(full) is not { } canon) return null;
		return PathGuard.Inside(PathGuard.Canonical(root) ?? root, canon) ? canon : null;
	}

	/// <summary>True if <paramref name="path"/> is <paramref name="root"/> itself or below it.</summary>
	public static bool Inside(string root, string path)
	{
		var r = Path.TrimEndingDirectorySeparator(Path.GetFullPath(root)) + Path.DirectorySeparatorChar;
		return Path.GetFullPath(path).StartsWith(r, StringComparison.OrdinalIgnoreCase);
	}

	/// <summary>
	/// Virtual host the document root's images are served under (Platforms/Windows/WebViewGuard).
	/// One host per root, so the browser cache never serves another folder's "img.png".
	/// </summary>
	public static string HostFor(string root) =>
		"mdv-" + Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(Path.TrimEndingDirectorySeparator(Path.GetFullPath(root)).ToLowerInvariant())))[..12] + ".example";

	/// <summary>The URL of <paramref name="doc"/>'s folder under the root's host, ending in "/".</summary>
	public static string BaseUrl(string root, string doc)
	{
		var rel = Path.GetRelativePath(root, Path.GetDirectoryName(Path.GetFullPath(doc))!);
		var path = rel == "." ? "" : string.Join('/', rel.Split(Path.DirectorySeparatorChar).Select(Uri.EscapeDataString)) + "/";
		return $"https://{HostFor(root)}/{path}";
	}

	/// <summary>Of the files dropped on the window, the Markdown ones (by extension), in order: each opens in a tab (Task 55).</summary>
	public static List<string> MarkdownFiles(IEnumerable<string?> paths) =>
		[.. paths.Where(p => !string.IsNullOrEmpty(p) &&
			DocumentLoader.Extensions.Contains(Path.GetExtension(p), StringComparer.OrdinalIgnoreCase)).Select(p => p!)];
}
