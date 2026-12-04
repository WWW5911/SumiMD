using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using MdViewerr.Services;

namespace MdViewerr.Tests;

// Task 30 trust corpus: images outside the root are blocked unless trusted; network paths never, in any spelling.
public sealed class PathGuardTests : IDisposable
{
	readonly string _dir = Directory.CreateTempSubdirectory("mdv-guard-").FullName;
	public void Dispose() { try { Directory.Delete(_dir, true); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { } }

	[Theory]
	[InlineData(@"\\server\share\a.png")]
	[InlineData(@"//server/share/a.png")]
	[InlineData(@"\/server/share/a.png")]
	[InlineData(@"/\server\share\a.png")]
	[InlineData(@"\\?\UNC\server\share\a.png")]
	[InlineData(@"\\?\C:\x\a.png")]        // device namespace: refused too
	[InlineData(@"\\.\C:\x\a.png")]
	[InlineData(@"\\.\pipe\x")]
	[InlineData(@"\??\UNC\server\share")]  // a junction's raw target
	[InlineData(@"UNC\server\share")]
	[InlineData(@"file://server/share/a.png")]
	[InlineData(@"C:\x\a.png:evil")]       // alternate data stream
	[InlineData(@"a.png:Zone.Identifier")]
	[InlineData(@"C:x\a.png")]             // drive-relative
	[InlineData("C:\\x\0\\a.png")]
	[InlineData("")]
	public void Network_device_and_stream_spellings_are_refused_without_io(string path)
	{
		Assert.True(PathGuard.IsBlockedSpelling(path));
		Assert.Null(PathGuard.Canonical(path));
	}

	[Theory]
	[InlineData(@"\\server\share\a.png")]
	[InlineData(@"file://server/share/a.png")]
	[InlineData(@"file:////server/share/a.png")]
	[InlineData(@"%5C%5Cserver%5Cshare%5Ca.png")]
	[InlineData(@"file:%2F%2Fserver/share/a.png")]
	[InlineData(@"C:\x\a.png:evil")]
	[InlineData("img/a.png")]               // relative: not an absolute local path
	[InlineData("https://example.com/a.png")]
	public void Only_local_drive_paths_count_as_absolute(string href) => Assert.Null(PathGuard.LocalAbsolute(href));

	[Theory]
	[InlineData(@"C:\pics\a.png", @"C:\pics\a.png")]
	[InlineData("C:/pics/a.png", @"C:\pics\a.png")]
	[InlineData("file:///C:/pics/a%20b.png", @"C:\pics\a b.png")]
	public void Local_absolute_forms(string href, string expected) => Assert.Equal(expected, PathGuard.LocalAbsolute(href));

	[Fact]
	public void Dot_dot_and_mixed_separators_normalize_before_the_check()
	{
		var root = Path.Combine(_dir, "root");
		Directory.CreateDirectory(root);
		var canon = PathGuard.Canonical(root + @"\sub/..\..\outside.png")!;
		Assert.Equal(Path.Combine(_dir, "outside.png"), canon);
		Assert.False(PathGuard.Inside(root, canon));
		Assert.True(PathGuard.Inside(root, PathGuard.Canonical(root + @"\SUB\..\in.png")!));
		Assert.False(PathGuard.Inside(root, root + "-sibling\\a.png")); // prefix trick
	}

	[Fact]
	public void A_junction_is_followed_to_its_target()
	{
		var root = Path.Combine(_dir, "root");
		var outside = Path.Combine(_dir, "outside");
		Directory.CreateDirectory(root);
		Directory.CreateDirectory(outside);
		File.WriteAllBytes(Path.Combine(outside, "a.png"), [0x89, (byte)'P', (byte)'N', (byte)'G', 0x0D, 0x0A, 0x1A, 0x0A]);
		var link = Path.Combine(root, "link");
		using (var p = Process.Start(new ProcessStartInfo("cmd.exe") { ArgumentList = { "/c", "mklink", "/J", link, outside }, CreateNoWindow = true, UseShellExecute = false })!)
			p.WaitForExit();
		Assert.True(Directory.Exists(link), "mklink /J failed");
		var canon = PathGuard.Canonical(Path.Combine(link, "a.png"))!;
		Assert.Equal(Path.Combine(outside, "a.png"), canon, ignoreCase: true);
		Assert.False(PathGuard.Inside(root, canon)); // looks inside the root, isn't
		// …and a Markdown link through it doesn't open the file outside either.
		File.WriteAllText(Path.Combine(outside, "b.md"), "# b");
		Assert.Null(LinkPolicy.DocumentLink(root, Path.Combine(root, "a.md"), "link/b.md"));
		Assert.Null(LinkPolicy.DocumentImage(root, Path.Combine(root, "a.md"), "link/a.png"));
	}

	[DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
	static extern uint GetShortPathNameW(string longPath, StringBuilder shortPath, uint size);

	[Fact]
	public void An_8_3_alias_is_expanded()
	{
		var dir = Path.Combine(_dir, "A Long Folder Name");
		Directory.CreateDirectory(dir);
		var sb = new StringBuilder(1024);
		GetShortPathNameW(dir, sb, 1024);
		var shortForm = sb.ToString();
		if (!shortForm.Contains('~')) return; // 8.3 names disabled on this volume: nothing to alias
		Assert.Equal(dir, PathGuard.Canonical(shortForm), ignoreCase: true);
	}

	[Fact]
	public void Root_grows_to_the_nearest_marker_but_never_to_a_drive_root_or_the_profile()
	{
		var repo = Path.Combine(_dir, "repo");
		var doc = Path.Combine(repo, "docs", "guide", "a.md");
		Directory.CreateDirectory(Path.GetDirectoryName(doc)!);
		Assert.Equal(Path.GetDirectoryName(doc), PathGuard.RootFor(doc, profile: ""));       // no marker
		foreach (var marker in new[] { ".git", ".obsidian" })
		{
			Directory.CreateDirectory(Path.Combine(repo, marker));
			Assert.Equal(repo, PathGuard.RootFor(doc, profile: ""));
			Directory.Delete(Path.Combine(repo, marker));
		}
		foreach (var marker in new[] { ".git", "mkdocs.yml", ".mdviewerr-root" })             // .git as a FILE: worktree
		{
			File.WriteAllText(Path.Combine(repo, marker), "");
			Assert.Equal(repo, PathGuard.RootFor(doc, profile: ""));
			File.Delete(Path.Combine(repo, marker));
		}
		Directory.CreateDirectory(Path.Combine(repo, ".git"));
		Assert.Equal(Path.GetDirectoryName(doc), PathGuard.RootFor(doc, profile: repo));     // marker in the "profile"
	}

	[Theory]
	[InlineData(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0 }, "image/png")]
	[InlineData(new byte[] { 0xFF, 0xD8, 0xFF, 0xE0 }, "image/jpeg")]
	[InlineData(new byte[] { 0x47, 0x49, 0x46, 0x38, 0x39, 0x61 }, "image/gif")]
	[InlineData(new byte[] { 0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50 }, "image/webp")]
	[InlineData(new byte[] { 0, 0, 0, 0x1C, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66 }, "image/avif")]
	[InlineData(new byte[] { 0x3C, 0x73, 0x76, 0x67, 0x3E }, "image/svg+xml")]                 // <svg>
	[InlineData(new byte[] { 0x4D, 0x5A, 0x90, 0 }, null)]                                    // MZ: an .exe named .png
	[InlineData(new byte[] { 0x3C, 0x68, 0x74, 0x6D, 0x6C, 0x3E }, null)]                     // <html>
	public void Images_are_what_their_bytes_say(byte[] head, string? type) => Assert.Equal(type, PathGuard.SniffImage(head));

	[Fact]
	public void Trusted_folders_add_canonical_refuse_network_and_revoke()
	{
		var store = new TrustedFolders(Path.Combine(_dir, "data", "trusted.txt"));
		var pics = Path.Combine(_dir, "Pics");
		Directory.CreateDirectory(pics);
		Assert.True(store.Add(pics + @"\sub\.."));
		Assert.True(store.Covers(Path.Combine(pics, "a.png")));
		Assert.False(store.Covers(Path.Combine(_dir, "a.png")));
		Assert.False(store.Add(@"\\server\share"));
		Assert.False(store.Add("file://server/share"));
		Assert.Single(store.Load());
		store.Remove(store.Load()[0]);
		Assert.False(store.Covers(Path.Combine(pics, "a.png")));
	}
}
