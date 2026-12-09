using MdViewerr.Services;

namespace MdViewerr.Tests;

public class ErrorLogTests : IDisposable
{
	readonly string _dir = Path.Combine(Path.GetTempPath(), "mdv-errlog-" + Guid.NewGuid().ToString("N"));
	string File_ => Path.Combine(_dir, "errors.log");
	public void Dispose() { if (Directory.Exists(_dir)) Directory.Delete(_dir, true); }

	[Fact]
	public void Appends_entries_and_tail_starts_at_a_whole_entry()
	{
		ErrorLog.Write("host", "first", File_);
		ErrorLog.Write("page", "second\n  at x", File_);
		var all = ErrorLog.Tail(file: File_);
		Assert.Contains("host: first", all);
		Assert.Contains("page: second\n  at x", all);
		var tail = ErrorLog.Tail(50, File_);
		Assert.StartsWith("[", tail);
		Assert.Contains("second", tail);
		Assert.DoesNotContain("first", tail);
	}

	[Fact]
	public void Stays_under_the_cap_and_keeps_the_newest()
	{
		var big = new string('x', 10_000);
		for (var i = 0; i < 60; i++) ErrorLog.Write("host", $"#{i} {big}", File_);
		Assert.True(new FileInfo(File_).Length <= ErrorLog.Cap);
		var text = File.ReadAllText(File_);
		Assert.StartsWith("[", text);
		Assert.Contains("#59 ", text);
		Assert.DoesNotContain("#0 ", text);
	}

	[Fact]
	public void No_log_is_an_empty_tail() => Assert.Equal("", ErrorLog.Tail(file: File_));
}
