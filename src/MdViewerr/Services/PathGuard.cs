using System.Runtime.InteropServices;
using System.Text;

namespace MdViewerr.Services;

/// <summary>
/// The file-system half of the image trust boundary (Task 30, decided by the user 2026-12-04):
/// <list type="bullet">
/// <item>network paths are never touched — UNC, <c>file://host</c>, device paths (<c>\\?\</c>, <c>\\.\</c>), mapped network
/// drives, alternate data streams — and that is decided from the spelling, before any file-system call;</item>
/// <item>every other path is checked in canonical form: links / junctions followed by reading their target (never through
/// them), <c>..</c> normalized, 8.3 short names expanded, compared case-insensitively;</item>
/// <item>the document root grows to the repo / vault / site root (<see cref="RootFor"/>);</item>
/// <item>an image is what its first bytes say, not only its extension (<see cref="SniffImage"/>).</item>
/// </list>
/// Pure .NET + two Win32 calls, no MAUI types, so the test project links it.
/// </summary>
public static class PathGuard
{
	/// <summary>True if the spelling alone says "network / device / stream": refused with no file-system access.</summary>
	public static bool IsBlockedSpelling(string path)
	{
		if (string.IsNullOrWhiteSpace(path) || path.Contains('\0')) return true;
		var p = path.Trim();
		if (p.StartsWith(@"\\") || p.StartsWith("//") || p.StartsWith(@"\/") || p.StartsWith(@"/\")) return true; // UNC, \\?\, \\.\
		if (p.StartsWith(@"\??\", StringComparison.Ordinal) || p.StartsWith(@"UNC\", StringComparison.OrdinalIgnoreCase)) return true;
		if (p.StartsWith("file:", StringComparison.OrdinalIgnoreCase)) return true; // callers convert local file:///C:/ first
		// A colon only as "C:" + separator; anything else is a stream ("a.png:evil"), drive-relative "C:x", or a scheme.
		var colon = p.IndexOf(':');
		if (colon < 0) return false;
		var driveForm = colon == 1 && char.IsAsciiLetter(p[0]) && p.Length > 2 && (p[2] == '\\' || p[2] == '/');
		return !driveForm || p.IndexOf(':', 2) >= 0;
	}

	/// <summary>A mapped network drive (Z: → \\server\share). Asks the drive type only — no I/O on the share.</summary>
	public static bool IsNetworkDrive(string fullPath)
	{
		var root = Path.GetPathRoot(fullPath);
		if (string.IsNullOrEmpty(root)) return true;
		try { return new DriveInfo(root).DriveType is DriveType.Network or DriveType.NoRootDirectory; }
		catch (ArgumentException) { return true; }
	}

	/// <summary>
	/// <c>file:///C:/x/y.png</c> or <c>C:\x\y.png</c> / <c>C:/x/y.png</c> → a Windows path; anything else (relative, web, a
	/// network spelling) → null. Percent-escapes are decoded first, then the result is checked again.
	/// </summary>
	public static string? LocalAbsolute(string href)
	{
		var h = href.Trim();
		try { h = Uri.UnescapeDataString(h); } catch (UriFormatException) { return null; }
		if (h.StartsWith("file:", StringComparison.OrdinalIgnoreCase))
		{
			// Only file:///C:/… (empty host). file://host/… is a network path.
			if (!h.StartsWith("file:///", StringComparison.OrdinalIgnoreCase)) return null;
			h = h[8..];
		}
		h = h.Split('#', '?')[0];
		if (IsBlockedSpelling(h)) return null;
		return h.Length > 2 && h[1] == ':' ? h.Replace('/', '\\') : null;
	}

	/// <summary>
	/// The canonical path of <paramref name="path"/>, or null if it is (or leads, through a link, to) a network / device
	/// / stream path. Links are followed by reading their target, never by opening through them.
	/// </summary>
	public static string? Canonical(string path, int depth = 0)
	{
		if (depth > 8 || IsBlockedSpelling(path)) return null;
		string full;
		try { full = Path.GetFullPath(path); }
		catch (Exception e) when (e is ArgumentException or NotSupportedException or PathTooLongException) { return null; }
		if (IsBlockedSpelling(full) || IsNetworkDrive(full)) return null;

		var root = Path.GetPathRoot(full)!;
		var parts = full[root.Length..].Split('\\', StringSplitOptions.RemoveEmptyEntries);
		var cur = root;
		for (var i = 0; i < parts.Length; i++)
		{
			cur = Path.Combine(cur, parts[i]);
			string? target;
			try { target = (i == parts.Length - 1 ? new FileInfo(cur) : (FileSystemInfo)new DirectoryInfo(cur)).LinkTarget; }
			catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
			if (target is null) continue;
			if (IsBlockedSpelling(target)) return null; // junction / symlink to \\server\share (any spelling)
			var abs = Path.IsPathFullyQualified(target) ? target : Path.Combine(Path.GetDirectoryName(cur)!, target);
			var rest = string.Join('\\', parts[(i + 1)..]);
			return Canonical(rest.Length > 0 ? Path.Combine(abs, rest) : abs, depth + 1);
		}
		return LongName(full);
	}

	[DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
	static extern uint GetLongPathNameW(string shortPath, StringBuilder longPath, uint size);

	/// <summary>8.3 short names (PROGRA~1) expanded, so the same folder can't pass for another one.</summary>
	static string LongName(string full)
	{
		if (!full.Contains('~')) return full;
		var sb = new StringBuilder(1024);
		var n = GetLongPathNameW(full, sb, (uint)sb.Capacity);
		return n > 0 && n < sb.Capacity ? sb.ToString() : full; // missing file: keep the spelling (it won't load anyway)
	}

	/// <summary>True if <paramref name="path"/> is <paramref name="folder"/> or below it (both canonical, case-insensitive).</summary>
	public static bool Inside(string folder, string path)
	{
		var f = Path.TrimEndingDirectorySeparator(folder) + Path.DirectorySeparatorChar;
		return path.StartsWith(f, StringComparison.OrdinalIgnoreCase) || path.Equals(Path.TrimEndingDirectorySeparator(folder), StringComparison.OrdinalIgnoreCase);
	}

	static readonly string[] RootMarkers = [".git", ".obsidian", "mkdocs.yml", ".mdviewerr-root"];

	/// <summary>
	/// The root a document's links and images may use: the nearest ancestor holding <c>.git</c> (folder, or file for
	/// worktrees / submodules), <c>.obsidian</c>, <c>mkdocs.yml</c> or <c>.mdviewerr-root</c>; else the file's folder.
	/// Never a drive root or the user-profile folder itself (a dotfiles repo in the profile must not expose the home).
	/// </summary>
	public static string RootFor(string file, string? profile = null)
	{
		var dir = Path.GetDirectoryName(Path.GetFullPath(file))!;
		if (IsBlockedSpelling(dir) || IsNetworkDrive(dir)) return dir; // don't probe parents on a share
		profile ??= Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
		for (var d = dir; d is not null; d = Path.GetDirectoryName(d))
		{
			if (!RootMarkers.Any(m => Directory.Exists(Path.Combine(d, m)) || File.Exists(Path.Combine(d, m)))) continue;
			var driveRoot = Path.GetPathRoot(d) is { } r && Path.TrimEndingDirectorySeparator(r).Equals(Path.TrimEndingDirectorySeparator(d), StringComparison.OrdinalIgnoreCase);
			var isProfile = profile.Length > 0 && Path.TrimEndingDirectorySeparator(profile).Equals(d, StringComparison.OrdinalIgnoreCase);
			return driveRoot || isProfile ? dir : d;
		}
		return dir;
	}

	/// <summary>The Content-Type the first bytes prove, or null (not an image we serve, whatever its extension says).</summary>
	public static string? SniffImage(ReadOnlySpan<byte> b)
	{
		if (b.StartsWith((byte[])[0x89, (byte)'P', (byte)'N', (byte)'G', 0x0D, 0x0A, 0x1A, 0x0A])) return "image/png";
		if (b.StartsWith((byte[])[0xFF, 0xD8, 0xFF])) return "image/jpeg";
		if (b.StartsWith("GIF87a"u8) || b.StartsWith("GIF89a"u8)) return "image/gif";
		if (b.Length >= 12 && b.StartsWith("RIFF"u8) && b[8..12].SequenceEqual("WEBP"u8)) return "image/webp";
		if (b.Length >= 12 && b[4..8].SequenceEqual("ftyp"u8) && (b[8..12].SequenceEqual("avif"u8) || b[8..12].SequenceEqual("avis"u8))) return "image/avif";
		if (b.StartsWith("BM"u8) && b.Length >= 14) return "image/bmp";
		if (b.StartsWith((byte[])[0, 0, 1, 0])) return "image/x-icon";
		// SVG: text that opens with markup and has an <svg element early on (as <img>, SVG never runs script).
		var text = Encoding.UTF8.GetString(b[..Math.Min(b.Length, 1024)]).TrimStart('\uFEFF', ' ', '\t', '\r', '\n');
		return text.StartsWith('<') && text.Contains("<svg", StringComparison.OrdinalIgnoreCase) ? "image/svg+xml" : null;
	}
}
