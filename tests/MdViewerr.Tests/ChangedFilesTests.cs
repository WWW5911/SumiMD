using MdViewerr.Services;

namespace MdViewerr.Tests;

[Collection("language")] // StringsTests switches the static language; never alongside a test that reads it
public sealed class ChangedFilesTests : IDisposable
{
	readonly string _root = Directory.CreateTempSubdirectory("mdv-changed-").FullName;
	public void Dispose() { try { Directory.Delete(_root, true); } catch (IOException) { } }

	string Doc(string rel, string text, DateTime? at = null)
	{
		var p = Path.GetFullPath(Path.Combine(_root, rel)); // as the app keys them
		Directory.CreateDirectory(Path.GetDirectoryName(p)!);
		File.WriteAllText(p, text);
		if (at is { } t) File.SetLastWriteTimeUtc(p, t);
		return p;
	}

	[Fact]
	public void Lists_files_that_differ_from_what_was_read_or_were_written_while_open_newest_first()
	{
		var now = DateTime.UtcNow;
		var current = Doc("plan.md", "# Plan");
		var readme = Doc("README.md", "# Readme\n\nnew line\nkept", now.AddMinutes(-3));
		var same = Doc("docs/same.md", "# Same", now.AddMinutes(-2));
		var fresh = Doc("docs/fresh.md", "# Fresh");
		var never = Doc("docs/never.md", "# Never read, never written while open");
		Doc("node_modules/pkg/readme.md", "# skipped");
		var baselines = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
		{
			[readme] = "# Readme\n\nold line\nkept",
			[same] = "# Same",
			[current] = "# Old plan",
		};
		var written = new Dictionary<string, DateTime>(StringComparer.OrdinalIgnoreCase) { [fresh] = now };

		var list = ChangedFiles.Find(_root, current, f => baselines.GetValueOrDefault(f), written, RelatedFiles.TryRead);

		Assert.Equal(["docs/fresh.md", "README.md"], list.Select(e => e.Label)); // the current document and unchanged files left out
		Assert.Equal("new to you", list[0].Detail);
		Assert.Equal("+1 −1", list[1].Detail);
		Assert.All(list, e => Assert.Equal("changed", e.Kind));
		Assert.DoesNotContain(list, e => e.Path == never);
	}

	[Theory]
	[InlineData("a\nb\nc", "a\nb\nc\nd", "+1")]
	[InlineData("a\nb\nc", "a\nc", "−1")]
	[InlineData("a\r\nb", "a\nb", "changed")] // line endings only
	[InlineData("a\n\nb", "a\nb\n\n", "changed")] // blank lines don't count
	public void Counts_lines_added_and_removed(string old, string now, string expected) =>
		Assert.Equal(expected, ChangedFiles.Counts(old, now));
}
