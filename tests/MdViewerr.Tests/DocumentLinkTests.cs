using MdViewerr.Bridge;
using MdViewerr.Services;

namespace MdViewerr.Tests;

// Relative links and images (Task 13): a document can't make the viewer read outside its root.
public class DocumentLinkTests
{
	static readonly string Root = Path.Combine(Path.GetTempPath(), "mdv-root");
	static readonly string Doc = Path.Combine(Root, "docs", "guide.md");
	static string At(params string[] parts) => Path.Combine([Root, .. parts]);

	[Theory]
	[InlineData("other.md", "docs/other.md")]
	[InlineData("./sub/deep.markdown", "docs/sub/deep.markdown")]
	[InlineData("../README.md", "README.md")]
	[InlineData("/top.md", "top.md")]                       // root-relative
	[InlineData("other.md#install", "docs/other.md")]       // fragment ignored
	[InlineData("other.md?plain=1", "docs/other.md")]       // query ignored
	[InlineData("my%20notes.md", "docs/my notes.md")]       // percent-decoded
	[InlineData("%E4%B8%AD%E6%96%87.md", "docs/中文.md")]
	[InlineData("sub\\win.md", "docs/sub/win.md")]
	public void Markdown_inside_the_root_opens(string href, string expected) =>
		Assert.Equal(At(expected.Split('/')), LinkPolicy.DocumentLink(Root, Doc, href));

	[Theory]
	[InlineData("../../outside.md")]                         // climbs above the root
	[InlineData("..%2F..%2Foutside.md")]                     // …encoded
	[InlineData("..\\..\\outside.md")]
	[InlineData("/../outside.md")]
	[InlineData("C:/Windows/win.md")]                        // absolute drive path
	[InlineData("C%3A/Windows/win.md")]
	[InlineData("//server/share/x.md")]                      // UNC
	[InlineData("%5C%5Cserver/share/x.md")]
	[InlineData("file:///C:/x.md")]
	[InlineData("image.png")]                                // not Markdown
	[InlineData("script.ps1")]
	[InlineData("x.md:stream")]                              // NTFS alternate data stream
	[InlineData("x.md%00.png")]
	[InlineData("#section")]
	[InlineData("")]
	[InlineData(null)]
	public void Everything_else_is_refused(string? href) => Assert.Null(LinkPolicy.DocumentLink(Root, Doc, href));

	[Theory]
	[InlineData("/img/dot.png", "img/dot.png")]
	[InlineData("/docs/a%20b.JPG", "docs/a b.JPG")]
	[InlineData("/%E4%B8%AD.svg", "中.svg")]
	public void Root_images_are_served(string urlPath, string expected) =>
		Assert.Equal(At(expected.Split('/')), LinkPolicy.RootImage(Root, urlPath));

	[Theory]
	[InlineData("/doc.md")]                  // not an image: the root's other files stay private
	[InlineData("/secret.txt")]
	[InlineData("/x.html")]
	[InlineData("/..%2Fsecret.png")]         // encoded escape
	[InlineData("/..%5Csecret.png")]
	[InlineData("/%2e%2e/secret.png")]
	[InlineData("/C:%5CWindows%5Cx.png")]
	[InlineData("/%5C%5Cserver%5Cshare%5Cx.png")]
	[InlineData("/x.png%00.md")]
	public void Root_never_serves_other_files_or_escapes(string urlPath) => Assert.Null(LinkPolicy.RootImage(Root, urlPath));

	[Fact]
	public void Sibling_folder_with_the_same_prefix_is_outside() =>
		Assert.False(LinkPolicy.Inside(Root, Root + "-evil" + Path.DirectorySeparatorChar + "x.md"));

	[Fact]
	public void Base_url_is_the_document_folder_under_a_per_root_host()
	{
		var host = LinkPolicy.HostFor(Root);
		Assert.Matches("^mdv-[0-9a-f]{12}\\.example$", host);
		Assert.Equal(host, LinkPolicy.HostFor(Root.ToUpperInvariant() + Path.DirectorySeparatorChar)); // same folder, same host
		Assert.NotEqual(host, LinkPolicy.HostFor(Root + "2"));
		Assert.Equal($"https://{host}/docs/", LinkPolicy.BaseUrl(Root, Doc));
		Assert.Equal($"https://{host}/", LinkPolicy.BaseUrl(Root, At("top.md")));
		Assert.Equal($"https://{host}/a%20b/%E4%B8%AD/", LinkPolicy.BaseUrl(Root, At("a b", "中", "x.md")));
	}

	[Fact]
	public void Base_is_sent_only_when_set() // keeps the message shape stable for the welcome/error pages
	{
		Assert.DoesNotContain("base", BridgeJson.Serialize(new LoadDocument("a.md", "x")));
		Assert.Contains("\"base\":\"https://h.example/\"", BridgeJson.Serialize(new LoadDocument("a.md", "x", "https://h.example/")));
	}
}
