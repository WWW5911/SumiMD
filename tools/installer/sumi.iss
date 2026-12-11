; Task 89: the installer (Inno Setup 6). Built by tools\installer\build.ps1 from the publish output (dist\SuzuriMD).
; "Just me" (per user, %LOCALAPPDATA%\Programs, no admin; data in the program's folder, Task 88) or "Everyone on
; this PC" (Program Files, one admin prompt; data falls back to %LOCALAPPDATA%\MdViewerr per user) — Inno's own
; install-mode dialog; HKA writes the keys to HKCU or HKLM to match. Windows doesn't let an app make itself the
; default: the last page offers Windows' Default apps page instead. Never run this on the developer's own profile
; for testing (it writes Software\Classes): Windows Sandbox / a VM only.

#define AppName "SuzuriMD"
#ifndef Version
  #define Version "1.0.0"
#endif
#ifndef FileVersion
  #define FileVersion Version
#endif
#define Exe "SuzuriMD.exe"
#define ProgId "SuzuriMD.Markdown"
#define Dist "..\..\dist\SuzuriMD"

[Setup]
AppId={{9C1E3F2A-5B7D-4E8A-9F21-6D3C8B4A7E15}
AppName={#AppName}
AppVersion={#Version}
AppVerName={#AppName} {#Version}
AppPublisher={#AppName}
VersionInfoVersion={#FileVersion}
DefaultDirName={autopf}\{#AppName}
DisableProgramGroupPage=yes
DisableDirPage=auto
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=commandline dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
OutputDir=..\..\dist
OutputBaseFilename={#AppName}-Setup-{#Version}-x64
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ChangesAssociations=yes
ChangesEnvironment=yes
CloseApplications=yes
UninstallDisplayIcon={app}\{#Exe}
UninstallDisplayName={#AppName}
ShowLanguageDialog=auto
LanguageDetectionMethod=uilanguage

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "zhtw"; MessagesFile: "zh-TW.isl"
Name: "zhcn"; MessagesFile: "zh-CN.isl"
Name: "ja"; MessagesFile: "compiler:Languages\Japanese.isl,ja.isl"

[CustomMessages]
en.OpenWith=Open these files with {#AppName} (it is offered in "Open with"; you choose the default):
en.AddToPath=Add {#AppName} to PATH (run SuzuriMD from any terminal)
en.MarkdownDocument=Markdown document
en.AppDescription=A reader for Markdown files.
en.MakeDefault=Make {#AppName} the default for Markdown files...
en.KeepData=Keep your settings, reading history and comments (in %1)?%n%nChoose No to delete them too.

[Tasks]
Name: "md"; Description: ".md"; GroupDescription: "{cm:OpenWith}"
Name: "markdown"; Description: ".markdown"; GroupDescription: "{cm:OpenWith}"
Name: "mdown"; Description: ".mdown"; GroupDescription: "{cm:OpenWith}"
Name: "mkd"; Description: ".mkd"; GroupDescription: "{cm:OpenWith}"
Name: "txt"; Description: ".txt"; GroupDescription: "{cm:OpenWith}"; Flags: unchecked
Name: "path"; Description: "{cm:AddToPath}"; Flags: unchecked

[Files]
Source: "{#Dist}\*"; Excludes: "README.txt,\data\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\{#AppName}"; Filename: "{app}\{#Exe}"

[Registry]
; The document type: name, icon, open command.
Root: HKA; Subkey: "Software\Classes\{#ProgId}"; ValueType: string; ValueData: "{cm:MarkdownDocument}"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\{#ProgId}\DefaultIcon"; ValueType: string; ValueData: "{app}\markdown.ico"
Root: HKA; Subkey: "Software\Classes\{#ProgId}\shell\open\command"; ValueType: string; ValueData: """{app}\{#Exe}"" ""%1"""
; "Open with", per chosen extension.
Root: HKA; Subkey: "Software\Classes\.md\OpenWithProgids"; ValueType: string; ValueName: "{#ProgId}"; ValueData: ""; Flags: uninsdeletevalue; Tasks: md
Root: HKA; Subkey: "Software\Classes\.markdown\OpenWithProgids"; ValueType: string; ValueName: "{#ProgId}"; ValueData: ""; Flags: uninsdeletevalue; Tasks: markdown
Root: HKA; Subkey: "Software\Classes\.mdown\OpenWithProgids"; ValueType: string; ValueName: "{#ProgId}"; ValueData: ""; Flags: uninsdeletevalue; Tasks: mdown
Root: HKA; Subkey: "Software\Classes\.mkd\OpenWithProgids"; ValueType: string; ValueName: "{#ProgId}"; ValueData: ""; Flags: uninsdeletevalue; Tasks: mkd
Root: HKA; Subkey: "Software\Classes\.txt\OpenWithProgids"; ValueType: string; ValueName: "{#ProgId}"; ValueData: ""; Flags: uninsdeletevalue; Tasks: txt
; Listed in Windows' Default apps.
Root: HKA; Subkey: "Software\{#AppName}"; Flags: uninsdeletekeyifempty
Root: HKA; Subkey: "Software\{#AppName}\Capabilities"; ValueType: string; ValueName: "ApplicationName"; ValueData: "{#AppName}"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\{#AppName}\Capabilities"; ValueType: string; ValueName: "ApplicationDescription"; ValueData: "{cm:AppDescription}"
Root: HKA; Subkey: "Software\{#AppName}\Capabilities\FileAssociations"; ValueType: string; ValueName: ".md"; ValueData: "{#ProgId}"; Tasks: md
Root: HKA; Subkey: "Software\{#AppName}\Capabilities\FileAssociations"; ValueType: string; ValueName: ".markdown"; ValueData: "{#ProgId}"; Tasks: markdown
Root: HKA; Subkey: "Software\{#AppName}\Capabilities\FileAssociations"; ValueType: string; ValueName: ".mdown"; ValueData: "{#ProgId}"; Tasks: mdown
Root: HKA; Subkey: "Software\{#AppName}\Capabilities\FileAssociations"; ValueType: string; ValueName: ".mkd"; ValueData: "{#ProgId}"; Tasks: mkd
Root: HKA; Subkey: "Software\{#AppName}\Capabilities\FileAssociations"; ValueType: string; ValueName: ".txt"; ValueData: "{#ProgId}"; Tasks: txt
Root: HKA; Subkey: "Software\RegisteredApplications"; ValueType: string; ValueName: "{#AppName}"; ValueData: "Software\{#AppName}\Capabilities"; Flags: uninsdeletevalue
; "start MdViewerr plan.md" from any shell.
Root: HKA; Subkey: "Software\Microsoft\Windows\CurrentVersion\App Paths\{#Exe}"; ValueType: string; ValueData: "{app}\{#Exe}"; Flags: uninsdeletekey
; Add to PATH (off by default); removed again on uninstall ([Code]).
Root: HKCU; Subkey: "Environment"; ValueType: expandsz; ValueName: "Path"; ValueData: "{olddata};{app}"; Check: NeedsPath(False); Tasks: path
Root: HKLM; Subkey: "SYSTEM\CurrentControlSet\Control\Session Manager\Environment"; ValueType: expandsz; ValueName: "Path"; ValueData: "{olddata};{app}"; Check: NeedsPath(True); Tasks: path

[Run]
Filename: "{app}\{#Exe}"; Description: "{cm:LaunchProgram,{#AppName}}"; Flags: nowait postinstall skipifsilent
Filename: "ms-settings:defaultapps?registeredAppUser={#AppName}"; Description: "{cm:MakeDefault}"; Flags: shellexec nowait postinstall unchecked skipifsilent; Check: not IsAdminInstallMode
Filename: "ms-settings:defaultapps?registeredAppMachine={#AppName}"; Description: "{cm:MakeDefault}"; Flags: shellexec nowait postinstall unchecked skipifsilent; Check: IsAdminInstallMode

[Code]
function PathKey(Machine: Boolean; var Root: Integer; var Key: String): Boolean;
begin
  if Machine then begin Root := HKLM; Key := 'SYSTEM\CurrentControlSet\Control\Session Manager\Environment'; end
  else begin Root := HKCU; Key := 'Environment'; end;
  Result := (Machine = IsAdminInstallMode);
end;

{ Only for the install mode's own PATH, and only once. }
function NeedsPath(Machine: Boolean): Boolean;
var Root: Integer; Key, Path: String;
begin
  Result := PathKey(Machine, Root, Key);
  if Result and RegQueryStringValue(Root, Key, 'Path', Path) then
    Result := Pos(';' + Uppercase(ExpandConstant('{app}')) + ';', ';' + Uppercase(Path) + ';') = 0;
end;

procedure RemoveFromPath;
var Root: Integer; Key, Path, App: String; P: Integer;
begin
  PathKey(IsAdminInstallMode, Root, Key);
  if not RegQueryStringValue(Root, Key, 'Path', Path) then Exit;
  App := ExpandConstant('{app}');
  Path := ';' + Path + ';';
  P := Pos(';' + Uppercase(App) + ';', Uppercase(Path));
  if P = 0 then Exit;
  Delete(Path, P, Length(App) + 1);
  Path := Copy(Path, 2, Length(Path) - 2);
  RegWriteExpandStringValue(Root, Key, 'Path', Path);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var Data: String;
begin
  if CurUninstallStep = usUninstall then RemoveFromPath;
  if CurUninstallStep = usPostUninstall then begin
    { Per-user installs keep their data beside the program (Task 88). Silent uninstalls keep it. }
    Data := ExpandConstant('{app}\data');
    if DirExists(Data) and not UninstallSilent then
      if MsgBox(FmtMessage(CustomMessage('KeepData'), [Data]), mbConfirmation, MB_YESNO) = IDNO then
        DelTree(Data, True, True, True);
    RemoveDir(ExpandConstant('{app}'));
  end;
end;
