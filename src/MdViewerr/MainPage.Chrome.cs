namespace MdViewerr;

/// <summary>
/// Window chrome (Task 25b): a themed title bar instead of the File/View menu row. The system caption buttons and
/// snap stay native (MAUI TitleBar). It shows the app and the front document, an Open button and a "⋯" menu with
/// every command that used to live in the menu bar (same shortcuts; inside the web view the engine handles them).
/// </summary>
public partial class MainPage
{
	// Colours mirror engine/src/tokens.css (surface / fg / muted), light and dark.
	static readonly Color SurfaceLight = Color.FromArgb("#f4f1ea"), SurfaceDark = Color.FromArgb("#1b1c1f");
	static readonly Color InkLight = Color.FromArgb("#1f1d1a"), InkDark = Color.FromArgb("#e8e4dc");
	static readonly Color MutedLight = Color.FromArgb("#625d55"), MutedDark = Color.FromArgb("#a39d92");

	readonly MenuFlyout _menu = new();
	readonly MenuFlyoutSubItem RecentMenu = new() { Text = "Open Recent" };
	readonly MenuFlyoutItem StrictMathItem = new() { Text = "Strict Math (MathJax)" };
	TitleBar? _titleBar;

	static MenuFlyoutItem Command(string text, EventHandler onClick, KeyboardAcceleratorModifiers mods = KeyboardAcceleratorModifiers.None, string? key = null)
	{
		var item = new MenuFlyoutItem { Text = text };
		item.Clicked += onClick;
		if (key is not null) item.KeyboardAccelerators.Add(new KeyboardAccelerator { Modifiers = mods, Key = key });
		return item;
	}

	void BuildMenu()
	{
		var ctrl = KeyboardAcceleratorModifiers.Ctrl;
		var ctrlShift = KeyboardAcceleratorModifiers.Ctrl | KeyboardAcceleratorModifiers.Shift;
		_menu.Add(Command("Open…", OnOpenClicked, ctrl, "O"));
		_menu.Add(RecentMenu);
		if (_editor is not null) // only when VS Code is installed
			_menu.Add(Command("Open in VS Code", (_, _) => { if (_engineReady) Web.SendRawMessage(Bridge.BridgeJson.Serialize(new Bridge.EditorRequest())); }, ctrl, "E"));
		_menu.Add(new MenuFlyoutSeparator());
		_menu.Add(Command("Print…", OnPrintClicked, ctrl, "P"));
		_menu.Add(Command("Export PDF…", OnExportPdfClicked, ctrlShift, "E"));
		_menu.Add(new MenuFlyoutSeparator());
		StrictMathItem.Clicked += OnStrictMathClicked;
		StrictMathItem.KeyboardAccelerators.Add(new KeyboardAccelerator { Modifiers = ctrlShift, Key = "M" });
		_menu.Add(StrictMathItem);
	}

	/// <summary>Installed once the page has a window.</summary>
	void InstallTitleBar()
	{
		if (Window is null || _titleBar is not null) return;

		Button ChromeButton(string text, string name, string id)
		{
			var b = new Button { Text = text, FontSize = 14, Padding = new Thickness(12, 4), MinimumHeightRequest = 32, BorderWidth = 0, CornerRadius = 6, BackgroundColor = Colors.Transparent };
			b.SetAppThemeColor(Button.TextColorProperty, InkLight, InkDark);
			SemanticProperties.SetDescription(b, name);
			b.AutomationId = id;
			return b;
		}
		var open = ChromeButton("Open", "Open", "OpenButton");
		open.Clicked += OnOpenClicked;
		var more = ChromeButton("⋯", "Menu", "MenuButton");
		more.FontSize = 18;
		FlyoutBase.SetContextFlyout(more, _menu);
		more.Clicked += (_, _) => ShowMenu(more);

		_titleBar = new TitleBar
		{
			Title = "MdViewerr",
			HeightRequest = 44,
			TrailingContent = new HorizontalStackLayout { Spacing = 2, Padding = new Thickness(0, 0, 8, 0), Children = { open, more } },
		};
		_titleBar.SetAppThemeColor(TitleBar.BackgroundColorProperty, SurfaceLight, SurfaceDark);
		_titleBar.SetAppThemeColor(TitleBar.ForegroundColorProperty, InkLight, InkDark);
		Window.TitleBar = _titleBar;
		UpdateTitle();
	}

	/// <summary>Left click opens the menu (MAUI wires a context flyout to right click only).</summary>
	static void ShowMenu(Button button)
	{
#if WINDOWS
		if (button.Handler?.PlatformView is Microsoft.UI.Xaml.Controls.Button native && native.ContextFlyout is { } flyout)
			flyout.ShowAt(native);
#endif
	}

	/// <summary>Taskbar title and the title bar's subtitle follow the front document.</summary>
	void UpdateTitle()
	{
		if (Window is null) return;
		var name = Active is { } a ? Path.GetFileName(a.Doc.Path) : "";
		Window.Title = name.Length > 0 ? $"{name} — MdViewerr" : "MdViewerr";
		if (_titleBar is not null) _titleBar.Subtitle = name;
	}
}
