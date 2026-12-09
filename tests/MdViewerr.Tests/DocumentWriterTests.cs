using System.Collections.Concurrent;
using System.Text;
using MdViewerr.Bridge;
using MdViewerr.Services;

namespace MdViewerr.Tests;

// Task 91: SumiMD's only write path.
public sealed class DocumentWriterTests : IDisposable
{
	readonly string _dir = Directory.CreateTempSubdirectory("mdv-write-").FullName;
	string P(string name) => Path.Combine(_dir, name);

	public void Dispose()
	{
		foreach (var f in Directory.EnumerateFiles(_dir)) File.SetAttributes(f, FileAttributes.Normal);
		Directory.Delete(_dir, recursive: true);
	}

	static DocumentWriterTests() => Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);

	public static TheoryData<string, byte[]> Formats()
	{
		const string text = "# 標題\r\n\r\nline one\nline two\r\n文字 text\n";
		Encoding E(int cp) => Encoding.GetEncoding(cp);
		return new()
		{
			{ "utf8", new UTF8Encoding(false).GetBytes(text) },
			{ "utf8-bom", [.. new UTF8Encoding(true).GetPreamble(), .. new UTF8Encoding(false).GetBytes(text)] },
			{ "utf16le-bom", [.. Encoding.Unicode.GetPreamble(), .. Encoding.Unicode.GetBytes(text)] },
			{ "utf16be-bom", [.. Encoding.BigEndianUnicode.GetPreamble(), .. Encoding.BigEndianUnicode.GetBytes(text)] },
			{ "utf16le", Encoding.Unicode.GetBytes(text) },
			{ "big5", E(950).GetBytes(text) },
			{ "gb18030", E(54936).GetBytes("# 标题\r\n\r\n简体 text\n") },
		};
	}

	[Theory, MemberData(nameof(Formats))]
	public void Saving_the_same_text_keeps_every_byte(string name, byte[] original)
	{
		var path = P(name + ".md");
		File.WriteAllBytes(path, original);
		var (text, _) = DocumentLoader.Decode(original);
		Assert.Equal(SaveOutcome.Saved, DocumentWriter.Save(path, text, text).Outcome);
		Assert.Equal(original, File.ReadAllBytes(path));
	}

	[Theory, MemberData(nameof(Formats))]
	public void An_edit_keeps_encoding_bom_and_the_other_line_endings(string name, byte[] original)
	{
		var path = P(name + ".md");
		File.WriteAllBytes(path, original);
		var (text, cp) = DocumentLoader.Decode(original);
		var edited = text.Replace("text", "TEXT");
		Assert.Equal(SaveOutcome.Saved, DocumentWriter.Save(path, text, edited).Outcome);
		var bytes = File.ReadAllBytes(path);
		Assert.Equal((edited, cp), DocumentLoader.Decode(bytes));
		var pre = Encoding.GetEncoding(cp).GetPreamble();
		Assert.Equal(original.AsSpan().StartsWith(pre) && pre.Length > 0, bytes.AsSpan().StartsWith(pre) && pre.Length > 0);
	}

	[Fact]
	public void A_file_changed_on_disk_is_not_overwritten()
	{
		var path = P("c.md");
		File.WriteAllText(path, "agent wrote this\n");
		Assert.Equal(SaveOutcome.Conflict, DocumentWriter.Save(path, "what I loaded\n", "my edit\n").Outcome);
		Assert.Equal("agent wrote this\n", File.ReadAllText(path));
	}

	[Fact]
	public void A_read_only_file_is_refused()
	{
		var path = P("ro.md");
		File.WriteAllText(path, "a\n");
		File.SetAttributes(path, FileAttributes.ReadOnly);
		Assert.Equal(SaveOutcome.ReadOnly, DocumentWriter.Save(path, "a\n", "b\n").Outcome);
		Assert.Equal("a\n", File.ReadAllText(path));
	}

	[Fact]
	public void A_character_the_encoding_cannot_hold_saves_nothing()
	{
		var path = P("big5.md");
		var big5 = Encoding.GetEncoding(950);
		File.WriteAllBytes(path, big5.GetBytes("中文\n"));
		var r = DocumentWriter.Save(path, "中文\n", "中文 😀\n", 950);
		Assert.Equal(SaveOutcome.Unencodable, r.Outcome);
		Assert.Equal("😀", r.Detail);
		Assert.Equal(big5.GetBytes("中文\n"), File.ReadAllBytes(path));
	}

	[Fact]
	public void No_temp_file_is_left_behind()
	{
		var path = P("t.md");
		File.WriteAllText(path, "a\n");
		DocumentWriter.Save(path, "a\n", "b\n");
		Assert.Equal(["t.md"], Directory.EnumerateFiles(_dir).Select(Path.GetFileName));
	}

	[Fact]
	public void The_watcher_does_not_report_our_own_save_but_still_reports_the_next_outside_write()
	{
		var path = P("w.md");
		File.WriteAllText(path, "# v1\n");
		var reloads = new BlockingCollection<string>();
		using var w = new DocumentWatcher(new LoadDocument(path, "# v1\n"), d => reloads.Add(d.Markdown), debounceMs: 100);
		Assert.Equal(SaveOutcome.Saved, w.WriteThrough("# mine\n", () => DocumentWriter.Save(path, "# v1\n", "# mine\n")).Outcome);
		Assert.False(reloads.TryTake(out var unexpected, 700), $"own save reported: {unexpected}");
		Assert.True(w.QuietMs < 2000); // the replace was seen: a save right now would be refused as "being written"
		File.WriteAllText(path, "# agent\n");
		Assert.True(reloads.TryTake(out var next, 3000));
		Assert.Equal("# agent\n", next);
	}

	[Fact]
	public void Rebase_applies_the_users_edit_to_a_pending_baseline()
	{
		const string baseline = "# Plan\n\nGoal: ship it.\n\nSteps: one.\n";
		const string old = "# Plan\n\nGoal: ship it.\n\nSteps: one, two.\n"; // the agent added ", two"
		const string mine = "# Plan\n\nGoal: ship it today.\n\nSteps: one, two.\n"; // the user edited the goal
		Assert.Equal("# Plan\n\nGoal: ship it today.\n\nSteps: one.\n", DocumentWriter.Rebase(baseline, old, mine));
	}

	[Fact]
	public void Rebase_gives_up_when_the_edit_touches_what_the_agent_changed_or_is_ambiguous()
	{
		Assert.Null(DocumentWriter.Rebase("Steps: one.\n", "Steps: one, two.\n", "Steps: one, two, three.\n"));
		Assert.Null(DocumentWriter.Rebase("x\nx\n", "x\n", "y\n")); // "x\n" twice in the baseline
		Assert.Equal("same\n", DocumentWriter.Rebase("same\n", "a\n", "a\n"));
	}
}
