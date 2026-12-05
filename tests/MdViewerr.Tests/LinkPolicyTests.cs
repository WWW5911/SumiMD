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
}
