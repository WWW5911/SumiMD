using MdViewerr.Services;

namespace MdViewerr.Tests;

public sealed class SingleInstanceTests
{
	[Fact]
	public void Names_differ_by_user_and_data_folder_and_hide_both()
	{
		var a = SingleInstance.NameFor(@"PC\ana", @"C:\Users\ana\AppData\Local\MdViewerr");
		Assert.Equal(a, SingleInstance.NameFor(@"PC\ana", @"c:\users\ana\appdata\local\mdviewerr\"[..^1]));
		Assert.NotEqual(a, SingleInstance.NameFor(@"PC\ben", @"C:\Users\ana\AppData\Local\MdViewerr"));
		Assert.NotEqual(a, SingleInstance.NameFor(@"PC\ana", @"C:\Temp\mdv-e2e\run\data")); // a test instance is separate
		Assert.DoesNotContain("ana", a, StringComparison.OrdinalIgnoreCase);
		Assert.StartsWith("MdViewerr-", a);
	}

	[Fact]
	public async Task The_first_window_receives_what_a_second_launch_sends()
	{
		var name = SingleInstance.NameFor("test", Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N")));
		using var first = new SingleInstance(name);
		Assert.True(first.IsFirst);
		var got = new TaskCompletionSource<string>();
		first.Listen(p => got.TrySetResult(p));
		var second = await Task.Run(() => { using var s = new SingleInstance(name); return s.IsFirst; }); // another thread, as another process would be
		Assert.False(second);
		Assert.True(await Task.Run(() => SingleInstance.Send(name, "C:\\notes\\plan.md\r\nC:\\evil.md")));
		Assert.Equal("C:\\notes\\plan.mdC:\\evil.md", await got.Task.WaitAsync(TimeSpan.FromSeconds(5))); // one line only: no second path
		Assert.False(SingleInstance.Send(SingleInstance.NameFor("nobody", "x"), "a.md", 200)); // nobody listening: false, no hang
	}
}
