<h1><img src="src/MdViewerr/Resources/AppIcon/appicon.svg" width="44" align="absmiddle" alt=""> SuzuriMD</h1>

[English](README.md) · [繁體中文](README.zh-TW.md) · **简体中文**

SuzuriMD 是 Windows 上的 Markdown 阅读器。文件在打开期间或自你上次阅读之后有更改时，SuzuriMD 会标出更改的内容。
适合 AI 智能体、其他人或 commit 经常修改的文档。它也能显示数学公式、图表与中日文，且不会建立任何网络连接。

<p align="center"><img src="docs/media/hero.gif" alt="SuzuriMD 打开 plan.md 时，AI 智能体正在修改它：更改的字加上下划线与删除线、移动的段落被标出、配置文件的更改显示 +1 −1、列出它动过的其他文件，连续写入最后整理成一份审阅" width="100%"></p>

<p align="center">
  <a href="https://apps.microsoft.com/detail/9NVDT7DMN3VJ"><b>Microsoft Store</b></a> ·
  <a href="https://github.com/WWW5911/SuzuriMD/releases/latest"><b>安装程序／便携版 zip</b></a> ·
  <a href="docs/features.md">功能列表（英文）</a> ·
  <a href="docs/PRIVACY.md">隐私（英文）</a>
</p>

*动画与截图为英文界面。应用默认跟随 Windows 显示语言，也可在 ⋯ > 语言 切换。*

## 更改审阅

- 文件在磁盘上更改时，只重新渲染有更改的区块，滚动位置不变。
- 新增的字加下划线，删除的字以删除线显示在旁边。中日文逐字比对，代码块逐行比对（`+1 −1`）。移动的段落显示为移动。
- 重新打开文件时，会标出自你上次阅读以来的更改。
- 可以和上一次写入、本次会话中较早的任一版本、git 的最新 commit 或其他分支比较。
- “已更改的文件”列出文件夹中其他有更改的 Markdown 文件。Ctrl+F7 打开最近更改的那个。
- 连续快速写入期间会显示“写入中…”，写入停止后才更新审阅。

## 键盘审阅

<p align="center"><img src="docs/media/walk.gif" alt="F7 逐一跳到每处更改、空格键标为已查看、“只看更改”隐藏其他内容、“并排比较”以两栏显示新旧文字，以及比较对象切换到上一次写入" width="100%"></p>

- **F7 / Shift+F7：** 下一处／上一处更改。**空格键：** 标为已查看（“已查看 2 / 5”）。
- **只看更改**（Ctrl+Shift+H）隐藏没有更改的区块。**并排比较**以两栏显示新旧文字。
- **标为已读**把当前版本设为下一次审阅的基准。

## 批注

用 Ctrl+Shift+A 在区块上添加批注。**复制为提示词**会复制文件名、行号范围、引用的原文与批注，可以粘贴给智能体。
**复制更改**把整份审阅复制成文字。批注保存在 SuzuriMD 的数据文件夹，不会写入 Markdown 文件。

## 编辑（默认关闭）

按右下角的**编辑**（或在**设置 > 编辑**开启）后，不用离开阅读界面就能修改段落。双击区块（或按 F2）就地编辑，改完按 Esc 或点别处
（Ctrl+Z 可撤销），再按**保存**（或 Ctrl+S）。只有那个区块会改变，
文件的编码与换行方式保持原样。在审阅中，更改旁的 ↶ 按钮会把先前的文字写回去，**全部撤销**则还原整个版本。如果你还有未保存的编辑时
智能体写入了文件，两边会逐个区块合并。

<p align="center"><img src="docs/media/edit.gif" alt="按“编辑”开启编辑；双击段落就地打开；打字补上一句；按 Esc 完成；按“保存”写回文件，并显示“已保存”。" width="80%"></p>

## 显示

<table>
  <tr>
    <td width="50%"><img src="docs/media/math.png" alt="编号 (1)、(2) 的公式在正文中被引用，以及带编号的表格标题"></td>
    <td width="50%"><img src="docs/media/diagrams.png" alt="深色主题下的 Mermaid 流程图与时序图"></td>
  </tr>
  <tr>
    <td><b>数学：</b>默认 KaTeX，可改用 MathJax（Ctrl+Shift+M）。公式、图、表可编号并交叉引用
    （<code>{#eq:…}</code>、<code>@eq:…</code>）。</td>
    <td><b>图表：</b>Mermaid（流程图、时序图、类图、状态图、甘特图、ER 图），支持浅色、深色与高对比度。
    代码块有语法高亮与复制按钮。</td>
  </tr>
  <tr>
    <td><img src="docs/media/cjk.png" alt="中英混排的文字，自动加入间距、标点正确"></td>
    <td><img src="docs/media/vault.png" alt="Obsidian 笔记：wikilink、嵌入的段落、callout 与相关文件面板"></td>
  </tr>
  <tr>
    <td><b>中文／日文：</b>中英文间距、标点挤压、断行规则，并检测 Big5、GB18030、Shift-JIS 编码。</td>
    <td><b>Obsidian 仓库（只读）：</b>wikilink、<code>![[note#section]]</code> 嵌入、callout、标签与反向链接。</td>
  </tr>
</table>

另外支持：GitHub 风格 Markdown、脚注、front matter、提示框（alert）、任务列表、定义列表、大纲、查找、标签页。文件大小不设限。

## 外观

<p align="center"><img src="docs/media/styles.gif" alt="从菜单把页面切换为 Sumi、GitHub、书页样式，Ctrl+Shift+W 切换为较窄的单栏，以及设置窗口中的字体、字号、间距与样式" width="80%"></p>

- 四种内置样式（默认、Sumi、GitHub、书页），也可以用 JSON 文件添加自己的样式。
- 可设置字体、中日文字体、字号、行距、段距，以及全宽或单栏。
- 浅色与深色主题，默认跟随 Windows；按 Ctrl+Shift+L（或 ⋯ > 外观）可手动切换。
- 界面语言：English、繁體中文、简体中文、日本語。

<p align="center"><img src="docs/media/review-dark.png" alt="深色主题下的审阅界面" width="80%"></p>

## 导出

打印、PDF、单个 HTML 文件、PNG，以及含公式的 Word (.docx)，不需要 Pandoc。**复制到 Word / Outlook** 会保留公式、
代码颜色与表格。**在 VS Code 中打开**（Ctrl+E）会在当前所在的行打开文件。

## 隐私与安全

- 不建立网络连接，没有遥测。不加载网络图片，链接只在点击时用浏览器打开。
- 除非你自己编辑，SuzuriMD 绝不写入你的 Markdown 文件（设置 > 编辑，默认关闭）。它保存的数据（最近的文件、阅读位置、批注）列在
  [docs/PRIVACY.md](docs/PRIVACY.md)（英文），并附清除方法。
- 显示的内容经过净化，并在严格的内容安全策略下运行。
- 无障碍（键盘操作、屏幕阅读器、高对比度、减少动画）：[docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md)（英文）。

## 安装

- **Microsoft Store：** [SuzuriMD](https://apps.microsoft.com/detail/9NVDT7DMN3VJ)。
- **安装程序：** 从 [Releases](https://github.com/WWW5911/SuzuriMD/releases/latest) 下载 `SuzuriMD-Setup-<版本>-x64.exe`。
  可为当前用户或所有用户安装，并为 Markdown 文件添加“打开方式”选项。
- **便携版：** 从 [Releases](https://github.com/WWW5911/SuzuriMD/releases/latest) 下载 `SuzuriMD-<版本>-win-x64.zip`。
  解压后运行 `SuzuriMD.exe`，数据保存在旁边的 `data` 文件夹。

要双击用 SuzuriMD 打开 Markdown 文件：打开 设置 > 文件 >“用 SuzuriMD 打开 Markdown 文件”（安装程序会自动设置），
再到 Windows“默认应用”中选择 SuzuriMD。Windows 不允许应用把自己设为默认。

系统要求：Windows 10 1809 或更高版本、x64、Microsoft Edge WebView2 Runtime（Windows 11 已内置）。

## 报告问题

请开一个 [issue](https://github.com/WWW5911/SuzuriMD/issues/new/choose)，并粘贴 ⋯ >“复制诊断信息”的内容（版本、
Windows 和最近的错误；SuzuriMD 本身不会发送任何数据）。安全问题请见 [SECURITY.md](SECURITY.md)。
各版本的变更：[CHANGELOG.md](CHANGELOG.md)。

## 许可

SuzuriMD 是专有软件：可免费使用，但不是开源软件。源代码仅供参考，不得复制、修改或分发。详见 [LICENSE](LICENSE)。
第三方组件遵循各自的许可条款（[THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt)）。
