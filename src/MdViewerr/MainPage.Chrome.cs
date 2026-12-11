using MdViewerr.Services;

namespace MdViewerr;

/// <summary>
/// Window chrome (Task 25b): a themed title bar instead of the File/View menu row. The system caption buttons and
/// snap stay native (MAUI TitleBar). Left to right: a "⋯" menu and an Open button (where a File menu lives), the app
/// and the front document; the menu holds
/// every command that used to live in the menu bar (same shortcuts; inside the web view the engine handles them).
/// </summary>
public partial class MainPage
{
	// Colours mirror engine/src/tokens.css (surface / fg / muted), light and dark.
	static readonly Color SurfaceLight = Color.FromArgb("#f4f1ea"), SurfaceDark = Color.FromArgb("#1b1c1f");
	static readonly Color InkLight = Color.FromArgb("#1f1d1a"), InkDark = Color.FromArgb("#e8e4dc");
	// Hover / pressed tints for the title-bar buttons (a transparent MAUI button loses WinUI's own hover).
	static readonly Color HoverLight = Color.FromArgb("#e4dfd3"), HoverDark = Color.FromArgb("#2e3035");
	static readonly Color PressLight = Color.FromArgb("#d8d1c3"), PressDark = Color.FromArgb("#393b41");
	static readonly Color MutedLight = Color.FromArgb("#625d55"), MutedDark = Color.FromArgb("#a39d92");

	readonly MenuFlyout _menu = new();
	MenuFlyoutSubItem RecentMenu = new(); // new with every BuildMenu: WinUI won't re-add an item it still counts as attached
	// Task 61: plain names first; the technical term (MathJax, encoding) only where it helps a search.
	internal const string MathItemText = "Math: exact layout (slower)";
	MenuFlyoutItem StrictMathItem = new();
	bool _strictMath;
	TitleBar? _titleBar;
	Button? _openButton, _menuButton;

	/// <summary>A menu item in the current language (Task 77): <paramref name="text"/> is the English key.</summary>
	static MenuFlyoutItem Command(string text, EventHandler onClick, KeyboardAcceleratorModifiers mods = KeyboardAcceleratorModifiers.None, string? key = null)
	{
		var item = new MenuFlyoutItem { Text = L.T(text) };
		item.Clicked += onClick;
		if (key is not null) item.KeyboardAccelerators.Add(new KeyboardAccelerator { Modifiers = mods, Key = key });
		return item;
	}

	/// <summary>The ⋯ menu, in the current language; built again when the language changes (Task 77).</summary>
	void BuildMenu()
	{
		_menu.Clear();
		RecentMenu = new MenuFlyoutSubItem { Text = L.T("Open Recent") }; // filled by RebuildRecentMenu
		var ctrl = KeyboardAcceleratorModifiers.Ctrl;
		var ctrlShift = KeyboardAcceleratorModifiers.Ctrl | KeyboardAcceleratorModifiers.Shift;
		_menu.Add(Command("Open…", OnOpenClicked, ctrl, "O"));
		_menu.Add(RecentMenu);
		// Task 53: the standard File > Close — with one document the tab strip (and its ×) is hidden.
		_menu.Add(Command("Close", (_, _) => { if (_engineReady) Web.SendRawMessage(Bridge.BridgeJson.Serialize(new Bridge.CloseRequest())); }, ctrl, "W"));
		if (_editor is not null) // only when VS Code is installed
			_menu.Add(Command("Open in VS Code", (_, _) => { if (_engineReady) Web.SendRawMessage(Bridge.BridgeJson.Serialize(new Bridge.EditorRequest())); }, ctrl, "E"));
		_menu.Add(new MenuFlyoutSeparator());
		_menu.Add(Command("Print…", OnPrintClicked, ctrl, "P"));
		var export = new MenuFlyoutSubItem { Text = L.T("Export") }; // HTML / PNG / Word join it (Tasks 30b–30d)
		export.Add(Command("PDF…", OnExportPdfClicked, ctrlShift, "E"));
		export.Add(Command("HTML…", (_, _) => _ = ExportHtmlAsync()));
		export.Add(Command("PNG…", (_, _) => _ = ExportPngAsync()));
		export.Add(Command("Word…", (_, _) => _ = ExportDocxAsync()));
		_menu.Add(export);
		_menu.Add(Command("Copy for Word / Outlook", (_, _) => { if (_engineReady) Web.SendRawMessage(Bridge.BridgeJson.Serialize(new Bridge.CopyRequest("office"))); }));
		_menu.Add(new MenuFlyoutSeparator());
		// Task 59: text size. The keys (Ctrl+= / Ctrl+- / Ctrl+0, Ctrl+wheel) are the page's own; named here so they're found.
		void Zoom(int step) { if (_engineReady) Web.SendRawMessage(Bridge.BridgeJson.Serialize(new Bridge.ZoomRequest(step))); }
		var zoom = new MenuFlyoutSubItem { Text = L.T("Text size") };
		zoom.Add(Command("Bigger  (Ctrl+=)", (_, _) => Zoom(1)));
		zoom.Add(Command("Smaller  (Ctrl+-)", (_, _) => Zoom(-1)));
		zoom.Add(Command("Actual size  (Ctrl+0)", (_, _) => Zoom(0)));
		_menu.Add(zoom);
		// Task 87: text across the window or in a column; Ctrl+Shift+W is the page's own key, named here so it's found.
		var width = new MenuFlyoutSubItem { Text = L.T("Text width") };
		foreach (var (id, name) in new[] { ("full", L.T("Full width")), ("column", L.T("Column")) })
			width.Add(Command((id == _reading.Width ? "✓ " : "") + name + "  (Ctrl+Shift+W)", (_, _) => Dispatcher.Dispatch(() => SetWidth(id))));
		_menu.Add(width);
		// Light / dark by hand, without opening Settings; Ctrl+Shift+L is the page's key (the other one of the two).
		var look = new MenuFlyoutSubItem { Text = L.T("Appearance") };
		foreach (var (id, name) in new[] { ("follow", L.T("Follow Windows")), ("light", L.T("Light")), ("dark", L.T("Dark")) })
			look.Add(Command((id == _reading.Appearance ? "✓ " : "") + name + (id == "follow" ? "" : "  (Ctrl+Shift+L)"), (_, _) => Dispatcher.Dispatch(() => SetAppearance(id))));
		_menu.Add(look);
		_menu.Add(new MenuFlyoutSeparator());
		StrictMathItem = Command("Math: exact layout (slower)", OnStrictMathClicked, ctrlShift, "M"); // = MathItemText (a literal: the key check reads it)
		UpdateMathItem();
		_menu.Add(StrictMathItem);
		_menu.Add(Command("Fix garbled text…", (_, _) => _ = ReopenWithEncodingAsync()));
		_menu.Add(Command("Image folders you allowed…", (_, _) => _ = ManageTrustedFoldersAsync()));
		_menu.Add(Command("Forget what I've read…", (_, _) => _ = ClearReviewHistoryAsync()));
		// Task 86: the style templates — built-ins, then own files (read when the menu is built), then their folder.
		var style = new MenuFlyoutSubItem { Text = L.T("Style") };
		var looks = new List<(string Id, string Name)> { ("", L.T("Default")), ("sumi", "Sumi"), ("github", "GitHub"), ("book", L.T("Book")) };
		looks.AddRange(Services.ReadingSettings.ReadStyles(Services.ReadingSettings.StylesFolder()).Select(f => (f.File, Path.GetFileNameWithoutExtension(f.File))));
		foreach (var (id, name) in looks)
			style.Add(Command((id == _reading.Style ? "✓ " : "") + name, (_, _) => Dispatcher.Dispatch(() => { SetStyle(id); BuildMenu(); RebuildRecentMenu(); })));
		style.Add(new MenuFlyoutSeparator());
		style.Add(Command("Open styles folder", (_, _) => OpenStylesFolder()));
		_menu.Add(style);
		_menu.Add(Command("Settings…", (_, _) => OpenSettings())); // Task 88
		_menu.Add(new MenuFlyoutSeparator());
		// Task 60: help you can find — every shortcut on one sheet (the page's, so it works without a document), and About.
		_menu.Add(Command("Keyboard shortcuts", (_, _) => { if (_engineReady) Web.SendRawMessage(Bridge.BridgeJson.Serialize(new Bridge.HelpRequest())); },
			KeyboardAcceleratorModifiers.None, "F1"));
		_menu.Add(Command("About SuzuriMD", (_, _) => _ = AboutAsync()));
		_menu.Add(Command("Copy diagnostic info", (_, _) => _ = CopyDiagnosticsAsync()));
		// Task 77: the language, each named in itself; "Language" stays readable to someone stuck in the wrong one.
		var language = new MenuFlyoutSubItem { Text = L.Lang == "en" ? "Language" : L.T("Language") + " (Language)" };
		foreach (var lang in L.Languages)
			// After the click: rebuilding the menu while its own item is being invoked throws in WinUI.
			language.Add(Command((lang == L.Lang ? "✓ " : "") + L.Names[lang], (_, _) => Dispatcher.Dispatch(() => SetLanguage(lang))));
		_menu.Add(language);
	}

	void UpdateMathItem() => StrictMathItem.Text = (_strictMath ? "✓ " : "") + L.T(MathItemText);

	static string DataDir => Path.GetDirectoryName(RecentFiles.DefaultFile())!;

	/// <summary>⋯ > Language (Task 77): remembered; the menu, title bar and page change now — no restart.</summary>
	void SetLanguage(string lang)
	{
		if (lang == L.Lang) return;
		L.Set(lang);
		L.Save(DataDir, lang);
		BuildMenu();
		RebuildRecentMenu();
		LabelTitleBar();
		if (_engineReady) Web.SendRawMessage(Bridge.BridgeJson.Serialize(new Bridge.LangMessage(L.Lang)));
	}

	void LabelTitleBar()
	{
		if (_openButton is not null) { _openButton.Text = L.T("Open"); SemanticProperties.SetDescription(_openButton, L.T("Open")); }
		if (_menuButton is not null) SemanticProperties.SetDescription(_menuButton, L.T("Menu"));
	}

	/// <summary>The release label and the commit it was built from ("1.0.0-beta.1+03a2575…").</summary>
	static string FullVersion => (System.Reflection.Assembly.GetExecutingAssembly().GetCustomAttributes(typeof(System.Reflection.AssemblyInformationalVersionAttribute), false)
		.FirstOrDefault() as System.Reflection.AssemblyInformationalVersionAttribute)?.InformationalVersion ?? AppInfo.Current.VersionString;
	/// <summary>The release label alone ("1.0.0-beta.1").</summary>
	static string Version => FullVersion.Split('+')[0];

	/// <summary>⋯ > About (Task 60): what this is, its version, and the privacy promise in one sentence.</summary>
	Task AboutAsync() => DisplayAlertAsync(L.T("About SuzuriMD"),
		$"SuzuriMD {Version}\n\n" + L.T("A reader for Markdown files.") + "\n\n" +
		L.T("It works offline: nothing you open leaves this computer, and it never connects to the internet. What it remembers (recent files, what you last read, your comments) stays in this Windows account.") +
		"\n\n" + L.T("Keyboard shortcuts: F1."), L.T("OK"));

	/// <summary>⋯ > Copy diagnostic info: version, Windows, WebView2, settings and the end of errors.log — for a bug
	/// report the user pastes themselves. Nothing is sent from here.</summary>
	async Task CopyDiagnosticsAsync()
	{
		var install = DataFolder.Current.Path.Contains(@"\Packages", StringComparison.OrdinalIgnoreCase) ? "Store"
			: DataFolder.Current.FellBack ? "installed" : "portable";
		string? webView = null;
#if WINDOWS
		webView = Platforms.Windows.WebViewGuard.BrowserVersion;
#endif
		var log = ErrorLog.Tail();
		var text = $"SuzuriMD {FullVersion} ({install}, {System.Runtime.InteropServices.RuntimeInformation.ProcessArchitecture})\n" +
			$"Windows {Environment.OSVersion.Version}\nWebView2 {webView ?? "?"}\n.NET {Environment.Version}\n" +
			$"Language {L.Lang} (Windows: {System.Globalization.CultureInfo.CurrentUICulture.Name}), appearance {_reading.Appearance}, style {_reading.Style}\n\n" +
			(log.Length == 0 ? "No errors recorded.\n" : "Recent errors:\n" + log);
		await Clipboard.Default.SetTextAsync(text);
		Notify(L.T("Diagnostic info copied. It has the version, Windows and recent errors (which can name files you opened): read it before you send it."));
	}

	/// <summary>Installed once the page has a window.</summary>
	void InstallTitleBar()
	{
		if (Window is null || _titleBar is not null) return;
		Window.Destroying += (_, _) => SaveReadState(); // closing the app: what's open has been read (Task 42)
		AskBeforeClosing();

		Button ChromeButton(string text, string name, string id)
		{
			// No MAUI background: MAUI writes it into WinUI's rest / hover / pressed brushes alike (so no hover), and
			// changing it per pointer event rebuilt the brushes (a flash). WinUI's own states with our brushes instead.
			var b = new Button { Text = text, FontSize = 14, Padding = new Thickness(12, 4), MinimumHeightRequest = 32, BorderWidth = 0, CornerRadius = 6, BackgroundColor = null, Background = null }; // null beats the app style's Primary
			b.SetAppThemeColor(Button.TextColorProperty, InkLight, InkDark);
#if WINDOWS
			b.HandlerChanged += (_, _) =>
			{
				if (b.Handler?.PlatformView is not Microsoft.UI.Xaml.Controls.Button native) return;
				static Microsoft.UI.Xaml.Media.SolidColorBrush Brush(Color c) =>
					new(Windows.UI.Color.FromArgb((byte)(c.Alpha * 255), (byte)(c.Red * 255), (byte)(c.Green * 255), (byte)(c.Blue * 255)));
				static Microsoft.UI.Xaml.ResourceDictionary Theme(Color hover, Color press)
				{
					var d = new Microsoft.UI.Xaml.ResourceDictionary();
					// "Transparent" is transparent black: WinUI's short fade to the tint went through grey (a flash). The tint at
					// zero alpha fades in its own colour.
					foreach (var k in new[] { "ButtonBackground", "ButtonBackgroundDisabled", "ButtonBorderBrush", "ButtonBorderBrushPointerOver", "ButtonBorderBrushPressed", "ButtonBorderBrushDisabled" })
						d[k] = Brush(hover.WithAlpha(0));
					d["ButtonBackgroundPointerOver"] = Brush(hover);
					d["ButtonBackgroundPressed"] = Brush(press);
					return d;
				}
				native.Resources.ThemeDictionaries["Light"] = Theme(HoverLight, PressLight);
				native.Resources.ThemeDictionaries["Dark"] = Theme(HoverDark, PressDark);
			};
#endif
			SemanticProperties.SetDescription(b, name);
			b.AutomationId = id;
			return b;
		}
		var open = _openButton = ChromeButton(L.T("Open"), L.T("Open"), "OpenButton");
		open.Clicked += OnOpenClicked;
		var more = _menuButton = ChromeButton("⋯", L.T("Menu"), "MenuButton");
		more.FontSize = 18;
		FlyoutBase.SetContextFlyout(more, _menu);
		more.Clicked += (_, _) => ShowMenu(more);

		_titleBar = new TitleBar
		{
			Title = "SuzuriMD",
			HeightRequest = 44,
			// Left, where every desktop app keeps its File menu (the user's call): menu first, then Open, then the title.
			LeadingContent = new HorizontalStackLayout { Spacing = 2, Padding = new Thickness(4, 0, 8, 0), Children = { more, open } },
		};
		// Task 80: the Sumi mark beside the name — ink on paper, light ink in dark mode (the design's colours).
		_titleBar.SetAppTheme<ImageSource>(TitleBar.IconProperty, ImageSource.FromFile("sumi_mark.png"), ImageSource.FromFile("sumi_mark_dark.png"));
		_titleBar.SetAppThemeColor(TitleBar.BackgroundColorProperty, SurfaceLight, SurfaceDark);
		_titleBar.SetAppThemeColor(TitleBar.ForegroundColorProperty, InkLight, InkDark);
		Window.TitleBar = _titleBar;
		UpdateTitle();
	}

	/// <summary>Left click opens the menu (MAUI wires a context flyout to right click only), dropping down from the
	/// button's left edge like every desktop menu — not centred under it.</summary>
	static void ShowMenu(Button button)
	{
#if WINDOWS
		if (button.Handler?.PlatformView is Microsoft.UI.Xaml.Controls.Button native && native.ContextFlyout is { } flyout)
			flyout.ShowAt(native, new Microsoft.UI.Xaml.Controls.Primitives.FlyoutShowOptions
			{
				Placement = Microsoft.UI.Xaml.Controls.Primitives.FlyoutPlacementMode.BottomEdgeAlignedLeft,
			});
#endif
	}

	/// <summary>Taskbar title and the title bar's subtitle follow the front document.</summary>
	/// <summary>
	/// Task 92: closing the window with unsaved edits asks Save / Don't save / Cancel. Save asks the page for every
	/// unsaved tab ("save-all"); the window closes once none is left ("doc-dirty"), or stays if a save is refused.
	/// </summary>
	void AskBeforeClosing()
	{
#if WINDOWS
		void Hook()
		{
			if (Window?.Handler?.PlatformView is not Microsoft.UI.Xaml.Window native) return;
			native.AppWindow.Closing += async (_, e) =>
			{
				if (_closing || !_docs.Values.Any(d => d.Dirty)) return;
				e.Cancel = true;
				var names = string.Join(", ", _docs.Values.Where(d => d.Dirty).Select(d => Path.GetFileName(d.Doc.Path)));
				string save = L.T("Save"), discard = L.T("Don't save");
				var pick = await DisplayActionSheetAsync(L.T("Save your edits to {names}?", ("names", names)), L.T("Cancel"), null, save, discard);
				if (pick == discard) CloseNow();
				else if (pick == save) { _closeAfterSave = true; Web.SendRawMessage(Bridge.BridgeJson.Serialize(new Bridge.SaveAllRequest())); }
			};
		}
		if (Window?.Handler is not null) Hook();
		else if (Window is not null) Window.HandlerChanged += (_, _) => Hook();
#endif
	}

	bool _closing, _closeAfterSave;

	void CloseNow()
	{
		_closing = true;
		if (Window is not null) Application.Current?.CloseWindow(Window);
	}

	void UpdateTitle()
	{
		if (Window is null) return;
		// Task 50: the encoding shows only when it isn't UTF-8 ("notes.md · Big5"); there's no status bar since Task 25b.
		// Task 92: "• " in front while the page holds unsaved edits.
		var name = Active is { } a ? (a.Dirty ? "• " : "") + Path.GetFileName(a.Doc.Path) + (a.Doc.Encoding is { } enc ? $" · {enc}" : "") : "";
		Window.Title = name.Length > 0 ? $"{name} — SuzuriMD" : "SuzuriMD"; // Task 80
		if (_titleBar is not null) _titleBar.Subtitle = name;
	}
}
