using MdViewerr.Services;

namespace MdViewerr.Tests;

public class EditorLauncherTests
{
	const string Exe = @"C:\VS Code\Code.exe";

	[Theory]
	[InlineData(@"C:\docs\a & calc.md")]          // cmd.exe metacharacters stay inside one argument
	[InlineData(@"C:\docs\100%PATH%^|<>.md")]
	[InlineData(@"C:\my docs\""quoted"".md")]
	[InlineData(@"C:\docs\中文 筆記.md")]
	public void File_names_are_single_arguments_never_a_shell_command(string file)
	{
		var info = EditorLauncher.StartInfo(Exe, file, "12")!;
		Assert.False(info.UseShellExecute);
		Assert.Equal(Exe, info.FileName);
		Assert.Equal(["--goto", Path.GetFullPath(file) + ":12"], info.ArgumentList);
	}

	[Theory]
	[InlineData("0")]
	[InlineData("-3")]
	[InlineData("12 --disable-extensions")]   // the web view can't smuggle extra arguments
	[InlineData("1e3")]
	[InlineData("")]
	[InlineData(null)]
	public void Only_a_positive_line_number_is_accepted(string? line) => Assert.Null(EditorLauncher.StartInfo(Exe, @"C:\a.md", line));

	[Fact]
	public void Finds_the_user_install_first_and_nothing_when_absent()
	{
		var user = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Microsoft VS Code", "Code.exe");
		Assert.Equal(user, EditorLauncher.FindVsCode(_ => true));
		Assert.Null(EditorLauncher.FindVsCode(_ => false));
	}

	[Fact]
	public void Show_in_folder_selects_the_file_in_explorer_without_a_shell()
	{
		var info = EditorLauncher.ShowInFolder(@"C:\proj\a b & c\spec.pdf")!;
		Assert.Equal("explorer.exe", info.FileName);
		Assert.Equal("/select,\"C:\\proj\\a b & c\\spec.pdf\"", info.Arguments);
		Assert.False(info.UseShellExecute);
		Assert.Equal("/select,\"C:\\proj\\assets\"", EditorLauncher.ShowInFolder(@"C:\proj\assets\")!.Arguments);
		Assert.Null(EditorLauncher.ShowInFolder("relative\\x.pdf"));
		Assert.Null(EditorLauncher.ShowInFolder("C:\\a\" /c calc"));
	}
}
