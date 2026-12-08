# SumiMD

[English](README.md) · **繁體中文** · [简体中文](README.zh-CN.md)

**一款會告訴你「改了什麼」的 Windows Markdown 閱讀器。** 專為 AI 代理、同事或 commit 不斷改寫的計畫、規格與筆記而設計。
打開檔案、讓代理去做事，SumiMD 會即時標出它改動的每一個字，而且不會讓你失去閱讀位置。數學式、圖表與中日文排版都能正確呈現，
所有內容都不會離開你的電腦。

<p align="center"><img src="docs/media/hero.gif" alt="SumiMD 開著 plan.md 時，AI 代理正在修改它：改動的字加上底線與刪除線、移動的段落被標出、設定檔的變更顯示 +1 −1、列出它動過的其他檔案，連續寫入最後整理成一份審閱" width="100%"></p>

<p align="center">
  <a href="https://apps.microsoft.com/detail/9NVDT7DMN3VJ"><b>Microsoft Store</b></a> ·
  <a href="https://github.com/WWW5911/SumiMD/releases/latest"><b>安裝程式／免安裝版 zip</b></a> ·
  <a href="docs/features.md">完整功能（英文）</a> ·
  <a href="docs/PRIVACY.md">隱私權（英文）</a>
</p>

*以下動畫與截圖為英文介面；App 會跟隨 Windows 顯示語言，也可在 ⋯ > 語言 切換成繁體中文。*

## 看見改了什麼，而不只是新的內容

- **即時更新，不跳走：** 外部修改只重新繪製有變動的區塊，閱讀位置維持不動。
- **改動的字：** 新增的字加底線，舊的字以刪除線並列在旁；中日文逐字比對。程式碼依行標示（`+1 −1`），
  移動的段落會顯示為「移動」，而不是一刪一增。
- **自你上次讀過以來：** 明天再打開檔案，就能看到上次讀過之後的所有變更。
- **任何版本：** 可以和「上一次寫入」比較（最後一次修改做了什麼？）、本次工作階段中的任何較早版本，
  或是檔案在 git 的最新 commit、其他分支。
- **整個資料夾：** 「變更的檔案」列出代理動過的其他 Markdown 檔案；Ctrl+F7 開啟最新的那個。
- **還在寫的時候：** 連續寫入時會顯示「寫入中…」，等寫入停下來再整理成一份審閱。

## 用鍵盤走過整份審閱

<p align="center"><img src="docs/media/walk.gif" alt="F7 逐一跳到每處變更、空白鍵把它勾掉、「只看變更」收起其他內容、「並排比較」把新舊文字分成兩欄，以及比較對象切換到上一次寫入" width="100%"></p>

**F7 / Shift+F7** 逐一走過變更，**空白鍵**勾掉一處（「已看過 2 / 5」）。「只看變更」（Ctrl+Shift+H）把沒變的部分收起來，
「並排比較」讓新舊文字左右對齊。看完後按「標為已讀」，下一次審閱就從這裡開始。

**回覆代理：** 在任一區塊留言（Ctrl+Shift+A），再按「複製為提示詞」，就會得到檔名、精確的行號範圍、引用的原文和你的留言，
可以直接貼回給代理。「複製變更」則把整份審閱轉成文字，方便貼到 PR 或聊天中。留言存放在審閱資料旁，絕不寫進你的檔案。

## 技術文件也能好好讀

<table>
  <tr>
    <td width="50%"><img src="docs/media/math.png" alt="編號 (1)、(2) 的方程式在內文中被引用，以及有編號的表格標題"></td>
    <td width="50%"><img src="docs/media/diagrams.png" alt="深色主題下的 Mermaid 流程圖與循序圖"></td>
  </tr>
  <tr>
    <td><b>數學：</b>預設 KaTeX，需要完整 LaTeX 時可切換 MathJax（Ctrl+Shift+M）。方程式、圖、表自動編號並可交互參照
    （<code>{#eq:…}</code>、<code>@eq:…</code>）。</td>
    <td><b>圖表：</b>Mermaid 流程圖、循序圖、類別圖、狀態圖、甘特圖與 ER 圖，支援淺色、深色與高對比。程式碼有語法上色，
    每個區塊都有複製按鈕。</td>
  </tr>
  <tr>
    <td><img src="docs/media/cjk.png" alt="中英混排的文字，自動加入間距、標點正確"></td>
    <td><img src="docs/media/vault.png" alt="Obsidian 筆記：wikilink、嵌入的段落、callout 與相關檔案面板"></td>
  </tr>
  <tr>
    <td><b>中文／日文：</b>中英文之間自動留白、標點擠壓、嚴格斷行，並自動偵測 Big5 / GB18030 / Shift-JIS 編碼。</td>
    <td><b>Obsidian 筆記庫（唯讀）：</b>wikilink、<code>![[note#section]]</code> 嵌入、callout、標籤與反向連結。</td>
  </tr>
</table>

另外支援 GitHub 風格 Markdown、註腳、front matter、提示框（alert）、待辦清單與定義清單，還有大綱、尋找、分頁，
以及不限大小的檔案。

## 調成你喜歡的樣子

<p align="center"><img src="docs/media/styles.gif" alt="從 ⋯ 選單把頁面切換成 Sumi、GitHub、書頁樣式，Ctrl+Shift+W 把文字縮成單欄，以及設定視窗中的字型、大小、間距與樣式" width="80%"></p>

四種內建樣式（預設、Sumi、GitHub、書頁），也能用一個小小的 JSON 檔做出自己的樣式。可調整字型（中日文可另設字型）、
字級、行距與段距、全寬或單欄閱讀，淺色或深色跟隨 Windows。介面提供 English、繁體中文、简体中文。

<p align="center"><img src="docs/media/review-dark.png" alt="深色主題下的審閱畫面" width="80%"></p>

## 分享出去

列印、**PDF**、可離線開啟的單一 **HTML**、長圖 **PNG**，或含原生方程式的 **Word (.docx)**，都不需要 Pandoc。
「複製到 Word / Outlook」會保留公式、程式碼顏色與表格。「在 VS Code 中開啟」（Ctrl+E）直接跳到你正在讀的那一行。

## 私密又安全

- **完全不連網，沒有遙測。** 不會載入網路圖片；連結只有在你點擊時才會用瀏覽器開啟。
- **絕不修改你的檔案。** 它是閱讀器：它記住的東西（最近的檔案、你上次讀到哪、留言）都列在
  [docs/PRIVACY.md](docs/PRIVACY.md)（英文），也說明了如何清除。
- 每個區塊都經過淨化，並有嚴格的內容安全政策把關，且以惡意的 Markdown 與 TeX 測試過。
- 每個面板都能只用鍵盤操作，支援螢幕閱讀器、Windows 高對比與減少動態效果：[docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md)（英文）。

## 安裝

- **Microsoft Store：** [SumiMD](https://apps.microsoft.com/detail/9NVDT7DMN3VJ)（不會出現 SmartScreen 警告）。
- **安裝程式：** 從 [Releases](https://github.com/WWW5911/SumiMD/releases/latest) 下載 `SumiMD-Setup-<版本>-x64.exe`
  （可只裝給自己或給這台電腦的所有人；會為 Markdown 檔加上「開啟檔案」選項）。
- **免安裝版：** 從 [Releases](https://github.com/WWW5911/SumiMD/releases/latest) 下載 `MdViewerr-<版本>-win-x64.zip`，
  解壓後執行 `MdViewerr.exe`；資料存在旁邊的 `data` 資料夾。

想要雙擊就用 SumiMD 開啟 Markdown：到 設定 > 檔案 > 「用 SumiMD 開啟 Markdown 檔案」（安裝程式會幫你做好），
再到 Windows 的「預設應用程式」選擇 SumiMD。Windows 不允許 App 自己把自己設為預設。

需要 Windows 10 1809 以上、x64，以及 Microsoft Edge WebView2 Runtime（Windows 11 已內建）。

## 從原始碼建置

需求：.NET 10 SDK 與 MAUI workload、Node.js（建置網頁引擎用），以及 Windows 10/11。

```powershell
dotnet build src\MdViewerr\MdViewerr.csproj -c Debug     # 同時建置引擎（npm ci + npm run build）
dotnet test tests\MdViewerr.Tests                         # 主程式測試
cd engine; npm test                                       # 引擎測試
powershell -ExecutionPolicy Bypass -File tools\e2e\run-all.ps1   # 對建置好的 App 跑端對端測試
```

打包：

```powershell
powershell -ExecutionPolicy Bypass -File tools\publish.ps1            # dist\MdViewerr 與免安裝版 zip
powershell -ExecutionPolicy Bypass -File tools\installer\build.ps1    # 安裝程式（需要 Inno Setup 6）
powershell -ExecutionPolicy Bypass -File tools\msix\build.ps1         # Store 套件（需要 Windows SDK）
```

在 GitHub 發佈 release（標籤如 `v1.2.3`）時，會自動建置安裝程式與 zip 並附加到該 release。

程式檔仍叫 `MdViewerr.exe`（專案最初的名字），所以既有的指令碼與捷徑都能繼續使用。
