using MdViewerr.Services;

namespace MdViewerr.Tests;

// The web view is untrusted: only web and mail links may reach the OS.
public class LinkPolicyTests
{
	[Theory]
	[InlineData("https://example.com/a?b=1")]
	[InlineData("http://example.com")]
	[InlineData("HTTPS://EXAMPLE.COM")]
	[InlineData("mailto:someone@example.com")]
	[InlineData("  https://example.com  ")]
	public void Web_and_mail_links_may_open(string link) => Assert.NotNull(LinkPolicy.ExternalLink(link));

	[Theory]
	[InlineData("javascript:alert(1)")]
	[InlineData("file:///C:/Windows/System32/calc.exe")]
	[InlineData("search-ms:query=x&crumb=location:\\\\evil\\share")] // known Windows phishing vector
	[InlineData("ms-settings:privacy")]
	[InlineData("ms-msdt:/id PCWDiagnostic")]                         // Follina-style handler
	[InlineData("vbscript:msgbox(1)")]
	[InlineData("data:text/html,<script>alert(1)</script>")]
	[InlineData("other.md")]
	[InlineData("#section")]
	[InlineData("")]
	[InlineData(null)]
	public void Everything_else_is_refused(string? link) => Assert.Null(LinkPolicy.ExternalLink(link));

	[Fact]
	public void Drop_opens_every_markdown_file_among_the_dropped_files_in_order() =>
		Assert.Equal([@"C:\notes\筆記.MD", @"C:\b.md"], LinkPolicy.MarkdownFiles([@"C:\pics\a.png", @"C:\notes\筆記.MD", @"C:\b.md"]));

	[Theory]
	[InlineData(@"C:\notes\README.markdown")]
	[InlineData(@"C:\notes\notes.txt")]
	public void Every_supported_extension_counts(string path) =>
		Assert.Equal([path], LinkPolicy.MarkdownFiles([path]));

	[Fact]
	public void Drop_without_markdown_files_opens_nothing() =>
		Assert.Empty(LinkPolicy.MarkdownFiles([@"C:\Windows\System32\calc.exe", @"C:\pics\a.png", null, ""]));

	[Fact]
	public void A_relative_link_is_markdown_missing_or_another_local_file_never_outside_the_root()
	{
		string root = @"C:\proj", doc = @"C:\proj\docs\a.md";
		var files = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { @"C:\proj\docs\b.md", @"C:\proj\docs\spec.pdf" };
		var dirs = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { @"C:\proj\assets" };
		(LinkPolicy.LinkTarget, string)? Link(string href) => LinkPolicy.LocalLink(root, doc, href, files.Contains, d => dirs.Contains(d.TrimEnd('\\')));

		Assert.Equal((LinkPolicy.LinkTarget.Markdown, @"C:\proj\docs\b.md"), Link("b.md#intro"));
		Assert.Equal((LinkPolicy.LinkTarget.Missing, @"C:\proj\docs\guide.md"), Link("guide.md"));
		Assert.Equal(LinkPolicy.LinkTarget.Other, Link("spec.pdf")!.Value.Item1);
		Assert.Equal(LinkPolicy.LinkTarget.Other, Link("../assets/")!.Value.Item1);
		Assert.Null(Link(@"..\..\Windows\notepad.exe")); // outside the root: nothing at all
		Assert.Null(Link(@"\\server\share\x.pdf"));
	}
}
