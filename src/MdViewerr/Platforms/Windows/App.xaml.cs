using Microsoft.UI.Xaml;

// To learn more about WinUI, the WinUI project structure,
// and more about our project templates, see: http://aka.ms/winui-project-info.

namespace MdViewerr.WinUI;

/// <summary>
/// Provides application-specific behavior to supplement the default Application class.
/// </summary>
public partial class App : MauiWinUIApplication
{
	/// <summary>
	/// Initializes the singleton application object.  This is the first line of authored code
	/// executed, and as such is the logical equivalent of main() or WinMain().
	/// </summary>
	/// <summary>Task 73: this window's claim on "one window per user and data folder" (null when it handed off).</summary>
	public static global::MdViewerr.Services.SingleInstance? Single { get; private set; }

	/// <summary>Task 88: this start copied the old data folder over (the page says so once it's ready).</summary>
	public static bool Migrated { get; private set; }

	public App()
	{
		// Kept on this computer only (errors.log in the data folder); ⋯ > Copy diagnostic info hands it to a bug report.
		AppDomain.CurrentDomain.UnhandledException += (_, e) => global::MdViewerr.Services.ErrorLog.Write("crash", e.ExceptionObject?.ToString() ?? "");
		TaskScheduler.UnobservedTaskException += (_, e) => global::MdViewerr.Services.ErrorLog.Write("task", e.Exception.ToString());
		// A second launch hands its file to the running window and exits before any window exists.
		var data = Path.GetDirectoryName(global::MdViewerr.Services.RecentFiles.DefaultFile())!;
		var single = new global::MdViewerr.Services.SingleInstance(global::MdViewerr.Services.SingleInstance.NameFor(Environment.UserDomainName + "\\" + Environment.UserName, data));
		if (!single.IsFirst)
		{
			var args = Environment.GetCommandLineArgs();
			var path = args.Length > 1 && !string.IsNullOrWhiteSpace(args[1]) ? Path.GetFullPath(args[1]) : "";
			AllowSetForegroundWindow(-1); // ASFW_ANY: the running window may come to the front (we are the foreground app)
			if (global::MdViewerr.Services.SingleInstance.Send(single.Name, path)) { single.Dispose(); Environment.Exit(0); }
			// Nobody answered (that window is closing or hung): carry on as a window of our own.
		}
		else Single = single;
		// Task 88: a portable copy's first start brings the data the app kept before (copied, never moved). Not when a
		// folder was chosen (MDV_DATA_DIR: the tests must never read the user's data).
		if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable("MDV_DATA_DIR")))
			Migrated = global::MdViewerr.Services.DataFolder.Migrate(global::MdViewerr.Services.DataFolder.Legacy(), data);
		this.InitializeComponent();
		UnhandledException += (_, e) => global::MdViewerr.Services.ErrorLog.Write("app", e.Exception?.ToString() ?? e.Message);
	}

	[System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int processId);

	protected override MauiApp CreateMauiApp() => MauiProgram.CreateMauiApp();
}

