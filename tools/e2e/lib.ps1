# Shared helpers for the e2e suite. Dot-source it:  . "$PSScriptRoot\lib.ps1"
# ASCII-only on purpose: Windows PowerShell 5.1 reads BOM-less scripts in the ANSI codepage.

$E2E  = $PSScriptRoot
$Repo = Split-Path (Split-Path $E2E -Parent) -Parent

Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
if (-not ('MdvWin' -as [type])) {
  Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public static class MdvWin {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetDlgItem(IntPtr h, int id);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, string l);
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  static string Cls(IntPtr h) { var sb = new StringBuilder(64); GetClassName(h, sb, 64); return sb.ToString(); }

  // The visible common dialog (#32770) OWNED by a window of process 'pid'. The file picker may
  // run in another process (PickerHost.exe), so match the owner, never just "some dialog".
  public static IntPtr FindDialog(uint pid) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h) || Cls(h) != "#32770") return true;
      IntPtr owner = GetWindow(h, 4 /*GW_OWNER*/); if (owner == IntPtr.Zero) return true;
      uint p; GetWindowThreadProcessId(owner, out p);
      if (p == pid) { found = h; return false; } return true; }, IntPtr.Zero);
    return found;
  }
  // Type into the "File name" box and press OK (IDOK). Open dialog: combo 1148 -> its Edit;
  // Save dialog: the Edit with id 1001 (or inside combo 1001), nested deeper in the DUI tree.
  [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr h);
  public static bool TypeAndOpen(IntPtr dlg, string path) {
    IntPtr edit = IntPtr.Zero;
    EnumChildWindows(dlg, (h, l) => {
      if (Cls(h) != "Edit") return true;
      int id = GetDlgCtrlID(h), pid = GetDlgCtrlID(GetParent(h));
      if (id == 1001 || pid == 1148 || pid == 1001) { edit = h; return false; }
      return true; }, IntPtr.Zero);
    if (edit == IntPtr.Zero) return false;
    SendMessage(edit, 0x000C /*WM_SETTEXT*/, IntPtr.Zero, path);
    SendMessage(dlg, 0x0111 /*WM_COMMAND*/, (IntPtr)1 /*IDOK*/, IntPtr.Zero);
    return true;
  }
  public static void Cancel(IntPtr dlg) { SendMessage(dlg, 0x0111, (IntPtr)2 /*IDCANCEL*/, IntPtr.Zero); }
  public static void Close(IntPtr dlg)  { SendMessage(dlg, 0x0010 /*WM_CLOSE*/, IntPtr.Zero, IntPtr.Zero); }
}
"@
}

function New-TestRun {
  $dir = Join-Path $env:TEMP ("mdv-e2e\" + [guid]::NewGuid().ToString('N').Substring(0, 8))
  New-Item -ItemType Directory $dir | Out-Null
  Copy-Item "$E2E\fixtures\*" $dir -Recurse
  $dir
}

function Get-FreePort {
  do { $p = Get-Random -Minimum 9300 -Maximum 9800 }
  while (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue)
  $p
}

# Start a test instance: own WebView2 profile (independent of any instance the user has open)
# and a DevTools port for cdp.mjs.
function Start-App([string]$Exe, [string]$RunDir, [string]$File, [switch]$Portable) {
  $port = Get-FreePort
  $env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $RunDir "wv2-profile"
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$port"
  # recent files etc.: never the user's own. -Portable (Task 88): the copy keeps them in its own data\ folder and
  # migrates from a stand-in for %LOCALAPPDATA%\MdViewerr under the run folder, never the user's.
  if ($Portable) { $env:MDV_LEGACY_DIR = Join-Path $RunDir "legacy" } else { $env:MDV_DATA_DIR = Join-Path $RunDir "data" }
  if (-not $env:MDV_LANG_KEEP) { $env:MDV_LANG = "en" }   # Task 77: checks assert English text, whatever Windows speaks
  $env:MDV_EDITOR = Join-Path $env:SystemRoot "System32\notepad.exe"   # "Open in VS Code" target: never the user's VS Code
  try {
    if ($File) { $p = Start-Process $Exe -ArgumentList "`"$File`"" -PassThru }
    else { $p = Start-Process $Exe -PassThru }
  } finally {
    Remove-Item Env:WEBVIEW2_USER_DATA_FOLDER, Env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS, Env:MDV_DATA_DIR, Env:MDV_LEGACY_DIR, Env:MDV_EDITOR, Env:MDV_COLOR_SCHEME, Env:MDV_LANG -ErrorAction SilentlyContinue
  }
  $deadline = (Get-Date).AddSeconds(30)
  do { Start-Sleep -Milliseconds 200; $p.Refresh() } until ($p.MainWindowHandle -ne 0 -or $p.HasExited -or (Get-Date) -gt $deadline)
  if ($p.HasExited) { throw ("app exited at startup, exit code 0x{0:X8}" -f $p.ExitCode) }
  # A slow start must not outlive the check: a leftover instance takes every later check's file (single instance).
  if ($p.MainWindowHandle -eq 0) { Stop-Process -Id $p.Id -Confirm:$false -ErrorAction SilentlyContinue; throw "no window within 30 s" }
  [pscustomobject]@{ Process = $p; Port = $port }
}

# Only ever stops the instance this suite started.
function Stop-App($app) {
  if ($app -and -not $app.Process.HasExited) { Stop-Process -Id $app.Process.Id -Confirm:$false -ErrorAction SilentlyContinue }
}

function Invoke-Cdp($app, [string]$Command, [string]$Text) {
  $b64 = ''
  if ($Text) { $b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($Text)) }
  $raw = (& node "$E2E\cdp.mjs" $app.Port $Command $b64 2>&1 | Out-String)
  try { $r = $raw | ConvertFrom-Json } catch { throw "cdp $Command`: unparseable output: $raw" }
  if (-not $r.ok) { throw "cdp $Command failed: $($r.error)" }
  $r.value
}
function Js($app, [string]$Expression) { Invoke-Cdp $app 'eval' $Expression }

function Get-Title($app) { $app.Process.Refresh(); $app.Process.MainWindowTitle }

function Wait-Until([scriptblock]$Condition, [int]$TimeoutMs = 5000) {
  $sw = [Diagnostics.Stopwatch]::StartNew()
  while ($sw.ElapsedMilliseconds -lt $TimeoutMs) { if (& $Condition) { return $true }; Start-Sleep -Milliseconds 100 }
  [bool](& $Condition)
}

function Wait-Dialog($app, [int]$TimeoutSec = 15) {
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  do {
    $h = [MdvWin]::FindDialog([uint32]$app.Process.Id)
    if ($h -ne [IntPtr]::Zero) { Start-Sleep -Milliseconds 800; return $h }   # let it finish building
    Start-Sleep -Milliseconds 200
  } until ((Get-Date) -gt $deadline)
  [IntPtr]::Zero
}

# Cancel; fall back to WM_CLOSE. True once the dialog is gone.
function Close-Dialog($app, [IntPtr]$Dialog) {
  [MdvWin]::Cancel($Dialog)
  if (Wait-Until { [MdvWin]::FindDialog([uint32]$app.Process.Id) -ne $Dialog } 5000) { return $true }
  [MdvWin]::Close($Dialog)
  Wait-Until { [MdvWin]::FindDialog([uint32]$app.Process.Id) -ne $Dialog } 5000
}

# File -> Open... through UI Automation (WinUI flyouts sometimes need a second Expand).
# The title bar's menu (Task 25b): open it and find items -- searching only this app's windows (main + popups);
# a desktop-wide search is slow with other apps open and the flyout can close before it finishes.
function Find-InApp($app, $cond, [switch]$All) {
  $UIA = [System.Windows.Automation.AutomationElement]; $Tree = [System.Windows.Automation.TreeScope]
  $mine = New-Object System.Windows.Automation.PropertyCondition($UIA::ProcessIdProperty, $app.Process.Id)
  foreach ($w in $UIA::RootElement.FindAll($Tree::Children, $mine)) {
    if ($All) { $w.FindAll($Tree::Descendants, $cond) } else { $hit = $w.FindFirst($Tree::Descendants, $cond); if ($hit) { return $hit } }
  }
}
function ByName([string]$Name) { New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, $Name) }

# Open the title bar menu ("..."), then wait for item $Item; returns it (or throws).
function Open-AppMenu($app, [string]$Item) {
  $UIA = [System.Windows.Automation.AutomationElement]
  $byId = New-Object System.Windows.Automation.PropertyCondition($UIA::AutomationIdProperty, 'MenuButton')
  for ($try = 0; $try -lt 3; $try++) {   # the first click can land before the title bar is ready
    $btn = $null
    $deadline = (Get-Date).AddSeconds(6)
    do { $btn = Find-InApp $app $byId; if (-not $btn) { Start-Sleep -Milliseconds 300 } } until ($btn -or (Get-Date) -gt $deadline)
    if (-not $btn) { continue }
    $btn.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    $deadline = (Get-Date).AddSeconds(3)
    do { $hit = Find-InApp $app (ByName $Item); if ($hit) { return $hit }; Start-Sleep -Milliseconds 200 } until ((Get-Date) -gt $deadline)
  }
  throw "menu item '$Item' not found"
}

# Menu > Open Recent: expand it and return the menu item elements (names "file.md  <em dash>  folder").
function Get-RecentMenu($app) {
  $sub = Open-AppMenu $app 'Open Recent'
  $sub.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Expand()
  $isItem = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::MenuItem)
  $deadline = (Get-Date).AddSeconds(4)
  do {   # the submenu's items show up a moment after it expands
    Start-Sleep -Milliseconds 300
    $found = @(Find-InApp $app $isItem -All | Where-Object { $_.Current.Name -like '*.md *' -or $_.Current.Name -eq 'No recent files' })
  } until ($found.Count -gt 0 -or (Get-Date) -gt $deadline)
  $found
}

function Invoke-OpenMenu($app) {
  $open = Open-AppMenu $app ("Open" + [char]0x2026)
  $open.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
}

function Find-Edge {
  @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") |
    Where-Object { Test-Path $_ } | Select-Object -First 1
}

# The app saves by File.Replace: a read at that instant gets a sharing violation. Retry for up to a second.
function Read-Text([string]$Path) {
  for ($i = 0; $i -lt 20; $i++) { try { return [IO.File]::ReadAllText($Path) } catch [IO.IOException] { Start-Sleep -Milliseconds 50 } }
  [IO.File]::ReadAllText($Path)
}
