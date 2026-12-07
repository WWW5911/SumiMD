using System.Runtime.InteropServices;

namespace MdViewerr.Platforms.Windows;

/// <summary>
/// Windows' in-process common item dialogs (IFileOpenDialog / IFileSaveDialog) — the ones Notepad uses.
/// MAUI's FilePicker wraps the UWP picker, which goes through the out-of-process
/// PickerHost.exe broker: measured 1.0–1.6 s from "Open" to dialog, even warm. This is
/// 0.8–0.9 s; the rest is the dialog itself (0.55–1.05 s in a bare process on this machine).
/// </summary>
static class NativeFilePicker
{
	const uint FOS_OVERWRITEPROMPT = 0x2, FOS_NOCHANGEDIR = 0x8, FOS_FORCEFILESYSTEM = 0x40, FOS_PATHMUSTEXIST = 0x800, FOS_FILEMUSTEXIST = 0x1000;
	const int HRESULT_CANCELLED = unchecked((int)0x800704C7); // HRESULT_FROM_WIN32(ERROR_CANCELLED)
	const uint SIGDN_FILESYSPATH = 0x80058000;

	/// <summary>
	/// Shows the dialog modal on <paramref name="owner"/> from a dedicated classic STA thread:
	/// a little faster than WinUI's ASTA UI thread (measured), and the UI thread — and the web
	/// view — stay responsive while it's open. Resolves to the chosen path, or null if cancelled.
	/// </summary>
	public static Task<string?> PickFileAsync(IntPtr owner, string title, IEnumerable<string> extensions) =>
		OnStaThread(() => Show(new FileOpenDialogCoClass(), owner, title, "Markdown", extensions, null,
			FOS_NOCHANGEDIR | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST | FOS_FILEMUSTEXIST));

	/// <summary>Save As: the chosen path (extension added if typed without), or null if cancelled.</summary>
	public static Task<string?> SaveFileAsync(IntPtr owner, string title, string typeName, string extension, string fileName) =>
		OnStaThread(() => Show(new FileSaveDialogCoClass(), owner, title, typeName, [extension], fileName,
			FOS_NOCHANGEDIR | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST | FOS_OVERWRITEPROMPT));

	static Task<string?> OnStaThread(Func<string?> show)
	{
		var tcs = new TaskCompletionSource<string?>();
		var thread = new Thread(() =>
		{
			try { tcs.SetResult(show()); }
			catch (Exception ex) { tcs.SetException(ex); }
		});
		thread.SetApartmentState(ApartmentState.STA);
		thread.IsBackground = true;
		thread.Start();
		return tcs.Task;
	}

	static string? Show(object coClass, IntPtr owner, string title, string typeName, IEnumerable<string> extensions, string? fileName, uint options)
	{
		var dialog = (IFileDialog)coClass;
		try
		{
			dialog.SetTitle(title);
			dialog.SetFileTypes(2,
			[
				new() { pszName = typeName, pszSpec = string.Join(';', extensions.Select(e => "*" + e)) },
				new() { pszName = MdViewerr.Services.L.T("All files"), pszSpec = "*.*" },
			]);
			dialog.SetOptions(options);
			if (fileName is not null)
			{
				dialog.SetFileName(fileName);
				dialog.SetDefaultExtension(extensions.First().TrimStart('.'));
			}

			int hr = dialog.Show(owner);
			if (hr == HRESULT_CANCELLED) return null;
			Marshal.ThrowExceptionForHR(hr);

			dialog.GetResult(out var item);
			try
			{
				item.GetDisplayName(SIGDN_FILESYSPATH, out var path);
				return path;
			}
			finally
			{
				Marshal.ReleaseComObject(item);
			}
		}
		finally
		{
			Marshal.ReleaseComObject(dialog);
		}
	}

	// --- COM interop. Vtable order matters; each interface declares only the prefix we call. ---

	[ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")]
	class FileOpenDialogCoClass { }

	[ComImport, Guid("C0B4E2F3-BA21-4773-8DBA-335EC946EB8B")]
	class FileSaveDialogCoClass { }

	[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
	struct COMDLG_FILTERSPEC
	{
		public string pszName;
		public string pszSpec;
	}

	[ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
	interface IFileDialog
	{
		[PreserveSig] int Show(IntPtr parent);                                   // IModalWindow
		void SetFileTypes(uint cFileTypes, [MarshalAs(UnmanagedType.LPArray)] COMDLG_FILTERSPEC[] rgFilterSpec);
		void SetFileTypeIndex(uint iFileType);
		void GetFileTypeIndex(out uint piFileType);
		void Advise(IntPtr pfde, out uint pdwCookie);
		void Unadvise(uint dwCookie);
		void SetOptions(uint fos);
		void GetOptions(out uint pfos);
		void SetDefaultFolder(IntPtr psi);
		void SetFolder(IntPtr psi);
		void GetFolder(out IntPtr ppsi);
		void GetCurrentSelection(out IntPtr ppsi);
		void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string pszName);
		void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string pszName);
		void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string pszTitle);
		void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string pszText);
		void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string pszLabel);
		void GetResult(out IShellItem ppsi);
		void AddPlace(IntPtr psi, int fdap);
		void SetDefaultExtension([MarshalAs(UnmanagedType.LPWStr)] string pszDefaultExtension);
	}

	[ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
	interface IShellItem
	{
		void BindToHandler(IntPtr pbc, ref Guid bhid, ref Guid riid, out IntPtr ppv);
		void GetParent(out IShellItem ppsi);
		void GetDisplayName(uint sigdnName, [MarshalAs(UnmanagedType.LPWStr)] out string ppszName);
	}
}
