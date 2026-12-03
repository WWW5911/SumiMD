using MdViewerr.Services;
using Microsoft.Web.WebView2.Core;
using global::Windows.ApplicationModel.DataTransfer;

namespace MdViewerr.Platforms.Windows;

/// <summary>
/// Host-side handling around the web view (the engine already intercepts link clicks):
///  * file drops: WinUI's WebView2 rejects external file drags (verified with a real OLE drag:
///    effect=None, the page sees no drag events), so the host accepts them and opens a dropped
///    Markdown file itself;
///  * a top-level navigation away from the app would unload it → cancelled;
///  * new-window requests (middle-click, target=_blank) → OS browser, via LinkPolicy.
/// </summary>
static class WebViewGuard
{
	public static void Attach(HybridWebView web, Action<string> openFile)
	{
		web.HandlerChanged += (_, _) =>
		{
			if (web.Handler?.PlatformView is not Microsoft.UI.Xaml.Controls.WebView2 view) return;
			AcceptFileDrops(view, openFile);
			if (view.CoreWebView2 is not null) Hook(view.CoreWebView2);
			else view.CoreWebView2Initialized += (sender, _) => Hook(sender.CoreWebView2);
		};
	}

	static void AcceptFileDrops(Microsoft.UI.Xaml.Controls.WebView2 view, Action<string> openFile)
	{
		view.AllowDrop = true;
		view.DragOver += (_, e) =>
		{
			if (e.DataView.Contains(StandardDataFormats.StorageItems))
				e.AcceptedOperation = global::Windows.ApplicationModel.DataTransfer.DataPackageOperation.Copy; // (MAUI has one too)
		};
		// async void: an exception escaping here takes the whole app down (WinUI 0xC000027B).
		// Reproduced: if the drag source goes away right after the drop, GetStorageItemsAsync
		// throws. Then there's no file to open — ignore the drop, never crash.
		view.Drop += async (_, e) =>
		{
			if (!e.DataView.Contains(StandardDataFormats.StorageItems)) return;
			var deferral = e.GetDeferral();
			try
			{
				var items = await e.DataView.GetStorageItemsAsync();
				if (LinkPolicy.FirstMarkdownFile(items.Select(i => i.Path)) is { } path) openFile(path);
			}
			catch (Exception ex)
			{
				System.Diagnostics.Debug.WriteLine($"[drop] ignored: {ex.Message}");
			}
			finally
			{
				deferral.Complete();
			}
		};
	}

	static void Hook(CoreWebView2 core)
	{
		core.NavigationStarting += (_, e) =>
		{
			if (!IsApp(e.Uri)) e.Cancel = true;
		};
		core.NewWindowRequested += (sender, e) => // (a lone "_" here is a parameter, not a discard)
		{
			e.Handled = true; // never a second web view window
			if (LinkPolicy.ExternalLink(e.Uri) is { } uri) _ = Launcher.Default.OpenAsync(uri);
		};
	}

	// HybridWebView serves the engine from https://0.0.0.1/ on Windows.
	static bool IsApp(string uri) =>
		uri.StartsWith("https://0.0.0.1/", StringComparison.OrdinalIgnoreCase) || uri == "about:blank";
}
