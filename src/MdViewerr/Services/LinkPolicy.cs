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

	/// <summary>Of the files dropped on the window, the first Markdown one (by extension), else null.</summary>
	public static string? FirstMarkdownFile(IEnumerable<string?> paths) =>
		paths.FirstOrDefault(p => !string.IsNullOrEmpty(p) &&
			DocumentLoader.Extensions.Contains(Path.GetExtension(p), StringComparer.OrdinalIgnoreCase));
}
