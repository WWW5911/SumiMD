using System.Text;

namespace MdViewerr.Services;

public enum SaveOutcome { Saved, Conflict, ReadOnly, Unencodable, Busy, Off, Failed }

/// <param name="Detail">Unencodable: the character; Failed: the runtime's reason.</param>
public sealed record SaveResult(SaveOutcome Outcome, string? Detail = null);

/// <summary>
/// Task 91: the one way SuzuriMD writes a Markdown file (editing, Phase 11). Pure System.IO (test-linked).
/// The caller passes the document's own path (the host holds it; a path never comes from the page), the text it last
/// loaded and the new text. The new text is written byte for byte in the file's current encoding, with its BOM if it
/// had one; line endings are the text's own (the engine keeps them).
/// </summary>
public static class DocumentWriter
{
	/// <summary>
	/// Refuses when the file on disk is no longer <paramref name="expected"/> (someone else wrote it), when it's
	/// read-only, or when a character can't be written in its encoding (never a silent "?"). Writes a temp file in the
	/// same folder, then renames it over the original in one step: a reader sees the old file or the new one, never half
	/// of each and never no file (File.Replace left the name missing for a moment; Task 97's e2e caught it). The
	/// attributes and creation time are carried over; the ACL is the folder's, as for any new file there.
	/// ponytail: check-then-replace isn't atomic (an agent writing in that millisecond loses to us); the host also
	/// refuses while the file is being written (Task 75's burst), which covers agents in practice. Replacing also
	/// turns a symlink or hard link into a plain file; add a direct write if someone keeps notes behind links.
	/// </summary>
	public static SaveResult Save(string path, string expected, string text, int? codePage = null)
	{
		try
		{
			if ((File.GetAttributes(path) & FileAttributes.ReadOnly) != 0) return new(SaveOutcome.ReadOnly);
			byte[] bytes;
			using (var s = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
			using (var m = new MemoryStream()) { s.CopyTo(m); bytes = m.ToArray(); }
			var (current, cp) = DocumentLoader.Decode(bytes, codePage);
			if (current != expected) return new(SaveOutcome.Conflict);

			var enc = cp == 65001 ? new UTF8Encoding(false, true)
				: Encoding.GetEncoding(cp, EncoderFallback.ExceptionFallback, DecoderFallback.ExceptionFallback);
			var preamble = Encoding.GetEncoding(cp).GetPreamble();
			var bom = preamble.Length > 0 && bytes.AsSpan().StartsWith(preamble);
			byte[] body;
			try { body = enc.GetBytes(text); }
			catch (EncoderFallbackException e) { return new(SaveOutcome.Unencodable, e.CharUnknown != '\0' ? e.CharUnknown.ToString() : $"{e.CharUnknownHigh}{e.CharUnknownLow}"); }

			var temp = Path.Combine(Path.GetDirectoryName(Path.GetFullPath(path))!, "." + Path.GetFileName(path) + ".sumi-save");
			try
			{
				using (var o = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None))
				{
					if (bom) o.Write(preamble);
					o.Write(body);
					o.Flush(true);
				}
				File.SetAttributes(temp, File.GetAttributes(path));
				File.SetCreationTimeUtc(temp, File.GetCreationTimeUtc(path));
				File.Move(temp, path, overwrite: true);
			}
			finally { try { File.Delete(temp); } catch (Exception e) when (e is IOException or UnauthorizedAccessException) { } }
			return new(SaveOutcome.Saved);
		}
		catch (UnauthorizedAccessException) { return new(SaveOutcome.ReadOnly); }
		catch (Exception e) when (e is IOException) { return new(SaveOutcome.Failed, e.Message); }
	}

	/// <summary>Why a save didn't happen, in words a beginner understands (Task 54).</summary>
	public static string Explain(SaveResult r) => r.Outcome switch
	{
		SaveOutcome.Conflict => L.T("The file changed on disk since you opened it, so your edit wasn't saved."),
		SaveOutcome.ReadOnly => L.T("Windows didn't let SuzuriMD save this file. It may be read-only."),
		SaveOutcome.Unencodable => L.T("“{char}” can't be saved in this file's encoding, so nothing was saved.", ("char", r.Detail)),
		SaveOutcome.Busy => L.T("The file is still being written. Save again when it has stopped."),
		SaveOutcome.Off => L.T("Editing is off. Turn it on in Settings > Editing."),
		_ => L.T("The file couldn't be saved. ({reason})", ("reason", r.Detail)),
	};

	/// <summary>
	/// The user saved <paramref name="new"/> over <paramref name="old"/> while a review was pending against
	/// <paramref name="baseline"/>: apply the same edit to the baseline, so the user's own words don't show as a change.
	/// The edited span (old and new minus their common prefix and suffix) is found in the baseline by the span plus 40, 20 or
	/// 10 characters either side; it must occur exactly once. Otherwise null: the baseline stays and the edit shows.
	/// </summary>
	public static string? Rebase(string baseline, string old, string @new)
	{
		int p = 0, max = Math.Min(old.Length, @new.Length);
		while (p < max && old[p] == @new[p]) p++;
		int s = 0;
		while (s < max - p && old[^(s + 1)] == @new[^(s + 1)]) s++;
		if (p == old.Length && p == @new.Length) return baseline; // nothing changed
		foreach (var k in (int[])[40, 20, 10]) // the context may reach into what the agent changed: shorter is tried next
		{
			int l = Math.Max(0, p - k), r = Math.Min(old.Length, old.Length - s + k);
			var needle = old[l..r];
			var at = baseline.IndexOf(needle, StringComparison.Ordinal);
			if (at < 0) continue;
			if (baseline.IndexOf(needle, at + 1, StringComparison.Ordinal) >= 0) return null; // ambiguous: shorter only worse
			var start = at + (p - l);
			return baseline[..start] + @new[p..^s] + baseline[(start + (old.Length - s - p))..];
		}
		return null;
	}
}
