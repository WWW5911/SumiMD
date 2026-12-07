using System.Diagnostics;
using System.Text;
using MdViewerr.Bridge;

namespace MdViewerr.Services;

/// <summary>
/// Task 45: the file's text in an earlier commit, for the review (Task 42's rendering). Read-only. Two sources, chosen
/// by the user (2026-12-07): the system's git.exe when installed, else LibGit2Sharp (bundled; nothing downloaded).
/// </summary>
public interface IGitSource
{
	string Kind { get; }
	/// <summary>The working tree root of the repository holding <paramref name="file"/>, or null.</summary>
	string? RepoRoot(string file);
	/// <summary>HEAD, then up to <paramref name="max"/> commits that touched the file (newest first), then other local branches.</summary>
	List<GitRevision> Revisions(string repo, string file, int max = 15);
	/// <summary>The file's bytes at <paramref name="id"/> (one of <see cref="Revisions"/>), or null if it isn't there.</summary>
	byte[]? Show(string repo, string id, string file);
}

public static class GitSources
{
	/// <summary>git.exe if installed (MDV_GIT: a path, or "none" to force the library — tests), else LibGit2Sharp, else null.</summary>
	public static IGitSource? Create()
	{
		var forced = Environment.GetEnvironmentVariable("MDV_GIT");
		if (forced != "none" && (forced is { Length: > 0 } ? File.Exists(forced) ? forced : null : GitExe.Find()) is { } exe) return new GitExe(exe);
		try { return new LibGit2Source(); }
		catch (Exception e) when (e is DllNotFoundException or TypeInitializationException or BadImageFormatException) { return null; }
	}

	/// <summary>The path relative to the repository, with forward slashes (what both git and libgit2 expect).</summary>
	public static string Relative(string repo, string file) => Path.GetRelativePath(repo, file).Replace('\\', '/');

	/// <summary>A local branch name we may hand to git: no option-like or control characters (git forbids most anyway).</summary>
	public static bool SafeRef(string name) => name.Length is > 0 and < 256 && !name.StartsWith('-') && !name.Any(char.IsControl);
}

/// <summary>The system's git.exe, started directly: ArgumentList (no shell), "--end-of-options", no prompts, no locks.</summary>
public sealed class GitExe(string exe) : IGitSource
{
	public string Kind => "git";

	public static string? Find()
	{
		foreach (var dir in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries))
		{
			try { var p = Path.Combine(dir.Trim('"'), "git.exe"); if (File.Exists(p)) return p; }
			catch (ArgumentException) { }
		}
		var pf = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Git", "cmd", "git.exe");
		return File.Exists(pf) ? pf : null;
	}

	(int Code, byte[] Out) Run(string cwd, params string[] args)
	{
		var info = new ProcessStartInfo(exe) { WorkingDirectory = cwd, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true };
		foreach (var a in args) info.ArgumentList.Add(a);
		info.Environment["GIT_TERMINAL_PROMPT"] = "0";
		info.Environment["GIT_OPTIONAL_LOCKS"] = "0";
		info.Environment["GIT_PAGER"] = "cat";
		try
		{
			using var p = Process.Start(info)!;
			using var ms = new MemoryStream();
			var copy = p.StandardOutput.BaseStream.CopyToAsync(ms);
			_ = p.StandardError.ReadToEndAsync();
			if (!p.WaitForExit(8000)) { try { p.Kill(true); } catch (InvalidOperationException) { } return (-1, []); }
			copy.Wait(2000);
			return (p.ExitCode, ms.ToArray());
		}
		catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException or IOException) { return (-1, []); }
	}

	string Text(string cwd, params string[] args) { var (c, o) = Run(cwd, args); return c == 0 ? Encoding.UTF8.GetString(o).Trim() : ""; }

	public string? RepoRoot(string file)
	{
		var dir = Path.GetDirectoryName(Path.GetFullPath(file));
		if (dir is null || !Directory.Exists(dir)) return null;
		var top = Text(dir, "rev-parse", "--show-toplevel");
		return top.Length > 0 ? Path.GetFullPath(top) : null;
	}

	public List<GitRevision> Revisions(string repo, string file, int max = 15)
	{
		var list = new List<GitRevision>();
		var rel = GitSources.Relative(repo, file);
		if (Text(repo, "rev-parse", "--verify", "--quiet", "HEAD").Length == 0) return list; // no commits yet
		list.Add(new GitRevision("HEAD", L.T("the last commit (HEAD)")));
		foreach (var line in Text(repo, "log", $"-n{max}", "--format=%H%x1f%h%x1f%s%x1f%ad", "--date=short", "--end-of-options", "HEAD", "--", rel).Split('\n', StringSplitOptions.RemoveEmptyEntries))
		{
			var f = line.Split('\x1f');
			if (f.Length == 4) list.Add(new GitRevision(f[0], $"{f[1]} · {Short(f[2])} · {f[3]}"));
		}
		var current = Text(repo, "rev-parse", "--abbrev-ref", "HEAD");
		foreach (var b in Text(repo, "for-each-ref", "--format=%(refname:short)", "refs/heads").Split('\n', StringSplitOptions.RemoveEmptyEntries))
			if (b != current && GitSources.SafeRef(b)) list.Add(new GitRevision("branch:" + b, L.T("branch {name}", ("name", b))));
		return list;
	}

	public byte[]? Show(string repo, string id, string file)
	{
		var rev = id.StartsWith("branch:") ? "refs/heads/" + id[7..] : id;
		if (id.StartsWith("branch:") && !GitSources.SafeRef(id[7..])) return null;
		var (code, bytes) = Run(repo, "show", "--no-textconv", "--end-of-options", $"{rev}:{GitSources.Relative(repo, file)}");
		return code == 0 ? bytes : null;
	}

	internal static string Short(string s) => s.Length > 60 ? s[..59] + "…" : s;
}

/// <summary>LibGit2Sharp (bundled): the same answers without git installed.</summary>
public sealed class LibGit2Source : IGitSource
{
	public LibGit2Source() => _ = LibGit2Sharp.GlobalSettings.Version; // loads the native library now (or throws)

	public string Kind => "libgit2";

	public string? RepoRoot(string file)
	{
		try
		{
			var git = LibGit2Sharp.Repository.Discover(Path.GetDirectoryName(Path.GetFullPath(file)));
			if (git is null) return null;
			using var r = new LibGit2Sharp.Repository(git);
			return r.Info.WorkingDirectory is { } w ? Path.GetFullPath(w) : null;
		}
		catch (LibGit2Sharp.LibGit2SharpException) { return null; }
	}

	public List<GitRevision> Revisions(string repo, string file, int max = 15)
	{
		var list = new List<GitRevision>();
		try
		{
			using var r = new LibGit2Sharp.Repository(repo);
			if (r.Head.Tip is null) return list;
			list.Add(new GitRevision("HEAD", L.T("the last commit (HEAD)")));
			foreach (var e in r.Commits.QueryBy(GitSources.Relative(repo, file)).Take(max))
				list.Add(new GitRevision(e.Commit.Sha, $"{e.Commit.Sha[..7]} · {GitExe.Short(e.Commit.MessageShort)} · {e.Commit.Author.When:yyyy-MM-dd}"));
			foreach (var b in r.Branches.Where(b => !b.IsRemote && !b.IsCurrentRepositoryHead && GitSources.SafeRef(b.FriendlyName)))
				list.Add(new GitRevision("branch:" + b.FriendlyName, L.T("branch {name}", ("name", b.FriendlyName))));
		}
		catch (LibGit2Sharp.LibGit2SharpException) { }
		return list;
	}

	public byte[]? Show(string repo, string id, string file)
	{
		try
		{
			using var r = new LibGit2Sharp.Repository(repo);
			var commit = id == "HEAD" ? r.Head.Tip
				: id.StartsWith("branch:") ? (GitSources.SafeRef(id[7..]) ? r.Branches[id[7..]]?.Tip : null) // same rule as git.exe
				: r.Lookup(id) as LibGit2Sharp.Commit;
			if (commit?[GitSources.Relative(repo, file)]?.Target is not LibGit2Sharp.Blob blob) return null;
			using var s = blob.GetContentStream();
			using var ms = new MemoryStream();
			s.CopyTo(ms);
			return ms.ToArray();
		}
		catch (LibGit2Sharp.LibGit2SharpException) { return null; }
	}
}
