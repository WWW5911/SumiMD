# Markdown 數學渲染器模式測試

用途：驗證「快速模式 (KaTeX)」與「嚴格模式 (MathJax)」切換是否生效。

**判讀方式**：
- A 區全部正常 → 渲染器有啟動
- B 區全部正常 → 目前是 **嚴格模式 (MathJax)**
- B 區全部失敗（紅字／原始字串） → 目前是 **快速模式 (KaTeX)**
- C 區正常 → MathJax 有載入 `AllPackages` 或 `autoload`
- D 區失敗 → MathJax package 清單太窄，嚴格模式功能反而不如快速模式

> 測試基準：KaTeX 0.16 (`throwOnError: true`)、MathJax 3 (`packages: ['base','ams','newcommand','configmacros']` 與 `AllPackages`)

---

## A. 對照組（兩者都必須正常）

行內：$E = mc^2$、$\alpha_i^{2}$、$\frac{a}{b}$、$\sum_{i=1}^{n} x_i$

$$
\int_{0}^{\infty} e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}
$$

$$
\begin{aligned}
f(x)  &= ax^2 + bx + c \\
f'(x) &= 2ax + b
\end{aligned}
$$

$$
\begin{pmatrix} a & b \\ c & d \end{pmatrix}
\begin{cases} x & x > 0 \\ -x & x \le 0 \end{cases}
$$

---

## B. 核心鑑別組 — MathJax(base+ams) 過 / KaTeX 失敗

> 這 10 項**不需任何額外 package**，是最穩定的模式判別依據。

### B1. `\root ... \of ...`（plain TeX 開根號）

$$
\root 3 \of {x + y}
$$

### B2. `\eqalign`（plain TeX 對齊）

$$
\eqalign{ a &= b + c \cr d &= e + f }
$$

### B3. `\pmatrix{...}`（plain TeX 命令形式，非 environment）

$$
\pmatrix{ a & b \cr c & d }
$$

### B4. `\cases{...}`（plain TeX 命令形式）

$$
f(x) = \cases{ a & $x > 0$ \cr b & $x < 0$ }
$$

### B5. `\buildrel ... \over ...`

$$
A \buildrel \rm def \over = B
$$

### B6. `\newcommand` 帶 optional argument

$$
\newcommand{\pw}[2][n]{#1^{#2}}
\pw{2} + \pw[m]{3}
$$

### B7. `\begin{multline}` 環境

$$
\begin{multline}
a + b + c + d \\
= e + f + g
\end{multline}
$$

### B8. `\shoveleft`

$$
\begin{multline}
\shoveleft{a + b} \\
= c
\end{multline}
$$

### B9. `\atopwithdelims`

$$
{ a \atopwithdelims [ ] b }
$$

### B10. `\skew` / `\raise`+`\hbox`

$$
\skew{3}\hat{x} \qquad \raise 2pt \hbox{offset}
$$

### B11. `\label` / `\eqref`（需 MathJax `tags: 'ams'` 才會正確編號）

$$
\begin{equation}\label{eq:energy}
E = mc^2
\end{equation}
$$

由 $\eqref{eq:energy}$ 可知質能等價。
<!-- KaTeX：整段失敗。MathJax 未開 tags 時顯示 (???)，開啟後顯示 (1) -->

---

## C. 需 MathJax 額外 package（AllPackages / autoload）

> KaTeX 全部失敗；MathJax 只有在載入對應 extension 時才會過。
> 若此區在嚴格模式下也是紅字，表示 `packages` 設定沒開 autoload。

### C1. `\bbox` — 需 `bbox`

$$
\bbox[5px, border: 2px solid red]{x^2 + y^2 = z^2}
$$

### C2. `\enclose` — 需 `enclose`

$$
\enclose{circle}{x} \quad \enclose{updiagonalstrike}{y} \quad \enclose{box}{z}
$$

### C3. `\unicode` — 需 `unicode`

$$
\unicode{x263A} \; a + b
$$

### C4. `\intertext` — 需 `mathtools`

$$
\begin{align}
a &= b \\
\intertext{其中}
c &= d
\end{align}
$$

### C5. `\csname ... \endcsname` — 需 `textcomp`/完整巨集支援

$$
\csname alpha\endcsname + \beta
$$

### C6. `\numberwithin` — 需 `tagformat`/`ams` 擴充

$$
\numberwithin{equation}{section} x
$$

---

## D. 反向檢查 — KaTeX 過，但 MathJax(base+ams) 失敗

> 這區是 **嚴格模式的回歸風險**：若此區在嚴格模式紅字、快速模式正常，
> 代表 MathJax 的 package 清單太窄，需補 `html`、`mathtools` 或改用 `AllPackages`。

### D1. `\href` — MathJax 需 `html` package

$$
\href{https://example.com}{x + y}
$$

### D2. `\mathrlap` — MathJax 需 `mathtools`

$$
\mathrlap{x}\phantom{xx}y
$$

### D3. `\char`

$$
\char"41 + \char"42
$$

---

## E. 無效鑑別項（已實測，兩邊皆支援，勿用於模式判斷）

| 語法 | KaTeX | MathJax | 說明 |
|------|:-----:|:-------:|------|
| `\mathchoice{D}{T}{S}{SS}` | ✅ | ✅ | KaTeX 有實作，常被誤認為 MathJax 專屬 |
| `\def\x#1.#2;{#1+#2}` | ✅ | ✅ | KaTeX 支援 delimited parameters |
| `\genfrac{(}{)}{0pt}{}{a}{b}` | ✅ | ✅ | |
| `\smash[b]{x}` | ✅ | ✅ | optional arg 版本也支援 |
| `\hbox{text}` | ✅ | ✅ | |
| `\mathop{\rm lim}\limits_{x\to 0}` | ✅ | ✅ | |
| `\tag*{A}` | ✅ | ✅ | |
| `\bordermatrix` | ❌ | ❌ | MathJax 3 也已移除，兩邊都失敗 |

$$
\mathchoice{D}{T}{S}{SS} \quad
\def\x#1.#2;{#1+#2}\x a.b; \quad
\genfrac{(}{)}{0pt}{}{a}{b} \quad
\smash[b]{x}
$$

---

## F. 建議設定

**快速模式 (KaTeX)**
```js
katex.renderToString(tex, {
  displayMode,
  throwOnError: false,   // 失敗時顯示原始字串而非中斷整份文件
  errorColor: '#cc0000',
  trust: (ctx) => ctx.command === '\\href',
  strict: 'ignore',
})
```

**嚴格模式 (MathJax)**
```js
window.MathJax = {
  tex: {
    packages: { '[+]': ['ams', 'bbox', 'enclose', 'unicode', 'mathtools', 'html', 'color', 'cancel'] },
    tags: 'ams',           // 否則 \eqref 顯示 (???)
    inlineMath:  [['$', '$'], ['\\(', '\\)']],
    displayMath: [['$$', '$$'], ['\\[', '\\]']],
  },
  options: { enableMenu: false },
}
```

**最小煙霧測試**（只想二選一時，用這一行即可）

$$
\root 3 \of {x} \qquad \pmatrix{a & b \cr c & d}
$$
