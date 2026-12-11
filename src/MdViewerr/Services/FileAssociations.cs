using Microsoft.Win32;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;

namespace MdViewerr.Services;

/// <summary>
/// Task 89, in the app: Settings > "Open Markdown files with SuzuriMD" — the same per-user keys the installer writes
/// (the document type, "Open with" for .md .markdown .mdown .mkd, the Default apps registration), so a zip user gets
/// them too and anyone can take them back. Windows doesn't let an app make itself the default: Settings opens Windows'
/// Default apps page for that. The state shown is read from the registry, never remembered.
/// Everything lives under one base key: <c>HKCU\Software</c>, or for the tests <c>MDV_ASSOC_ROOT</c> (a key of their
/// own, so no check ever writes the real Software\Classes).
/// </summary>
[SupportedOSPlatform("windows")]
public static class FileAssociations
{
	public const string ProgId = "SuzuriMD.Markdown";
	public const string AppName = "SuzuriMD";
	public static readonly string[] Extensions = [".md", ".markdown", ".mdown", ".mkd"];

	/// <summary>The base key under HKCU: Software, or the tests' own.</summary>
	public static string Base => Environment.GetEnvironmentVariable("MDV_ASSOC_ROOT") is { Length: > 0 } r ? r : "Software";

	public static bool IsRegistered(string baseKey) =>
		Registry.CurrentUser.OpenSubKey($@"{baseKey}\Classes\{ProgId}\shell\open\command")?.GetValue("") is string;

	public static void Register(string baseKey, string exe, string icon, string documentName)
	{
		var hk = Registry.CurrentUser;
		using (var type = hk.CreateSubKey($@"{baseKey}\Classes\{ProgId}"))
			type.SetValue("", documentName);
		using (var ico = hk.CreateSubKey($@"{baseKey}\Classes\{ProgId}\DefaultIcon"))
			ico.SetValue("", icon);
		using (var cmd = hk.CreateSubKey($@"{baseKey}\Classes\{ProgId}\shell\open\command"))
			cmd.SetValue("", $"\"{exe}\" \"%1\"");
		using var caps = hk.CreateSubKey($@"{baseKey}\{AppName}\Capabilities");
		caps.SetValue("ApplicationName", AppName);
		caps.SetValue("ApplicationDescription", "A reader for Markdown files.");
		using var fa = hk.CreateSubKey($@"{baseKey}\{AppName}\Capabilities\FileAssociations");
		foreach (var ext in Extensions)
		{
			using var owp = hk.CreateSubKey($@"{baseKey}\Classes\{ext}\OpenWithProgids");
			owp.SetValue(ProgId, ""); // as the installer writes it
			fa.SetValue(ext, ProgId);
		}
		using var reg = hk.CreateSubKey($@"{baseKey}\RegisteredApplications");
		reg.SetValue(AppName, $@"Software\{AppName}\Capabilities");
		Notify(baseKey);
	}

	/// <summary>Exactly what <see cref="Register"/> added (and the installer's same keys): nothing else is touched.</summary>
	public static void Unregister(string baseKey)
	{
		var hk = Registry.CurrentUser;
		hk.DeleteSubKeyTree($@"{baseKey}\Classes\{ProgId}", throwOnMissingSubKey: false);
		foreach (var ext in Extensions)
			using (var owp = hk.OpenSubKey($@"{baseKey}\Classes\{ext}\OpenWithProgids", writable: true))
				owp?.DeleteValue(ProgId, throwOnMissingValue: false);
		hk.DeleteSubKeyTree($@"{baseKey}\{AppName}\Capabilities", throwOnMissingSubKey: false);
		using (var app = hk.OpenSubKey($@"{baseKey}\{AppName}"))
			if (app is { SubKeyCount: 0, ValueCount: 0 }) hk.DeleteSubKey($@"{baseKey}\{AppName}", throwOnMissingSubKey: false);
		using (var reg = hk.OpenSubKey($@"{baseKey}\RegisteredApplications", writable: true))
			reg?.DeleteValue(AppName, throwOnMissingValue: false);
		Notify(baseKey);
	}

	[DllImport("shell32.dll")]
	static extern void SHChangeNotify(int eventId, uint flags, IntPtr item1, IntPtr item2);

	/// <summary>Tell Explorer the associations changed (its icons and "Open with" refresh) — not for a test's key.</summary>
	static void Notify(string baseKey)
	{
		if (baseKey == "Software") SHChangeNotify(0x08000000 /* SHCNE_ASSOCCHANGED */, 0, IntPtr.Zero, IntPtr.Zero);
	}
}
