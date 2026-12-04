# MathJax vs KaTeX 差異測試

> 預期：MathJax 全部正常渲染；KaTeX 在「MathJax-only」區段全部失敗（紅字或顯示原始字串）。

---

## A. 對照組（兩者都該正常）

行內：$E = mc^2$、$\alpha_i^{2}$、$\frac{a}{b}$

$$
\int_{0}^{\infty} e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}
$$

$$
\begin{aligned}
f(x) &= ax^2 + bx + c \\
f'(x) &= 2ax + b
\end{aligned}
$$

---

## B. MathJax-only（KaTeX 應失敗）

### B1. `\bbox`

$$
\bbox[5px, border: 2px solid red]{x^2 + y^2 = z^2}
$$

### B2. `\enclose`

$$
\enclose{circle}{x} \quad \enclose{updiagonalstrike}{y} \quad \enclose{box}{z}
$$

### B3. `\unicode`

$$
\unicode{x263A} \; a + b
$$

### B4. `\mathchoice`

$$
\mathchoice{D}{T}{S}{SS}
$$

### B5. `\label` + `\eqref`

$$
\begin{equation}\label{eq:energy}
E = mc^2
\end{equation}
$$

由 $\eqref{eq:energy}$ 可知質能等價。

### B6. `\newcommand` 帶 optional argument

$$
\newcommand{\pw}[2][n]{#1^{#2}}
\pw{2} + \pw[m]{3}
$$

### B7. `\require`

$$
\require{cancel}\cancel{x} + y
$$

### B8. `\mmlToken`

$$
\mmlToken{mi}{x} + \mmlToken{mn}{1}
$$

### B9. `\sideset`

$$
\sideset{_a^b}{_c^d}\sum_{i=1}^{n} x_i
$$

### B10. `\buildrel`

$$
A \buildrel \text{def} \over = B
$$

### B11. `\style`

$$
\style{color: red; font-size: 2em}{x + y}
$$

### B12. `\newenvironment`

$$
\newenvironment{myeq}{\begin{aligned}}{\end{aligned}}
\begin{myeq} a &= b \\ c &= d \end{myeq}
$$

---

## C. 行為備註

| 項目 | MathJax | KaTeX |
|------|---------|-------|
| 未知指令預設行為 | 顯示錯誤訊息方塊，其餘公式照常 | `throwOnError: true` → 整段紅字；`false` → 顯示原始字串 |
| extension 載入 | `\require{...}` 動態載入 | 不支援，無對應機制 |
| cross-reference | `\label` / `\eqref` / `\ref` | 不支援 |
| HTML 嵌入 | `\bbox` / `\style` / `\class` | 僅 `\htmlClass` 等，且需 `trust: true` |

> 最乾淨的二分測試：只用 **B1** 或 **B2**，不涉及 macro 展開與 extension 載入時序。