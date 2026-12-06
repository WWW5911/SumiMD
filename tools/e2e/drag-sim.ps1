# A REAL OLE file drag: a tiny source window starts DoDragDrop and SendInput moves the mouse
# onto the target window. Moves the user's mouse for ~3 s, then puts it back.
# SAFETY: drops only if the window under the cursor belongs to the target's process;
# otherwise Esc cancels the drag (it once landed on Windows Terminal and pasted a path).
#   powershell -STA -File drag-sim.ps1 -File <path> -TargetHwnd <hwnd> [-More "<path>|<path>"] [-QuickExit]
# -QuickExit: the source process exits ~30 ms after the drop (crash regression for the target).
# -More: further files in the same drag ('|'-separated; -File can't carry an array on the command line).
param([string]$File, [long]$TargetHwnd, [switch]$QuickExit, [string]$More = "")
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing @"
using System; using System.Drawing; using System.Threading; using System.Windows.Forms; using System.Runtime.InteropServices;
public static class MdvDrag {
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public MOUSEINPUT mi; }
  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr dwExtraInfo; }
  [DllImport("user32.dll")] static extern uint SendInput(uint n, INPUT[] inputs, int size);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  const uint MOVE = 1, LEFTDOWN = 2, LEFTUP = 4, ABSOLUTE = 0x8000, VIRTUALDESK = 0x4000;

  static void Mouse(uint flags, int x, int y) {
    var vs = SystemInformation.VirtualScreen;
    var i = new INPUT { type = 0, mi = new MOUSEINPUT {
      dx = (int)((x - vs.Left) * 65535.0 / (vs.Width - 1)), dy = (int)((y - vs.Top) * 65535.0 / (vs.Height - 1)),
      dwFlags = flags | MOVE | ABSOLUTE | VIRTUALDESK } };
    SendInput(1, new[] { i }, Marshal.SizeOf(typeof(INPUT)));
  }
  static bool OverTarget(uint targetPid) {
    POINT p; GetCursorPos(out p); uint pid; GetWindowThreadProcessId(WindowFromPoint(p), out pid); return pid == targetPid;
  }

  public static string Run(string[] files, IntPtr target, bool quickExit) {
    SetProcessDPIAware();
    POINT home; GetCursorPos(out home);
    RECT r; GetWindowRect(target, out r);
    uint targetPid; GetWindowThreadProcessId(target, out targetPid);
    SetWindowPos(target, new IntPtr(-1) /*TOPMOST*/, 0, 0, 0, 0, 0x0001 | 0x0002);
    int tx = (r.L + r.R) / 2, ty = (r.T + r.B) / 2;
    string result = "no drag", guard = "over target";
    var form = new Form { FormBorderStyle = FormBorderStyle.None, TopMost = true, ShowInTaskbar = false,
      StartPosition = FormStartPosition.Manual, Location = new Point(40, 40), Size = new Size(140, 60), BackColor = Color.Orange };
    form.MouseDown += (s, e) => {
      var effect = form.DoDragDrop(new DataObject(DataFormats.FileDrop, files), DragDropEffects.Copy | DragDropEffects.Link | DragDropEffects.Move);
      result = "effect=" + effect;
    };
    Action restore = () => {
      SetWindowPos(target, new IntPtr(-2) /*NOTOPMOST*/, 0, 0, 0, 0, 0x0001 | 0x0002);
      SetCursorPos(home.X, home.Y);
    };
    form.Shown += (s, e) => new Thread(() => {
      Thread.Sleep(400);
      int sx = 110, sy = 70;
      Mouse(0, sx, sy); Thread.Sleep(150);
      Mouse(LEFTDOWN, sx, sy); Thread.Sleep(250);
      for (int k = 1; k <= 30; k++) { Mouse(0, sx + (tx - sx) * k / 30, sy + (ty - sy) * k / 30); Thread.Sleep(30); }
      for (int k = 0; k < 6; k++) { Mouse(0, tx + k, ty + k); Thread.Sleep(80); }   // hover so DragOver settles
      if (!OverTarget(targetPid)) {
        keybd_event(0x1B, 0, 0, UIntPtr.Zero); keybd_event(0x1B, 0, 2, UIntPtr.Zero); Thread.Sleep(200);
        guard = "CANCELLED: not over the target window";
      }
      Mouse(LEFTUP, tx + 5, ty + 5);
      if (quickExit) { Thread.Sleep(30); restore(); Console.WriteLine("quick-exit | " + guard); Environment.Exit(0); }
      Thread.Sleep(900);
      restore();
      form.BeginInvoke((Action)(() => form.Close()));
    }) { IsBackground = true }.Start();
    Application.Run(form);
    return result + " | " + guard;
  }
}
"@
$files = @($File) + @($More.Split('|') | Where-Object { $_ })
[MdvDrag]::Run([string[]]$files, [IntPtr]$TargetHwnd, [bool]$QuickExit)
