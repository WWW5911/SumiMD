using System.Text;
using MdViewerr.Bridge;

namespace MdViewerr.Services;

// Pure System.IO (no MAUI types) so the test project can link this file directly.
public static class DocumentLoader
{
	public static readonly string[] Extensions = [".md", ".markdown", ".mdown", ".mkd", ".txt"];

	static DocumentLoader() => Encoding.RegisterProvider(CodePagesEncodingProvider.Instance); // in-box: CP950 / 936 / 932 / 54936

	/// <summary>"Reopen with encoding…" (Task 50): the encodings a user can force.</summary>
	public static readonly (string Name, int CodePage)[] Choices =
		[("UTF-8", 65001), ("Big5", 950), ("GB18030", 54936), ("Shift-JIS", 932), ("UTF-16 LE", 1200), ("UTF-16 BE", 1201)];

	/// <summary>Why a file couldn't be opened, in words a beginner understands (Task 54) — never the runtime's own text alone.</summary>
	public static string Explain(Exception e) => e switch
	{
		NotTextException => L.T("This doesn't look like a text file. MdViewerr opens Markdown and plain text files."),
		FileNotFoundException or DirectoryNotFoundException => L.T("This file isn't there any more. It may have been moved, renamed or deleted."),
		UnauthorizedAccessException => L.T("Windows didn't let MdViewerr read this file."),
		IOException io when (io.HResult & 0xFFFF) is 32 or 33 => L.T("Another program is using this file. Try again in a moment."), // sharing / lock violation
		_ => L.T("The file couldn't be read. ({reason})", ("reason", e.Message)),
	};

	public static string NameOf(int codePage) =>
		Choices.FirstOrDefault(c => c.CodePage == codePage).Name ?? (codePage == 12000 ? "UTF-32 LE" : codePage == 12001 ? "UTF-32 BE" : $"CP{codePage}");

	/// <summary>
	/// Reads a Markdown file and decodes it (<see cref="Decode"/>); a BOM is STRIPPED, so it can't hide a leading
	/// "# heading" from the parser. Line endings are preserved — the engine's block source ranges point into this exact
	/// text. <see cref="LoadDocument.Encoding"/> names the encoding when it isn't UTF-8 (the title bar shows it).
	/// Opened with full sharing: File.ReadAllText denies writers while it reads, so an editor saving
	/// at that moment got a sharing violation (found by the watcher burst test, ~1 run in 5).
	/// </summary>
	public static async Task<LoadDocument> ReadAsync(string path, int? codePage = null, CancellationToken ct = default)
	{
		await using var stream = new FileStream(path, FileMode.Open, FileAccess.Read,
			FileShare.ReadWrite | FileShare.Delete, 4096, FileOptions.Asynchronous | FileOptions.SequentialScan);
		using var buffer = new MemoryStream();
		await stream.CopyToAsync(buffer, ct);
		var (text, cp) = Decode(buffer.GetBuffer().AsSpan(0, (int)buffer.Length), codePage);
		if (codePage is null && LooksBinary(text)) throw new NotTextException(path);
		return new(path, text, Encoding: cp == 65001 ? null : NameOf(cp));
	}

	/// <summary>
	/// Task 50: the user's choice if any; else BOM → UTF-16 without BOM (NUL pattern) → strict UTF-8 → the best of
	/// Big5 / GB18030 / Shift-JIS by how much of the text is common CJK (a wrong code page decodes to rare characters).
	/// </summary>
	public static (string Text, int CodePage) Decode(ReadOnlySpan<byte> b, int? codePage = null)
	{
		if (codePage is int forced) return (Encoding.GetEncoding(forced).GetString(b).TrimStart('﻿'), forced);
		if (b.StartsWith((byte[])[0xEF, 0xBB, 0xBF])) return (Encoding.UTF8.GetString(b[3..]), 65001);
		if (b.StartsWith((byte[])[0xFF, 0xFE, 0, 0])) return (Encoding.UTF32.GetString(b[4..]), 12000);
		if (b.StartsWith((byte[])[0, 0, 0xFE, 0xFF])) return (new UTF32Encoding(true, false).GetString(b[4..]), 12001);
		if (b.StartsWith((byte[])[0xFF, 0xFE])) return (Encoding.Unicode.GetString(b[2..]), 1200);
		if (b.StartsWith((byte[])[0xFE, 0xFF])) return (Encoding.BigEndianUnicode.GetString(b[2..]), 1201);
		if (Utf16WithoutBom(b) is int u) return (Encoding.GetEncoding(u).GetString(b), u);
		if (Strict(65001, b) is { } utf8) return (utf8, 65001);
		(string Text, int CodePage, int Score)? best = null;
		foreach (var cp in (int[])[950, 54936, 932]) // ties keep the earlier: Big5 first (the expected legacy file here)
		{
			if (Strict(cp, b) is not { } text) continue;
			var score = CommonScore(text);
			if (best is null || score > best.Value.Score) best = (text, cp, score);
		}
		return best is { } w ? (w.Text, w.CodePage) : (Encoding.GetEncoding(950).GetString(b), 950);
	}

	/// <summary>
	/// Task 55: an image, archive or program renamed .md decodes (always as UTF-16: compressed bytes hold NULs) to
	/// control characters, U+FFFD, lone surrogates and private-use characters — 13–24 % of the text for PNG / ZIP /
	/// EXE / WOFF2 samples, 0 % for real text. Over 5 % of the first 64K characters (and more than 16): not text.
	/// </summary>
	public static bool LooksBinary(string text)
	{
		var n = Math.Min(text.Length, 65536);
		int hard = 0, icons = 0;
		for (var i = 0; i < n; i++)
		{
			var c = text[i];
			if ((c < ' ' && c is not ('\t' or '\n' or '\r' or '\f' or '\u001B')) || c == '\uFFFD' || char.IsSurrogate(c)) hard++;
			else if (c is >= '\uE000' and <= '\uF8FF') icons++; // private use: icon fonts in real notes, ~10 % of binary
		}
		// Control characters (bar ESC: coloured logs) / U+FFFD are near zero in any text, so a few in a tiny file count (a 69-byte PNG: 11 of 35);
		// private-use characters only in bulk.
		return (hard > 2 && hard * 20 > n) || (hard + icons > 16 && (hard + icons) * 20 > n);
	}

	static string? Strict(int codePage, ReadOnlySpan<byte> b)
	{
		try { return Encoding.GetEncoding(codePage, EncoderFallback.ExceptionFallback, DecoderFallback.ExceptionFallback).GetString(b); }
		catch (DecoderFallbackException) { return null; }
	}

	/// <summary>
	/// 8-bit text has no NULs, so NULs in the first 4 KB mean UTF-16 (ASCII — newlines, "#", spaces — has a zero high
	/// byte); mostly at odd offsets = LE, even = BE. (A CJK char's own zero byte, e.g. U+4E00, is the minority.)
	/// </summary>
	static int? Utf16WithoutBom(ReadOnlySpan<byte> b)
	{
		var n = Math.Min(b.Length, 4096) & ~1;
		int even = 0, odd = 0;
		for (int i = 0; i < n; i += 2) { if (b[i] == 0) even++; if (b[i + 1] == 0) odd++; }
		if (even + odd < 2 || even == odd) return null;
		return odd > even ? 1200 : 1201;
	}

	// The most frequent Chinese characters (Traditional and Simplified forms), kana and fullwidth punctuation.
	// ponytail: a frequency list, not a statistical model; enough to tell Big5 / GB / Shift-JIS apart in real prose.
	const string Common = "的一是不了在人有我他這这個个們们中來来上大為为和國国地到以說说時时要就出會会可也你對对生能而子那得於于著着下自之年過过發发後后作裡里用道行所然家種种事成方多經经麼么去法學学如都同現现當当沒没動动面起看定天分還还進进好小部其些主樣样理心她本前開开但因只從从想實实日本語文字的問题題用設设資资料數数據据";

	static int CommonScore(string text)
	{
		int score = 0;
		foreach (var c in text)
			if (c is >= '぀' and <= 'ヿ' || c is '，' or '。' or '、' or '「' or '」' or '：' or '；' or '？' or '！' or '（' or '）' || Common.Contains(c))
				score++;
		return score;
	}
}

/// <summary>
/// "Reopen with encoding…" choices, remembered per file (Task 50): <c>codepage\tpath</c> lines in <c>encodings.txt</c>
/// under the app's data folder. Pure System.IO (test-linked).
/// </summary>
public sealed class EncodingChoices(string file)
{
	public static string DefaultFile() => Path.Combine(Path.GetDirectoryName(RecentFiles.DefaultFile())!, "encodings.txt");

	Dictionary<string, int> Load()
	{
		var map = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
		try
		{
			foreach (var line in File.ReadAllLines(file))
				if (line.Split('\t', 2) is [var cp, var path] && int.TryParse(cp, out var n)) map[path] = n;
		}
		catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
		return map;
	}

	public int? Get(string path) => Load().TryGetValue(Path.GetFullPath(path), out var cp) ? cp : null;

	/// <summary>Remembers <paramref name="codePage"/> for the file; null forgets it (back to auto-detect).</summary>
	public void Set(string path, int? codePage)
	{
		var map = Load();
		if (codePage is int cp) map[Path.GetFullPath(path)] = cp; else map.Remove(Path.GetFullPath(path));
		Directory.CreateDirectory(Path.GetDirectoryName(file)!);
		File.WriteAllLines(file, map.Select(kv => $"{kv.Value}\t{kv.Key}"));
	}
}

/// <summary>Task 55: the file's bytes aren't text (<see cref="DocumentLoader.LooksBinary"/>). An IOException, so every
/// read path that already handles unreadable files (open, live reload, embeds) handles this one too.</summary>
public sealed class NotTextException(string path) : IOException($"{Path.GetFileName(path)} isn't a text file.");
