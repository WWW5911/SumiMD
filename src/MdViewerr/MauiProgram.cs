using Microsoft.Extensions.Logging;

namespace MdViewerr;

public static class MauiProgram
{
	public static MauiApp CreateMauiApp()
	{
#if WINDOWS
		// The page's profile (zoom, panel widths, the rest of its localStorage) lives with the rest of the app's data
		// (Task 88: the install folder's data\, or %LOCALAPPDATA%\MdViewerr where that can't be written) — unless a
		// caller (the e2e tests) already chose a folder.
		if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER")))
			Environment.SetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER", Path.Combine(Services.DataFolder.Current.Path, "WebView2"));
#endif
		var builder = MauiApp.CreateBuilder();
		builder
			.UseMauiApp<App>()
			.ConfigureFonts(fonts =>
			{
				fonts.AddFont("OpenSans-Regular.ttf", "OpenSansRegular");
				fonts.AddFont("OpenSans-Semibold.ttf", "OpenSansSemibold");
			});

#if DEBUG
		builder.Logging.AddDebug();
#endif

		return builder.Build();
	}
}
