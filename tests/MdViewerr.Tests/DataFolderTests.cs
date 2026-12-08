using MdViewerr.Services;

namespace MdViewerr.Tests;

/// <summary>Task 88: all data in the install folder's data\, a fallback where it can't be written, a one-time copy.</summary>
public sealed class DataFolderTests : IDisposable
{
	readonly string _root = Path.Combine(Path.GetTempPath(), "mdv-datafolder-" + Guid.NewGuid().ToString("N"));

	public DataFolderTests() => Directory.CreateDirectory(_root);
	public void Dispose() { try { Directory.Delete(_root, true); } catch (IOException) { } }

	[Fact]
	public void MdvDataDirWins()
	{
		var d = DataFolder.Resolve(@"C:\x\test-data", _root, @"C:\legacy");
		Assert.Equal(@"C:\x\test-data", d.Path);
		Assert.False(d.FellBack);
	}

	[Fact]
	public void PortableWhenTheInstallFolderIsWritable()
	{
		var d = DataFolder.Resolve(null, _root, @"C:\legacy");
		Assert.Equal(Path.Combine(_root, "data"), d.Path);
		Assert.False(d.FellBack);
		Assert.Empty(Directory.EnumerateFileSystemEntries(d.Path)); // the write probe leaves nothing behind
	}

	[Fact]
	public void FallsBackWhereTheInstallFolderCannotBeWritten()
	{
		var install = Path.Combine(_root, "install");
		Directory.CreateDirectory(install);
		File.WriteAllText(Path.Combine(install, "data"), ""); // a file where the folder would go: can't be created
		var d = DataFolder.Resolve(null, install, @"C:\legacy");
		Assert.Equal(@"C:\legacy", d.Path);
		Assert.True(d.FellBack);
	}

	[Fact]
	public void StorePackageKeepsDataInItsLocalState() // Task 90
	{
		var local = @"C:\Users\u\AppData\Local";
		var state = DataFolder.PackageState(@"C:\Program Files\WindowsApps\12345Pub.SumiMD_1.0.0.0_x64__8wekyb3d8bbwe\", local);
		Assert.Equal(@"C:\Users\u\AppData\Local\Packages\12345Pub.SumiMD_8wekyb3d8bbwe\LocalState", state);
		Assert.Null(DataFolder.PackageState(_root, local)); // unzipped: not a package
		Assert.Null(DataFolder.PackageState(@"C:\Program Files\WindowsApps\Odd_Name", local));
		var d = DataFolder.Resolve(null, _root, @"C:\legacy", state);
		Assert.Equal((state, true), (d.Path, d.FellBack));
		Assert.Equal(@"C:\x", DataFolder.Resolve(@"C:\x", _root, @"C:\legacy", state).Path); // tests still win
	}

	[Fact]
	public void MigratesOnceByCopyingAndSkipsCaches()
	{
		var from = Path.Combine(_root, "old");
		var to = Path.Combine(_root, "new");
		Directory.CreateDirectory(Path.Combine(from, "review"));
		Directory.CreateDirectory(Path.Combine(from, "WebView2", "EBWebView", "Default", "Code Cache"));
		File.WriteAllText(Path.Combine(from, "recent.txt"), @"C:\a.md");
		File.WriteAllText(Path.Combine(from, "review", "x.json"), "{}");
		File.WriteAllText(Path.Combine(from, "WebView2", "EBWebView", "Default", "Code Cache", "big"), "cache");
		Directory.CreateDirectory(to); // the probe made it, empty

		Assert.True(DataFolder.Migrate(from, to));
		Assert.Equal(@"C:\a.md", File.ReadAllText(Path.Combine(to, "recent.txt")));
		Assert.True(File.Exists(Path.Combine(to, "review", "x.json")));
		Assert.False(File.Exists(Path.Combine(to, "WebView2", "EBWebView", "Default", "Code Cache", "big")));
		Assert.True(File.Exists(Path.Combine(from, "recent.txt"))); // copy, never move

		File.WriteAllText(Path.Combine(from, "recent.txt"), @"C:\changed.md");
		Assert.False(DataFolder.Migrate(from, to)); // only into an empty folder: once
		Assert.Equal(@"C:\a.md", File.ReadAllText(Path.Combine(to, "recent.txt")));
	}

	[Fact]
	public void NothingToMigrate()
	{
		var to = Path.Combine(_root, "new");
		Assert.False(DataFolder.Migrate(Path.Combine(_root, "missing"), to));
		Assert.False(DataFolder.Migrate(to, to)); // the fallback is the old folder itself
	}
}
