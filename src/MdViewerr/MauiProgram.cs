using Microsoft.Extensions.Logging;

namespace MdViewerr;

public static class MauiProgram
{
	public static MauiApp CreateMauiApp()
	{
#if WINDOWS
		// WebView2 defaults its data folder to "<exe>.WebView2" beside the exe, which fails when
		// the app sits somewhere read-only (e.g. Program Files). Keep it per-user — unless a
		// caller (the e2e tests) already chose a folder.
		if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER")))
			Environment.SetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER", Path.Combine(
				Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MdViewerr", "WebView2"));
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
