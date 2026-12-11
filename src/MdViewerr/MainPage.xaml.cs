using MdViewerr.Bridge;
using MdViewerr.Services;

namespace MdViewerr;

public partial class MainPage : ContentPage
{

	/// <summary>An open tab: its document, the root its links and images stay inside, its watcher.</summary>
	sealed class OpenDoc(LoadDocument doc, string root)
	{
		public LoadDocument Doc = doc;
		public readonly string Root = root;
		/// <summary>Task 42: the source last read, when it differs from what's open (until "Mark as read").</summary>
		public string? Baseline;
		/// <summary>Task 44: the file's comments (JSON), as last saved.</summary>
		public string? Notes;
		public string? Seen; // Task 66
		/// <summary>Task 50: the encoding the user forced for this file (null = auto-detect).</summary>
		public int? CodePage;
		public DocumentWatcher? Watcher;
		/// <summary>Task 45: the git repository holding the file and the revisions offered for "Compare with" (the only ids
		/// a git-show may ask for); <see cref="GitBusy"/> / <see cref="GitAgain"/> fold a burst of writes into one refresh.</summary>
		public string? GitRepo;
		public List<GitRevision>? GitRevs;
		public bool GitBusy, GitAgain;
		/// <summary>Task 92: the page holds edits not yet saved ("doc-dirty").</summary>
		public bool Dirty;
	}

	// Tabs live in the engine (order, rendering, reading position); the host owns files and watchers.
	readonly Dictionary<string, OpenDoc> _docs = new(StringComparer.OrdinalIgnoreCase);
	string _active = "";                          // path of the front tab; "" = the welcome / error page
	ScreenMessage? _error; // the "couldn't open" screen, until a document or the welcome screen replaces it
	bool _engineReady;
	bool _picking;
	readonly RecentFiles _recent = new(RecentFiles.DefaultFile());
	CancellationTokenSource? _relatedScan;
	// VS Code if installed (MDV_EDITOR overrides: the e2e suite must not open the user's VS Code).
	readonly string? _editor = Environment.GetEnvironmentVariable("MDV_EDITOR") is { Length: > 0 } e ? e : EditorLauncher.FindVsCode();
	HashSet<string> _relatedAllowed = new(StringComparer.OrdinalIgnoreCase); // the only paths the panel may open

	public MainPage()
	{
		InitializeComponent();
		Web.RawMessageReceived += OnWebMessage;
#if WINDOWS
		Platforms.Windows.WebViewGuard.Attach(Web,
			files => MainThread.BeginInvokeOnMainThread(async () =>
			{
				if (files.Count == 0) Notify(L.T("SuzuriMD opens Markdown files (.md, .markdown, .txt).")); // Task 55: never a silent drop
				foreach (var f in files) await OpenFileAsync(f); // each in its own tab; the last one in front
			}),
			state => { if (_engineReady) Web.SendRawMessage(BridgeJson.Serialize(new DragMessage(state, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()))); },
			format => MainThread.BeginInvokeOnMainThread(() => Web.SendRawMessage(BridgeJson.Serialize(new CopyRequest(format)))),
			ImageAllowed,
			blocked =>
			{
				if (blocked.CanAllow) lock (_blockedImages) _blockedImages.Add(blocked.Path);
				MainThread.BeginInvokeOnMainThread(() => { if (_engineReady) Web.SendRawMessage(BridgeJson.Serialize(blocked)); });
			},
			() => MainThread.BeginInvokeOnMainThread(TellWebViewMissing));
		// Backstop for a failure WebView2 doesn't report: no web view 15 s after start.
		Dispatcher.StartTimer(TimeSpan.FromSeconds(15), () => { if (!_engineReady && !Platforms.Windows.WebViewGuard.Started) TellWebViewMissing(); return false; });
#endif

		L.Set(L.Initial(DataDir, System.Globalization.CultureInfo.CurrentUICulture)); // Task 77: before anything is labelled
		BuildMenu();
		RebuildRecentMenu();
		Loaded += (_, _) => InstallTitleBar();

		// Task 73: files from later launches (a double-click, an agent's "SuzuriMD.exe plan.md") come here as tabs.
#if WINDOWS
		WinUI.App.Single?.Listen(path => MainThread.BeginInvokeOnMainThread(() =>
		{
			if (path.Length > 0 && !Directory.Exists(path)) _ = OpenFileAsync(path);
			Platforms.Windows.WindowFront.Bring(Window);
		}));
#endif
		// "Open with…" / a file dropped on the exe arrives as the first argument. One that isn't there (a stale
		// shortcut, a deleted file) shows the error screen instead of a silent welcome (Task 54); a folder is ignored.
		var args = Environment.GetCommandLineArgs();
		if (args.Length > 1 && !string.IsNullOrWhiteSpace(args[1]) && !Directory.Exists(args[1])) _ = OpenFileAsync(args[1]);
	}

	/// <summary>A file the USER chose (dialog, drop, command line, recent): its folder becomes the root.</summary>
	/// <remarks>The root grows to the repo / vault / site root (PathGuard.RootFor, Task 30).</remarks>
	Task OpenFileAsync(string path) => OpenInTabAsync(path, PathGuard.RootFor(path));

	// Task 30: images outside the root. Trusted folders persist (data folder); "Load this image" lasts the session;
	// the engine may only ask about paths the host itself reported as blocked.
	readonly TrustedFolders _trusted = new(TrustedFolders.DefaultFile());
	readonly EncodingChoices _encodings = new(EncodingChoices.DefaultFile());

	/// <summary>
	/// Task 51: an embed's text. The tab names the root (a tab the host opened); "from" is only where relative names
	/// start — whatever it says, the result stays inside that root (WikiLinks → LinkPolicy). Markdown only, ≤ 2 MB.
	/// </summary>
	async Task<Transclusion?> TranscludeAsync(string? json)
	{
		int id;
		string tab, from, name;
		try
		{
			using var d = System.Text.Json.JsonDocument.Parse(json ?? "");
			var r = d.RootElement;
			(id, tab, from, name) = (r.GetProperty("id").GetInt32(), r.GetProperty("tab").GetString() ?? "", r.GetProperty("from").GetString() ?? "", r.GetProperty("name").GetString() ?? "");
		}
		catch (Exception e) when (e is System.Text.Json.JsonException or KeyNotFoundException or InvalidOperationException or FormatException) { return null; }
		if (!_docs.TryGetValue(tab, out var od)) return null;
		if (!PathGuard.Inside(od.Root, from)) from = od.Doc.Path;
		var target = WikiLinks.Resolve(od.Root, from, name);
		if (target is null || !DocumentLoader.Extensions.Contains(Path.GetExtension(target), StringComparer.OrdinalIgnoreCase))
			return new Transclusion(id, Error: "not found");
		try
		{
			if (new FileInfo(target).Length > RelatedFiles.MaxScanBytes) return new Transclusion(id, target, Error: "too large");
			var doc = await DocumentLoader.ReadAsync(target);
			var embedded = new OpenDoc(doc, od.Root);
			return new Transclusion(id, target, doc.Markdown, BaseUrl(embedded));
		}
		catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return new Transclusion(id, target, Error: "can't read"); }
	}

	/// <summary>⋯ > Fix garbled text… (Task 50; named for what you see, Task 61): decode the front file again as chosen; remembered per file.</summary>
	async Task ReopenWithEncodingAsync()
	{
		if (Active is not { } od) return;
		var auto = L.T("Auto-detect");
		var pick = await DisplayActionSheetAsync(L.T("Strange symbols instead of letters? Pick the file's encoding (now {enc})", ("enc", od.Doc.Encoding ?? "UTF-8")), L.T("Cancel"), null,
			[auto, .. DocumentLoader.Choices.Select(c => c.Name)]);
		if (pick is null || pick == L.T("Cancel")) return;
		int? codePage = pick == auto ? null : DocumentLoader.Choices.First(c => c.Name == pick).CodePage;
		LoadDocument doc;
		try { doc = await DocumentLoader.ReadAsync(od.Doc.Path, codePage); }
		catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { await DisplayAlertAsync(L.T("Couldn't reopen"), DocumentLoader.Explain(ex), L.T("OK")); return; }
		_encodings.Set(od.Doc.Path, codePage);
		od.CodePage = codePage;
		od.Doc = doc;
		Send(od, focus: true);
		UpdateRelated();
	}
	readonly HashSet<string> _sessionImages = new(StringComparer.OrdinalIgnoreCase);
	readonly HashSet<string> _blockedImages = new(StringComparer.OrdinalIgnoreCase);
	readonly HashSet<string> _offeredFolders = new(StringComparer.OrdinalIgnoreCase); // Task 57: what "Show in folder" may show
	bool _migrationTold; // Task 88
	int _pageErrors;
	Services.ReadingSettings _reading = Services.ReadingSettings.Load(Services.ReadingSettings.DefaultFile()); // Task 88

	bool _webViewTold;

	/// <summary>Installed from the Store (MSIX): the package's manifest declares the file types.</summary>
	static bool Packaged => Services.DataFolder.PackageState(AppContext.BaseDirectory, "") is not null;

	/// <summary>Settings > Open Markdown files with SuzuriMD (Task 89): the installer's per-user keys, on or off.</summary>
	void SetAssociations(bool on)
	{
		if (Packaged) return;
		try
		{
			var exe = Environment.ProcessPath ?? Path.Combine(AppContext.BaseDirectory, "SuzuriMD.exe");
			var icon = Path.Combine(AppContext.BaseDirectory, "markdown.ico");
			if (on) Services.FileAssociations.Register(Services.FileAssociations.Base, exe, File.Exists(icon) ? icon : exe + ",0", L.T("Markdown document"));
			else Services.FileAssociations.Unregister(Services.FileAssociations.Base);
		}
		catch (Exception e) when (e is UnauthorizedAccessException or IOException or System.Security.SecurityException)
		{
			Notify(L.T("Windows didn't let SuzuriMD change the file types ({reason}).", ("reason", e.Message)));
		}
	}

	/// <summary>
	/// The page can't run without Microsoft Edge WebView2 Runtime. Missing or damaged (a Windows Sandbox image that
	/// registers a runtime version it doesn't hold is one case), the window would stay blank: say so, once, with where
	/// to get or repair it — the link opens in the user's browser; SuzuriMD itself still connects to nothing.
	/// </summary>
	async void TellWebViewMissing()
	{
		if (_webViewTold || _engineReady) return;
		_webViewTold = true;
		if (await DisplayAlertAsync(L.T("SuzuriMD needs the WebView2 runtime"),
			L.T("Microsoft Edge WebView2 Runtime shows SuzuriMD's pages, and it is missing or damaged on this computer. Install it, or repair it in Settings > Apps > Installed apps > Microsoft Edge WebView2 Runtime > Modify; then start SuzuriMD again."),
			L.T("Get WebView2"), L.T("Close")))
			await Launcher.Default.OpenAsync("https://developer.microsoft.com/microsoft-edge/webview2/");
	}

	/// <summary>⋯ > Settings… (Task 88): the page's dialog, with the installed fonts.</summary>
	void OpenSettings()
	{
		if (!_engineReady) return;
		var reading = _reading;
		_ = Task.Run(() =>
		{
			var fonts = Services.InstalledFonts.Read();
			var styles = Services.ReadingSettings.ReadStyles(Services.ReadingSettings.StylesFolder());
			bool? assoc = Packaged ? null : Services.FileAssociations.IsRegistered(Services.FileAssociations.Base); // the Store's manifest owns them there
			MainThread.BeginInvokeOnMainThread(() => Web.SendRawMessage(BridgeJson.Serialize(new SettingsMessage(reading, fonts, true, styles, assoc))));
		});
	}

	/// <summary>⋯ > Style (Task 86): pick a template; the page applies it (and drops an id it doesn't know).</summary>
	void SetStyle(string id)
	{
		_reading = _reading with { Style = id };
		_reading.Save(Services.ReadingSettings.DefaultFile());
		if (_engineReady) Web.SendRawMessage(BridgeJson.Serialize(new SettingsMessage(_reading, Styles: Services.ReadingSettings.ReadStyles(Services.ReadingSettings.StylesFolder()))));
	}

	/// <summary>⋯ > Text width (Task 87): the page applies it with the reading place kept.</summary>
	void SetWidth(string width)
	{
		_reading = _reading with { Width = width };
		_reading.Save(Services.ReadingSettings.DefaultFile());
		BuildMenu();
		RebuildRecentMenu();
		if (_engineReady) Web.SendRawMessage(BridgeJson.Serialize(new SettingsMessage(_reading, Styles: Services.ReadingSettings.ReadStyles(Services.ReadingSettings.StylesFolder()))));
	}

	/// <summary>⋯ > Style > Open styles folder: made on first use, with a README saying what a template may set.</summary>
	void OpenStylesFolder()
	{
		var folder = Services.ReadingSettings.StylesFolder();
		try
		{
			Directory.CreateDirectory(folder);
			var readme = Path.Combine(folder, "README.txt");
			if (!File.Exists(readme)) File.WriteAllText(readme, StylesReadme);
			System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("explorer.exe") { ArgumentList = { folder } })?.Dispose();
		}
		catch (Exception e) when (e is IOException or UnauthorizedAccessException or System.ComponentModel.Win32Exception) { System.Diagnostics.Debug.WriteLine($"[styles] {e.Message}"); }
	}

	const string StylesReadme = """
		Sumi style templates
		====================
		Each .json file here is a style template; pick it in ... > Style or in Settings. Example (ocean.json):

		{
		  "name": "Ocean",
		  "tokens": { "--font-read": "Georgia, serif", "--text": "17px", "--leading": "1.6", "--measure": "44rem" },
		  "light":  { "--bg": "#f4f8fb", "--fg": "#14202b", "--accent": "#0a5c99" },
		  "dark":   { "--bg": "#0e1620", "--fg": "#dde7f0", "--accent": "#6cb6f0" }
		}

		"tokens" apply in both light and dark; "light" and "dark" in one of them. Only these variables, with plain values:
		  fonts:   --font-read --font-display --font-ui --font-mono  (a list of font names)
		  sizes:   --text (12-28px) --leading (1.2-2.4) --measure (20-80rem) --radius (0-16px)
		  colours: --bg --surface --fg --muted --rule --code-bg --accent --mark --find --find-line --find-current
		           --find-current-fg --changed --alert-note --alert-tip --alert-important --alert-warning --alert-caution
		           --syn-keyword --syn-string --syn-number --syn-comment --syn-type --syn-def --syn-property --syn-meta
		           --syn-invalid  (#rgb, #rrggbb or rgb(...))
		Anything else is ignored. A template whose text, muted text or links don't stand out from the paper (WCAG AA), or
		whose review marks would be hard to tell apart, is skipped with a notice. Windows High Contrast always wins.
		""";

	/// <summary>⋯ > Appearance: remembered like Settings > Appearance, applied now, the menu's tick moved.</summary>
	void SetAppearance(string appearance)
	{
		_reading = _reading with { Appearance = appearance };
		_reading.Save(Services.ReadingSettings.DefaultFile());
		ApplyAppearance();
		BuildMenu();
		RebuildRecentMenu();
		if (_engineReady) Web.SendRawMessage(BridgeJson.Serialize(new SettingsMessage(_reading, Styles: Services.ReadingSettings.ReadStyles(Services.ReadingSettings.StylesFolder()))));
	}

	/// <summary>Settings > Appearance: the page (WebView2's colour scheme) and the app's own chrome.</summary>
	void ApplyAppearance()
	{
#if WINDOWS
		MdViewerr.Platforms.Windows.WebViewGuard.SetScheme(_reading.Appearance);
#endif
		if (Application.Current is { } app)
			app.UserAppTheme = _reading.Appearance switch { "light" => AppTheme.Light, "dark" => AppTheme.Dark, _ => AppTheme.Unspecified };
	}
	// Task 67: Markdown files written under an open document's root this session (watched), and the watchers.
	readonly Dictionary<string, DateTime> _written = new(StringComparer.OrdinalIgnoreCase);
	readonly Dictionary<string, FileSystemWatcher> _rootWatchers = new(StringComparer.OrdinalIgnoreCase);
	CancellationTokenSource? _writtenDebounce;
	// The folder scans (changed files, backlinks) per document, reused until a Markdown file under a watched root is
	// written, created, renamed or deleted, or a baseline changes: switching tabs quickly doesn't rescan.
	// ponytail: one global generation, so a write in any root drops every entry; per-root if many roots are open at once.
	int _relatedGen;
	readonly Dictionary<string, (int Gen, List<RelatedEntry> Changed, List<RelatedEntry> Back)> _relatedCache = new(StringComparer.OrdinalIgnoreCase);

	/// <summary>Watch every root that has an open document (and only those): a write there may be the agent's.</summary>
	void WatchRoots()
	{
		var roots = _docs.Values.Select(d => d.Root).ToHashSet(StringComparer.OrdinalIgnoreCase);
		foreach (var r in _rootWatchers.Keys.Where(r => !roots.Contains(r)).ToList()) { _rootWatchers[r].Dispose(); _rootWatchers.Remove(r); }
		foreach (var r in roots.Where(r => !_rootWatchers.ContainsKey(r) && Directory.Exists(r)))
		{
			try
			{
				var w = new FileSystemWatcher(r) { IncludeSubdirectories = true, NotifyFilter = NotifyFilters.LastWrite | NotifyFilters.FileName };
				void Hit(string? p)
				{
					if (p is null || !DocumentLoader.Extensions.Contains(Path.GetExtension(p), StringComparer.OrdinalIgnoreCase)) return;
					var full = Path.GetFullPath(p);
					lock (_written) _written[full] = DateTime.UtcNow;
					Interlocked.Increment(ref _relatedGen);
					if (full.Equals(_active, StringComparison.OrdinalIgnoreCase)) return; // its own watcher already refreshes the panel
					var cts = new CancellationTokenSource();
					Interlocked.Exchange(ref _writtenDebounce, cts)?.Cancel();
					_ = Task.Delay(600, cts.Token).ContinueWith(_ => MainThread.BeginInvokeOnMainThread(UpdateRelated), cts.Token, TaskContinuationOptions.OnlyOnRanToCompletion, TaskScheduler.Default);
				}
				w.Changed += (_, e) => Hit(e.FullPath);
				w.Created += (_, e) => Hit(e.FullPath);
				w.Renamed += (_, e) => Hit(e.FullPath);
				w.Deleted += (_, _) => Interlocked.Increment(ref _relatedGen);
				w.EnableRaisingEvents = true;
				_rootWatchers[r] = w;
			}
			catch (Exception e) when (e is IOException or ArgumentException or UnauthorizedAccessException) { /* no list of touched files for this root */ }
		}
	}

	bool ImageAllowed(string canonical)
	{
		lock (_sessionImages) if (_sessionImages.Contains(canonical)) return true;
		return _trusted.Covers(canonical);
	}

	bool WasBlocked(string? path)
	{
		if (path is null) return false;
		lock (_blockedImages) return _blockedImages.Contains(path);
	}

	void RetryImages() { if (_engineReady) Web.SendRawMessage(BridgeJson.Serialize(new ImageRetry())); }

	async Task TrustFolderAsync(string image)
	{
		var folder = Path.GetDirectoryName(image)!;
		var ok = await DisplayAlertAsync(L.T("Trust this folder?"),
			L.T("Images in\n{folder}\nand its subfolders will show in every document and in exports.\n\nYou can remove it later: ⋯ > Image folders you allowed.", ("folder", folder)),
			L.T("Trust"), L.T("Cancel"));
		if (ok && _trusted.Add(folder)) RetryImages();
	}

	async Task ManageTrustedFoldersAsync()
	{
		var folders = _trusted.Load();
		if (folders.Count == 0)
		{
			await DisplayAlertAsync(L.T("Image folders you allowed"), L.T("None yet. An image from outside the document's folder offers \"Trust this folder\"."), L.T("OK"));
			return;
		}
		var pick = await DisplayActionSheetAsync(L.T("Image folders you allowed — choose one to remove"), L.T("Close"), null, [.. folders]);
		if (pick is null || !folders.Contains(pick)) return;
		if (await DisplayAlertAsync(L.T("Remove trusted folder?"), pick, L.T("Remove"), L.T("Cancel"))) _trusted.Remove(pick);
	}

	/// <summary>Open (or bring to the front) a document under <paramref name="root"/>; links keep their tab's root.</summary>
	async Task OpenInTabAsync(string path, string root)
	{
		var full = Path.GetFullPath(path);
		if (_docs.TryGetValue(full, out var open))
		{
			_active = full;
			Send(open, focus: true);
			Remember(full);
			return;
		}
		LoadDocument doc;
		var codePage = _encodings.Get(full);
		try
		{
			doc = await DocumentLoader.ReadAsync(full, codePage);
		}
		catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
		{
			// ponytail: the error renders in the view itself (the placeholder tab) — works even before
			// the window and engine are ready, so there's no second (dialog) error path.
			_error = new ScreenMessage("error", Path: full, Message: DocumentLoader.Explain(ex));
			_active = "";
			SendPlaceholder();
			return;
		}
		if (_docs.TryGetValue(full, out open)) { _active = full; Send(open, focus: true); return; } // opened twice at once
		_error = null;
		var od = new OpenDoc(doc, root) { CodePage = codePage };
		od.Baseline = _review.Load(full) is { } last && last != doc.Markdown ? last : null;
		od.Notes = _review.LoadNotes(full);
		od.Seen = od.Baseline is null ? null : _review.LoadSeen(full); // no review, nothing to have seen
		_docs[full] = od;
		od.Watcher = new DocumentWatcher(doc, changed => MainThread.BeginInvokeOnMainThread(() =>
		{
			if (!_docs.TryGetValue(full, out var still) || still != od) return; // closed meanwhile
			od.Doc = changed;
			Send(od, focus: false); // background tabs update too; the engine keeps the front tab
			UpdateGit(od); // Task 45
			if (od == Active) { UpdateRelated(); UpdateTitle(); } // links may have changed; so may the encoding
		}), codePage: () => od.CodePage);
		_active = full;
		Send(od, focus: true);
		Remember(full);
		WatchRoots(); // Task 67
		UpdateGit(od); // Task 45
	}

	void Remember(string path)
	{
		_recent.Add(path);
		RebuildRecentMenu();
		UpdateRelated();
	}

	/// <summary>
	/// Recompute the related-files panel for the front tab: links and folder at once (small), backlinks
	/// in the background (a bounded scan of the root); a newer request cancels an older scan.
	/// </summary>
	void UpdateRelated()
	{
		_relatedScan?.Cancel();
		if (Active is not { } od) return;
		var cts = _relatedScan = new CancellationTokenSource();
		var (root, path, text) = (od.Root, od.Doc.Path, od.Doc.Markdown);
		_ = Task.Run(() =>
		{
			var links = RelatedFiles.Links(root, path, text, RelatedFiles.TryRead);
			var folder = RelatedFiles.Folder(root, path);
			if (cts.IsCancellationRequested) return;
			var gen = Volatile.Read(ref _relatedGen);
			lock (_relatedCache)
				if (_relatedCache.TryGetValue(path, out var hit) && hit.Gen == gen)
				{
					SendRelated(new RelatedMessage(path, links, hit.Back, folder, hit.Changed), cts);
					return;
				}
			SendRelated(new RelatedMessage(path, links, null, folder), cts);
			// Task 67: the files the agent touched under this root (differ from what was last read, or written while open).
			Dictionary<string, DateTime> written;
			lock (_written) written = new(_written, StringComparer.OrdinalIgnoreCase);
			var changed = ChangedFiles.Find(root, path, f => _review.Has(f) ? _review.Load(f) : null, written, RelatedFiles.TryRead, cts.Token);
			SendRelated(new RelatedMessage(path, links, null, folder, changed), cts);
			var back = RelatedFiles.Backlinks(root, path, RelatedFiles.TryRead, cts.Token);
			if (cts.IsCancellationRequested) return; // a cancelled scan may be partial: never cache it
			lock (_relatedCache) _relatedCache[path] = (gen, changed, back);
			SendRelated(new RelatedMessage(path, links, back, folder, changed), cts);
		}, cts.Token).ContinueWith(t => System.Diagnostics.Debug.WriteLine($"[related] {t.Exception?.GetBaseException().Message}"),
			TaskContinuationOptions.OnlyOnFaulted);
	}

	void SendRelated(RelatedMessage m, CancellationTokenSource cts) => MainThread.BeginInvokeOnMainThread(() =>
	{
		if (cts.IsCancellationRequested || !_engineReady) return;
		var allowed = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
		void Collect(IEnumerable<RelatedEntry>? list)
		{
			foreach (var e in list ?? []) { if (e.Kind == "md" && !e.Missing) allowed.Add(e.Path); Collect(e.Children); }
		}
		Collect(m.Links); Collect(m.Backlinks); Collect(m.Folder);
		foreach (var e in m.Changed ?? []) allowed.Add(e.Path); // Task 67
		_relatedAllowed = allowed;
		Web.SendRawMessage(BridgeJson.Serialize(m));
	});

	/// <summary>File > Open Recent: files that still exist, newest first; then "Clear Recent".</summary>
	void RebuildRecentMenu() => MainThread.BeginInvokeOnMainThread(() =>
	{
		RecentMenu.Clear();
		var items = _recent.Existing();
		if (items.Count == 0)
		{
			RecentMenu.Add(new MenuFlyoutItem { Text = L.T("No recent files"), IsEnabled = false });
			return;
		}
		foreach (var path in items)
		{
			var item = new MenuFlyoutItem { Text = $"{Path.GetFileName(path)}  —  {Path.GetDirectoryName(path)}" };
			item.Clicked += (_, _) => _ = OpenFileAsync(path);
			RecentMenu.Add(item);
		}
		RecentMenu.Add(new MenuFlyoutSeparator());
		var clear = new MenuFlyoutItem { Text = L.T("Clear Recent") };
		clear.Clicked += (_, _) => { _recent.Clear(); RebuildRecentMenu(); };
		RecentMenu.Add(clear);
	});

	OpenDoc? Active => _docs.GetValueOrDefault(_active);

	/// <summary>Push a document to the engine (once it's listening); a focused one also titles the window.</summary>
	void Send(OpenDoc od, bool focus) => MainThread.BeginInvokeOnMainThread(() =>
	{
		if (focus) UpdateTitle();
		if (_engineReady)
			Web.SendRawMessage(BridgeJson.Serialize(od.Doc with { Base = BaseUrl(od), Focus = focus, Baseline = od.Baseline, Notes = od.Notes, Seen = od.Seen }));
	});

	void SendPlaceholder() => MainThread.BeginInvokeOnMainThread(() =>
	{
		UpdateTitle();
		if (!_engineReady) return;
		var screen = _error ?? new ScreenMessage("welcome",
			Recent: [.. _recent.Existing().Take(6).Select(p => new RecentEntry(p, Path.GetFileName(p), Path.GetDirectoryName(p) ?? ""))]);
		Web.SendRawMessage(BridgeJson.Serialize(screen));
	});

	/// <summary>Where a document's relative images resolve: its folder under its tab's mapped root, or null.</summary>
	static string? BaseUrl(OpenDoc od)
	{
#if WINDOWS
		return Platforms.Windows.WebViewGuard.MapRoot(od.Root) is null ? null : LinkPolicy.BaseUrl(od.Root, od.Doc.Path);
#else
		return null; // ponytail: macOS needs a WKURLSchemeHandler for the same mapping
#endif
	}

	/// <summary>The engine (re)started: give it every open document, then the front one.</summary>
	void SendAll()
	{
		if (_docs.Count == 0) { SendPlaceholder(); return; }
		foreach (var od in _docs.Values) if (!od.Doc.Path.Equals(_active, StringComparison.OrdinalIgnoreCase)) Send(od, focus: true);
		if (Active is { } a) Send(a, focus: true);
		foreach (var od in _docs.Values) UpdateGit(od); // Task 45
	}

	// Task 45: git history for "Compare with". git.exe when installed, else LibGit2Sharp (bundled) — the user's choice;
	// made once, lazily (finding git.exe walks PATH). Read-only: only rev-parse / log / for-each-ref / show.
	readonly Lazy<IGitSource?> _git = new(GitSources.Create);

	/// <summary>List the document's revisions in the background and tell the page; a write during a refresh asks for one
	/// more afterwards (an agent writing in bursts starts one git run at a time, not one per write).</summary>
	void UpdateGit(OpenDoc od)
	{
		if (od.GitBusy) { od.GitAgain = true; return; }
		od.GitBusy = true;
		var path = od.Doc.Path;
		_ = Task.Run(() =>
		{
			var git = _git.Value;
			var repo = git?.RepoRoot(path);
			var revs = repo is null ? null : git!.Revisions(repo, path);
			MainThread.BeginInvokeOnMainThread(() =>
			{
				od.GitBusy = false;
				if (!_docs.TryGetValue(path, out var still) || still != od) return; // closed meanwhile
				od.GitRepo = repo;
				od.GitRevs = revs;
				if (_engineReady && revs is { Count: > 0 }) Web.SendRawMessage(BridgeJson.Serialize(new GitMessage(path, revs)));
				if (od.GitAgain) { od.GitAgain = false; UpdateGit(od); }
			});
		}).ContinueWith(t => System.Diagnostics.Debug.WriteLine($"[git] {t.Exception?.GetBaseException().Message}"), TaskContinuationOptions.OnlyOnFaulted);
	}

	/// <summary>The page asks for the document at a revision ({path, id}): only an open document, only an id we listed.</summary>
	void ShowGit(string? data)
	{
		string? path, id;
		try
		{
			using var d = System.Text.Json.JsonDocument.Parse(data ?? "");
			path = d.RootElement.GetProperty("path").GetString();
			id = d.RootElement.GetProperty("id").GetString();
		}
		catch (Exception e) when (e is System.Text.Json.JsonException or KeyNotFoundException or InvalidOperationException) { return; }
		if (path is null || id is null || !_docs.TryGetValue(path, out var od) || od.GitRepo is not { } repo
			|| od.GitRevs?.Any(r => r.Id == id) != true || _git.Value is not { } git) return;
		var codePage = od.CodePage;
		_ = Task.Run(() =>
		{
			var bytes = git.Show(repo, id, path);
			string? text = null;
			if (bytes is { Length: <= 16 * 1024 * 1024 }) // ponytail: the same order as the largest documents we render
			{
				var decoded = DocumentLoader.Decode(bytes, codePage).Text;
				if (!DocumentLoader.LooksBinary(decoded)) text = decoded;
			}
			MainThread.BeginInvokeOnMainThread(() =>
			{
				if (_engineReady && _docs.ContainsKey(path)) Web.SendRawMessage(BridgeJson.Serialize(new GitText(path, id, text)));
			});
		}).ContinueWith(t => System.Diagnostics.Debug.WriteLine($"[git] {t.Exception?.GetBaseException().Message}"), TaskContinuationOptions.OnlyOnFaulted);
	}

	// Task 42: what's been read. A document counts as read when the reader leaves it (switches away, closes it,
	// quits) or says so ("Mark as read"); the review shows what changed since.
	readonly ReviewStore _review = new(ReviewStore.DefaultDir());

	/// <summary>
	/// Task 91: write the user's edit. Refused when editing is off, while the file is being written (Task 75's 1.5 s),
	/// or by <see cref="DocumentWriter.Save"/> (changed on disk, read-only, a character the encoding can't hold).
	/// Saved: with no review pending the saved text is what was last read; with one pending, the edit is applied to its
	/// baseline too when that's unambiguous, so the user's own words don't show as a change.
	/// </summary>
	void SaveDocument(OpenDoc od, string text, string? basis = null, bool keep = false)
	{
		var r = !_reading.Editing ? new SaveResult(SaveOutcome.Off)
			: od.Watcher is not { } w ? new SaveResult(SaveOutcome.Failed, "no watcher")
			: w.QuietMs < 1500 ? new SaveResult(SaveOutcome.Busy)
			: w.WriteThrough(text, () => DocumentWriter.Save(od.Doc.Path, basis ?? od.Doc.Markdown, text, od.CodePage));
		if (r.Outcome != SaveOutcome.Saved)
		{
			var why = DocumentWriter.Explain(r);
			Notify(why);
			Web.SendRawMessage(BridgeJson.Serialize(new SavedMessage(od.Doc.Path, false, why)));
			_closeAfterSave = false; // Save on close: one failed, so the window stays
			return;
		}
		var old = basis ?? od.Doc.Markdown;
		od.Doc = od.Doc with { Markdown = text };
		if (keep) { if (od.Baseline == text) { MarkRead(od); od.Baseline = null; od.Seen = null; } } // every change undone: nothing left to review
		else if (od.Baseline is null) MarkRead(od);
		else if (DocumentWriter.Rebase(od.Baseline, old, text) is { } rebased)
		{
			od.Baseline = rebased == text ? null : rebased;
			_review.Save(od.Doc.Path, rebased);
			if (od.Baseline is null) od.Seen = null;
		}
		Send(od, focus: false);
		Web.SendRawMessage(BridgeJson.Serialize(new SavedMessage(od.Doc.Path, true)));
		if (od == Active) UpdateRelated();
	}

	void MarkRead(OpenDoc? od) { if (od is not null) { _review.Save(od.Doc.Path, od.Doc.Markdown); Interlocked.Increment(ref _relatedGen); } }

	/// <summary>Leaving the app: everything open has been read.</summary>
	public void SaveReadState() { foreach (var od in _docs.Values) MarkRead(od); }

	async Task ClearReviewHistoryAsync()
	{
		if (await DisplayAlertAsync(L.T("Forget what you've read?"), L.T("SuzuriMD forgets what you last read in every file (kept only on this computer). Changes will show again from the next time you read a file."), L.T("Clear"), L.T("Cancel")))
		{
			_review.Clear();
			Interlocked.Increment(ref _relatedGen);
		}
	}

	/// <summary>A short message in the page (Task 55): for things that happened without a document changing.</summary>
	void Notify(string text, string? action = null, string? path = null)
	{
		if (_engineReady) Web.SendRawMessage(BridgeJson.Serialize(new Notice(text, action, path)));
	}

	void CloseTab(string path)
	{
		if (path == "") // the error screen closed (Task 53): back to the welcome screen if nothing else is open
		{
			_error = null;
			if (_docs.Count == 0) SendPlaceholder();
			return;
		}
		if (!_docs.Remove(path, out var od)) return;
		MarkRead(od);
		od.Watcher?.Dispose();
		WatchRoots(); // Task 67: a root with no document left isn't watched
		if (_docs.Count == 0)
		{
			_active = "";
			_error = null;
			SendPlaceholder();
		}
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
			var path = await Platforms.Windows.NativeFilePicker.PickFileAsync(hwnd, L.T("Open Markdown"), DocumentLoader.Extensions);
#else
			var path = (await FilePicker.Default.PickAsync(new PickOptions
			{
				PickerTitle = L.T("Open Markdown"),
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

	void OnStrictMathClicked(object? sender, EventArgs e)
	{
		if (_engineReady) Web.SendRawMessage(BridgeJson.Serialize(new MathToggle()));
	}

	void OnPrintClicked(object? sender, EventArgs e)
	{
#if WINDOWS
		Platforms.Windows.WebViewGuard.Print();
#endif
	}

	void OnExportPdfClicked(object? sender, EventArgs e) => ShowExportDialog();

	TaskCompletionSource<string>? _exportHtml;
	TaskCompletionSource<string>? _exportDocx;

	/// <summary>Export ▸ Word (Task 30d): the page's block model, written as OOXML by the host (no library).</summary>
	async Task ExportDocxAsync()
	{
#if WINDOWS
		if (!_engineReady || _picking || Active is not { } doc) return;
		_picking = true;
		try
		{
			var hwnd = WinRT.Interop.WindowNative.GetWindowHandle((Microsoft.UI.Xaml.Window)Window!.Handler!.PlatformView!);
			var path = await Platforms.Windows.NativeFilePicker.SaveFileAsync(hwnd, L.T("Export Word"), L.T("Word document"), ".docx", Path.ChangeExtension(Path.GetFileName(doc.Doc.Path), ".docx"));
			if (path is null) return;
			await Platforms.Windows.WebViewGuard.EmulateSchemeAsync("light"); // pictures of formulas / images for a white page
			try
			{
				_exportReady = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
				Web.SendRawMessage(BridgeJson.Serialize(new ExportPrepare(false, "follow", Shot: true)));
				await Task.WhenAny(_exportReady.Task, Task.Delay(10_000));
				_exportDocx = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
				Web.SendRawMessage(BridgeJson.Serialize(new ExportDocx()));
				if (await Task.WhenAny(_exportDocx.Task, Task.Delay(60_000)) != _exportDocx.Task || DocxDoc.Parse(_exportDocx.Task.Result) is not { } model)
				{
					await DisplayAlertAsync(L.T("Export Word"), L.T("The document couldn't be read for export."), L.T("OK"));
					return;
				}
				var pictures = await Platforms.Windows.WebViewGuard.DocxPicturesAsync(model);
				try { await File.WriteAllBytesAsync(path, DocxWriter.Write(model, pictures, DocxFonts.From(_reading, model.Fonts))); }
				catch (Exception e) when (e is IOException or UnauthorizedAccessException) { await DisplayAlertAsync(L.T("Export Word"), L.T("Couldn't write {path}.", ("path", path)), L.T("OK")); }
			}
			finally
			{
				Web.SendRawMessage(BridgeJson.Serialize(new ExportDone()));
				await Platforms.Windows.WebViewGuard.EmulateSchemeAsync(null);
			}
		}
		finally
		{
			_picking = false;
		}
#else
		await Task.CompletedTask;
#endif
	}

	/// <summary>Export ▸ PNG (Task 30c): the page in shot mode, captured in strips and stitched by the host.</summary>
	async Task ExportPngAsync()
	{
#if WINDOWS
		if (!_engineReady || _picking || Active is not { } doc) return;
		_picking = true;
		try
		{
			var hwnd = WinRT.Interop.WindowNative.GetWindowHandle((Microsoft.UI.Xaml.Window)Window!.Handler!.PlatformView!);
			var path = await Platforms.Windows.NativeFilePicker.SaveFileAsync(hwnd, L.T("Export PNG"), L.T("PNG image"), ".png", Path.ChangeExtension(Path.GetFileName(doc.Doc.Path), ".png"));
			if (path is null) return;
			_exportReady = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
			Web.SendRawMessage(BridgeJson.Serialize(new ExportPrepare(false, "follow", Shot: true)));
			await Task.WhenAny(_exportReady.Task, Task.Delay(10_000));
			string? error;
			try { error = await Platforms.Windows.WebViewGuard.ExportPngAsync(path); }
			finally { Web.SendRawMessage(BridgeJson.Serialize(new ExportDone())); }
			if (error is not null) await DisplayAlertAsync(L.T("Export PNG"), error, L.T("OK"));
		}
		finally
		{
			_picking = false;
		}
#else
		await Task.CompletedTask;
#endif
	}

	/// <summary>Export ▸ HTML (Task 30b): the engine's standalone page, images + fonts inlined by the host.</summary>
	async Task ExportHtmlAsync()
	{
#if WINDOWS
		if (!_engineReady || _picking || Active is not { } doc) return;
		_picking = true;
		try
		{
			var hwnd = WinRT.Interop.WindowNative.GetWindowHandle((Microsoft.UI.Xaml.Window)Window!.Handler!.PlatformView!);
			var path = await Platforms.Windows.NativeFilePicker.SaveFileAsync(hwnd, L.T("Export HTML"), L.T("Web page"), ".html", Path.ChangeExtension(Path.GetFileName(doc.Doc.Path), ".html"));
			if (path is null) return;
			_exportHtml = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
			Web.SendRawMessage(BridgeJson.Serialize(new ExportHtml()));
			if (await Task.WhenAny(_exportHtml.Task, Task.Delay(60_000)) != _exportHtml.Task) return;
			var html = await Platforms.Windows.WebViewGuard.InlineAsync(_exportHtml.Task.Result);
			try { await File.WriteAllTextAsync(path, html, new System.Text.UTF8Encoding(false)); }
			catch (Exception e) when (e is IOException or UnauthorizedAccessException) { await DisplayAlertAsync(L.T("Export HTML"), L.T("Couldn't write {path}.", ("path", path)), L.T("OK")); }
		}
		finally
		{
			_picking = false;
		}
#else
		await Task.CompletedTask;
#endif
	}

	// Export ▸ PDF (Task 30a): the engine shows the settings dialog; its answer ('export-pdf') comes back here.
	readonly string _exportFile = PdfSettings.DefaultFile();
	TaskCompletionSource<bool>? _exportReady; // true = the page printed dark

	void ShowExportDialog()
	{
		if (!_engineReady || Active is null || _picking) return;
		Web.SendRawMessage(BridgeJson.Serialize(new ExportDialog("pdf", PdfSettings.Load(_exportFile))));
	}

	async Task ExportPdfAsync(string? settingsJson)
	{
#if WINDOWS
		if (_picking || Active is not { } doc) return; // one export at a time
		_picking = true;
		try
		{
			var settings = PdfSettings.Parse(settingsJson); // from the page: validated
			settings.Save(_exportFile);
			var hwnd = WinRT.Interop.WindowNative.GetWindowHandle((Microsoft.UI.Xaml.Window)Window!.Handler!.PlatformView!);
			var name = Path.ChangeExtension(Path.GetFileName(doc.Doc.Path), ".pdf");
			var path = await Platforms.Windows.NativeFilePicker.SaveFileAsync(hwnd, L.T("Export PDF"), "PDF", ".pdf", name);
			if (path is null) return;
			_exportReady = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
			Web.SendRawMessage(BridgeJson.Serialize(new ExportPrepare(settings.Toc, settings.Theme)));
			await Task.WhenAny(_exportReady.Task, Task.Delay(10_000));
			var dark = _exportReady.Task.IsCompletedSuccessfully && _exportReady.Task.Result;
			var ok = await Platforms.Windows.WebViewGuard.ExportPdfAsync(path, settings, dark);
			Web.SendRawMessage(BridgeJson.Serialize(new ExportDone()));
			if (!ok) await DisplayAlertAsync(L.T("Export PDF"), L.T("Couldn't write {path}.", ("path", path)), L.T("OK"));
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
			case "doc-link": // relative link under the tab's root (Task 57): Markdown opens in a tab; else a notice, never silence
				MainThread.BeginInvokeOnMainThread(() =>
				{
					if (Active is not { } from || LinkPolicy.LocalLink(from.Root, from.Doc.Path, ev.Data) is not { } t) return;
					var name = Path.GetFileName(Path.TrimEndingDirectorySeparator(t.Path));
					if (t.Kind == LinkPolicy.LinkTarget.Markdown) _ = OpenInTabAsync(t.Path, from.Root);
					else if (t.Kind == LinkPolicy.LinkTarget.Missing) Notify(L.T("{name} isn't there. It may have been moved, renamed or deleted.", ("name", name)));
					else
					{
						lock (_offeredFolders) _offeredFolders.Add(t.Path);
						Notify(L.T("{name} isn't a Markdown file, so SuzuriMD doesn't open it.", ("name", name)), L.T("Show in folder"), t.Path);
					}
				});
				break;
			case "show-in-folder": // the notice's button: only a path a link notice offered; Explorer selects it, nothing runs
				MainThread.BeginInvokeOnMainThread(() =>
				{
					bool offered; lock (_offeredFolders) offered = ev.Data is { } p && _offeredFolders.Contains(p);
					if (!offered || EditorLauncher.ShowInFolder(ev.Data!) is not { } info) return;
					try { System.Diagnostics.Process.Start(info)?.Dispose(); }
					catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException)
					{
						System.Diagnostics.Debug.WriteLine($"[show-in-folder] {ex.Message}");
					}
				});
				break;
			case "wiki-link": // Task 51: [[name]] → the note under the tab's root (Obsidian's resolution); else nothing
				MainThread.BeginInvokeOnMainThread(() =>
				{
					if (Active is { } from && ev.Data is { Length: > 0 } name && WikiLinks.Resolve(from.Root, from.Doc.Path, name) is { } target &&
						DocumentLoader.Extensions.Contains(Path.GetExtension(target), StringComparer.OrdinalIgnoreCase))
						_ = OpenInTabAsync(target, from.Root);
				});
				break;
			case "transclude": // Task 51: ![[name]] → {id, tab, from, name}; the text of a note under THAT tab's root, or an error
				MainThread.BeginInvokeOnMainThread(async () =>
				{
					var reply = await TranscludeAsync(ev.Data);
					if (reply is not null && _engineReady) Web.SendRawMessage(BridgeJson.Serialize(reply));
				});
				break;
			case "tab-activated": // the engine switched tabs (click, Ctrl+Tab, a close)
				MainThread.BeginInvokeOnMainThread(() =>
				{
					if (ev.Data is { } p && (_docs.ContainsKey(p) || p.Length == 0))
					{
						if (!p.Equals(_active, StringComparison.OrdinalIgnoreCase)) MarkRead(Active); // left: read
						_active = p; UpdateTitle(); UpdateRelated();
					}
				});
				break;
			case "open-related": // a click in the related-files panel: only a path the host itself listed
				MainThread.BeginInvokeOnMainThread(() =>
				{
					if (ev.Data is { } p && _relatedAllowed.Contains(p) && Active is { } from) _ = OpenInTabAsync(p, from.Root);
				});
				break;
			case "open-in-editor": // Ctrl+E / File > Open in VS Code: the line comes from the page, the path never does
				MainThread.BeginInvokeOnMainThread(() =>
				{
					if (_editor is null || Active is not { } doc || EditorLauncher.StartInfo(_editor, doc.Doc.Path, ev.Data) is not { } info) return;
					try { System.Diagnostics.Process.Start(info)?.Dispose(); }
					catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException)
					{
						System.Diagnostics.Debug.WriteLine($"[editor] {ex.Message}");
					}
				});
				break;
			case "math-mode": // the engine's channel (on start and after every switch): the menu shows it
				MainThread.BeginInvokeOnMainThread(() =>
					{ _strictMath = ev.Data == "strict"; UpdateMathItem(); });
				break;
			case "doc-dirty": // Task 92: {path, dirty} — the page has edits not yet saved (the title shows "•"; closing asks)
				MainThread.BeginInvokeOnMainThread(() =>
				{
					try
					{
						using var d = System.Text.Json.JsonDocument.Parse(ev.Data ?? "");
						var p = d.RootElement.GetProperty("path").GetString();
						if (p is null || !_docs.TryGetValue(p, out var od)) return;
						od.Dirty = d.RootElement.GetProperty("dirty").GetBoolean();
						if (od == Active) UpdateTitle();
						if (_closeAfterSave && !_docs.Values.Any(x => x.Dirty)) CloseNow(); // Save on close: all saved
					}
					catch (Exception ex) when (ex is System.Text.Json.JsonException or KeyNotFoundException or InvalidOperationException) { }
				});
				break;
			case "tab-closed":
				MainThread.BeginInvokeOnMainThread(() => { if (ev.Data is { } p) CloseTab(p); });
				break;
			case "ready":
				MainThread.BeginInvokeOnMainThread(() =>
				{
					_engineReady = true;
					Web.SendRawMessage(BridgeJson.Serialize(new LangMessage(L.Lang))); // Task 77: before the documents
					Web.SendRawMessage(BridgeJson.Serialize(new SettingsMessage(_reading, Styles: Services.ReadingSettings.ReadStyles(Services.ReadingSettings.StylesFolder())))); // Task 88: so are the reading settings (86: and own style templates)
					ApplyAppearance();
					SendAll();
					UpdateRelated();
#if WINDOWS
					if (MdViewerr.WinUI.App.Migrated && !_migrationTold) // Task 88: once, the first time the page is ready
					{
						_migrationTold = true;
						var data = Services.DataFolder.Current.Path;
						lock (_offeredFolders) _offeredFolders.Add(data);
						Notify(L.T("Your recent files and reading history were copied into SuzuriMD's folder ({path}). The old copy stays where it was.", ("path", data)), L.T("Show in folder"), data);
					}
#endif
				});
				break;
			case "image-load": // placeholder "Load this image": only a path the host reported as blocked; this session only
				if (WasBlocked(ev.Data)) { lock (_sessionImages) _sessionImages.Add(ev.Data!); MainThread.BeginInvokeOnMainThread(RetryImages); }
				break;
			case "image-trust": // placeholder "Trust this folder": same check, then a native confirmation names the folder
				if (WasBlocked(ev.Data)) MainThread.BeginInvokeOnMainThread(() => _ = TrustFolderAsync(ev.Data!));
				break;
			case "git-show": // Task 45: {path, id}: the document at a revision the host listed
				MainThread.BeginInvokeOnMainThread(() => ShowGit(ev.Data));
				break;
			case "notes-save": // Task 44: {path, notes}: only for an open document; stored beside its baseline, never in the .md
				MainThread.BeginInvokeOnMainThread(() =>
				{
					try
					{
						using var d = System.Text.Json.JsonDocument.Parse(ev.Data ?? "");
						var p = d.RootElement.GetProperty("path").GetString();
						var json = d.RootElement.GetProperty("notes").GetRawText();
						if (p is not null && _docs.TryGetValue(p, out var od) && _review.SaveNotes(od.Doc.Path, json)) od.Notes = json;
					}
					catch (Exception ex) when (ex is System.Text.Json.JsonException or KeyNotFoundException or InvalidOperationException) { }
				});
				break;
			case "assoc-set": // Task 89: Settings' switch, "on" / "off"
				MainThread.BeginInvokeOnMainThread(() => SetAssociations(ev.Data == "on"));
				break;
			case "default-apps": // Task 89: Windows' Default apps page, at SuzuriMD
				MainThread.BeginInvokeOnMainThread(() => _ = Launcher.Default.OpenAsync("ms-settings:defaultapps?registeredAppUser=SuzuriMD"));
				break;
			case "styles-folder": // Task 86: Settings' Open styles folder
				MainThread.BeginInvokeOnMainThread(OpenStylesFolder);
				break;
			case "settings-save": // Task 88: a change in ⋯ > Settings… (already applied in the page)
				MainThread.BeginInvokeOnMainThread(() =>
				{
					var (style, width, look) = (_reading.Style, _reading.Width, _reading.Appearance);
					_reading = Services.ReadingSettings.Parse(ev.Data);
					_reading.Save(Services.ReadingSettings.DefaultFile());
					if (style != _reading.Style || width != _reading.Width || look != _reading.Appearance) { BuildMenu(); RebuildRecentMenu(); } // the ticks in ⋯ > Style / Text width / Appearance
					ApplyAppearance();
				});
				break;
			case "seen-save": // Task 66: {path, seen}: the changes ticked off, for an open document; beside its baseline
				MainThread.BeginInvokeOnMainThread(() =>
				{
					try
					{
						using var d = System.Text.Json.JsonDocument.Parse(ev.Data ?? "");
						var p = d.RootElement.GetProperty("path").GetString();
						var json = d.RootElement.GetProperty("seen").GetRawText();
						if (p is not null && _docs.TryGetValue(p, out var od) && _review.SaveSeen(od.Doc.Path, json)) od.Seen = json;
					}
					catch (Exception ex) when (ex is System.Text.Json.JsonException or KeyNotFoundException or InvalidOperationException) { }
				});
				break;
			case "doc-save": // Task 91: {path, text} — Ctrl+S while editing. Writes only the open document's own path
				MainThread.BeginInvokeOnMainThread(() =>
				{
					try
					{
						using var d = System.Text.Json.JsonDocument.Parse(ev.Data ?? "");
						var p = d.RootElement.GetProperty("path").GetString();
						var text = d.RootElement.GetProperty("text").GetString();
						// Task 93: the text the page's draft started from; the file must still be that (else Conflict).
						var basis = d.RootElement.TryGetProperty("base", out var b) && b.ValueKind == System.Text.Json.JsonValueKind.String ? b.GetString() : null;
						// Task 97: undoing a change from the review — the baseline stays, so the change leaves the review.
						var keep = d.RootElement.TryGetProperty("keep", out var k) && k.ValueKind == System.Text.Json.JsonValueKind.True;
						if (p is not null && text is not null && _docs.TryGetValue(p, out var od)) SaveDocument(od, text, basis, keep);
					}
					catch (Exception ex) when (ex is System.Text.Json.JsonException or KeyNotFoundException or InvalidOperationException) { }
				});
				break;
			case "review-read": // "Mark as read" on the review bar: this version is the new baseline
				MainThread.BeginInvokeOnMainThread(() =>
				{
					if (ev.Data is { } p && _docs.TryGetValue(p, out var od)) { MarkRead(od); od.Baseline = null; od.Seen = null; }
				});
				break;
			case "open-recent": // the welcome screen's recent list: only a path that list holds
				MainThread.BeginInvokeOnMainThread(() =>
				{
					if (ev.Data is { } p && _recent.Existing().Contains(p, StringComparer.OrdinalIgnoreCase)) _ = OpenFileAsync(p);
				});
				break;
			case "recent-remove": // Task 62: the welcome list's × / Delete — only a path that list holds
			case "recent-clear": // Task 62: the welcome list's Clear
				MainThread.BeginInvokeOnMainThread(() =>
				{
					if (ev.Kind == "recent-clear") _recent.Clear();
					else if (ev.Data is { } p && _recent.Load().Contains(p, StringComparer.OrdinalIgnoreCase)) _recent.Remove(p);
					else return;
					RebuildRecentMenu();
					if (_docs.Count == 0 && _error is null) SendPlaceholder(); // the welcome screen shows the new list
				});
				break;
			case "open-requested": // Ctrl+O while the web view has focus (WebView2 swallows it from MAUI)
				MainThread.BeginInvokeOnMainThread(() => _ = OpenAsync());
				break;
			case "copy-office": // Copy for Office (Task 48): {html, text}; images inlined by the host, then CF_HTML + text
#if WINDOWS
				MainThread.BeginInvokeOnMainThread(async () =>
				{
					try
					{
						using var d = System.Text.Json.JsonDocument.Parse(ev.Data ?? "");
						var html = d.RootElement.GetProperty("html").GetString() ?? "";
						var text = d.RootElement.GetProperty("text").GetString() ?? "";
						if (html.Length > 0) await Platforms.Windows.WebViewGuard.CopyForOfficeAsync(html, text);
					}
					catch (Exception ex) when (ex is System.Text.Json.JsonException or KeyNotFoundException or InvalidOperationException or System.Runtime.InteropServices.COMException)
					{
						System.Diagnostics.Debug.WriteLine($"[office] {ex.Message}");
					}
				});
#endif
				break;
			case "error": // the page's uncaught error (message + stack); a runaway loop can't flood the log
				if (!string.IsNullOrEmpty(ev.Data) && Interlocked.Increment(ref _pageErrors) <= 20)
					Services.ErrorLog.Write("page", ev.Data.Length > 4000 ? ev.Data[..4000] : ev.Data);
				break;
			case "copy-text": // Copy as Markdown / HTML / TeX: the host owns the clipboard (no web permission prompt)
				if (!string.IsNullOrEmpty(ev.Data))
					MainThread.BeginInvokeOnMainThread(() => _ = Clipboard.Default.SetTextAsync(ev.Data));
				break;
			case "export-pdf-requested": // Ctrl+Shift+E, same reason: show the settings dialog
				MainThread.BeginInvokeOnMainThread(ShowExportDialog);
				break;
			case "export-pdf": // the dialog's Export: settings JSON (validated by PdfSettings.Parse)
				MainThread.BeginInvokeOnMainThread(() => _ = ExportPdfAsync(ev.Data));
				break;
			case "export-docx-data": // the block model the engine built (Export ▸ Word); parsed + validated by DocxDoc
				if (ev.Data is { } model) _exportDocx?.TrySetResult(model);
				break;
			case "export-html-data": // the standalone page the engine built (Export ▸ HTML)
				if (ev.Data is { } page) _exportHtml?.TrySetResult(page);
				break;
			case "export-ready": // the page is prepared (TOC, title, theme)
				_exportReady?.TrySetResult(ev.Data == "dark");
				break;
		}
	}
}
