using MdViewerr.Services;

namespace MdViewerr.Tests;

/// <summary>Task 51: Obsidian names resolve like Obsidian, and never outside the root.</summary>
public sealed class WikiLinksTests : IDisposable
{
	readonly string _dir = Path.Combine(Path.GetTempPath(), $"mdv-vault-{Guid.NewGuid():N}");
	string Root => Path.Combine(_dir, "vault");

	public WikiLinksTests()
	{
		foreach (var (rel, text) in new[]
		{
			("vault/.obsidian/app.json", "{}"),
			("vault/index.md", "# Index\n\n[[Other]] and ![[Note A]] and ![[pic.png]] and `[[in code]]`\n"),
			("vault/Other.md", "# Other\n"),
			("vault/notes/Note A.md", "# A\n"),
			("vault/deep/er/Note A.md", "# deeper A\n"),
			("vault/notes/same.md", "beside\n"),
			("vault/same.md", "root\n"),
			("vault/attachments/pic.png", "png"),
			("vault/.trash/Other2.md", "trashed\n"),
			("outside.md", "# secret\n"),
		})
		{
			var path = Path.Combine(_dir, rel);
			Directory.CreateDirectory(Path.GetDirectoryName(path)!);
			File.WriteAllText(path, text);
		}
	}

	public void Dispose() => Directory.Delete(_dir, true);

	string P(string rel) => PathGuard.Canonical(Path.Combine(Root, rel))!;
	string? R(string from, string name) => WikiLinks.Resolve(Root, Path.Combine(Root, from), name);

	[Fact]
	public void Beside_the_note_then_the_root_then_any_file_of_that_name_shortest_path_first()
	{
		Assert.Equal(P("notes/same.md"), R("notes/x.md", "same"));
		Assert.Equal(P("same.md"), R("index.md", "same"));
		Assert.Equal(P("notes/Note A.md"), R("index.md", "Note A")); // shorter than deep/er/Note A.md
		Assert.Equal(P("deep/er/Note A.md"), R("index.md", "er/Note A")); // a folder narrows it
		Assert.Equal(P("attachments/pic.png"), R("index.md", "pic.png"));
		Assert.Equal(P("Other.md"), R("index.md", "other"), ignoreCase: true); // case-insensitive, like Windows
	}

	[Fact]
	public void Nothing_outside_the_root_and_nothing_hidden()
	{
		Assert.Null(R("index.md", "../outside"));
		Assert.Null(R("index.md", Path.Combine(_dir, "outside")));
		Assert.Null(R("index.md", "C:/Windows/win.ini"));
		Assert.Null(R("index.md", "Other2")); // .trash, .obsidian, .git aren't notes
		Assert.Null(R("index.md", "missing"));
	}

	[Fact]
	public void Names_in_a_text_and_the_related_panel_follow_wikilinks()
	{
		Assert.Equal(["Other", "Note A", "pic.png", "x"], WikiLinks.NamesIn("[[Other]] ![[Note A#h|alias]] ![[pic.png|100]] [[x^b]]"));
		var index = Path.Combine(Root, "index.md");
		var links = RelatedFiles.Links(Root, index, File.ReadAllText(index), RelatedFiles.TryRead);
		Assert.Equal(["Other.md", "notes/Note A.md", "attachments/pic.png"], links.Select(l => l.Label));
		Assert.DoesNotContain(links, l => l.Label.Contains("code"));
		var back = RelatedFiles.Backlinks(Root, P("notes/Note A.md"), RelatedFiles.TryRead);
		Assert.Equal(["index.md"], back.Select(b => b.Label));
	}
}
