# SumiMD

[English](README.md) · [繁體中文](README.zh-TW.md) · **简体中文**

**一款会告诉你“改了什么”的 Windows Markdown 阅读器。** 专为 AI 智能体、同事或 commit 不断改写的计划、规格与笔记而设计。
打开文件、让智能体去干活，SumiMD 会实时标出它改动的每一个字，而且不会让你丢失阅读位置。数学公式、图表与中日文排版都能正确呈现，
所有内容都不会离开你的电脑。

<p align="center"><img src="docs/media/hero.gif" alt="SumiMD 打开 plan.md 时，AI 智能体正在修改它：改动的字加上下划线与删除线、移动的段落被标出、配置文件的更改显示 +1 −1、列出它动过的其他文件，连续写入最后整理成一份审阅" width="100%"></p>

<p align="center">
  <a href="https://apps.microsoft.com/detail/9NVDT7DMN3VJ"><b>Microsoft Store</b></a> ·
  <a href="https://github.com/WWW5911/SumiMD/releases/latest"><b>安装程序／便携版 zip</b></a> ·
  <a href="docs/features.md">完整功能（英文）</a> ·
  <a href="docs/PRIVACY.md">隐私（英文）</a>
</p>

*以下动画与截图为英文界面；应用会跟随 Windows 显示语言，也可在 ⋯ > 语言 切换为简体中文。*

## 看见改了什么，而不只是新的内容

- **实时更新，不跳走：** 外部修改只重新渲染有变动的区块，阅读位置保持不动。
- **改动的字：** 新增的字加下划线，旧的字以删除线并列在旁；中日文逐字比对。代码按行标示（`+1 −1`），
  移动的段落显示为“移动”，而不是一删一增。
- **自你上次阅读以来：** 明天再打开文件，就能看到上次阅读之后的所有更改。
- **任意版本：** 可以和“上一次写入”比较（最后一次修改做了什么？）、本次会话中的任意较早版本，
  或者文件在 git 中的最新 commit、其他分支。
- **整个文件夹：** “已更改的文件”列出智能体动过的其他 Markdown 文件；Ctrl+F7 打开最新的那个。
- **还在写的时候：** 连续写入时显示“写入中…”，等写入停下来再整理成一份审阅。

## 用键盘走完整份审阅

<p align="center"><img src="docs/media/walk.gif" alt="F7 逐一跳到每处更改、空格键把它勾掉、“只看更改”收起其他内容、“并排比较”把新旧文字分成两栏，以及比较对象切换到上一次写入" width="100%"></p>

**F7 / Shift+F7** 逐一浏览更改，**空格键**勾掉一处（“已查看 2 / 5”）。“只看更改”（Ctrl+Shift+H）把没变的部分折叠起来，
“并排比较”让新旧文字左右对齐。看完后点“标为已读”，下一次审阅就从这里开始。

**回复智能体：** 在任意区块添加批注（Ctrl+Shift+A），再点“复制为提示词”，就会得到文件名、精确的行号范围、引用的原文和你的批注，
可以直接粘贴回给智能体。“复制更改”则把整份审阅转成文字，方便贴到 PR 或聊天里。批注保存在审阅数据旁，绝不写进你的文件。

## 技术文档也能好好读

<table>
  <tr>
    <td width="50%"><img src="docs/media/math.png" alt="编号 (1)、(2) 的公式在正文中被引用，以及带编号的表格标题"></td>
    <td width="50%"><img src="docs/media/diagrams.png" alt="深色主题下的 Mermaid 流程图与时序图"></td>
  </tr>
  <tr>
    <td><b>数学：</b>默认 KaTeX，需要完整 LaTeX 时可切换 MathJax（Ctrl+Shift+M）。公式、图、表自动编号并可交叉引用
    （<code>{#eq:…}</code>、<code>@eq:…</code>）。</td>
    <td><b>图表：</b>Mermaid 流程图、时序图、类图、状态图、甘特图与 ER 图，支持浅色、深色与高对比度。代码有语法高亮，
    每个区块都有复制按钮。</td>
  </tr>
  <tr>
    <td><img src="docs/media/cjk.png" alt="中英混排的文字，自动加入间距、标点正确"></td>
    <td><img src="docs/media/vault.png" alt="Obsidian 笔记：wikilink、嵌入的段落、callout 与相关文件面板"></td>
  </tr>
  <tr>
    <td><b>中文／日文：</b>中英文之间自动留白、标点挤压、严格断行，并自动检测 Big5 / GB18030 / Shift-JIS 编码。</td>
    <td><b>Obsidian 仓库（只读）：</b>wikilink、<code>![[note#section]]</code> 嵌入、callout、标签与反向链接。</td>
  </tr>
</table>

另外支持 GitHub 风格 Markdown、脚注、front matter、提示框（alert）、任务列表与定义列表，还有大纲、查找、标签页，
以及不限大小的文件。

## 调成你喜欢的样子

<p align="center"><img src="docs/media/styles.gif" alt="从 ⋯ 菜单把页面切换为 Sumi、GitHub、书页样式，Ctrl+Shift+W 把文字缩成单栏，以及设置窗口中的字体、字号、间距与样式" width="80%"></p>

四种内置样式（默认、Sumi、GitHub、书页），也能用一个小小的 JSON 文件做出自己的样式。可调整字体（中日文可另设字体）、
字号、行距与段距、全宽或单栏阅读，浅色或深色跟随 Windows。界面提供 English、繁體中文、简体中文。

<p align="center"><img src="docs/media/review-dark.png" alt="深色主题下的审阅界面" width="80%"></p>

## 分享出去

打印、**PDF**、可离线打开的单个 **HTML**、长图 **PNG**，或含原生公式的 **Word (.docx)**，都不需要 Pandoc。
“复制到 Word / Outlook”会保留公式、代码颜色与表格。“在 VS Code 中打开”（Ctrl+E）直接跳到你正在读的那一行。

## 私密又安全

- **完全不联网，没有遥测。** 不会加载网络图片；链接只有在你点击时才会用浏览器打开。
- **绝不修改你的文件。** 它是阅读器：它记住的东西（最近的文件、你上次读到哪、批注）都列在
  [docs/PRIVACY.md](docs/PRIVACY.md)（英文），也说明了如何清除。
- 每个区块都经过净化，并有严格的内容安全策略把关，且用恶意的 Markdown 与 TeX 测试过。
- 每个面板都能只用键盘操作，支持屏幕阅读器、Windows 高对比度与减少动画：[docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md)（英文）。

## 安装

- **Microsoft Store：** [SumiMD](https://apps.microsoft.com/detail/9NVDT7DMN3VJ)（不会出现 SmartScreen 警告）。
- **安装程序：** 从 [Releases](https://github.com/WWW5911/SumiMD/releases/latest) 下载 `SumiMD-Setup-<版本>-x64.exe`
  （可只为自己安装，或为这台电脑的所有用户安装；会为 Markdown 文件添加“打开方式”选项）。
- **便携版：** 从 [Releases](https://github.com/WWW5911/SumiMD/releases/latest) 下载 `MdViewerr-<版本>-win-x64.zip`，
  解压后运行 `MdViewerr.exe`；数据保存在旁边的 `data` 文件夹。

想要双击就用 SumiMD 打开 Markdown：到 设置 > 文件 > “用 SumiMD 打开 Markdown 文件”（安装程序会帮你完成），
再到 Windows 的“默认应用”中选择 SumiMD。Windows 不允许应用把自己设为默认。

需要 Windows 10 1809 或更高版本、x64，以及 Microsoft Edge WebView2 Runtime（Windows 11 已内置）。

## 从源码构建

需求：.NET 10 SDK 与 MAUI workload、Node.js（构建网页引擎用），以及 Windows 10/11。

```powershell
dotnet build src\MdViewerr\MdViewerr.csproj -c Debug     # 同时构建引擎（npm ci + npm run build）
dotnet test tests\MdViewerr.Tests                         # 主程序测试
cd engine; npm test                                       # 引擎测试
powershell -ExecutionPolicy Bypass -File tools\e2e\run-all.ps1   # 对构建好的应用运行端到端测试
```

打包：

```powershell
powershell -ExecutionPolicy Bypass -File tools\publish.ps1            # dist\MdViewerr 与便携版 zip
powershell -ExecutionPolicy Bypass -File tools\installer\build.ps1    # 安装程序（需要 Inno Setup 6）
powershell -ExecutionPolicy Bypass -File tools\msix\build.ps1         # Store 包（需要 Windows SDK）
```

在 GitHub 发布 release（标签如 `v1.2.3`）时，会自动构建安装程序与 zip 并附加到该 release。

程序文件仍叫 `MdViewerr.exe`（项目最初的名字），所以已有的脚本与快捷方式都能继续使用。
