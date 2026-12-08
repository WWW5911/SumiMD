using System.Runtime.Versioning;
using MdViewerr.Services;
using Microsoft.Win32;

namespace MdViewerr.Tests;

/// <summary>Task 89: Settings' "Open Markdown files with SumiMD" — under a key of the test's own (never Software\Classes).</summary>
[SupportedOSPlatform("windows")]
public sealed class FileAssociationsTests : IDisposable
{
	readonly string _base = @"Software\MdvTest-" + Guid.NewGuid().ToString("N");

	public void Dispose() => Registry.CurrentUser.DeleteSubKeyTree(_base, throwOnMissingSubKey: false);

	string? Value(string key, string name = "") => Registry.CurrentUser.OpenSubKey($@"{_base}\{key}")?.GetValue(name) as string;

	[Fact]
	public void RegistersTheInstallersKeysAndTakesBackOnlyThose()
	{
		// another app's "Open with" entry and its own registration must survive
		using (var other = Registry.CurrentUser.CreateSubKey($@"{_base}\Classes\.md\OpenWithProgids")) other.SetValue("Other.Editor", "");
		using (var reg = Registry.CurrentUser.CreateSubKey($@"{_base}\RegisteredApplications")) reg.SetValue("Other", @"Software\Other\Capabilities");
		Assert.False(FileAssociations.IsRegistered(_base));

		FileAssociations.Register(_base, @"C:\Apps\SumiMD\MdViewerr.exe", @"C:\Apps\SumiMD\markdown.ico", "Markdown document");
		Assert.True(FileAssociations.IsRegistered(_base));
		Assert.Equal(@"""C:\Apps\SumiMD\MdViewerr.exe"" ""%1""", Value(@"Classes\SumiMD.Markdown\shell\open\command"));
		Assert.Equal(@"C:\Apps\SumiMD\markdown.ico", Value(@"Classes\SumiMD.Markdown\DefaultIcon"));
		Assert.Equal("Markdown document", Value(@"Classes\SumiMD.Markdown"));
		foreach (var ext in FileAssociations.Extensions)
		{
			Assert.Equal("", Value($@"Classes\{ext}\OpenWithProgids", "SumiMD.Markdown"));
			Assert.Equal("SumiMD.Markdown", Value(@"SumiMD\Capabilities\FileAssociations", ext));
		}
		Assert.Null(Value(@"Classes\.txt\OpenWithProgids", "SumiMD.Markdown")); // .txt is the installer's opt-in only
		Assert.Equal(@"Software\SumiMD\Capabilities", Value("RegisteredApplications", "SumiMD"));

		FileAssociations.Unregister(_base);
		Assert.False(FileAssociations.IsRegistered(_base));
		Assert.Null(Registry.CurrentUser.OpenSubKey($@"{_base}\Classes\SumiMD.Markdown"));
		Assert.Null(Registry.CurrentUser.OpenSubKey($@"{_base}\SumiMD"));
		Assert.Null(Value(@"Classes\.md\OpenWithProgids", "SumiMD.Markdown"));
		Assert.Null(Value("RegisteredApplications", "SumiMD"));
		Assert.Equal("", Value(@"Classes\.md\OpenWithProgids", "Other.Editor"));
		Assert.Equal(@"Software\Other\Capabilities", Value("RegisteredApplications", "Other"));
		FileAssociations.Unregister(_base); // twice: nothing to do, no error
	}
}
