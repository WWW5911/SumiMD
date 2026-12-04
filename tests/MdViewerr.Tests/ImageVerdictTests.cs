using MdViewerr.Services;
using V = MdViewerr.Services.LinkPolicy.ImageVerdict;

namespace MdViewerr.Tests;

// Task 30: one decision for every image a document references — in the root, outside it (blocked unless trusted /
// loaded), or never (network, device, stream).
public sealed class ImageVerdictTests : IDisposable
{
	readonly string _dir = Directory.CreateTempSubdirectory("mdv-img-").FullName;
	readonly string _root;
	readonly string _docs;
	public ImageVerdictTests()
	{
		_root = Path.Combine(_dir, "repo");
		_docs = Path.Combine(_root, "docs");
		Directory.CreateDirectory(_docs);
	}
	public void Dispose() { try { Directory.Delete(_dir, true); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { } }

	(V, string?) Decide(string href, Func<string, bool>? allowed = null) => LinkPolicy.Image(_root, _docs, href, allowed ?? (_ => false));

	[Theory]
	[InlineData("a.png")]
	[InlineData("./img/a.png")]
	[InlineData("../shared/a.png")]   // up, but still in the root
	[InlineData("/assets/a.png")]     // root-relative
	[InlineData("img%2Fa.png")]
	public void Inside_the_root_is_served(string href) => Assert.Equal(V.Serve, Decide(href).Item1);

	[Theory]
	[InlineData("../../outside.png")]
	[InlineData("..%2F..%2Foutside.png")]
	[InlineData("%2e%2e/%2e%2e/outside.png")]
	[InlineData(@"..\..\outside.png")]
	public void Escapes_are_outside_and_name_the_real_path(string href)
	{
		var (v, path) = Decide(href);
		Assert.Equal(V.Outside, v);
		Assert.Equal(Path.Combine(_dir, "outside.png"), path);
	}

	[Fact]
	public void Absolute_local_paths_are_outside_unless_allowed()
	{
		var pic = Path.Combine(_dir, "pics", "a.png");
		Assert.Equal(V.Outside, Decide(pic).Item1);
		Assert.Equal(V.Outside, Decide("file:///" + pic.Replace('\\', '/')).Item1);
		Assert.Equal(V.Serve, Decide(pic, p => PathGuard.Inside(Path.Combine(_dir, "pics"), p)).Item1); // trusted folder
		Assert.Equal(V.Serve, Decide(Path.Combine(_root, "in.png")).Item1);                              // absolute, in the root
	}

	[Theory]
	[InlineData(@"\\server\share\a.png")]
	[InlineData("%5C%5Cserver%5Cshare%5Ca.png")]  // how markdown-it hands over backslashes
	[InlineData("//server/share/a.png")]
	[InlineData("file://server/share/a.png")]
	[InlineData("file:%2F%2Fserver/share/a.png")]
	[InlineData(@"\\?\UNC\server\share\a.png")]
	[InlineData(@"\\.\C:\a.png")]
	[InlineData("a.png:stream")]
	public void Network_device_and_streams_are_refused_even_if_everything_is_allowed(string href) =>
		Assert.Equal(V.Refused, Decide(href, _ => true).Item1);

	[Theory]
	[InlineData("notes.md")]
	[InlineData("a.exe")]
	[InlineData("a.png.lnk")]
	public void Only_image_types(string href) => Assert.Equal(V.NotImage, Decide(href).Item1);
}
