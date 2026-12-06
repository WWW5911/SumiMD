using MdViewerr.Services;

namespace MdViewerr.Tests;

public sealed class RecentFilesTests : IDisposable
{
	readonly string _dir = Directory.CreateTempSubdirectory("mdv-recent-").FullName;
	string Doc(string name)
	{
		var p = Path.Combine(_dir, name);
		File.WriteAllText(p, "# x");
		return p;
	}

	public void Dispose() => Directory.Delete(_dir, recursive: true);

	[Fact]
	public void Most_recent_first_without_duplicates_and_persisted()
	{
		var store = Path.Combine(_dir, "data", "recent.txt"); // folder created on first save
		var recent = new RecentFiles(store);
		string a = Doc("a.md"), b = Doc("b.md");
		recent.Add(a);
		recent.Add(b);
		recent.Add(a.ToUpperInvariant()); // same file, other case: moves to the front, not duplicated
		Assert.Equal([a.ToUpperInvariant(), b], new RecentFiles(store).Load(), StringComparer.OrdinalIgnoreCase);
	}

	[Fact]
	public void Capped_at_max()
	{
		var recent = new RecentFiles(Path.Combine(_dir, "recent.txt"), max: 3);
		var docs = Enumerable.Range(1, 5).Select(i => Doc($"{i}.md")).ToList();
		docs.ForEach(recent.Add);
		Assert.Equal([docs[4], docs[3], docs[2]], recent.Load());
	}

	[Fact]
	public void Missing_files_are_hidden_then_dropped()
	{
		var recent = new RecentFiles(Path.Combine(_dir, "recent.txt"));
		string gone = Doc("gone.md"), kept = Doc("kept.md");
		recent.Add(gone);
		recent.Add(kept);
		File.Delete(gone);
		Assert.Equal([kept], recent.Existing());
		recent.Add(Doc("new.md"));
		Assert.DoesNotContain(gone, recent.Load());
	}

	[Fact]
	public void Unreadable_or_absent_store_is_an_empty_list_and_clear_empties_it()
	{
		var recent = new RecentFiles(Path.Combine(_dir, "nope", "recent.txt"));
		Assert.Empty(recent.Load());
		recent.Add(Doc("a.md"));
		recent.Clear();
		Assert.Empty(recent.Load());
	}

	[Fact]
	public void Remove_takes_one_entry_off_and_keeps_the_rest_in_order()
	{
		var recent = new RecentFiles(Path.Combine(_dir, "data", "recent.txt"));
		string a = Doc("a.md"), b = Doc("b.md"), c = Doc("c.md");
		recent.Add(a); recent.Add(b); recent.Add(c);
		recent.Remove(b.ToUpperInvariant()); // paths compare without case, like Windows
		Assert.Equal([c, a], recent.Load());
	}
}
