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

	/// <summary>A relative reference → full path inside <paramref name="root"/>, or null. "/x" is root-relative.</summary>
	/// <summary>A relative link in <paramref name="current"/> → the image it shows, inside the root, or null.</summary>
	public static string? DocumentImage(string root, string current, string? href) =>
		Resolve(root, Path.GetDirectoryName(current) ?? root, href) is { } full && ImageTypes.ContainsKey(Path.GetExtension(full)) ? full : null;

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
		return Inside(root, full) ? full : null;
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

	/// <summary>Of the files dropped on the window, the first Markdown one (by extension), else null.</summary>
	public static string? FirstMarkdownFile(IEnumerable<string?> paths) =>
		paths.FirstOrDefault(p => !string.IsNullOrEmpty(p) &&
			DocumentLoader.Extensions.Contains(Path.GetExtension(p), StringComparer.OrdinalIgnoreCase));
}
