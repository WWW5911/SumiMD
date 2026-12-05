using System.Text;
using MdViewerr.Services;

namespace MdViewerr.Tests;

public sealed class DocumentLoaderTests : IDisposable
{
	static DocumentLoaderTests() => Encoding.RegisterProvider(CodePagesEncodingProvider.Instance); // the fixtures' own encoders
	readonly string _path = Path.Combine(Path.GetTempPath(), $"mdv-{Guid.NewGuid():N}.md");

	public void Dispose() => File.Delete(_path);

	[Fact]
	public async Task Utf8_bom_is_stripped_so_a_leading_heading_still_parses()
	{
		File.WriteAllText(_path, "# Title\n", new UTF8Encoding(encoderShouldEmitUTF8Identifier: true));

		var doc = await DocumentLoader.ReadAsync(_path);

		Assert.StartsWith("# Title", doc.Markdown); // no ﻿ in front
	}

	[Fact]
	public async Task Crlf_line_endings_are_preserved_exactly()
	{
		File.WriteAllText(_path, "# T\r\n\r\npara\r\n", new UTF8Encoding(false));

		var doc = await DocumentLoader.ReadAsync(_path);

		Assert.Equal("# T\r\n\r\npara\r\n", doc.Markdown); // engine source ranges index this text
	}

	[Fact]
	public async Task Utf8_cjk_text_round_trips_and_path_is_kept()
	{
		File.WriteAllText(_path, "# 標題\n\n繁體中文段落。\n", new UTF8Encoding(false));

		var doc = await DocumentLoader.ReadAsync(_path);

		Assert.Equal("# 標題\n\n繁體中文段落。\n", doc.Markdown);
		Assert.Equal(_path, doc.Path);
	}

	[Fact]
	public async Task Utf16_bom_files_are_decoded()
	{
		File.WriteAllText(_path, "# 標題\n", Encoding.Unicode); // UTF-16 LE with BOM

		var doc = await DocumentLoader.ReadAsync(_path);

		Assert.Equal("# 標題\n", doc.Markdown);
	}

	[Fact]
	public async Task Missing_file_throws_IOException_which_the_page_renders_as_an_error() =>
		await Assert.ThrowsAnyAsync<IOException>(() => DocumentLoader.ReadAsync(_path + ".missing"));

	// Task 50: legacy encodings. Realistic prose (a short sample is what the frequency score sees in practice).
	const string Tc = "# 會議紀錄\n\n這是一份用 Big5 存檔的文件，我們在會議中決定了下一步的工作。\r\n請大家看完後回覆。\n";
	const string Sc = "# 会议记录\n\n这是一份用 GB18030 存档的文件，我们在会议中决定了下一步的工作。\n请大家看完后回复。\n";
	const string Ja = "# 議事録\n\nこれは Shift-JIS で保存された文書です。次の作業について話し合いました。\n";

	static (string, int) Decode(string text, int codePage) => DocumentLoader.Decode(Encoding.GetEncoding(codePage).GetBytes(text));

	[Fact]
	public void Legacy_code_pages_are_detected_and_decoded_exactly()
	{
		Assert.Equal((Tc, 950), Decode(Tc, 950)); // CRLF kept: source ranges and the editor line stay exact
		Assert.Equal((Sc, 54936), Decode(Sc, 54936));
		Assert.Equal((Ja, 932), Decode(Ja, 932));
	}

	[Fact]
	public void Utf8_wins_when_valid_and_utf16_without_bom_is_recognised()
	{
		Assert.Equal((Tc, 65001), DocumentLoader.Decode(Encoding.UTF8.GetBytes(Tc)));
		Assert.Equal(("# Notes\n", 65001), DocumentLoader.Decode("# Notes\n"u8)); // ASCII is UTF-8
		Assert.Equal((Tc, 1200), DocumentLoader.Decode(Encoding.Unicode.GetBytes(Tc)));
		Assert.Equal((Tc, 1201), DocumentLoader.Decode(Encoding.BigEndianUnicode.GetBytes(Tc)));
	}

	[Fact]
	public async Task A_forced_encoding_wins_and_names_itself()
	{
		File.WriteAllBytes(_path, Encoding.GetEncoding(54936).GetBytes(Sc));
		var auto = await DocumentLoader.ReadAsync(_path);
		Assert.Equal(("GB18030", Sc), (auto.Encoding, auto.Markdown));
		var forced = await DocumentLoader.ReadAsync(_path, 950);
		Assert.Equal("Big5", forced.Encoding);
		Assert.NotEqual(Sc, forced.Markdown);
		Assert.Null((await DocumentLoader.ReadAsync(_path, 65001)).Encoding); // UTF-8 isn't announced
	}

	[Fact]
	public void Encoding_choices_are_remembered_per_file_and_forgotten()
	{
		var file = Path.Combine(Path.GetTempPath(), $"mdv-enc-{Guid.NewGuid():N}", "encodings.txt");
		try
		{
			var store = new EncodingChoices(file);
			Assert.Null(store.Get(_path));
			store.Set(_path, 932);
			store.Set(_path + "2", 950);
			Assert.Equal(932, new EncodingChoices(file).Get(_path.ToUpperInvariant()));
			store.Set(_path, null);
			Assert.Null(store.Get(_path));
			Assert.Equal(950, store.Get(_path + "2"));
		}
		finally { Directory.Delete(Path.GetDirectoryName(file)!, true); }
	}

	[Fact]
	public async Task Live_reload_keeps_the_forced_encoding()
	{
		File.WriteAllBytes(_path, Encoding.GetEncoding(950).GetBytes("# 一\n"));
		var first = await DocumentLoader.ReadAsync(_path, 950);
		var got = new TaskCompletionSource<string>();
		using var watcher = new DocumentWatcher(first, d => got.TrySetResult(d.Markdown), 50, () => 950);
		File.WriteAllBytes(_path, Encoding.GetEncoding(950).GetBytes("# 二\n"));
		Assert.Equal("# 二\n", await got.Task.WaitAsync(TimeSpan.FromSeconds(5)));
	}

	[Fact]
	public async Task Failures_are_explained_in_plain_words_never_the_runtime_text_alone()
	{
		var missing = await Assert.ThrowsAnyAsync<IOException>(() => DocumentLoader.ReadAsync(Path.Combine(Path.GetTempPath(), $"mdv-{Guid.NewGuid():N}", "gone.md")));
		Assert.Equal("This file isn't there any more. It may have been moved, renamed or deleted.", DocumentLoader.Explain(missing));
		File.WriteAllText(_path, "# x");
		using (new FileStream(_path, FileMode.Open, FileAccess.ReadWrite, FileShare.None))
		{
			var locked = await Assert.ThrowsAnyAsync<IOException>(() => DocumentLoader.ReadAsync(_path));
			Assert.Equal("Another program is using this file. Try again in a moment.", DocumentLoader.Explain(locked));
		}
		Assert.Equal("Windows didn't let MdViewerr read this file.", DocumentLoader.Explain(new UnauthorizedAccessException("Access denied.")));
		Assert.Equal("The file couldn't be read. (disk on fire)", DocumentLoader.Explain(new IOException("disk on fire")));
	}

	[Fact]
	public async Task A_binary_file_renamed_md_is_refused_as_not_text_never_shown_as_garbage()
	{
		var png = new byte[4096];
		new Random(7).NextBytes(png); // compressed image data: random bytes
		((byte[])[0x89, (byte)'P', (byte)'N', (byte)'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D]).CopyTo(png, 0);
		File.WriteAllBytes(_path, png);

		var e = await Assert.ThrowsAsync<NotTextException>(() => DocumentLoader.ReadAsync(_path));
		Assert.StartsWith("This doesn't look like a text file.", DocumentLoader.Explain(e));
		await DocumentLoader.ReadAsync(_path, 1201); // a forced encoding is the user's call: no refusal
	}

	[Theory]
	[InlineData("# Title\n\nPlain prose with a tab\tand a form feed\f.\n")]
	[InlineData("# 標題\n\n一二三，中文段落。\n")]
	[InlineData("# \uF120 Nerd Font icons \uE0A0 in a README\n")] // private-use characters, a few
	public void Real_text_is_not_binary(string text)
	{
		Assert.False(DocumentLoader.LooksBinary(text));
		Assert.False(DocumentLoader.LooksBinary(Encoding.Unicode.GetString(Encoding.Unicode.GetBytes(text))));
	}
}
