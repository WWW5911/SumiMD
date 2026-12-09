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
	/// <param name="copyAs">Ask the engine for the selection in a format ("markdown", "html", "tex").</param>
	/// <param name="dragState">"over" / "leave" / "drop" while a file is dragged over the window (drop overlay).</param>
	/// <param name="imageAllowed">A canonical image path outside the root the user allowed (trusted folder / this session).</param>
	/// <param name="imageBlocked">An image request that was refused (placeholder in the engine).</param>
	/// <param name="failed">WebView2 couldn't start (the runtime is missing or damaged): the page will never show.</param>
	public static void Attach(HybridWebView web, Action<IReadOnlyList<string>> openFiles, Action<string> dragState, Action<string> copyAs,
		Func<string, bool> imageAllowed, Action<Bridge.ImageBlocked> imageBlocked, Action failed)
	{
		_copyAs = copyAs;
		_imageAllowed = imageAllowed;
		_imageBlocked = imageBlocked;
		web.HandlerChanged += (_, _) =>
		{
			if (web.Handler?.PlatformView is not Microsoft.UI.Xaml.Controls.WebView2 view) return;
			AcceptFileDrops(view, openFiles, dragState);
			if (view.CoreWebView2 is not null) Hook(view.CoreWebView2);
			else view.CoreWebView2Initialized += (sender, e) => { if (e.Exception is null && sender.CoreWebView2 is not null) Hook(sender.CoreWebView2); else failed(); };
		};
	}

	static void AcceptFileDrops(Microsoft.UI.Xaml.Controls.WebView2 view, Action<IReadOnlyList<string>> openFiles, Action<string> dragState)
	{
		view.AllowDrop = true;
		// The page never sees an external drag (WebView2 rejects it), so the host tells it: the overlay follows.
		view.DragEnter += (_, e) => { if (e.DataView.Contains(StandardDataFormats.StorageItems)) dragState("over"); };
		view.DragLeave += (_, _) => dragState("leave");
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
			dragState("drop");
			if (!e.DataView.Contains(StandardDataFormats.StorageItems)) return;
			var deferral = e.GetDeferral();
			try
			{
				var items = await e.DataView.GetStorageItemsAsync();
				openFiles(LinkPolicy.MarkdownFiles(items.Select(i => i.Path))); // none: the host says why (Task 55)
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

	// ponytail: one window, one web view → static. Per-window state if multi-window ever lands.
	static CoreWebView2? _core;

	/// <summary>The WebView2 runtime's version, for diagnostic info; null until the web view is up.</summary>
	public static string? BrowserVersion => _core?.Environment.BrowserVersionString;

	/// <summary>The web view is up (its CoreWebView2 exists).</summary>
	public static bool Started => _core is not null;
	static readonly System.Collections.Concurrent.ConcurrentDictionary<string, string> Roots = new(StringComparer.OrdinalIgnoreCase); // host → root

	/// <summary>
	/// Serve <paramref name="root"/>'s images under its virtual host. Null until the web view is up.
	/// Not SetVirtualHostNameToFolderMapping: measured, a mapping added after the page loaded never
	/// resolves (ERR_NAME_NOT_RESOLVED), and it would expose every file type. Here each request goes
	/// through LinkPolicy.RootImage — images only, never outside the root.
	/// </summary>
	public static string? MapRoot(string root)
	{
		if (_core is null) return null;
		var host = LinkPolicy.HostFor(root);
		Roots[host] = PathGuard.Canonical(root) ?? root;
		return host;
	}

	/// <summary>Every local image a document references is requested here (engine: core/syntax.ts imageUrl).</summary>
	public const string ImageHost = "mdv-local.example";
	static Func<string, bool> _imageAllowed = _ => false;
	static Action<Bridge.ImageBlocked> _imageBlocked = _ => { };

	/// <summary>
	/// <c>https://mdv-local.example/i?b=&lt;document base URL&gt;&amp;h=&lt;href as written&gt;</c> → one decision
	/// (LinkPolicy.Image): served only if the bytes are an image; outside the root / network → 403 and a placeholder.
	/// </summary>
	/// <summary>One decision for a local-image URL (preview and every export): verdict, path, and the bytes + their
	/// sniffed type when it may be served.</summary>
	static async Task<(LinkPolicy.ImageVerdict Verdict, string? Path, byte[]? Bytes, string? Type)> LoadLocalImage(Uri uri)
	{
		var q = System.Web.HttpUtility.ParseQueryString(uri.Query);
		if (q["h"] is not { Length: > 0 } href || !Uri.TryCreate(q["b"], UriKind.Absolute, out var b) || !Roots.TryGetValue(b.Host, out var root))
			return (LinkPolicy.ImageVerdict.NotImage, null, null, null);
		var folder = Path.Combine(root, Uri.UnescapeDataString(b.AbsolutePath).TrimStart('/').Replace('/', '\\'));
		var (verdict, path) = LinkPolicy.Image(root, folder, href, _imageAllowed);
		// Task 51: a bare name not beside the note ("![[pic.png]]", the picture in attachments/) → that file under the root.
		if (verdict == LinkPolicy.ImageVerdict.Serve && !File.Exists(path) && href.IndexOfAny(['/', '\\', ':']) < 0 &&
			WikiLinks.Resolve(root, Path.Combine(folder, "_"), Uri.UnescapeDataString(href)) is { } found && LinkPolicy.ImageTypes.ContainsKey(Path.GetExtension(found)))
			path = found;
		if (verdict != LinkPolicy.ImageVerdict.Serve || !File.Exists(path)) return (verdict, path ?? href, null, null);
		var bytes = await File.ReadAllBytesAsync(path!);
		return (verdict, path, bytes, PathGuard.SniffImage(bytes)); // what the bytes are, not what the name says
	}

	static async Task ServeLocalImage(CoreWebView2 core, CoreWebView2WebResourceRequestedEventArgs e, Uri uri)
	{
		var (verdict, path, bytes, type) = await LoadLocalImage(uri);
		if (verdict is LinkPolicy.ImageVerdict.Outside or LinkPolicy.ImageVerdict.Refused)
			_imageBlocked(new Bridge.ImageBlocked(e.Request.Uri, path ?? "", verdict == LinkPolicy.ImageVerdict.Outside));
		e.Response = bytes is null || type is null
			? core.Environment.CreateWebResourceResponse(null, verdict == LinkPolicy.ImageVerdict.Serve || verdict == LinkPolicy.ImageVerdict.NotImage ? 404 : 403, "No", "")
			: core.Environment.CreateWebResourceResponse(new MemoryStream(bytes).AsRandomAccessStream(), 200, "OK",
				$"Content-Type: {type}\r\nCache-Control: no-cache\r\nX-Content-Type-Options: nosniff");
	}

	static async void ServeRootImage(CoreWebView2 core, CoreWebView2WebResourceRequestedEventArgs e)
	{
		if (!Uri.TryCreate(e.Request.Uri, UriKind.Absolute, out var uri)) return;
		var local = uri.Host.Equals(ImageHost, StringComparison.OrdinalIgnoreCase);
		if (!local && !Roots.TryGetValue(uri.Host, out _)) return;
		var deferral = e.GetDeferral();
		try
		{
			if (local) { await ServeLocalImage(core, e, uri); return; }
			var root = Roots[uri.Host];
			var file = LinkPolicy.RootImage(root, uri.AbsolutePath);
			var bytes = file is not null && File.Exists(file) ? await File.ReadAllBytesAsync(file) : null;
			e.Response = bytes is null
				? core.Environment.CreateWebResourceResponse(null, 404, "Not Found", "")
				: core.Environment.CreateWebResourceResponse(new MemoryStream(bytes).AsRandomAccessStream(), 200, "OK",
					$"Content-Type: {LinkPolicy.ImageTypes[Path.GetExtension(file!)]}\r\nCache-Control: no-cache");
		}
		catch (Exception ex) // async void: never let an IO error take the app down
		{
			System.Diagnostics.Debug.WriteLine($"[image] {ex.Message}");
		}
		finally
		{
			deferral.Complete();
		}
	}

	static readonly System.Text.RegularExpressions.Regex LocalImageSrc = new("src=\"(https://mdv-local\\.example/i\\?[^\"]+)\"");
	static readonly System.Text.RegularExpressions.Regex AppFont = new("url\\(\"(/[^\"]+\\.(woff2|woff|ttf))\"\\)");

	/// <summary>
	/// The engine's standalone page (Task 30b) made self-contained: every local image through the same decision as the
	/// preview (an image it wouldn't serve is dropped), the app's own fonts — and nothing else — as data: URIs.
	/// </summary>
	public static async Task<string> InlineAsync(string html)
	{
		var sb = new System.Text.StringBuilder(html.Length + 1024);
		var last = 0;
		foreach (System.Text.RegularExpressions.Match m in LocalImageSrc.Matches(html))
		{
			sb.Append(html, last, m.Index - last);
			last = m.Index + m.Length;
			var uri = new Uri(System.Net.WebUtility.HtmlDecode(m.Groups[1].Value));
			var (_, _, bytes, type) = await LoadLocalImage(uri);
			sb.Append(bytes is null || type is null ? "src=\"\" data-mdv-missing=\"\"" : $"src=\"data:{type};base64,{Convert.ToBase64String(bytes)}\"");
		}
		sb.Append(html, last, html.Length - last);
		var assets = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "webview"));
		return AppFont.Replace(sb.ToString(), m =>
		{
			var file = Path.GetFullPath(Path.Combine(assets, m.Groups[1].Value.TrimStart('/').Replace('/', '\\')));
			if (!PathGuard.Inside(assets, file) || !File.Exists(file)) return "none";
			var mime = m.Groups[2].Value switch { "woff2" => "font/woff2", "woff" => "font/woff", _ => "font/ttf" };
			return $"url(\"data:{mime};base64,{Convert.ToBase64String(File.ReadAllBytes(file))}\")";
		});
	}

	/// <summary>Export ▸ PNG ceiling (output pixels): taller → "export PDF" (a PNG that tall is hard to open anyway).</summary>
	public const int MaxPngHeight = 32_000;
	const int Strip = 8_192; // one capture; Chromium caps a single screenshot at ~16 384 px

	/// <summary>
	/// The whole document as one PNG (Task 30c): DevTools <c>Page.captureScreenshot</c> beyond the viewport, in strips,
	/// stitched with WinRT's BitmapDecoder / BitmapEncoder (no new dependency). The page has been put in shot mode
	/// (no app chrome). Null when written; otherwise why not.
	/// </summary>
	public static async Task<string?> ExportPngAsync(string path)
	{
		if (_core is null) return L.T("The page isn't ready.");
		var metrics = System.Text.Json.JsonDocument.Parse(await _core.CallDevToolsProtocolMethodAsync("Page.getLayoutMetrics", "{}")).RootElement.GetProperty("cssContentSize");
		var (w, h) = ((int)Math.Ceiling(metrics.GetProperty("width").GetDouble()), (int)Math.Ceiling(metrics.GetProperty("height").GetDouble()));
		byte[]? pixels = null;
		uint outW = 0, outH = 0, filled = 0;
		double scale = 1;
		for (var y = 0; y < h; y += Strip)
		{
			var clip = $"{{\"format\":\"png\",\"captureBeyondViewport\":true,\"fromSurface\":true,\"clip\":{{\"x\":0,\"y\":{y},\"width\":{w},\"height\":{Math.Min(Strip, h - y)},\"scale\":1}}}}";
			var data = System.Text.Json.JsonDocument.Parse(await _core.CallDevToolsProtocolMethodAsync("Page.captureScreenshot", clip)).RootElement.GetProperty("data").GetString()!;
			var decoder = await global::Windows.Graphics.Imaging.BitmapDecoder.CreateAsync(new MemoryStream(Convert.FromBase64String(data)).AsRandomAccessStream());
			if (pixels is null)
			{
				// Output pixels per CSS pixel (the display's scale): sizes the canvas and the ceiling in real pixels.
				scale = (double)decoder.PixelWidth / w;
				(outW, outH) = (decoder.PixelWidth, (uint)Math.Ceiling(h * scale));
				if (outH > MaxPngHeight) return L.T("Too long for one image ({h} px; the limit is {max}). Export a PDF instead.", ("h", outH.ToString("N0")), ("max", MaxPngHeight.ToString("N0")));
				pixels = new byte[(long)outW * outH * 4];
			}
			var strip = (await decoder.GetPixelDataAsync(global::Windows.Graphics.Imaging.BitmapPixelFormat.Bgra8, global::Windows.Graphics.Imaging.BitmapAlphaMode.Premultiplied,
				new global::Windows.Graphics.Imaging.BitmapTransform(), global::Windows.Graphics.Imaging.ExifOrientationMode.IgnoreExifOrientation,
				global::Windows.Graphics.Imaging.ColorManagementMode.DoNotColorManage)).DetachPixelData();
			// Each strip lands exactly where the previous one ended: rows are copied, never scaled → no seams.
			var rows = Math.Min(decoder.PixelHeight, outH - filled);
			var rowBytes = (int)Math.Min(decoder.PixelWidth, outW) * 4;
			for (var r = 0; r < rows; r++)
				Buffer.BlockCopy(strip, (int)(r * decoder.PixelWidth * 4), pixels, (int)((filled + r) * outW * 4), rowBytes);
			filled += rows;
		}
		if (pixels is null) return L.T("The document is empty.");
		try
		{
			using var file = File.Create(path);
			var encoder = await global::Windows.Graphics.Imaging.BitmapEncoder.CreateAsync(global::Windows.Graphics.Imaging.BitmapEncoder.PngEncoderId, file.AsRandomAccessStream());
			encoder.SetPixelData(global::Windows.Graphics.Imaging.BitmapPixelFormat.Bgra8, global::Windows.Graphics.Imaging.BitmapAlphaMode.Premultiplied, outW, filled, 96 * scale, 96 * scale, pixels.AsSpan(0, (int)(filled * outW * 4)).ToArray());
			await encoder.FlushAsync();
			return null;
		}
		catch (Exception e) when (e is IOException or UnauthorizedAccessException)
		{
			return L.T("Couldn't write {path}.", ("path", path));
		}
	}

	/// <summary>The page's colour scheme for an export (Word pages are white); null = back to normal (or the test
	/// override MDV_COLOR_SCHEME).</summary>
	public static Task EmulateSchemeAsync(string? scheme)
	{
		scheme ??= Environment.GetEnvironmentVariable("MDV_COLOR_SCHEME") is "dark" or "light" ? Environment.GetEnvironmentVariable("MDV_COLOR_SCHEME") : null;
		return _core is null ? Task.CompletedTask : _core.CallDevToolsProtocolMethodAsync("Emulation.setEmulatedMedia",
			scheme is null ? "{\"features\":[]}" : "{\"features\":[{\"name\":\"prefers-color-scheme\",\"value\":\"" + scheme + "\"}]}").AsTask();
	}

	/// <summary>A picture of part of the page (document coordinates, CSS px), at 2× for crisp formulas.</summary>
	static async Task<byte[]?> CaptureAsync(DocxRect r)
	{
		if (_core is null || r.W < 1 || r.H < 1) return null;
		var args = System.FormattableString.Invariant($"{{\"format\":\"png\",\"captureBeyondViewport\":true,\"clip\":{{\"x\":{r.X},\"y\":{r.Y},\"width\":{r.W},\"height\":{r.H},\"scale\":2}}}}");
		var json = await _core.CallDevToolsProtocolMethodAsync("Page.captureScreenshot", args);
		return Convert.FromBase64String(System.Text.Json.JsonDocument.Parse(json).RootElement.GetProperty("data").GetString()!);
	}

	/// <summary>
	/// Word export's pictures (Task 30d): local images in a format Word embeds (PNG / JPEG / GIF) as their own bytes,
	/// through the preview's decision; everything else the page shows — other formats, web images, formulas with no
	/// Office Math form (and strict-mode MathJax) — as a picture of how it's rendered.
	/// </summary>
	public static async Task<Dictionary<DocxRun, DocxPicture>> DocxPicturesAsync(DocxDoc doc)
	{
		var pictures = new Dictionary<DocxRun, DocxPicture>();
		var runs = doc.Blocks.SelectMany(b => (b.Runs ?? []).Concat((b.Rows ?? []).SelectMany(r => r.SelectMany(c => c))));
		foreach (var run in runs)
		{
			if (pictures.ContainsKey(run)) continue;
			if (run.Math is { } m && Omml.Convert(m.Mathml, m.Display == 1) is null && await CaptureAsync(m.Rect) is { } shot)
				pictures[run] = new DocxPicture(shot, "png", m.Rect.W, m.Rect.H);
			if (run.Img is not { } img) continue;
			if (Uri.TryCreate(img.Src, UriKind.Absolute, out var u) && u.Host.Equals(ImageHost, StringComparison.OrdinalIgnoreCase))
			{
				var (_, _, bytes, type) = await LoadLocalImage(u);
				if (bytes is not null && type is "image/png" or "image/jpeg" or "image/gif")
				{
					pictures[run] = new DocxPicture(bytes, type == "image/jpeg" ? "jpeg" : type[6..], img.Rect.W, img.Rect.H);
					continue;
				}
			}
			if (await CaptureAsync(img.Rect) is { } pic) pictures[run] = new DocxPicture(pic, "png", img.Rect.W, img.Rect.H);
		}
		return pictures;
	}

	/// <summary>
	/// Copy for Office (Task 48): the page's inline-styled HTML with its local images inlined (same decision as the
	/// preview), on the clipboard as CF_HTML ("HTML Format", what Word / Outlook / Teams paste) plus plain text.
	/// </summary>
	public static async Task CopyForOfficeAsync(string html, string text)
	{
		var inlined = await InlineAsync(html);
		var package = new global::Windows.ApplicationModel.DataTransfer.DataPackage();
		package.SetHtmlFormat(global::Windows.ApplicationModel.DataTransfer.HtmlFormatHelper.CreateHtmlFormat(inlined));
		package.SetText(text);
		global::Windows.ApplicationModel.DataTransfer.Clipboard.SetContent(package);
		global::Windows.ApplicationModel.DataTransfer.Clipboard.Flush(); // stays after the app closes
	}

	/// <summary>Chromium's print dialog (preview, printer, Save as PDF) for the rendered document.</summary>
	public static void Print() => _core?.ShowPrintUI(CoreWebView2PrintDialogKind.Browser);

	/// <summary>
	/// The rendered document as a PDF (Task 30a), via DevTools <c>Page.printToPDF</c> — WebView2's PrintToPdfAsync can't
	/// make bookmarks: paper and margins from <paramref name="s"/>, header / footer templates (Chromium fills title,
	/// page, total, date), the heading tree as PDF bookmarks, tagged, backgrounds on. The print stylesheet drops the
	/// UI chrome and keeps code / tables / math / images whole.
	/// </summary>
	public static async Task<bool> ExportPdfAsync(string path, PdfSettings s, bool dark = false)
	{
		if (_core is null) return false;
		const double In = 25.4;
		var (w, h) = PdfSettings.Papers[s.Paper];
		var (top, bottom, side) = s.MarginsMm;
		var args = new Dictionary<string, object>
		{
			["paperWidth"] = w / In, ["paperHeight"] = h / In,
			["marginTop"] = top / In, ["marginBottom"] = bottom / In, ["marginLeft"] = side / In, ["marginRight"] = side / In,
			["printBackground"] = true,
			["displayHeaderFooter"] = s.Header || s.Footer,
			["headerTemplate"] = s.Header ? s.Template(s.HeaderText, dark) : "<span></span>",
			["footerTemplate"] = s.Footer ? s.Template(s.FooterText, dark) : "<span></span>",
			["generateTaggedPDF"] = true, // bookmarks need it (measured); also makes the PDF accessible. ~3x the bytes at 1 MB
			["generateDocumentOutline"] = true,
			["preferCSSPageSize"] = false,
		};
		try
		{
			var result = await _core.CallDevToolsProtocolMethodAsync("Page.printToPDF", System.Text.Json.JsonSerializer.Serialize(args));
			var data = System.Text.Json.JsonDocument.Parse(result).RootElement.GetProperty("data").GetString();
			await File.WriteAllBytesAsync(path, Convert.FromBase64String(data!));
			return true;
		}
		catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or System.Runtime.InteropServices.COMException or System.Text.Json.JsonException or FormatException)
		{
			System.Diagnostics.Debug.WriteLine($"[pdf] {ex.Message}");
			return false;
		}
	}

	static Action<string>? _copyAs;

	/// <summary>Right-click: "Copy as Markdown / HTML" and "Copy TeX" right after the browser's own Copy.</summary>
	static void AddCopyItems(CoreWebView2 core, CoreWebView2ContextMenuRequestedEventArgs e)
	{
		if (_copyAs is null) return;
		var items = e.MenuItems;
		var at = 0;
		for (var i = 0; i < items.Count; i++) if (items[i].Name == "copy") at = i + 1;
		var selection = e.ContextMenuTarget.HasSelection;
		foreach (var (label, format, enabled) in new[] { (L.T("Copy as Markdown"), "markdown", selection), (L.T("Copy as HTML"), "html", selection), (L.T("Copy for Word / Outlook"), "office", true), (L.T("Copy formula (LaTeX)"), "tex", true) })
		{
			var item = core.Environment.CreateContextMenuItem(label, null, CoreWebView2ContextMenuItemKind.Command);
			item.IsEnabled = enabled;
			item.CustomItemSelected += (_, _) => _copyAs?.Invoke(format);
			items.Insert(at++, item);
		}
	}

	/// <summary>Task 88: Settings > Appearance — the page's prefers-color-scheme (MDV_COLOR_SCHEME's emulation, tests
	/// only, still wins).</summary>
	public static void SetScheme(string appearance)
	{
		if (_core is null) return;
		_core.Profile.PreferredColorScheme = appearance switch
		{
			"light" => CoreWebView2PreferredColorScheme.Light,
			"dark" => CoreWebView2PreferredColorScheme.Dark,
			_ => CoreWebView2PreferredColorScheme.Auto,
		};
	}

	static void Hook(CoreWebView2 core)
	{
		_core = core;
		core.ProcessFailed += (_, e) => ErrorLog.Write("webview", $"{e.ProcessFailedKind} ({e.Reason}), exit code {e.ExitCode}");
		// Tests only: a dark (or light) app without touching the user's Windows theme. Same role as MDV_DATA_DIR.
		if (Environment.GetEnvironmentVariable("MDV_COLOR_SCHEME") is "dark" or "light")
			_ = core.CallDevToolsProtocolMethodAsync("Emulation.setEmulatedMedia",
				"{\"features\":[{\"name\":\"prefers-color-scheme\",\"value\":\"" + Environment.GetEnvironmentVariable("MDV_COLOR_SCHEME") + "\"}]}");
		core.Settings.IsZoomControlEnabled = false; // Task 59: the page zooms itself (zoom.ts: remembered, panels follow); never both
		core.ContextMenuRequested += (sender, e) => AddCopyItems(sender, e);
		core.AddWebResourceRequestedFilter("https://mdv-*.example/*", CoreWebView2WebResourceContext.Image);
		core.WebResourceRequested += (sender, e) => ServeRootImage(sender, e);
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
