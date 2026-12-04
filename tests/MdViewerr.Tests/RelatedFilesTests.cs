using MdViewerr.Services;

namespace MdViewerr.Tests;

public sealed class RelatedFilesTests : IDisposable
{
	readonly string _root = Directory.CreateTempSubdirectory("mdv-related-").FullName;

	string Put(string rel, string text)
	{
		var p = Path.Combine([_root, .. rel.Split('/')]);
		Directory.CreateDirectory(Path.GetDirectoryName(p)!);
		File.WriteAllText(p, text);
		return p;
	}

	public void Dispose() => Directory.Delete(_root, recursive: true);

	static object Shape(IEnumerable<RelatedEntry> list) =>
		string.Join(" ", list.Select(e => e.Label + (e.Missing ? "!" : "") + (e.Seen ? "~" : "") + (e.Children is { } c ? "(" + Shape(c) + ")" : "")));

	[Fact]
	public void Links_in_text_skip_code_and_include_images_and_reference_definitions()
	{
		var links = RelatedFiles.LinksIn("[a](a.md) ![i](img/x.png)\n\n`[no](inline.md)`\n\n```\n[no](fenced.md)\n```\n\n[ref]: <docs/r.md>\n[w](https://x.test)");
		Assert.Equal(["a.md", "img/x.png", "docs/r.md", "https://x.test"], links);
	}

	[Fact]
	public void Link_tree_expands_through_markdown_is_cycle_safe_and_flags_missing()
	{
		var doc = Put("index.md", "[a](a.md) [b](sub/b.md) [gone](gone.md) ![pic](img/p.png) [out](../outside.md) [web](https://x.test)");
		Put("a.md", "[back](index.md) [b](sub/b.md)");
		Put("sub/b.md", "[c](../c.md)");
		Put("c.md", "end");
		Put("img/p.png", "png");
		var tree = RelatedFiles.Links(_root, doc, File.ReadAllText(doc), RelatedFiles.TryRead);
		// index -> a (-> index already open: seen, b first reached here), b again: seen; c under b; gone missing;
		// image listed; outside the root and web links never appear.
		Assert.Equal("a.md(index.md~ sub/b.md(c.md)) sub/b.md~ gone.md! img/p.png", Shape(tree));
	}

	[Fact]
	public void Backlinks_are_files_under_the_root_linking_here_any_depth()
	{
		var doc = Put("notes/target.md", "# t");
		Put("one.md", "see [t](notes/target.md)");
		Put("notes/two.md", "[t](target.md#part)");
		Put("deep/x/three.md", "[t]: ../../notes/target.md");
		Put("unrelated.md", "[t](target.md)"); // resolves to <root>/target.md: not it
		Put("node_modules/pkg/readme.md", "[t](../../notes/target.md)"); // skipped folder
		Assert.Equal("deep/x/three.md notes/two.md one.md", Shape(RelatedFiles.Backlinks(_root, doc, RelatedFiles.TryRead)));
	}

	[Fact]
	public void Folder_lists_markdown_beside_the_document_only()
	{
		var doc = Put("docs/b.md", "");
		Put("docs/a.markdown", "");
		Put("docs/pic.png", "");
		Put("docs/deeper/c.md", "");
		Assert.Equal("docs/a.markdown docs/b.md", Shape(RelatedFiles.Folder(_root, doc)));
	}
}
