using System.Diagnostics;
using System.Text;
using MdViewerr.Services;

namespace MdViewerr.Tests;

/// <summary>
/// Task 45: the file's text at an earlier commit, from git.exe and from LibGit2Sharp alike, and nothing an attacker can
/// steer through a branch or file name. Each test builds its own repository in a temp folder (git.exe on PATH).
/// </summary>
public sealed class GitHistoryTests : IDisposable
{
	readonly string _repo = Path.Combine(Path.GetTempPath(), "mdv-git-" + Guid.NewGuid().ToString("N")[..8]);
	static readonly string? Exe = GitExe.Find();

	public GitHistoryTests() => Directory.CreateDirectory(_repo);

	public void Dispose()
	{
		foreach (var f in Directory.EnumerateFiles(_repo, "*", SearchOption.AllDirectories)) File.SetAttributes(f, FileAttributes.Normal); // .git objects are read-only
		Directory.Delete(_repo, true);
	}

	void Git(params string[] args)
	{
		var info = new ProcessStartInfo(Exe!) { WorkingDirectory = _repo, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true };
		foreach (var a in new[] { "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false" }.Concat(args)) info.ArgumentList.Add(a);
		using var p = Process.Start(info)!;
		p.StandardOutput.ReadToEnd();
		var err = p.StandardError.ReadToEnd();
		p.WaitForExit();
		Assert.True(p.ExitCode == 0, $"git {string.Join(' ', args)}: {err}");
	}

	string Write(string name, string text) { var f = Path.Combine(_repo, name); File.WriteAllText(f, text, new UTF8Encoding(false)); return f; }

	/// <summary>Two commits of plan.md on main, a third on a branch, an uncommitted edit on top.</summary>
	string History()
	{
		Git("init", "-q", "-b", "main");
		var doc = Write("plan.md", "# Plan\n\nv1\n");
		Git("add", "plan.md"); Git("commit", "-q", "-m", "first");
		Write("plan.md", "# Plan\n\nv2\n");
		Git("commit", "-q", "-am", "second");
		Git("checkout", "-q", "-b", "draft"); Write("plan.md", "# Plan\n\ndraft\n"); Git("commit", "-q", "-am", "on a branch");
		Git("checkout", "-q", "main");
		Write("plan.md", "# Plan\n\nv3 (not committed)\n");
		return doc;
	}

	static IGitSource[] Sources() => [new GitExe(Exe!), new LibGit2Source()];

	[Fact]
	public void Both_sources_list_the_same_history_and_show_the_same_text()
	{
		if (Exe is null) return; // no git.exe on this machine: LibGit2Sharp is covered by the next tests
		var doc = History();
		var results = Sources().Select(src =>
		{
			var repo = src.RepoRoot(doc)!;
			var revs = src.Revisions(repo, doc);
			string Show(string id) => Encoding.UTF8.GetString(src.Show(repo, id, doc) ?? []);
			return (src.Kind, repo, revs, head: Show("HEAD"), first: Show(revs.Last(x => IsSha(x.Id)).Id), branch: Show("branch:draft"));
		}).ToList();
		foreach (var r in results)
		{
			Assert.Equal(Path.GetFullPath(_repo).TrimEnd('\\'), r.repo.TrimEnd('\\', '/'), ignoreCase: true);
			Assert.Equal("HEAD", r.revs[0].Id);
			Assert.Equal(["HEAD", "branch:draft"], r.revs.Select(x => x.Id).Where(id => !IsSha(id)));
			Assert.Equal(2, r.revs.Count(x => IsSha(x.Id))); // the two commits of main that touched plan.md, newest first
			Assert.Equal("# Plan\n\nv2\n", r.head);
			Assert.Equal("# Plan\n\nv1\n", r.first);
			Assert.Equal("# Plan\n\ndraft\n", r.branch);
		}
		Assert.Equal(results[0].revs.Select(x => x.Id), results[1].revs.Select(x => x.Id)); // git.exe ≡ LibGit2Sharp
	}

	static bool IsSha(string id) => id.Length == 40 && id.All(Uri.IsHexDigit);

	[Fact]
	public void Not_in_a_repository_means_no_history()
	{
		var doc = Write("loose.md", "# Loose\n");
		foreach (var src in Exe is null ? [new LibGit2Source()] : Sources()) Assert.Null(src.RepoRoot(doc));
	}

	[Fact]
	public void A_file_not_in_the_revision_is_null_not_an_error()
	{
		if (Exe is null) return;
		History();
		var fresh = Write("new.md", "# New\n");
		foreach (var src in Sources()) Assert.Null(src.Show(src.RepoRoot(fresh)!, "HEAD", fresh));
	}

	/// <summary>The trust corpus: file names git or a shell could read as options or commands do nothing but name a file;
	/// a ref planted as "--output=…" (git refuses to create one; a hostile repo can still contain it) is never offered and
	/// never reaches git.</summary>
	[Theory]
	[InlineData("--output=pwned.md")]
	[InlineData("-n1.md")]
	[InlineData("a;b&c.md")]
	[InlineData("it's $(whoami).md")]
	[InlineData("中文 檔案.md")]
	public void Hostile_file_names_only_name_a_file(string name)
	{
		if (Exe is null) return;
		Git("init", "-q", "-b", "main");
		var doc = Write(name, "# Old\n");
		Git("add", "--", name); Git("commit", "-q", "-m", "x");
		Write(name, "# New\n");
		foreach (var src in Sources())
		{
			var repo = src.RepoRoot(doc)!;
			Assert.Contains(src.Revisions(repo, doc), r => r.Id == "HEAD");
			Assert.Equal("# Old\n", Encoding.UTF8.GetString(src.Show(repo, "HEAD", doc) ?? []));
		}
		Assert.False(File.Exists(Path.Combine(_repo, "pwned.md")) && name != "--output=pwned.md"); // nothing written beside it
		Assert.Single(Directory.GetFiles(_repo)); // only the document itself
	}

	[Fact]
	public void A_planted_option_like_branch_is_never_offered_or_shown()
	{
		if (Exe is null) return;
		var doc = History();
		var sha = File.ReadAllText(Path.Combine(_repo, ".git", "refs", "heads", "main")).Trim();
		File.WriteAllText(Path.Combine(_repo, ".git", "refs", "heads", "--output=pwned"), sha + "\n");
		foreach (var src in Sources())
		{
			var repo = src.RepoRoot(doc)!;
			Assert.DoesNotContain(src.Revisions(repo, doc), r => r.Id.Contains("--output"));
			Assert.Null(src.Show(repo, "branch:--output=pwned", doc));
		}
		Assert.False(File.Exists(Path.Combine(_repo, "pwned")));
	}

	[Theory]
	[InlineData("main", true)]
	[InlineData("feature/x", true)]
	[InlineData("-x", false)]
	[InlineData("--output=a", false)]
	[InlineData("bad\nname", false)]
	[InlineData("", false)]
	public void Only_plain_branch_names_reach_git(string name, bool ok) => Assert.Equal(ok, GitSources.SafeRef(name));
}
