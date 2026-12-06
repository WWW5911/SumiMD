using System.Runtime.InteropServices;

namespace MdViewerr.Platforms.Windows;

/// <summary>Task 73: bring the app window to the front (restored if minimized) when a second launch hands it a file.</summary>
static class WindowFront
{
	[DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hWnd);
	[DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
	[DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);

	public static void Bring(Microsoft.Maui.Controls.Window? window)
	{
		if (window?.Handler?.PlatformView is not Microsoft.UI.Xaml.Window native) return;
		var hwnd = WinRT.Interop.WindowNative.GetWindowHandle(native);
		if (IsIconic(hwnd)) ShowWindow(hwnd, 9 /* SW_RESTORE */);
		SetForegroundWindow(hwnd);
	}
}
