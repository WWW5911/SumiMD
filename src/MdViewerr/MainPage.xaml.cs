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

	public MainPage()
	{
		InitializeComponent();
		Web.RawMessageReceived += OnWebMessage;
#if WINDOWS
		Platforms.Windows.WebViewGuard.Attach(Web, path => MainThread.BeginInvokeOnMainThread(() => _ = LoadAsync(path)));
#endif

		// "Open with…" / a file dropped on the exe arrives as the first argument.
		var args = Environment.GetCommandLineArgs();
		if (args.Length > 1 && File.Exists(args[1])) _ = LoadAsync(args[1]);
	}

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
			Web.SendRawMessage(BridgeJson.Serialize(_current));
	});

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
			if (path is not null) await LoadAsync(path);
		}
		finally
		{
			_picking = false;
		}
	}

	void OnOpenClicked(object? sender, EventArgs e) => _ = OpenAsync();

	void OnWebMessage(object? sender, HybridWebViewRawMessageReceivedEventArgs e)
	{
		var ev = BridgeJson.ParseEvent(e.Message ?? "");
		switch (ev?.Kind)
		{
			case "link-clicked": // the engine never navigates; C# decides what may leave the app
				if (LinkPolicy.ExternalLink(ev.Data) is { } uri)
					MainThread.BeginInvokeOnMainThread(() => _ = Launcher.Default.OpenAsync(uri));
				break;
			case "ready":
				_engineReady = true;
				Show();
				break;
			case "open-requested": // Ctrl+O while the web view has focus (WebView2 swallows it from MAUI)
				MainThread.BeginInvokeOnMainThread(() => _ = OpenAsync());
				break;
		}
	}
}
