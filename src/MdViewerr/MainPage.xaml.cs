using MdViewerr.Bridge;
using MdViewerr.Services;

namespace MdViewerr;

public partial class MainPage : ContentPage
{
	const string WelcomeMarkdown = """
		# md_viewerr

		Open a Markdown file with **File → Open…** or **Ctrl+O**.
		""";

	LoadDocument _current = new("", WelcomeMarkdown);
	DocumentWatcher? _watcher;
	bool _engineReady;
	bool _picking;
	string? _root; // folder of the file the user opened; relative links and images stay inside it

	public MainPage()
	{
		InitializeComponent();
		Web.RawMessageReceived += OnWebMessage;
#if WINDOWS
		Platforms.Windows.WebViewGuard.Attach(Web,
			path => MainThread.BeginInvokeOnMainThread(() => _ = OpenFileAsync(path)),
			format => MainThread.BeginInvokeOnMainThread(() => Web.SendRawMessage(BridgeJson.Serialize(new CopyRequest(format)))));
#endif

		// "Open with…" / a file dropped on the exe arrives as the first argument.
		var args = Environment.GetCommandLineArgs();
		if (args.Length > 1 && File.Exists(args[1])) _ = OpenFileAsync(args[1]);
	}

	/// <summary>A file the USER chose (dialog, drop, command line): its folder becomes the root.</summary>
	Task OpenFileAsync(string path)
	{
		_root = Path.GetDirectoryName(Path.GetFullPath(path));
		return LoadAsync(path);
	}

	/// <summary>Load into the current root (also used by relative links, which keep the root).</summary>
	async Task LoadAsync(string path)
	{
		try
		{
			_current = await DocumentLoader.ReadAsync(path);
		}
		catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
		{
			// ponytail: the error renders in the view itself — works even before the window
			// and engine are ready, so there's no second (dialog) error path.
			_current = new LoadDocument("", $"# Couldn't open the file\n\n`{path}`\n\n{ex.Message}");
		}
		Watch(_current);
		Show();
	}

	/// <summary>Live reload: follow the open file; a newer Open replaces the watcher.</summary>
	void Watch(LoadDocument doc)
	{
		_watcher?.Dispose();
		_watcher = null;
		if (doc.Path.Length == 0) return; // welcome / error page: nothing on disk to follow

		DocumentWatcher? self = null;
		self = new DocumentWatcher(doc, changed => MainThread.BeginInvokeOnMainThread(() =>
		{
			if (_watcher != self) return; // a reload from a file that's no longer open
			_current = changed;
			Show();
		}));
		_watcher = self;
	}

	/// <summary>Push the current document to the engine (once it's listening) and title the window.</summary>
	void Show() => MainThread.BeginInvokeOnMainThread(() =>
	{
		if (Window is not null)
			Window.Title = _current.Path.Length == 0 ? "MdViewerr" : $"{Path.GetFileName(_current.Path)} — MdViewerr";
		if (_engineReady)
			Web.SendRawMessage(BridgeJson.Serialize(_current with { Base = BaseUrl() }));
	});

	/// <summary>Where relative images resolve: the document's folder under the mapped root, or null.</summary>
	string? BaseUrl()
	{
		if (_root is null || _current.Path.Length == 0) return null;
#if WINDOWS
		return Platforms.Windows.WebViewGuard.MapRoot(_root) is null ? null : LinkPolicy.BaseUrl(_root, _current.Path);
#else
		return null; // ponytail: macOS needs a WKURLSchemeHandler for the same mapping
#endif
	}

	async Task OpenAsync()
	{
		if (_picking) return; // the menu accelerator and the web view's Ctrl+O can both fire
		_picking = true;
		try
		{
#if WINDOWS
			// In-process common dialog: MAUI's FilePicker goes through PickerHost.exe (~1–1.6 s per open).
			var hwnd = WinRT.Interop.WindowNative.GetWindowHandle((Microsoft.UI.Xaml.Window)Window!.Handler!.PlatformView!);
			var path = await Platforms.Windows.NativeFilePicker.PickFileAsync(hwnd, "Open Markdown", DocumentLoader.Extensions);
#else
			var path = (await FilePicker.Default.PickAsync(new PickOptions
			{
				PickerTitle = "Open Markdown",
				FileTypes = new FilePickerFileType(new Dictionary<DevicePlatform, IEnumerable<string>>
				{
					[DevicePlatform.MacCatalyst] = ["net.daringfireball.markdown", "public.plain-text"],
				}),
			}))?.FullPath;
#endif
			if (path is not null) await OpenFileAsync(path);
		}
		finally
		{
			_picking = false;
		}
	}

	void OnOpenClicked(object? sender, EventArgs e) => _ = OpenAsync();

	void OnPrintClicked(object? sender, EventArgs e)
	{
#if WINDOWS
		Platforms.Windows.WebViewGuard.Print();
#endif
	}

	void OnExportPdfClicked(object? sender, EventArgs e) => _ = ExportPdfAsync();

	async Task ExportPdfAsync()
	{
#if WINDOWS
		if (_picking) return; // menu accelerator and the web view's shortcut can both fire
		_picking = true;
		try
		{
			var hwnd = WinRT.Interop.WindowNative.GetWindowHandle((Microsoft.UI.Xaml.Window)Window!.Handler!.PlatformView!);
			var name = _current.Path.Length == 0 ? "document.pdf" : Path.ChangeExtension(Path.GetFileName(_current.Path), ".pdf");
			var path = await Platforms.Windows.NativeFilePicker.SaveFileAsync(hwnd, "Export PDF", "PDF", ".pdf", name);
			if (path is null) return;
			if (!await Platforms.Windows.WebViewGuard.ExportPdfAsync(path))
				await DisplayAlertAsync("Export PDF", $"Couldn't write {path}.", "OK");
		}
		finally
		{
			_picking = false;
		}
#else
		await Task.CompletedTask; // ponytail: macOS gets WKWebView.createPDF when that head lands
#endif
	}

	void OnWebMessage(object? sender, HybridWebViewRawMessageReceivedEventArgs e)
	{
		var ev = BridgeJson.ParseEvent(e.Message ?? "");
		switch (ev?.Kind)
		{
			case "link-clicked": // the engine never navigates; C# decides what may leave the app
				if (LinkPolicy.ExternalLink(ev.Data) is { } uri)
					MainThread.BeginInvokeOnMainThread(() => _ = Launcher.Default.OpenAsync(uri));
				break;
			case "doc-link": // relative link: Markdown under the root opens here; anything else is ignored
				if (_root is not null && _current.Path.Length > 0 && LinkPolicy.DocumentLink(_root, _current.Path, ev.Data) is { } target)
					MainThread.BeginInvokeOnMainThread(() => _ = LoadAsync(target));
				break;
			case "ready":
				_engineReady = true;
				Show();
				break;
			case "open-requested": // Ctrl+O while the web view has focus (WebView2 swallows it from MAUI)
				MainThread.BeginInvokeOnMainThread(() => _ = OpenAsync());
				break;
			case "copy-text": // Copy as Markdown / HTML / TeX: the host owns the clipboard (no web permission prompt)
				if (!string.IsNullOrEmpty(ev.Data))
					MainThread.BeginInvokeOnMainThread(() => _ = Clipboard.Default.SetTextAsync(ev.Data));
				break;
			case "export-pdf-requested": // Ctrl+Shift+E, same reason
				MainThread.BeginInvokeOnMainThread(() => _ = ExportPdfAsync());
				break;
		}
	}
}
