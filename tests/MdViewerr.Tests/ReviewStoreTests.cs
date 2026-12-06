using MdViewerr.Services;

namespace MdViewerr.Tests;

// Task 42: the last-read source per file — local, keyed by path (no paths on disk), capped.
public sealed class ReviewStoreTests : IDisposable
{
	readonly string _dir = Directory.CreateTempSubdirectory("mdv-review-").FullName;
	public void Dispose() { try { Directory.Delete(_dir, true); } catch (IOException) { } }

	[Fact]
	public void Round_trip_per_file_case_insensitive_and_no_path_on_disk()
	{
		var store = new ReviewStore(Path.Combine(_dir, "review"));
		Assert.Null(store.Load(@"C:\Notes\a.md"));
		store.Save(@"C:\Notes\a.md", "# A\n\nfirst");
		store.Save(@"C:\Notes\b.md", "# B");
		Assert.Equal("# A\n\nfirst", store.Load(@"c:\notes\A.MD"));
		Assert.Equal("# B", store.Load(@"C:\Notes\b.md"));
		Assert.All(Directory.GetFiles(Path.Combine(_dir, "review")), f => Assert.Matches(@"^[0-9a-f]{32}\.md$", Path.GetFileName(f)));
	}

	[Fact]
	public void Least_recently_read_go_first_and_huge_files_are_not_kept()
	{
		var dir = Path.Combine(_dir, "review");
		var store = new ReviewStore(dir);
		var dated = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
		for (var i = 0; i < ReviewStore.MaxFiles + 5; i++)
		{
			store.Save($@"C:\n\{i}.md", "x");
			// A clear order: date the file just written (the one not dated yet), in the past, oldest first — so the next
			// save (now) is still the newest. (Picking "the newest" file to date was flaky: it depended on timestamp
			// resolution once earlier files carried later times.)
			var fresh = Directory.GetFiles(dir, "*.md").Single(f => !dated.Contains(f));
			File.SetLastWriteTimeUtc(fresh, DateTime.UtcNow.AddMinutes(i - 1000));
			dated.Add(fresh);
			dated.IntersectWith(Directory.GetFiles(dir, "*.md")); // pruned ones are gone
		}
		Assert.Equal(ReviewStore.MaxFiles, Directory.GetFiles(dir, "*.md").Length);
		Assert.Null(store.Load(@"C:\n\0.md"));
		Assert.NotNull(store.Load($@"C:\n\{ReviewStore.MaxFiles + 4}.md"));
		store.Save(@"C:\n\huge.md", new string('x', (int)ReviewStore.MaxFileBytes + 1));
		Assert.Null(store.Load(@"C:\n\huge.md"));
	}

	[Fact]
	public void Notes_are_stored_beside_the_baseline_validated_and_capped()
	{
		var store = new ReviewStore(Path.Combine(_dir, "review"));
		Assert.Null(store.LoadNotes(@"C:\a.md"));
		Assert.True(store.SaveNotes(@"C:\a.md", "[{\"comment\":\"x\"}]"));
		Assert.Equal("[{\"comment\":\"x\"}]", store.LoadNotes(@"c:\A.md"));
		Assert.False(store.SaveNotes(@"C:\a.md", "{\"not\":\"an array\"}"));
		Assert.False(store.SaveNotes(@"C:\a.md", "not json"));
		Assert.False(store.SaveNotes(@"C:\a.md", "[" + new string(' ', ReviewStore.MaxNotesBytes) + "]"));
		Assert.True(store.SaveNotes(@"C:\a.md", "[]")); // the last comment deleted: no file left
		Assert.Null(store.LoadNotes(@"C:\a.md"));
	}

	[Fact]
	public void Clear_forgets_everything()
	{
		var store = new ReviewStore(Path.Combine(_dir, "review"));
		store.Save(@"C:\a.md", "a");
		store.Clear();
		Assert.Null(store.Load(@"C:\a.md"));
	}

	[Fact]
	public void Seen_marks_are_kept_beside_the_baseline_and_dropped_when_it_moves()
	{
		var store = new ReviewStore(Path.Combine(_dir, "review"));
		store.Save(@"C:\Notes\a.md", "# A\n\nfirst");
		Assert.True(store.SaveSeen(@"C:\Notes\a.md", "[\"k1\",\"k2\"]"));
		Assert.Equal("[\"k1\",\"k2\"]", store.LoadSeen(@"c:\notes\A.md"));
		Assert.False(store.SaveSeen(@"C:\Notes\a.md", "[1,2]"));            // strings only
		Assert.False(store.SaveSeen(@"C:\Notes\a.md", "{\"a\":1}"));         // an array only
		Assert.False(store.SaveSeen(@"C:\Notes\a.md", "[\"" + new string('x', ReviewStore.MaxSeenBytes) + "\"]"));
		store.Save(@"C:\Notes\a.md", "# A\n\nfirst");                      // same baseline: kept
		Assert.NotNull(store.LoadSeen(@"C:\Notes\a.md"));
		store.Save(@"C:\Notes\a.md", "# A\n\nsecond");                     // the baseline moved: they belonged to the old one
		Assert.Null(store.LoadSeen(@"C:\Notes\a.md"));
		Assert.True(store.SaveSeen(@"C:\Notes\a.md", "[\"k3\"]"));
		Assert.True(store.SaveSeen(@"C:\Notes\a.md", "[]"));                // empty: the file goes
		Assert.Null(store.LoadSeen(@"C:\Notes\a.md"));
		store.SaveSeen(@"C:\Notes\a.md", "[\"k4\"]");
		store.Clear();
		Assert.Null(store.LoadSeen(@"C:\Notes\a.md"));
	}
}
