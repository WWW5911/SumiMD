; Task 89: 简体中文 — only the messages Sumi's installer shows (the rest fall back to English). Written by Claude,
; not a native reviewer. UTF-8 with BOM (Inno Setup reads it as Unicode).

[LangOptions]
LanguageName=简体中文
LanguageID=$0804
LanguageCodePage=0
; The wizard pages need a font with Chinese glyphs (Segoe UI draws boxes; seen in Windows Sandbox).
DialogFontName=Microsoft YaHei UI
WelcomeFontName=Microsoft YaHei UI

[Messages]
SetupAppTitle=安装程序
SetupWindowTitle=安装 - %1
UninstallAppTitle=卸载
UninstallAppFullTitle=卸载 %1
ConfirmTitle=确认
ErrorTitle=错误
SetupAlreadyRunning=安装程序已在运行。
SetupAppRunningError=安装程序检测到 %1 正在运行。%n%n请关闭它的所有窗口，然后单击“确定”继续，或单击“取消”退出。
UninstallAppRunningError=卸载程序检测到 %1 正在运行。%n%n请关闭它的所有窗口，然后单击“确定”继续，或单击“取消”退出。
PrivilegesRequiredOverrideTitle=选择安装方式
PrivilegesRequiredOverrideInstruction=选择安装方式
PrivilegesRequiredOverrideText1=%1 可以为这台电脑的所有用户安装（需要管理员权限），或只为你安装。
PrivilegesRequiredOverrideText2=%1 可以只为你安装，或为这台电脑的所有用户安装（需要管理员权限）。
PrivilegesRequiredOverrideAllUsers=为所有用户安装(&A)
PrivilegesRequiredOverrideAllUsersRecommended=为所有用户安装（推荐）(&A)
PrivilegesRequiredOverrideCurrentUser=只为我安装(&M)
PrivilegesRequiredOverrideCurrentUserRecommended=只为我安装（推荐）(&M)
ExitSetupTitle=退出安装
ExitSetupMessage=安装尚未完成。如果现在退出，程序将不会被安装。%n%n你可以之后再运行安装程序来完成安装。%n%n要退出安装吗？
ButtonBack=< 上一步(&B)
ButtonNext=下一步(&N) >
ButtonInstall=安装(&I)
ButtonOK=确定
ButtonCancel=取消
ButtonYes=是(&Y)
ButtonNo=否(&N)
ButtonFinish=完成(&F)
ButtonBrowse=浏览(&B)...
ButtonWizardBrowse=浏览(&R)...
SelectLanguageTitle=选择安装语言
SelectLanguageLabel=选择安装过程中使用的语言。
NewFolderName=新建文件夹
WizardSelectDir=选择安装位置
SelectDirDesc=要将 [name] 安装在哪里？
SelectDirLabel3=安装程序会将 [name] 安装到下列文件夹。
SelectDirBrowseLabel=单击“下一步”继续。如果要选择其他文件夹，请单击“浏览”。
DiskSpaceGBLabel=至少需要 [gb] GB 的可用磁盘空间。
DiskSpaceMBLabel=至少需要 [mb] MB 的可用磁盘空间。
DirExistsTitle=文件夹已存在
DirExists=文件夹：%n%n%1%n%n已经存在。仍要安装到这个文件夹吗？
WizardSelectTasks=选择附加任务
SelectTasksDesc=要执行哪些附加任务？
SelectTasksLabel2=选择安装 [name] 时要一并执行的任务，然后单击“下一步”。
WizardReady=准备安装
ReadyLabel1=安装程序已准备好在你的电脑上安装 [name]。
ReadyLabel2a=单击“安装”开始安装；如果要检查或更改设置，请单击“上一步”。
ReadyLabel2b=单击“安装”开始安装。
ReadyMemoDir=安装位置：
ReadyMemoTasks=附加任务：
WizardPreparing=准备安装
PreparingDesc=安装程序正在准备在你的电脑上安装 [name]。
ApplicationsFound=下列应用程序正在使用安装程序需要更新的文件。建议让安装程序自动关闭这些应用程序。
ApplicationsFound2=下列应用程序正在使用安装程序需要更新的文件。建议让安装程序自动关闭这些应用程序。安装完成后，安装程序会尝试重新启动它们。
CloseApplications=自动关闭这些应用程序(&A)
DontCloseApplications=不要关闭这些应用程序(&D)
WizardInstalling=正在安装
InstallingLabel=请稍候，安装程序正在你的电脑上安装 [name]。
FinishedHeadingLabel=[name] 安装完成
FinishedLabelNoIcons=安装程序已在你的电脑上安装好 [name]。
FinishedLabel=安装程序已在你的电脑上安装好 [name]。你可以从已安装的快捷方式启动它。
ClickFinish=单击“完成”退出安装程序。
StatusClosingApplications=正在关闭应用程序...
StatusExtractFiles=正在解压文件...
StatusCreateIcons=正在创建快捷方式...
StatusCreateRegistryEntries=正在创建注册表项...
StatusRunProgram=正在完成安装...
UninstallNotFound=找不到文件“%1”，无法卸载。
ConfirmUninstall=确定要完全移除 %1 吗？
UninstallStatusLabel=请稍候，正在从你的电脑移除 %1。
UninstalledAll=已从你的电脑移除 %1。
UninstalledMost=%1 已卸载。%n%n有些项目无法移除，你可以手动删除。
WizardUninstalling=卸载状态
StatusUninstalling=正在卸载 %1...

[CustomMessages]
LaunchProgram=启动 %1
OpenWith=用 SuzuriMD 打开这些文件（会出现在“打开方式”中；默认程序由你决定）：
AddToPath=将 SuzuriMD 添加到 PATH（可在任何终端运行 SuzuriMD）
MarkdownDocument=Markdown 文档
AppDescription=Markdown 文件阅读器。
MakeDefault=将 SuzuriMD 设为 Markdown 文件的默认程序...
KeepData=要保留你的设置、阅读记录与批注（位于 %1）吗？%n%n选“否”会一并删除。
