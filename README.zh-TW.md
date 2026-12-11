<h1><img src="src/MdViewerr/Resources/AppIcon/appicon.svg" width="44" align="absmiddle" alt=""> SuzuriMD</h1>

[English](README.md) · **繁體中文** · [简体中文](README.zh-CN.md)

SuzuriMD 是 Windows 上的 Markdown 閱讀器。檔案在開啟期間或自你上次讀過之後有變更時，SuzuriMD 會標出變更的內容。
適合 AI 代理、其他人或 commit 經常修改的文件。它也能顯示數學式、圖表與中日文，且不會建立任何網路連線。

<p align="center"><img src="docs/media/hero.gif" alt="SuzuriMD 開著 plan.md 時，AI 代理正在修改它：變更的字加上底線與刪除線、移動的段落被標出、設定檔的變更顯示 +1 −1、列出它動過的其他檔案，連續寫入最後整理成一份審閱" width="100%"></p>

<p align="center">
  <a href="https://apps.microsoft.com/detail/9NVDT7DMN3VJ"><b>Microsoft Store</b></a> ·
  <a href="https://github.com/WWW5911/SuzuriMD/releases/latest"><b>安裝程式／免安裝版 zip</b></a> ·
  <a href="docs/features.md">功能列表（英文）</a> ·
  <a href="docs/PRIVACY.md">隱私權（英文）</a>
</p>

*動畫與截圖為英文介面。App 預設跟隨 Windows 顯示語言，也可在 ⋯ > 語言 切換。*

## 變更審閱

- 檔案在磁碟上變更時，只重新繪製有變更的區塊，捲動位置不變。
- 新增的字加底線，刪除的字以刪除線顯示在旁邊。中日文逐字比對，程式碼區塊逐行比對（`+1 −1`）。移動的段落顯示為移動。
- 重新開啟檔案時，會標出自你上次讀過以來的變更。
- 可以和上一次寫入、本次工作階段中較早的任一版本、git 的最新 commit 或其他分支比較。
- 「變更的檔案」列出資料夾中其他有變更的 Markdown 檔案。Ctrl+F7 開啟最近變更的那個。
- 連續快速寫入期間會顯示「寫入中…」，寫入停止後才更新審閱。

## 鍵盤審閱

<p align="center"><img src="docs/media/walk.gif" alt="F7 逐一跳到每處變更、空白鍵標為已看過、「只看變更」隱藏其他內容、「並排比較」以兩欄顯示新舊文字，以及比較對象切換到上一次寫入" width="100%"></p>

- **F7 / Shift+F7：** 下一處／上一處變更。**空白鍵：** 標為已看過（「已看過 2 / 5」）。
- **只看變更**（Ctrl+Shift+H）隱藏沒有變更的區塊。**並排比較**以兩欄顯示新舊文字。
- **標為已讀**把目前版本設為下一次審閱的基準。

## 留言

用 Ctrl+Shift+A 在區塊上留言。**複製為提示詞**會複製檔名、行號範圍、引用的原文與留言，可以貼給代理。
**複製變更**把整份審閱複製成文字。留言存在 SuzuriMD 的資料資料夾，不會寫入 Markdown 檔案。

## 編輯（預設關閉）

按右下角的**編輯**（或在**設定 > 編輯**開啟）後，不用離開閱讀畫面就能修改段落。雙擊區塊（或按 F2）就地編輯，改完按 Esc 或點別處
（Ctrl+Z 可復原），再按**儲存**（或 Ctrl+S）。只有那個區塊會改變，
檔案的編碼與換行方式維持原樣。在審閱中，變更旁的 ↶ 按鈕會把先前的文字寫回去，**全部復原**則還原整個版本。如果你還有沒儲存的編輯時
代理寫入了檔案，兩邊會逐個區塊合併。

<p align="center"><img src="docs/media/edit.gif" alt="按「編輯」開啟編輯；雙擊段落就地打開；打字補上一句；按 Esc 完成；按「儲存」寫回檔案，並顯示「已儲存」。" width="80%"></p>

## 顯示

<table>
  <tr>
    <td width="50%"><img src="docs/media/math.png" alt="編號 (1)、(2) 的方程式在內文中被引用，以及有編號的表格標題"></td>
    <td width="50%"><img src="docs/media/diagrams.png" alt="深色主題下的 Mermaid 流程圖與循序圖"></td>
  </tr>
  <tr>
    <td><b>數學：</b>預設 KaTeX，可改用 MathJax（Ctrl+Shift+M）。方程式、圖、表可編號並交互參照
    （<code>{#eq:…}</code>、<code>@eq:…</code>）。</td>
    <td><b>圖表：</b>Mermaid（流程圖、循序圖、類別圖、狀態圖、甘特圖、ER 圖），支援淺色、深色與高對比。
    程式碼區塊有語法上色與複製按鈕。</td>
  </tr>
  <tr>
    <td><img src="docs/media/cjk.png" alt="中英混排的文字，自動加入間距、標點正確"></td>
    <td><img src="docs/media/vault.png" alt="Obsidian 筆記：wikilink、嵌入的段落、callout 與相關檔案面板"></td>
  </tr>
  <tr>
    <td><b>中文／日文：</b>中英文間距、標點擠壓、斷行規則，並偵測 Big5、GB18030、Shift-JIS 編碼。</td>
    <td><b>Obsidian 筆記庫（唯讀）：</b>wikilink、<code>![[note#section]]</code> 嵌入、callout、標籤與反向連結。</td>
  </tr>
</table>

另外支援：GitHub 風格 Markdown、註腳、front matter、提示框（alert）、待辦清單、定義清單、大綱、尋找、分頁。檔案大小不設限。

## 外觀

<p align="center"><img src="docs/media/styles.gif" alt="從選單把頁面切換成 Sumi、GitHub、書頁樣式，Ctrl+Shift+W 切換成較窄的單欄，以及設定視窗中的字型、大小、間距與樣式" width="80%"></p>

- 四種內建樣式（預設、Sumi、GitHub、書頁），也可以用 JSON 檔新增自己的樣式。
- 可設定字型、中日文字型、字級、行距、段距，以及全寬或單欄。
- 淺色與深色主題，預設跟隨 Windows；按 Ctrl+Shift+L（或 ⋯ > 外觀）可手動切換。
- 介面語言：English、繁體中文、简体中文、日本語。

<p align="center"><img src="docs/media/review-dark.png" alt="深色主題下的審閱畫面" width="80%"></p>

## 匯出

列印、PDF、單一 HTML 檔、PNG，以及含方程式的 Word (.docx)，不需要 Pandoc。**複製到 Word / Outlook** 會保留公式、
程式碼顏色與表格。**在 VS Code 中開啟**（Ctrl+E）會在目前所在的行開啟檔案。

## 隱私與安全

- 不建立網路連線，沒有遙測。不載入網路圖片，連結只在點擊時以瀏覽器開啟。
- 除非你自己編輯，SuzuriMD 絕不寫入你的 Markdown 檔案（設定 > 編輯，預設關閉）。它儲存的資料（最近的檔案、閱讀位置、留言）列在
  [docs/PRIVACY.md](docs/PRIVACY.md)（英文），並附清除方式。
- 顯示的內容經過淨化，並在嚴格的內容安全政策下執行。
- 無障礙（鍵盤操作、螢幕閱讀器、高對比、減少動態效果）：[docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md)（英文）。

## 安裝

- **Microsoft Store：** [SuzuriMD](https://apps.microsoft.com/detail/9NVDT7DMN3VJ)。
- **安裝程式：** 從 [Releases](https://github.com/WWW5911/SuzuriMD/releases/latest) 下載 `SuzuriMD-Setup-<版本>-x64.exe`。
  可安裝給目前使用者或所有使用者，並為 Markdown 檔加入「開啟檔案」選項。
- **免安裝版：** 從 [Releases](https://github.com/WWW5911/SuzuriMD/releases/latest) 下載 `SuzuriMD-<版本>-win-x64.zip`。
  解壓後執行 `SuzuriMD.exe`，資料存在旁邊的 `data` 資料夾。

要雙擊用 SuzuriMD 開啟 Markdown 檔：開啟 設定 > 檔案 >「用 SuzuriMD 開啟 Markdown 檔案」（安裝程式會自動設定），
再到 Windows「預設應用程式」選擇 SuzuriMD。Windows 不允許 App 把自己設為預設。

系統需求：Windows 10 1809 以上、x64、Microsoft Edge WebView2 Runtime（Windows 11 已內建）。

## 回報問題

請開一個 [issue](https://github.com/WWW5911/SuzuriMD/issues/new/choose)，並貼上 ⋯ > 「複製診斷資訊」的內容（版本、
Windows 和最近的錯誤；SuzuriMD 本身不會送出任何資料）。安全性問題請見 [SECURITY.md](SECURITY.md)。
各版本的變更：[CHANGELOG.md](CHANGELOG.md)。

## 授權

SuzuriMD 是專有軟體：可免費使用，但不是開放原始碼。原始碼僅供參考，不得複製、修改或散布。詳見 [LICENSE](LICENSE)。
第三方元件依其各自的授權條款（[THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt)）。
