using System.Text;
using MdViewerr.Services;

namespace MdViewerr.Tests;

public sealed class DocumentLoaderTests : IDisposable
{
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
}
