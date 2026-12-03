using System.Collections.Concurrent;
using System.Text;
using MdViewerr.Bridge;
using MdViewerr.Services;

namespace MdViewerr.Tests;

// Real file-system events, so these take a few hundred ms each.
public sealed class DocumentWatcherTests : IDisposable
{
	static readonly UTF8Encoding Utf8 = new(false);
	readonly string _dir = Directory.CreateTempSubdirectory("mdv-watch-").FullName;
	readonly string _path;
	readonly BlockingCollection<string> _reloads = new();
	readonly DocumentWatcher _watcher;

	public DocumentWatcherTests()
	{
		_path = Path.Combine(_dir, "doc.md");
		File.WriteAllText(_path, "# v1\n", Utf8);
		_watcher = new DocumentWatcher(new LoadDocument(_path, "# v1\n"), d => _reloads.Add(d.Markdown), debounceMs: 100);
	}

	public void Dispose()
	{
		_watcher.Dispose();
		Directory.Delete(_dir, recursive: true);
	}

	string NextReload() => _reloads.TryTake(out var text, 3000) ? text : throw new TimeoutException("no reload");
	void AssertNoReload(int ms = 600) => Assert.False(_reloads.TryTake(out var text, ms), $"unexpected reload: {text}");

	[Fact]
	public void In_place_write_reloads()   // VS Code style
	{
		File.WriteAllText(_path, "# v2\n", Utf8);
		Assert.Equal("# v2\n", NextReload());
	}

	[Fact]
	public void Atomic_save_temp_then_rename_over_reloads()
	{
		var tmp = Path.Combine(_dir, "doc.md.tmp");
		File.WriteAllText(tmp, "# v2 atomic\n", Utf8);
		File.Move(tmp, _path, overwrite: true);
		Assert.Equal("# v2 atomic\n", NextReload());
	}

	[Fact]
	public void Delete_then_recreate_reloads()   // Vim style
	{
		File.Delete(_path);
		Thread.Sleep(50);
		File.WriteAllText(_path, "# v2 recreated\n", Utf8);
		Assert.Equal("# v2 recreated\n", NextReload());
	}

	[Fact]
	public void Burst_of_writes_is_debounced_into_one_reload_with_the_final_text()
	{
		for (int i = 2; i <= 6; i++) { File.WriteAllText(_path, $"# v{i}\n", Utf8); Thread.Sleep(20); }
		Assert.Equal("# v6\n", NextReload());
		AssertNoReload();
	}

	[Fact]
	public void Rewriting_identical_content_does_not_reload()
	{
		File.WriteAllText(_path, "# v1\n", Utf8);
		AssertNoReload();
	}

	[Fact]
	public void File_locked_mid_write_is_retried_until_readable()
	{
		using (var fs = new FileStream(_path, FileMode.Create, FileAccess.Write, FileShare.None))
		{
			fs.Write(Utf8.GetBytes("# v2 after lock\n"));
			fs.Flush();
			Thread.Sleep(250); // watcher fires while we still hold the exclusive lock
		}
		Assert.Equal("# v2 after lock\n", NextReload());
	}

	[Fact]
	public void Other_files_in_the_folder_are_ignored()
	{
		File.WriteAllText(Path.Combine(_dir, "other.md"), "# not mine\n", Utf8);
		AssertNoReload();
	}

	[Fact]
	public void No_reload_after_dispose()
	{
		_watcher.Dispose();
		File.WriteAllText(_path, "# v2\n", Utf8);
		AssertNoReload();
	}
}
