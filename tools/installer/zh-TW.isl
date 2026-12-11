; Task 89: 繁體中文 — only the messages Sumi's installer shows (the rest fall back to English). Written by Claude,
; not a native reviewer. UTF-8 with BOM (Inno Setup reads it as Unicode).

[LangOptions]
LanguageName=繁體中文
LanguageID=$0404
LanguageCodePage=0
; The wizard pages need a font with Chinese glyphs (Segoe UI draws boxes; seen in Windows Sandbox).
DialogFontName=Microsoft JhengHei UI
WelcomeFontName=Microsoft JhengHei UI

[Messages]
SetupAppTitle=安裝程式
SetupWindowTitle=安裝 - %1
UninstallAppTitle=解除安裝
UninstallAppFullTitle=解除安裝 %1
ConfirmTitle=確認
ErrorTitle=錯誤
SetupAlreadyRunning=安裝程式已在執行中。
SetupAppRunningError=安裝程式偵測到 %1 正在執行。%n%n請關閉它的所有視窗，然後按「確定」繼續，或按「取消」結束。
UninstallAppRunningError=解除安裝程式偵測到 %1 正在執行。%n%n請關閉它的所有視窗，然後按「確定」繼續，或按「取消」結束。
PrivilegesRequiredOverrideTitle=選擇安裝方式
PrivilegesRequiredOverrideInstruction=選擇安裝方式
PrivilegesRequiredOverrideText1=%1 可以安裝給這台電腦的所有使用者（需要系統管理員權限），或只安裝給你。
PrivilegesRequiredOverrideText2=%1 可以只安裝給你，或安裝給這台電腦的所有使用者（需要系統管理員權限）。
PrivilegesRequiredOverrideAllUsers=安裝給所有使用者(&A)
PrivilegesRequiredOverrideAllUsersRecommended=安裝給所有使用者（建議）(&A)
PrivilegesRequiredOverrideCurrentUser=只安裝給我(&M)
PrivilegesRequiredOverrideCurrentUserRecommended=只安裝給我（建議）(&M)
ExitSetupTitle=結束安裝
ExitSetupMessage=安裝尚未完成。如果現在結束，程式將不會被安裝。%n%n你可以之後再執行安裝程式來完成安裝。%n%n要結束安裝嗎？
ButtonBack=< 上一步(&B)
ButtonNext=下一步(&N) >
ButtonInstall=安裝(&I)
ButtonOK=確定
ButtonCancel=取消
ButtonYes=是(&Y)
ButtonNo=否(&N)
ButtonFinish=完成(&F)
ButtonBrowse=瀏覽(&B)...
ButtonWizardBrowse=瀏覽(&R)...
SelectLanguageTitle=選擇安裝語言
SelectLanguageLabel=選擇安裝過程中使用的語言。
NewFolderName=新增資料夾
WizardSelectDir=選擇安裝位置
SelectDirDesc=要將 [name] 安裝在哪裡？
SelectDirLabel3=安裝程式會將 [name] 安裝到下列資料夾。
SelectDirBrowseLabel=按「下一步」繼續。如果要選擇其他資料夾，請按「瀏覽」。
DiskSpaceGBLabel=至少需要 [gb] GB 的可用磁碟空間。
DiskSpaceMBLabel=至少需要 [mb] MB 的可用磁碟空間。
DirExistsTitle=資料夾已存在
DirExists=資料夾：%n%n%1%n%n已經存在。仍要安裝到這個資料夾嗎？
WizardSelectTasks=選擇其他工作
SelectTasksDesc=要執行哪些其他工作？
SelectTasksLabel2=選擇安裝 [name] 時要一併執行的工作，然後按「下一步」。
WizardReady=準備安裝
ReadyLabel1=安裝程式已準備好在你的電腦上安裝 [name]。
ReadyLabel2a=按「安裝」開始安裝；如果要檢查或變更設定，請按「上一步」。
ReadyLabel2b=按「安裝」開始安裝。
ReadyMemoDir=安裝位置：
ReadyMemoTasks=其他工作：
WizardPreparing=準備安裝
PreparingDesc=安裝程式正在準備在你的電腦上安裝 [name]。
ApplicationsFound=下列應用程式正在使用安裝程式需要更新的檔案。建議讓安裝程式自動關閉這些應用程式。
ApplicationsFound2=下列應用程式正在使用安裝程式需要更新的檔案。建議讓安裝程式自動關閉這些應用程式。安裝完成後，安裝程式會嘗試重新啟動它們。
CloseApplications=自動關閉這些應用程式(&A)
DontCloseApplications=不要關閉這些應用程式(&D)
WizardInstalling=正在安裝
InstallingLabel=請稍候，安裝程式正在你的電腦上安裝 [name]。
FinishedHeadingLabel=[name] 安裝完成
FinishedLabelNoIcons=安裝程式已在你的電腦上安裝好 [name]。
FinishedLabel=安裝程式已在你的電腦上安裝好 [name]。你可以從已安裝的捷徑啟動它。
ClickFinish=按「完成」結束安裝程式。
StatusClosingApplications=正在關閉應用程式...
StatusExtractFiles=正在解壓縮檔案...
StatusCreateIcons=正在建立捷徑...
StatusCreateRegistryEntries=正在建立登錄項目...
StatusRunProgram=正在完成安裝...
UninstallNotFound=找不到檔案「%1」，無法解除安裝。
ConfirmUninstall=確定要完全移除 %1 嗎？
UninstallStatusLabel=請稍候，正在從你的電腦移除 %1。
UninstalledAll=已從你的電腦移除 %1。
UninstalledMost=%1 已解除安裝。%n%n有些項目無法移除，你可以自行刪除。
WizardUninstalling=解除安裝狀態
StatusUninstalling=正在解除安裝 %1...

[CustomMessages]
LaunchProgram=啟動 %1
OpenWith=用 SuzuriMD 開啟這些檔案（會出現在「開啟方式」中；預設程式由你決定）：
AddToPath=將 SuzuriMD 加入 PATH（可在任何終端機執行 SuzuriMD）
MarkdownDocument=Markdown 文件
AppDescription=Markdown 檔案閱讀器。
MakeDefault=將 SuzuriMD 設為 Markdown 檔案的預設程式...
KeepData=要保留你的設定、閱讀紀錄與註解（位於 %1）嗎？%n%n選「否」會一併刪除。
