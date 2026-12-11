# End-to-end checks against a built SuzuriMD.exe. ASCII-only (Windows PowerShell 5.1).
#
#   powershell -ExecutionPolicy Bypass -File tools\e2e\run-all.ps1 [-Exe <path>] [-IncludeMouse] [-IncludePerf] [-Only a,b]
#
# Every app instance gets its own WebView2 profile (independent of any window you have open)
# and is closed by its own process id. -IncludeMouse runs real drag-and-drop: it moves your
# mouse for a few seconds, drops only onto the test window, and puts the cursor back.
param(
  [string]$Exe = "",
  [switch]$IncludeMouse,
  [switch]$IncludePerf,
  [string]$Only = ""          # comma-separated check names (a string: arrays don't survive powershell -File)
)
$ErrorActionPreference = 'Stop'
$OnlyList = @($Only -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ })   # new name: $Only stays [string]-typed
. "$PSScriptRoot\lib.ps1"
if (-not $Exe) { $Exe = Join-Path $Repo "src\MdViewerr\bin\Debug\net10.0-windows10.0.19041.0\win-x64\SuzuriMD.exe" }
$Exe = (Resolve-Path $Exe).Path
$Run = New-TestRun
$results = New-Object System.Collections.ArrayList

function Assert([bool]$Condition, [string]$Message) { if (-not $Condition) { throw $Message } }
function Check([string]$Name, [scriptblock]$Body, [string]$SkipReason = "") {
  if ($OnlyList.Count -and $OnlyList -notcontains $Name) { return }
  if ($SkipReason) { [void]$results.Add([pscustomobject]@{ Check = $Name; Result = 'SKIP'; Detail = $SkipReason }); return }
  Write-Host ("... {0}" -f $Name)
  try { $detail = & $Body; [void]$results.Add([pscustomobject]@{ Check = $Name; Result = 'PASS'; Detail = "$detail" }) }
  catch { [void]$results.Add([pscustomobject]@{ Check = $Name; Result = 'FAIL'; Detail = $_.Exception.Message }) }
}

# ---------------------------------------------------------------------------------------------
Check 'startup-clean' {
  $app = Start-App $Exe $Run
  try {
    $errors = @(Invoke-Cdp $app 'errors')
    Assert ($errors.Count -eq 0) ("startup errors: " + ($errors -join ' | '))
    "no exceptions or console errors"
  } finally { Stop-App $app }
}

Check 'signoff-1-math' {
  $app = Start-App $Exe $Run "$Run\math.md"
  try {
    $r = Js $app @'
(async () => {
  await document.fonts.ready;
  const doc = document.getElementById('doc');
  const walker = document.createTreeWalker(doc, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement.closest('.katex, .katex-display') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  let raw = 0; for (let n; (n = walker.nextNode()); ) raw += (n.textContent.match(/\$/g) || []).length;
  const display = doc.querySelectorAll('.katex-display').length;
  return { raw, inline: doc.querySelectorAll('.katex').length - display, display,
    errors: doc.querySelectorAll('.katex-error').length,
    fonts: [...document.fonts].filter((f) => f.family.replace(/"/g, '').startsWith('KaTeX') && f.status === 'loaded').length };
})()
'@
    Assert ($r.raw -eq 2) "raw `$ outside math = $($r.raw) (expected 2: the currency line)"
    Assert ($r.inline -eq 7 -and $r.display -eq 4) "formulas inline=$($r.inline) display=$($r.display) (expected 7 / 4)"
    Assert ($r.errors -eq 0) "KaTeX errors: $($r.errors)"
    Assert ($r.fonts -gt 0) "no KaTeX font loaded (CSP / data: URI regression?)"
    "7 inline + 4 display, 0 errors, currency literal, $($r.fonts) KaTeX fonts loaded"
  } finally { Stop-App $app }
}

Check 'syntax-tour' {
  $app = Start-App $Exe $Run "$Run\syntax.md"
  try {
    $r = Js $app @'
(() => {
  const q = (s) => document.querySelectorAll(s).length;
  const alert = document.querySelector('.markdown-alert-warning');
  return { fm: q('dl.front-matter dt'), alerts: q('.markdown-alert'), sub: q('sub'), sup: q('sup:not(.footnote-ref)'),
    mark: q('mark'), fnRefs: q('sup.footnote-ref'), fnSection: q('section.footnotes li'), dl: q('dl:not(.front-matter) dt'),
    raw: /\[!|==|\[\^1\]|^---/m.test(document.getElementById('doc').innerText),
    alertColor: alert ? getComputedStyle(alert).borderLeftColor : '',
    // the warning token, resolved by the browser (design tokens own the colour, Task 24)
    alertToken: (() => { const p = document.createElement('i'); p.style.color = 'var(--alert-warning)'; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; })() };
})()
'@
    Assert ($r.fm -eq 1) "front matter rows=$($r.fm) (expected 1: tags; the title repeats the H1 and is left out)"
    Assert ($r.alerts -eq 2) "alerts=$($r.alerts)"
    Assert ($r.sub -eq 1 -and $r.sup -eq 1 -and $r.mark -eq 1) "sub/sup/mark = $($r.sub)/$($r.sup)/$($r.mark)"
    Assert ($r.fnRefs -eq 1 -and $r.fnSection -eq 1) "footnotes ref/section = $($r.fnRefs)/$($r.fnSection)"
    Assert ($r.dl -eq 1) "definition list terms=$($r.dl)"
    Assert (-not $r.raw) "raw markers visible in the rendered text"
    Assert ($r.alertColor -eq $r.alertToken -and $r.alertColor -ne '') "alert CSS not applied: $($r.alertColor) (token $($r.alertToken))"
    "front matter, 2 alerts, sub/sup/mark, footnote, dl; alert CSS applied"
  } finally { Stop-App $app }
}

Check 'relative-13' {
  # Root = rel\ (the folder of the file the user opened). secret.* sit one level above it.
  $doc = "$Run\rel\doc.md"
  $sections = foreach ($i in 1..60) { "## Section $i`n`n" + ("Filler text for section $i, long enough to wrap a few lines. " * 15) + "`n" }
  $md = "# Relative`n`n[jump](#deep-target) [other](sub/other.md) [png](img/dot.png)`n`n" +
    "![rel](img/dot.png) ![rootrel](/img/dot.png) <img id=`"raw`" src=`"img/dot.png`">`n`n" +
    "![up](../secret.png) ![enc](..%2Fsecret.png) ![bs](..%5Csecret.png) ![enc2](%2e%2e/secret.png)`n`n" +
    ($sections -join "`n") + "`n## Deep Target`n`nend`n`n" + ($sections[0..5] -join "`n")
  [IO.File]::WriteAllText($doc, $md, (New-Object Text.UTF8Encoding $false))
  $app = Start-App $Exe $Run $doc
  try {
    $imgJs = '(async () => { const imgs = [...document.querySelectorAll("#doc img")]; await Promise.all(imgs.map((i) => i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }))); return imgs.map((i) => i.alt || i.id) .join(",") + "|" + imgs.map((i) => i.naturalWidth).join(","); })()'
    $r = (Js $app $imgJs) -split '\|'
    Assert ($r[1] -eq '1,1,1,0,0,0,0') "images (expect 3 in-root load, 4 escapes fail): $($r[0]) = $($r[1])"
    # Exact heading jump despite content-visibility estimates.
    $null = Js $app 'scrollTo(0, 0); true'
    $null = Invoke-Cdp $app 'click' 'a[href="#deep-target"]'; Start-Sleep -Milliseconds 1200
    $top = Js $app '"top:" + Math.round(document.getElementById("user-content-deep-target").getBoundingClientRect().top)'
    Assert ($top -in 'top:0', 'top:1', 'top:-1') "#deep-target landed at $top px (expected 0)"
    # Non-Markdown relative link: nothing happens.
    $null = Invoke-Cdp $app 'click' 'a[href="img/dot.png"]'; Start-Sleep -Milliseconds 700
    Assert ((Get-Title $app) -like 'doc.md*') "a relative .png link changed the document"
    # Relative .md link opens in the viewer; the root stays rel\.
    $null = Invoke-Cdp $app 'click' 'a[href="sub/other.md"]'
    Assert (Wait-Until { (Get-Title $app) -like 'other.md*SuzuriMD' } 5000) "sub/other.md did not open: '$(Get-Title $app)'"
    $null = Invoke-Cdp $app 'click' 'a[href="../../secret.md"]'; Start-Sleep -Milliseconds 900
    Assert ((Get-Title $app) -like 'other.md*') "a link outside the root opened: '$(Get-Title $app)'"
    $null = Invoke-Cdp $app 'click' 'a[href="../doc.md"]'
    Assert (Wait-Until { (Get-Title $app) -like 'doc.md*SuzuriMD' } 5000) "../doc.md (inside the root) did not open"
    $r2 = (Js $app $imgJs) -split '\|'
    Assert ($r2[1] -eq '1,1,1,0,0,0,0') "images after navigating back: $($r2[1])"
    "3 in-root images load, 4 escapes blocked, #slug jump exact ($top), .md links in-root only"
  } finally { Stop-App $app }
}

Check 'find-14' {
  # ~1 MB: mixed case + CJK (built from code points: this script stays ASCII-only).
  $cjk = [string]::new([char[]](0x4E2D, 0x6587, 0x641C, 0x5C0B))   # "Chinese search" in Chinese
  $section = "## Section`n`nThe Quick brown fox, the QUICK dog, $cjk text and more filler words here.`n`n- item quick`n- item two`n"
  $doc = "$Run\find.md"
  [IO.File]::WriteAllText($doc, "# Find`n`n" + ($section * [math]::Ceiling(1000000 / $section.Length)), (New-Object Text.UTF8Encoding $false))
  $app = Start-App $Exe $Run $doc
  try {
    $js = @'
(async () => {
  const key = (t, k, o = {}) => t.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
  key(document, 'f', { ctrlKey: true });
  const bar = document.querySelector('.find-bar'), input = bar.querySelector('input'), out = bar.querySelector('output');
  const focused = document.activeElement === input;
  const type = (q) => { input.value = q; const t = performance.now(); input.dispatchEvent(new Event('input')); return performance.now() - t; };
  const ms = [type('quick'), type('QUICK'), type('quick')].sort((a, b) => a - b)[1];
  const quick = out.textContent, painted = CSS.highlights.get('find')?.size ?? -1;
  const cjk = (type(QUERY), out.textContent);
  type('quick');
  for (let i = 0; i < 5; i++) key(input, 'Enter');
  await new Promise((r) => setTimeout(r, 400));
  const cur = [...CSS.highlights.get('find-current')][0].getBoundingClientRect();
  const visible = cur.top >= 0 && cur.bottom <= innerHeight;
  const stepped = out.textContent;
  key(input, 'Escape');
  return JSON.stringify({ focused, ms: Math.round(ms), quick, painted, cjk, stepped, visible, closed: bar.hidden, cleared: !CSS.highlights.has('find') });
})()
'@
    $r = (Js $app $js.Replace('QUERY', "'" + $cjk.Substring(2) + "'")) | ConvertFrom-Json
    $n = [regex]::Matches($section, 'quick', 'IgnoreCase').Count * [math]::Ceiling(1000000 / $section.Length)
    Assert $r.focused "Ctrl+F did not focus the find input"
    Assert ($r.quick -eq "1/$n" -and $r.painted -eq $n) "quick: count '$($r.quick)', painted $($r.painted), expected $n"
    Assert ($r.cjk -like '1/*' -and $r.cjk -ne '1/0') "CJK search: $($r.cjk)"
    Assert ($r.stepped -eq "6/$n" -and $r.visible) "Enter x5 -> '$($r.stepped)', current match visible=$($r.visible)"
    Assert ($r.closed -and $r.cleared) "Esc did not close and clear"
    Assert ($r.ms -lt 200) "1 MB search took $($r.ms) ms (target < 200)"
    "keyboard-only, case-insensitive ($n matches), CJK ($($r.cjk)), 1 MB search $($r.ms) ms"
  } finally { Stop-App $app }
}

Check 'outline-15' {
  $doc = "$Run\outline.md"
  $utf8 = New-Object Text.UTF8Encoding $false
  $sections = foreach ($i in 1..80) { "## Section $i`n`n" + ("Body text for section $i that wraps over a few lines. " * 14) + "`n`n### Detail $i`n`nmore`n" }
  $md = "# Outline`n`n" + ($sections -join "`n")
  [IO.File]::WriteAllText($doc, $md, $utf8)
  $app = Start-App $Exe $Run $doc
  $current = 'document.querySelector("nav.outline a[aria-current]")?.textContent ?? ""'
  try {
    Assert ((Js $app 'document.querySelectorAll("nav.outline a").length') -eq 161) "outline entries: $(Js $app 'document.querySelectorAll("nav.outline a").length') (expected 161)"
    # Real (trusted) chord: WebView2 must hand Ctrl+Shift+O to the page, not to a browser accelerator.
    $null = Invoke-Cdp $app 'key' 'ctrl+shift+o'; Start-Sleep -Milliseconds 300
    Assert (Js $app 'document.querySelector("nav.outline").hidden') "Ctrl+Shift+O did not hide the outline"
    $null = Invoke-Cdp $app 'key' 'ctrl+shift+o'; Start-Sleep -Milliseconds 300
    Assert (-not (Js $app 'document.querySelector("nav.outline").hidden')) "Ctrl+Shift+O did not show it again"
    Assert ((Js $app 'document.activeElement?.closest("nav.outline") ? "in" : "out"') -eq 'in') "toggling on did not focus the outline (keyboard use)"
    # Click far down: lands exactly, and the tracker follows.
    $null = Invoke-Cdp $app 'click' 'nav.outline a[href="#user-content-section-60"]'; Start-Sleep -Milliseconds 1200
    $top = Js $app '"top:" + Math.round(document.getElementById("user-content-section-60").getBoundingClientRect().top)'
    Assert ($top -in 'top:0', 'top:1', 'top:-1') "outline click landed at $top"
    Assert ((Js $app $current) -eq 'Section 60') "current section after click: '$(Js $app $current)'"
    for ($i = 0; $i -lt 6; $i++) { $null = Js $app 'document.getElementById("user-content-section-30").scrollIntoView(); true'; Start-Sleep -Milliseconds 250 }
    Assert ((Js $app $current) -eq 'Section 30') "tracker after scrolling: '$(Js $app $current)'"
    # Live reload rebuilds the tree.
    [IO.File]::WriteAllText($doc, $md + "`n## Added Later`n", $utf8)
    Assert (Wait-Until { (Js $app '[...document.querySelectorAll("nav.outline a")].some((a) => a.textContent === "Added Later")') } 5000) "outline did not follow the live reload"
    $ms = Js $app 'Math.round(Math.max(...performance.getEntriesByName("mdv:outline").map((e) => e.duration)))'
    Assert ($ms -lt 20) "outline build took $ms ms"
    "161 entries, Ctrl+Shift+O toggles + focuses, click lands exactly ($top), tracker follows, live reload, build <= $ms ms"
  } finally { Stop-App $app }
}

# Export > PDF (Task 30a): Ctrl+Shift+E -> the engine's settings dialog (optionally changed: field name -> value),
# Export -> the Save dialog -> the PDF, read back by pdf-inspect.mjs.
function Export-Pdf($app, [string]$Pdf, [int]$TimeoutSec = 60, [hashtable]$Settings = @{}) {
  Assert (Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000) "document not rendered"
  $null = Invoke-Cdp $app 'key' 'ctrl+shift+e'
  Assert (Wait-Until { Js $app '!!document.querySelector("dialog.export[open]")' } 5000) "Ctrl+Shift+E did not show the export dialog"
  $set = ($Settings.GetEnumerator() | ForEach-Object { "set('$($_.Key)', $(ConvertTo-Json $_.Value -Compress));" }) -join ' '
  $null = Js $app ("(() => { const f = document.querySelector('dialog.export form'); const set = (n, v) => { const e = f.elements.namedItem(n); " +
    "if (e instanceof RadioNodeList) { for (const r of e) r.checked = r.value === v; } else if (e.type === 'checkbox') e.checked = v; else e.value = v; }; " +
    "$set f.dispatchEvent(new Event('change')); f.querySelector('button.primary').click(); return true; })()")
  $dlg = Wait-Dialog $app
  Assert ($dlg -ne [IntPtr]::Zero) "Ctrl+Shift+E did not show the Save dialog"
  Assert ([MdvWin]::TypeAndOpen($dlg, $Pdf)) "could not type into the Save dialog"
  $state = @{ last = -1 }   # (a hashtable: the condition runs in a child scope, plain assignment wouldn't stick)
  Assert (Wait-Until {   # done once the file exists and its size has settled
    $size = if (Test-Path $Pdf) { (Get-Item $Pdf).Length } else { -1 }
    $done = $size -gt 0 -and $size -eq $state.last; $state.last = $size; Start-Sleep -Milliseconds 400; $done
  } ($TimeoutSec * 1000)) "no PDF written to $Pdf"
  & node "$E2E\pdf-inspect.mjs" $Pdf | ConvertFrom-Json
}

Check 'pdf-16' {
  $doc = "$Run\pdf.md"
  $md = "# PDF export`n`nInline `$E = mc^2`$ and display:`n`n`$`$`n\int_0^1 x^2\,dx = \frac{1}{3}`n`$`$`n`n" +
    '```ts' + "`nconst answer: number = 42; // highlighted`nfunction f(x: string) { return x.length; }`n" + '```' + "`n`n" +
    "![dot](rel/img/dot.png)`n`n> [!NOTE]`n> An alert.`n"
  [IO.File]::WriteAllText($doc, $md, (New-Object Text.UTF8Encoding $false))
  $app = Start-App $Exe $Run $doc
  try {
    $r = Export-Pdf $app "$Run\out.pdf"
    $katex = @($r.fonts | Where-Object { $_ -like 'KaTeX*' })
    Assert ($r.pages -ge 1) "PDF has no pages"
    Assert ($katex.Count -ge 2) "no KaTeX fonts in the PDF (math missing?): $($r.fonts -join ', ')"
    Assert ($r.images -ge 1) "no image in the PDF"
    Assert ($r.colors -ge 4) "only $($r.colors) colors: code highlighting / alert colors missing"
    $small = "$($r.pages) page(s), $($katex.Count) KaTeX fonts, $($r.images) image(s), $($r.colors) colors"
  } finally { Stop-App $app }

  # ~1 MB exports completely: every page has content (a content-visibility skip would print blank pages).
  $section = "## Section`n`nThe quick brown fox jumps over the lazy dog, again and again, filling the page.`n`n- item one`n- item two`n"
  $big = "$Run\big-pdf.md"
  [IO.File]::WriteAllText($big, "# Big`n`n" + ($section * [math]::Ceiling(1000000 / $section.Length)), (New-Object Text.UTF8Encoding $false))
  $app = Start-App $Exe $Run $big
  try {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $b = Export-Pdf $app "$Run\big.pdf" 240
    Assert ($b.pages -gt 300) "1 MB doc exported only $($b.pages) pages"
    "$small; 1 MB -> $($b.pages) pages, $([math]::Round($b.bytes / 1MB, 1)) MB in $([math]::Round($sw.Elapsed.TotalSeconds)) s"
  } finally { Stop-App $app }
}

Check 'pdf-30a' {
  # Task 30a: the settings dialog drives Page.printToPDF -- paper box per size, bookmarks from the headings, TOC links,
  # light print while the app is dark (and dark when asked), settings remembered.
  $doc = "$Run\export30a.md"
  $md = "# Export settings`n`nIntro paragraph.`n`n## First part`n`nText.`n`n### Detail`n`nMore text.`n`n## Second part`n`nThe end.`n"
  [IO.File]::WriteAllText($doc, $md, (New-Object Text.UTF8Encoding $false))
  Remove-Item "$Run\data\export.json" -ErrorAction SilentlyContinue
  $dark = { param($r) @($r.colorList | Where-Object { [math]::Abs($_[0] - 0.078) -lt 0.01 -and [math]::Abs($_[1] - 0.082) -lt 0.01 -and [math]::Abs($_[2] - 0.090) -lt 0.01 }).Count -gt 0 }
  $near = { param($box, $w, $h) $box -and [math]::Abs($box[0] - $w) -lt 2 -and [math]::Abs($box[1] - $h) -lt 2 }
  $env:MDV_COLOR_SCHEME = 'dark'   # the app is dark; Start-App clears it after the launch
  $app = Start-App $Exe $Run $doc
  try {
    Assert (Wait-Until { Js $app 'matchMedia("(prefers-color-scheme: dark)").matches' } 10000) "test app is not dark (MDV_COLOR_SCHEME)"
    $a = Export-Pdf $app "$Run\p-a4.pdf"
    Assert (& $near $a.mediaBox 595.3 841.9) "A4 page box: $($a.mediaBox -join ' x ')"
    Assert ($a.outlines -ge 3 -or $a.outlines -eq -1) "no PDF bookmarks (outline): $($a.outlines)"
    Assert (-not (& $dark $a)) "default theme printed dark while the app is dark"
    $out = "A4 $($a.mediaBox -join 'x') pt, $($a.outlines) bookmarks, light"

    $l = Export-Pdf $app "$Run\p-legal.pdf" 60 @{ paper = 'Legal'; toc = $true; header = $true; theme = 'follow'; margins = 'custom'; customMm = '20' }
    Assert (& $near $l.mediaBox 612 1008) "Legal page box: $($l.mediaBox -join ' x ')"
    Assert ($l.links -ge 4) "TOC links missing: $($l.links) link annotations"
    Assert (& $dark $l) "'Current theme' did not print dark"
    Assert ($l.pages -ge 2) "TOC should take its own page: $($l.pages) page(s)"
    $out += "; Legal + TOC ($($l.links) links, $($l.pages) pages), dark"

    $t = Export-Pdf $app "$Run\p-letter.pdf" 60 @{ paper = 'Letter'; margins = 'none'; toc = $false; theme = 'light'; header = $false; footer = $false }
    Assert (& $near $t.mediaBox 612 792) "Letter page box: $($t.mediaBox -join ' x ')"
    $b = Export-Pdf $app "$Run\p-b5.pdf" 60 @{ paper = 'B5'; margins = 'narrow' }
    Assert (& $near $b.mediaBox 498.9 708.7) "B5 page box: $($b.mediaBox -join ' x ')"
    $out += "; Letter, B5 boxes"

    # Remembered: the next dialog opens on the last choices (and Cancel exports nothing).
    $null = Invoke-Cdp $app 'key' 'ctrl+shift+e'
    Assert (Wait-Until { Js $app '!!document.querySelector("dialog.export[open]")' } 5000) "dialog did not reopen"
    $f = Js $app '(() => { const f = document.querySelector("dialog.export form"); const v = (n) => f.elements.namedItem(n).value; const s = JSON.stringify({ paper: v("paper"), margins: v("margins"), footer: f.elements.namedItem("footer").checked }); f.querySelector("button[value=cancel]").click(); return s; })()' | ConvertFrom-Json
    Assert ($f.paper -eq 'B5' -and $f.margins -eq 'narrow' -and -not $f.footer) "settings not remembered: $($f | ConvertTo-Json -Compress)"
    Assert ((Get-Content "$Run\data\export.json" -Raw) -match '"paper":"B5"') "export.json: $(Get-Content "$Run\data\export.json" -Raw)"
    "$out; remembered"
  } finally { Stop-App $app; Remove-Item Env:MDV_COLOR_SCHEME -ErrorAction SilentlyContinue }
}

Check 'html-30b' {
  # Task 30b: Export > HTML -> one self-contained file. Opened offline in another browser (Edge, headless): images,
  # math fonts and highlighting all there, zero requests, no script; the image the preview blocks isn't in it.
  $edge = Find-Edge
  Assert ([bool]$edge) "Microsoft Edge not found (needed to open the export in another browser)"
  $png = [Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')
  New-Item -ItemType Directory "$Run\h30\img" -Force | Out-Null
  [IO.File]::WriteAllBytes("$Run\h30\img\dot.png", $png)
  [IO.File]::WriteAllBytes("$Run\out30.png", $png)
  $md = "# Standalone`n`nInline `$E = mc^2`$ and a footnote.[^1]`n`n`$`$`n\int_0^1 x^2\,dx`n`$`$`n`n" + '```ts' + "`nconst a: number = 1;`n" + '```' +
    "`n`n| a | b |`n|---|--:|`n| x | 1 |`n`n![dot](img/dot.png)`n`n![out](../out30.png)`n`n[^1]: The note.`n"
  [IO.File]::WriteAllText("$Run\h30\doc.md", $md, (New-Object Text.UTF8Encoding $false))
  $out = "$Run\h30\export.html"
  $app = Start-App $Exe $Run "$Run\h30\doc.md"
  try {
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .katex") && !!document.querySelector("#doc .img-blocked")' } 15000) "document not rendered (or the outside image not blocked)"
    $exp = Open-AppMenu $app 'Export'
    $exp.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Expand()
    Assert (Wait-Until { [bool](Find-InApp $app (ByName ('HTML' + [char]0x2026))) } 4000) "Export > HTML... missing"
    (Find-InApp $app (ByName ('HTML' + [char]0x2026))).GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    $dlg = Wait-Dialog $app
    Assert ($dlg -ne [IntPtr]::Zero) "Export HTML showed no Save dialog"
    Assert ([MdvWin]::TypeAndOpen($dlg, $out)) "could not type into the Save dialog"
    Assert (Wait-Until { (Test-Path $out) -and (Get-Item $out).Length -gt 1000 } 20000) "no HTML written"
    Start-Sleep -Milliseconds 500
  } finally { Stop-App $app }

  $html = [IO.File]::ReadAllText($out)
  Assert ($html -notmatch '(?i)<script') "a <script> in the export"
  Assert ($html -notmatch '(?i)\son[a-z]+\s*=') "an on* attribute in the export"
  Assert ($html -match "default-src 'none'") "no CSP in the export"
  Assert ($html -notmatch 'https://mdv-') "an app URL left in the export (not inlined)"
  Assert ($html -match 'data:image/png;base64,') "image not inlined"
  Assert ($html -match 'data:font/woff2;base64,') "fonts not inlined"

  # Another browser, offline, its own profile: what loads, and that nothing is fetched.
  $port = Get-FreePort
  $url = 'file:///' + $out.Replace('\', '/')
  $p = Start-Process $edge -ArgumentList "--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=`"$Run\edge-h30`"", "--remote-debugging-port=$port", $url -PassThru
  $browser = [pscustomobject]@{ Process = $p; Port = $port }
  try {
    Assert (Wait-Until { try { (Js $browser 'document.readyState') -eq 'complete' } catch { $false } } 20000) "Edge did not load the export"
    $null = Wait-Until { (Js $browser 'document.fonts.status') -eq 'loaded' } 5000
    $r = (Js $browser 'JSON.stringify({ imgs: [...document.images].map((i) => i.naturalWidth), katex: document.fonts.check("16px KaTeX_Main"), loadedFonts: [...document.fonts].filter((f) => f.status === "loaded").length, requests: performance.getEntriesByType("resource").length, tok: document.querySelectorAll("[class*=tok-]").length, h1: getComputedStyle(document.querySelector("h1")).fontWeight, cell: getComputedStyle(document.querySelector("td:last-child")).textAlign, fn: !!document.querySelector(".footnotes li"), copy: document.querySelectorAll(".code-copy").length, body: getComputedStyle(document.querySelector("#doc p")).fontFamily, size: getComputedStyle(document.querySelector("#doc p")).fontSize })') | ConvertFrom-Json
    Assert (($r.imgs -join ',') -match '^[1-9]\d*$') "images in the export: $($r.imgs -join ',') (expected exactly the one the preview shows)"
    Assert ($r.katex -and $r.loadedFonts -ge 2) "math fonts not available offline: $($r | ConvertTo-Json -Compress)"
    Assert ($r.requests -eq 0) "the export fetched $($r.requests) resource(s)"
    Assert ($r.tok -gt 0 -and $r.fn -and $r.copy -eq 0) "highlighting / footnotes / chrome: $($r | ConvertTo-Json -Compress)"
    Assert ($r.h1 -ge 600 -and $r.cell -eq 'right') "styles not applied: $($r | ConvertTo-Json -Compress)"
    Assert ($r.body -match 'Sitka' -and $r.size -eq '18px') "body text not in the reading face: $($r.body) $($r.size)"
    "$([math]::Round((Get-Item $out).Length / 1KB)) KB; offline in Edge: 1 image (blocked one left out), $($r.loadedFonts) fonts, highlighting, footnotes; 0 requests, no script, CSP"
  } finally { cmd.exe /c "taskkill /PID $($p.Id) /T /F >nul 2>&1" | Out-Null }   # the headless Edge this check started
}

function Export-Png($app, [string]$Png) {
  $exp = Open-AppMenu $app 'Export'
  $exp.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Expand()
  Assert (Wait-Until { [bool](Find-InApp $app (ByName ('PNG' + [char]0x2026))) } 4000) "Export > PNG... missing"
  (Find-InApp $app (ByName ('PNG' + [char]0x2026))).GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
  $dlg = Wait-Dialog $app
  Assert ($dlg -ne [IntPtr]::Zero) "Export PNG showed no Save dialog"
  Assert ([MdvWin]::TypeAndOpen($dlg, $Png)) "could not type into the Save dialog"
}

Check 'png-30c' {
  # Task 30c: the whole document as one PNG -- captured in strips, stitched without seams, chrome-free; over the
  # ceiling, a message instead of a file.
  Add-Type -AssemblyName System.Drawing
  $block = '```ts' + "`n" + ((1..12 | ForEach-Object { "const line$_ = $_; // a code line to make the block tall" }) -join "`n") + "`n" + '```'
  $md = "# Long image`n`n" + ((1..60 | ForEach-Object { "## Part $_`n`nSome text for part $_.`n`n$block`n" }) -join "`n")
  [IO.File]::WriteAllText("$Run\png30.md", $md, (New-Object Text.UTF8Encoding $false))
  $app = Start-App $Exe $Run "$Run\png30.md"
  try {
    Assert (Wait-Until { (Js $app 'performance.getEntriesByName("mdv:show").length + performance.getEntriesByName("mdv:complete").length') -gt 0 } 20000) "document not rendered"
    Start-Sleep -Milliseconds 800
    # Where things are in shot mode (the same layout the host captures): code block tops, page size, colours.
    $geo = (Js $app '(() => { const h = document.documentElement; h.classList.add("export-shot"); const r = JSON.stringify({ tops: [...document.querySelectorAll("#doc .code-block")].map((b) => Math.round(b.getBoundingClientRect().top + scrollY)), x: Math.round(document.querySelector("#doc .code-block").getBoundingClientRect().left + 8), w: h.clientWidth, h: h.scrollHeight, code: getComputedStyle(document.querySelector("#doc .code-block")).backgroundColor }); h.classList.remove("export-shot"); return r; })()') | ConvertFrom-Json
    Export-Png $app "$Run\png30.png"
    Assert (Wait-Until { (Test-Path "$Run\png30.png") -and (Get-Item "$Run\png30.png").Length -gt 10000 } 60000) "no PNG written"
    Start-Sleep -Milliseconds 800
    Assert (Js $app '!document.documentElement.classList.contains("export-shot")') "shot mode left on after the export"
  } finally { Stop-App $app }

  $img = [System.Drawing.Bitmap]::FromFile("$Run\png30.png")
  try {
    $scale = $img.Width / $geo.w
    Assert ([math]::Abs($img.Height - [math]::Ceiling($geo.h * $scale)) -le 2) "image height $($img.Height) vs document $($geo.h) x $scale"
    Assert ($img.Height -gt 2 * 8192) "test document too short to cross strip boundaries: $($img.Height) px"
    $rgb = [regex]::Matches($geo.code, '\d+') | ForEach-Object { [int]$_.Value }
    $isCode = { param($y) $p = $img.GetPixel([int]($geo.x * $scale), [int]$y); ([math]::Abs($p.R - $rgb[0]) + [math]::Abs($p.G - $rgb[1]) + [math]::Abs($p.B - $rgb[2])) -le 12 }
    # Every code block starts exactly where the page said (the background flips within 2 px), including the ones past
    # each strip boundary: a missing / doubled / shifted strip would move them.
    $off = @()
    foreach ($t in $geo.tops) {
      $y = [math]::Round($t * $scale)
      if ($y + 3 -ge $img.Height) { continue }
      if (-not ((& $isCode ($y + 3)) -and -not (& $isCode ($y - 3)))) { $off += $t }
    }
    Assert ($off.Count -eq 0) "code blocks not where the page had them (seam?): $($off -join ', ') of $($geo.tops.Count)"
    # Chrome-free: no tab strip / find bar / spine in the top-left corner (page colour there).
    $corner = $img.GetPixel(5, 5); $page = $img.GetPixel($img.Width - 5, 5)
    Assert ($corner.ToArgb() -eq $page.ToArgb()) "app chrome in the image (corner $corner vs page $page)"
    $summary = "$($img.Width) x $($img.Height) px (scale $([math]::Round($scale, 2))), $($geo.tops.Count) blocks in place across $([math]::Ceiling($img.Height / (8192 * $scale))) strips"
  } finally { $img.Dispose() }

  # Over the ceiling: a message, no file.
  $section = "## Section`n`nThe quick brown fox jumps over the lazy dog, again and again.`n`n"
  [IO.File]::WriteAllText("$Run\png-huge.md", "# Huge`n`n" + ($section * 3000), (New-Object Text.UTF8Encoding $false))
  $app = Start-App $Exe $Run "$Run\png-huge.md"
  try {
    Assert (Wait-Until { (Js $app 'performance.getEntriesByName("mdv:show").length + performance.getEntriesByName("mdv:complete").length') -gt 0 } 30000) "huge document not rendered"
    Export-Png $app "$Run\png-huge.png"
    Assert (Wait-Until { [bool](Find-InApp $app (ByName 'Export PNG')) } 30000) "no message for a document over the ceiling"
    $ok = Find-InApp $app (ByName 'OK')
    if ($ok) { $ok.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() }
    Assert (-not (Test-Path "$Run\png-huge.png")) "a file was written over the ceiling"
  } finally { Stop-App $app }
  "$summary; over the ceiling -> message, no file"
}

Check 'docx-30d' {
  # Task 30d: Export > Word -> a .docx written by hand: Word structures for what the page shows (headings for the
  # navigation pane, lists, table, code colours, links, equations, the shown image -- not the blocked one).
  Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
  New-Item -ItemType Directory "$Run\d30\img" -Force | Out-Null
  Copy-Item (Join-Path $Repo 'tools\design\fixtures\rich.md') "$Run\d30\rich.md"
  [IO.File]::WriteAllBytes("$Run\d30\img\dot.png", [Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='))
  [IO.File]::Copy("$Run\d30\img\dot.png", "$Run\out30d.png", $true)
  [IO.File]::AppendAllText("$Run\d30\rich.md", "`n`n![dot](img/dot.png) and ![blocked](../out30d.png)`n`n1. first`n2. second`n", (New-Object Text.UTF8Encoding $false))
  $out = "$Run\d30\rich.docx"
  $app = Start-App $Exe $Run "$Run\d30\rich.md"
  try {
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .katex") && !!document.querySelector("#doc .img-blocked")' } 15000) "document not rendered"
    $want = (Js $app 'JSON.stringify({ h: document.querySelectorAll("#doc h1, #doc h2, #doc h3").length, math: document.querySelectorAll("#doc .katex").length, li: document.querySelectorAll("#doc li").length })') | ConvertFrom-Json
    $exp = Open-AppMenu $app 'Export'
    $exp.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Expand()
    Assert (Wait-Until { [bool](Find-InApp $app (ByName ('Word' + [char]0x2026))) } 4000) "Export > Word... missing"
    (Find-InApp $app (ByName ('Word' + [char]0x2026))).GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    $dlg = Wait-Dialog $app
    Assert ($dlg -ne [IntPtr]::Zero) "Export Word showed no Save dialog"
    Assert ([MdvWin]::TypeAndOpen($dlg, $out)) "could not type into the Save dialog"
    Assert (Wait-Until { (Test-Path $out) -and (Get-Item $out).Length -gt 2000 } 30000) "no .docx written"
    Start-Sleep -Milliseconds 800
    Assert (Js $app '!document.documentElement.classList.contains("export-shot")') "shot mode left on"
  } finally { Stop-App $app }

  $zip = [IO.Compression.ZipFile]::OpenRead($out)
  try {
    $read = { param($n) $e = $zip.GetEntry($n); if (-not $e) { return $null }; $r = New-Object IO.StreamReader($e.Open()); try { $r.ReadToEnd() } finally { $r.Dispose() } }
    foreach ($part in '[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/numbering.xml', 'word/_rels/document.xml.rels') {
      $x = & $read $part
      Assert ($null -ne $x) "missing part $part"
      $null = [xml]$x   # throws if not well-formed
    }
    $d = & $read 'word/document.xml'
    $count = { param($re) ([regex]::Matches($d, $re)).Count }
    $r = [ordered]@{
      headings = & $count '<w:pStyle w:val="Heading[1-3]"\s*/>'
      bookmarks = & $count '<w:bookmarkStart '
      math = & $count '<m:oMath>'
      drawings = & $count '<w:drawing>'
      tables = & $count '<w:tbl>'
      listItems = & $count '<w:numPr>'
      links = & $count '<w:hyperlink '
      colours = & $count '<w:color w:val="[0-9A-F]{6}"\s*/>'
      cjk = $d.Contains([string][char]0x68AF)   # a character from the CJK paragraph
    }
    Assert ($r.headings -eq $want.h) "headings: $($r.headings) in Word vs $($want.h) on the page"
    Assert ($r.bookmarks -ge $want.h) "heading bookmarks: $($r.bookmarks)"
    Assert ($r.math -ge $want.math) "equations: $($r.math) vs $($want.math) formulas on the page"
    Assert ($r.drawings -eq 1) "pictures: $($r.drawings) (expected the shown image only, not the blocked one)"
    Assert ($r.tables -ge 1 -and $r.listItems -ge $want.li - 2 -and $r.links -ge 1 -and $r.colours -ge 3 -and $r.cjk) "structures: $($r | ConvertTo-Json -Compress)"
    $media = @($zip.Entries | Where-Object { $_.FullName -like 'word/media/*' })
    Assert ($media.Count -eq 1 -and $media[0].Name -like '*.png') "media: $($media.FullName -join ', ')"
    "$([math]::Round((Get-Item $out).Length / 1KB)) KB: $($r.headings) headings (+bookmarks), $($r.math) equations, $($r.listItems) list items, $($r.tables) table, $($r.links) links, code colours, 1 image (blocked left out), CJK"
  } finally { $zip.Dispose() }
}

Check 'review-baseline-42' {
  # Task 42: read a file, quit, someone edits it, reopen -> exactly the changed blocks marked, the removed one a
  # ghost (not found by find); Mark as read -> nothing left; the baseline stays in the test's own data folder.
  $utf8 = New-Object Text.UTF8Encoding $false
  $doc = "$Run\review42.md"
  $closeApp = { param($a) $null = $a.Process.CloseMainWindow(); if (-not $a.Process.WaitForExit(15000)) { Stop-App $a; throw "app did not close" } }   # like the user: X
  $state = 'JSON.stringify({ bar: document.querySelector("#doc .review-bar")?.textContent ?? "", changed: [...document.querySelectorAll("#doc .review-changed")].map((e) => e.textContent.trim()), added: [...document.querySelectorAll("#doc .review-added")].map((e) => e.textContent.trim()), ghosts: [...document.querySelectorAll("#doc .review-deleted")].map((e) => e.textContent) })'
  Remove-Item "$Run\data\review" -Recurse -ErrorAction SilentlyContinue
  [IO.File]::WriteAllText($doc, "# Review`n`nKept paragraph.`n`nOld wording here.`n`nWill be removed.`n`nAlso kept.`n", $utf8)
  $app = Start-App $Exe $Run $doc
  Assert (Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000) "document not rendered"
  Start-Sleep -Milliseconds 500
  & $closeApp $app
  Assert (@(Get-ChildItem "$Run\data\review" -Filter *.md -ErrorAction SilentlyContinue).Count -eq 1) "no baseline saved on quit (in the test's data folder)"

  [IO.File]::WriteAllText($doc, "# Review`n`nKept paragraph.`n`nNew wording here.`n`nAlso kept.`n`nA brand new ending.`n", $utf8)   # an agent edits it
  $app = Start-App $Exe $Run $doc
  try {
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .review-bar")' } 15000) "no review after the file changed"
    $s = (Js $app $state) | ConvertFrom-Json
    Assert (($s.changed -join '|') -eq 'New wording here.' -and ($s.added -join '|') -eq 'A brand new ending.') "marks: $($s | ConvertTo-Json -Compress)"
    Assert ($s.ghosts.Count -eq 1 -and $s.ghosts[0] -match 'Old wording here' -and $s.ghosts[0] -match 'Will be removed') "removed blocks: $($s | ConvertTo-Json -Compress)"
    Assert ($s.bar -match '1 changed' -and $s.bar -match '1 new' -and $s.bar -notmatch 'removed') "summary (a replacement is one change): $($s.bar)"
    # Removed text isn't part of find.
    $null = Invoke-Cdp $app 'key' 'ctrl+f'
    $null = Js $app '(() => { const i = document.querySelector(".find-bar input"); i.value = "Will be removed"; i.dispatchEvent(new Event("input")); return true; })()'
    Start-Sleep -Milliseconds 400
    Assert ((Js $app 'document.querySelector(".find-bar output").textContent') -eq '0/0') "find counts removed text: $(Js $app 'document.querySelector(".find-bar output").textContent')"
    $null = Invoke-Cdp $app 'key' 'Escape'
    # Mark as read.
    $null = Js $app '[...document.querySelectorAll("#doc .review-bar button")].find((b) => b.textContent === "Mark as read").click(); true'
    Assert (Wait-Until { Js $app '!document.querySelector("#doc .review-bar, #doc .review-deleted, #doc .review-added, #doc .review-changed")' } 3000) "Mark as read left marks"
    Start-Sleep -Milliseconds 500
  } finally { if (-not $app.Process.HasExited) { & $closeApp $app } }
  $app = Start-App $Exe $Run $doc
  try {
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000) "document not rendered"
    Start-Sleep -Milliseconds 800
    Assert (Js $app '!document.querySelector("#doc .review-bar")') "changes shown again after Mark as read"
  } finally { & $closeApp $app }

  # 1 MB with a baseline: first paint as before; the review runs after the complete render.
  $section = "## Section NUM`n`nThe quick brown fox jumps over the lazy dog, again and again.`n`n"
  $sb = New-Object Text.StringBuilder; $i = 0
  while ($sb.Length -lt 1000000) { $i++; $null = $sb.Append($section.Replace('NUM', "$i")) }
  $big = "$Run\review42-big.md"
  [IO.File]::WriteAllText($big, "# Big`n`n" + $sb.ToString(), $utf8)
  $app = Start-App $Exe $Run $big
  Assert (Wait-Until { (Js $app 'performance.getEntriesByName("mdv:complete").length') -gt 0 } 60000) "1 MB document never finished"
  & $closeApp $app
  [IO.File]::WriteAllText($big, "# Big`n`nOne new paragraph at the top.`n`n" + $sb.ToString(), $utf8)
  $app = Start-App $Exe $Run $big
  try {
    Assert (Wait-Until { (Js $app 'performance.getEntriesByName("mdv:review").length') -gt 0 } 60000) "no review on the 1 MB document"
    $t = (Js $app 'JSON.stringify({ show: Math.round(performance.getEntriesByName("mdv:show")[0].duration), review: Math.round(performance.getEntriesByName("mdv:review")[0].duration), added: document.querySelectorAll("#doc .review-added").length, after: performance.getEntriesByName("mdv:review")[0].startTime >= performance.getEntriesByName("mdv:complete")[0].startTime })') | ConvertFrom-Json
    Assert ($t.added -eq 1 -and $t.after) "1 MB review: $($t | ConvertTo-Json -Compress)"
    Assert ($t.show -lt 300) "first paint with a baseline: $($t.show) ms"
  } finally { & $closeApp $app }
  "changed / new marked exactly, the replaced text as a ghost (not in find), Mark as read persists, baseline in the test's data folder; 1 MB: first paint $($t.show) ms, review $($t.review) ms after the complete render"
}

Check 'change-list-43' {
  # Task 43: an open file changes on disk (an agent writing) -> listed, F7 goes there; follow mode goes there by
  # itself, but not while the reader is selecting; a background tab gets a dot until viewed.
  $utf8 = New-Object Text.UTF8Encoding $false
  $doc = "$Run\follow43.md"
  $para = { param($n, $word) "Paragraph $n $word with enough words to fill a line or two of the reading column, so the page is long." }
  $write = { param($edits) $body = (1..40 | ForEach-Object { $w = if ($edits.ContainsKey($_)) { $edits[$_] } else { 'original' }; "## Part $_`n`n$(& $para $_ $w)`n" }) -join "`n"; [IO.File]::WriteAllText($doc, "# Follow`n`n[other](other43.md)`n`n$body", $utf8) }
  [IO.File]::WriteAllText("$Run\other43.md", "# Other`n`nA second document.`n", $utf8)
  & $write @{}
  $near = 'JSON.stringify(((el) => el ? Math.round(el.getBoundingClientRect().top) : null)(document.querySelector("#doc .review-changed, #doc .review-added")))'
  $app = Start-App $Exe $Run $doc
  try {
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000) "document not rendered"
    Start-Sleep -Milliseconds 800
    Assert (Js $app '!document.querySelector("#doc .review-bar")') "a freshly opened file shows changes"
    # Follow off (the default): a change far down is listed, the page doesn't move.
    & $write @{ 30 = 'EDITED' }
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .review-bar")' } 8000) "live change not shown as a change since read"
    Start-Sleep -Milliseconds 400
    Assert ((Js $app 'Math.round(scrollY)') -lt 50) "page moved with follow off"
    # Keyboard: the bar's Changes button opens the list with focus on the first change.
    $null = Js $app 'document.querySelector("#doc .review-bar .review-list").click(); true'
    Assert (Wait-Until { Js $app 'document.activeElement?.classList.contains("change") === true' } 3000) "Changes did not focus the list"
    $n = Js $app 'document.querySelectorAll("nav.related .rel-changes button.change").length'
    Assert ($n -eq 1) "change list has $n entries (expected 1: the edited paragraph)"
    # F7: to the change, at the reading line.
    $null = Js $app 'document.activeElement.blur(); scrollTo(0, 0); true'
    $null = Invoke-Cdp $app 'key' 'F7'
    Assert (Wait-Until { $t = Js $app $near; $t -ne $null -and $t -ge 0 -and $t -le (Js $app 'innerHeight * 0.4') } 3000) "F7 did not bring the change to the reading line (top $(Js $app $near))"
    # Follow on: the next edit brings the reader there.
    $null = Js $app 'document.querySelector("nav.related .follow-toggle").click(); scrollTo(0, 0); true'
    Start-Sleep -Milliseconds 300
    & $write @{ 30 = 'EDITED'; 10 = 'FOLLOWED' }
    Assert (Wait-Until { (Js $app 'Math.round(document.evaluate("//p[contains(., \"FOLLOWED\")]", document, null, 9, null).singleNodeValue?.getBoundingClientRect().top ?? -1)') -in 0..((Js $app 'Math.round(innerHeight * 0.4)')) } 5000) "follow mode did not go to the change: $(Js $app 'JSON.stringify({ y: Math.round(scrollY), top: Math.round(document.evaluate("//p[contains(., \"FOLLOWED\")]", document, null, 9, null).singleNodeValue?.getBoundingClientRect().top ?? -1), follow: localStorage.getItem("mdv.follow"), sel: getSelection().type, pressed: document.querySelector("nav.related .follow-toggle")?.getAttribute("aria-pressed") })')"
    # ...but not while the reader is selecting text.
    $null = Js $app '(() => { scrollTo(0, 0); const r = document.createRange(); r.selectNodeContents(document.querySelector("#doc h1")); getSelection().removeAllRanges(); getSelection().addRange(r); return true; })()'
    Start-Sleep -Milliseconds 300
    & $write @{ 30 = 'EDITED'; 10 = 'FOLLOWED'; 35 = 'WHILE-SELECTING' }
    Assert (Wait-Until { Js $app '!!document.evaluate("//p[contains(., \"WHILE-SELECTING\")]", document, null, 9, null).singleNodeValue' } 5000) "third edit not rendered"
    Start-Sleep -Milliseconds 800
    Assert ((Js $app 'Math.round(scrollY)') -lt 50) "follow mode scrolled while the reader was selecting"
    $null = Js $app 'getSelection().removeAllRanges(); true'
    # A background tab: a dot until viewed.
    $null = Js $app 'document.querySelector("#doc a[href=\"other43.md\"]").click(); true'
    Assert (Wait-Until { (Js $app 'document.querySelectorAll(".tabbar .tab").length') -eq 2 } 5000) "second tab did not open"
    & $write @{ 30 = 'EDITED'; 10 = 'FOLLOWED'; 35 = 'WHILE-SELECTING'; 2 = 'IN-BACKGROUND' }
    Assert (Wait-Until { Js $app '!!document.querySelector(".tabbar .tab.updated")' } 5000) "background tab has no 'updated' dot"
    $null = Js $app 'document.querySelector(".tabbar .tab.updated .tab-label").click(); true'
    Assert (Wait-Until { Js $app '!document.querySelector(".tabbar .tab.updated")' } 3000) "dot not cleared when the tab was viewed"
    # Leave the shared test profile as found: follow off, the related panel closed (later checks toggle it).
    $null = Js $app 'localStorage.removeItem("mdv.follow"); localStorage.setItem("mdv.related", "0"); true'
    "live changes listed (keyboard: Changes -> list), F7 to the reading line, follow goes there but not while selecting, background tab dot"
  } finally { Stop-App $app }
}

Check 'annotate-44' {
  # Task 44: comment on a block (Ctrl+Shift+A), never in the .md; "Copy as prompt" with exact (CRLF) lines; follows
  # its text after edits above it, flagged outdated when its own text changes; kept across restarts.
  # Uses the real clipboard: the user's text is saved first and put back afterwards.
  $saved = Get-Clipboard -Raw -ErrorAction SilentlyContinue
  $doc = "$Run\notes44.md"
  $v1 = "# Spec`r`n`r`nIntro paragraph.`r`n`r`nThe API returns 200`r`non success.`r`n`r`nClosing words.`r`n"
  [IO.File]::WriteAllText($doc, $v1, (New-Object Text.UTF8Encoding $false))
  $hash = { (Get-FileHash $doc -Algorithm SHA256).Hash }
  $before = & $hash
  $clip = { param($was) $null = Wait-Until { (Get-Clipboard -Raw) -ne $was } 3000; Get-Clipboard -Raw }
  $app = Start-App $Exe $Run $doc
  try {
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000) "document not rendered"
    # Select the paragraph, Ctrl+Shift+A, type, Ctrl+Enter.
    $null = Js $app '(() => { const p = [...document.querySelectorAll("#doc p")].find((e) => e.textContent.startsWith("The API")); const r = document.createRange(); r.selectNodeContents(p); getSelection().removeAllRanges(); getSelection().addRange(r); return true; })()'
    Assert (Wait-Until { Js $app '(() => { const b = document.querySelector(".sel-comment"); return !!b && b.style.display === "block"; })()' } 3000) "the Comment button did not appear over the selection"
    $null = Invoke-Cdp $app 'key' 'ctrl+shift+a'
    Assert (Wait-Until { Js $app '!!document.querySelector("dialog.note-dialog[open]")' } 3000) "Ctrl+Shift+A did not open the comment box"
    $null = Js $app '(() => { const t = document.querySelector("dialog.note-dialog textarea"); t.value = "Say which status codes."; t.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true })); return true; })()'
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .md-block.annotated")' } 3000) "commented block not marked"
    Assert (Js $app '(() => { const b = document.querySelector("#doc .md-block.annotated"); return !!b && (b.getAttribute("title") || "").includes("Say which status codes."); })()') "hover tooltip (title) not set on the annotated block"
    Assert (Wait-Until { @(Get-ChildItem "$Run\data\review" -Filter *.notes.json -ErrorAction SilentlyContinue).Count -eq 1 } 3000) "comment not stored (in the test's data folder)"
    Assert ((& $hash) -eq $before) "the .md file was modified"
    # Copy as prompt: path, lines 5-6 (CRLF counted once), quote, comment.
    Set-Clipboard -Value 'mdv-before'
    $null = Js $app 'document.querySelector("nav.related .rel-notes .follow-toggle").click(); true'
    $text = & $clip 'mdv-before'
    $expect = "Review comments on $doc`n`n1. Lines 5-6:`n   > The API returns 200`n   > on success.`n   Say which status codes.`n"
    Assert ($text.Replace("`r`n", "`n") -eq $expect) "prompt:`n$text`n--- expected ---`n$expect"
    # Lines above added: the comment follows its text (now lines 8-9).
    [IO.File]::WriteAllText($doc, "# Spec`r`n`r`nA new paragraph,`r`nabove.`r`n`r`nIntro paragraph.`r`n`r`nThe API returns 200`r`non success.`r`n`r`nClosing words.`r`n", (New-Object Text.UTF8Encoding $false))
    Assert (Wait-Until { (Js $app 'document.body.textContent.includes("A new paragraph")') } 5000) "edit not shown"
    Start-Sleep -Milliseconds 500
    Set-Clipboard -Value 'mdv-before'
    $null = Js $app 'document.querySelector("nav.related .rel-notes .follow-toggle").click(); true'
    $text = & $clip 'mdv-before'
    Assert ($text -match '1\. Lines 8-9:' -and $text -notmatch 'changed since') "after an edit above: $text"
    # Its own text changed: outdated (quoted as it was).
    [IO.File]::WriteAllText($doc, $v1.Replace('returns 200', 'returns 201'), (New-Object Text.UTF8Encoding $false))
    Assert (Wait-Until { (Js $app 'document.querySelectorAll("nav.related .note-outdated").length') -eq 1 } 5000) "changed text not flagged outdated"
    Assert (Js $app '!document.querySelector("#doc .md-block.annotated")') "an outdated comment still marks a block"
  } finally { Stop-App $app }
  $app = Start-App $Exe $Run $doc
  try {
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000) "document not rendered"
    $null = Invoke-Cdp $app 'key' 'ctrl+shift+f'
    Assert (Wait-Until { (Js $app 'document.querySelectorAll("nav.related .note").length') -eq 1 } 5000) "comment not kept across a restart"
    $null = Js $app 'localStorage.setItem("mdv.related", "0"); true'   # leave the shared test profile as found
    "comment stored beside the baseline (the .md untouched), prompt with exact CRLF lines, follows its text, outdated when changed, kept across restarts"
  } finally {
    Stop-App $app
    if ($null -ne $saved) { Set-Clipboard -Value $saved } else { Set-Clipboard -Value $null }
  }
}

Check 'crossref-47' {
  # Task 47: pandoc-crossref labels / references: numbered, clickable, unresolved flagged, renumbered on live reload,
  # same numbers in both math channels.
  $utf8 = New-Object Text.UTF8Encoding $false
  $doc = "$Run\xref47.md"
  $filler = (1..30 | ForEach-Object { "Filler paragraph $_ so the figure is below the fold." }) -join "`n`n"
  $md = "# Cross-refs`n`nSee @fig:arch, @tbl:runs and @eq:clip. Missing: @fig:none.`n`n$filler`n`n![Architecture](arch.png){#fig:arch}`n`n| a | b |`n|---|---|`n| 1 | 2 |`n`n: Runs {#tbl:runs}`n`n`$`$ x = y + 1 `$`$ {#eq:clip}`n"
  [IO.File]::WriteAllText($doc, $md, $utf8)
  $state = 'JSON.stringify({ refs: [...document.querySelectorAll("#doc a.xref")].map((a) => a.textContent), missing: document.querySelectorAll("#doc a.xref-missing").length, fig: document.querySelector("#doc .xref-caption")?.textContent, eq: document.querySelector("#doc .xref-eq > .xref-no")?.textContent })'
  $app = Start-App $Exe $Run $doc
  try {
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc a.xref")' } 15000) "document not rendered"
    $s = (Js $app $state) | ConvertFrom-Json
    Assert (($s.refs -join '|') -eq 'Figure 1|Table 1|(1)|@fig:none' -and $s.missing -eq 1 -and $s.fig -eq 'Figure 1: Architecture' -and $s.eq -eq '(1)') "numbering: $($s | ConvertTo-Json -Compress)"
    # Click a reference: the figure comes into view.
    $null = Js $app 'document.querySelector("#doc a.xref").click(); true'
    Assert (Wait-Until { $t = Js $app 'Math.round(document.getElementById("xref-fig:arch").getBoundingClientRect().top)'; $t -ge -5 -and $t -lt (Js $app 'innerHeight') } 3000) "clicking @fig:arch did not jump to the figure"
    # Live reload: a figure inserted above renumbers the kept one and its reference.
    [IO.File]::WriteAllText($doc, $md.Replace("# Cross-refs`n", "# Cross-refs`n`n![Overview](o.png){#fig:overview}`n"), $utf8)
    Assert (Wait-Until { (Js $app 'document.querySelector("#doc a.xref").textContent') -eq 'Figure 2' } 5000) "reference not renumbered after the live reload: $(Js $app 'document.querySelector("#doc a.xref").textContent')"
    Assert ((Js $app '[...document.querySelectorAll("#doc .xref-caption")].map((e) => e.textContent).join("|")') -eq 'Figure 1: Overview|Figure 2: Architecture') "captions not renumbered"
    # Strict math: the equation keeps its number.
    $null = Invoke-Cdp $app 'key' 'ctrl+shift+m'
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .xref-eq mjx-container, #doc .xref-eq svg")' } 15000) "strict math did not render"
    Assert ((Js $app 'document.querySelector("#doc .xref-eq > .xref-no").textContent') -eq '(1)') "equation number lost in strict mode"
    $null = Invoke-Cdp $app 'key' 'ctrl+shift+m'   # back to fast (remembered setting)
    Start-Sleep -Milliseconds 500
    "Figure / Table / (n) numbered, unresolved flagged, click jumps, renumbered on live reload, strict math keeps numbers"
  } finally { Stop-App $app }
}

Check 'copy-office-48' {
  # Task 48: Copy for Office puts CF_HTML ("HTML Format") + text on the clipboard: inline styles, MathML, coloured
  # code, bordered tables, the image inlined; nothing external. Uses the real clipboard; the user's text is put back.
  Add-Type -AssemblyName System.Windows.Forms
  $saved = Get-Clipboard -Raw -ErrorAction SilentlyContinue
  New-Item -ItemType Directory "$Run\o48" -Force | Out-Null
  [IO.File]::WriteAllBytes("$Run\o48\dot.png", [Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='))
  $md = "# Office`n`nInline `$x^2`$ and a [link](https://example.com).`n`n`$`$`n\frac{a}{b}`n`$`$`n`n" + '```ts' + "`nconst answer: number = 42;`n" + '```' + "`n`n| a | b |`n|---|--:|`n| 1 | 2 |`n`n![dot](dot.png)`n"
  [IO.File]::WriteAllText("$Run\o48\doc.md", $md, (New-Object Text.UTF8Encoding $false))
  $app = Start-App $Exe $Run "$Run\o48\doc.md"
  try {
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .katex") && !!document.querySelector("#doc .tok-keyword") && document.querySelector("#doc img").naturalWidth > 0' } 15000) "document not rendered (math, highlighting, image)"
    Set-Clipboard -Value 'mdv-before'
    (Open-AppMenu $app 'Copy for Word / Outlook').GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    Assert (Wait-Until { [Windows.Forms.Clipboard]::ContainsData('HTML Format') } 5000) "no HTML on the clipboard"
    $cf = [string][Windows.Forms.Clipboard]::GetData('HTML Format')
    $text = [Windows.Forms.Clipboard]::GetText()
    # WinRT's HtmlFormatHelper writes "<!--StartFragment -->" (with a space)
    $m = [regex]::Match($cf, '<!--StartFragment\s*-->')
    Assert ($cf -match 'StartFragment:\d+' -and $m.Success) "not CF_HTML: $($cf.Substring(0, [math]::Min(200, $cf.Length)))"
    $frag = $cf.Substring($m.Index)
    Assert (([regex]::Matches($frag, '<math')).Count -eq 2 -and $frag -notmatch '<annotation') "math: $(([regex]::Matches($frag, '<math')).Count) MathML elements"
    Assert ($frag -notmatch '\sclass=' -and $frag -notmatch '<script') "classes or script in the Office HTML"
    Assert ($frag -notmatch 'src="https?:' -and $frag -notmatch 'mdv-local') "an external / app resource is referenced"
    Assert ($frag -match 'src="data:image/png;base64,') "image not inlined"
    Assert ($frag -match '<span style="color:#[0-9a-fA-F]{6}">const</span>') "code not coloured inline"
    Assert ($frag -match '<td style="border:1px solid') "table without borders"
    Assert ($text -match 'Office' -and $text -match '42') "plain text missing: $text"
    "CF_HTML: 2 MathML formulas (no TeX annotation), inline-coloured code, bordered table, image as data:, no class / script / external resource, plain text alongside"
  } finally {
    Stop-App $app
    if ($null -ne $saved) { Set-Clipboard -Value $saved } else { Set-Clipboard -Value $null }
  }
}

Check 'a11y-52' {
  # Task 52: what assistive technology gets. The accessibility tree (what Narrator / UI Automation read): tabs as a
  # tablist, panels as named navigation, formulas as MathML, no unnamed control. Keyboard only: Tab reaches every
  # panel, the tab strip is one stop with arrows inside, find opens and closes. High Contrast (emulated - the
  # user's Windows theme is never switched): focus shows as a real outline, task boxes stay readable.
  $a = "$Run\a52"
  New-Item -ItemType Directory $a -Force | Out-Null
  $utf8 = New-Object Text.UTF8Encoding $false
  $sections = (1..6 | ForEach-Object { "## Section $_`n`nParagraph $_ with enough words to make the section a real section of the page.`n" }) -join "`n"
  [IO.File]::WriteAllText("$a\a.md", "# Accessible`n`nA [link](b.md) and a formula `$x^2 + y^2`$.`n`n- [x] done`n- [ ] todo`n`n" + '```js' + "`nconst n = 1;`n" + '```' + "`n`n$sections", $utf8)
  [IO.File]::WriteAllText("$a\b.md", "# Second`n`nBack to [a](a.md).`n", $utf8)
  $app = Start-App $Exe $Run "$a\a.md"
  try {
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .katex")' } 15000) "document not rendered"
    $null = Js $app 'document.querySelector("#doc a[href=\"b.md\"]").click(); true'
    Assert (Wait-Until { (Js $app 'document.querySelectorAll(".tabbar .tab").length') -eq 2 } 5000) "second tab did not open"
    $null = Js $app 'document.querySelector(".tabbar .tab-label").click(); true'
    Assert (Wait-Until { (Get-Title $app) -like 'a.md*' } 5000) "a.md not in front"
    # Open whichever panel is closed (at a wide window the outline is docked open already; the shortcuts toggle).
    if (Js $app 'document.querySelector("nav.outline").hidden') { $null = Invoke-Cdp $app 'key' 'ctrl+shift+o' }
    if (Js $app 'document.querySelector("nav.related").hidden') { $null = Invoke-Cdp $app 'key' 'ctrl+shift+f' }
    Assert (Wait-Until { Js $app '!document.querySelector("nav.outline").hidden && !document.querySelector("nav.related").hidden' } 5000) "panels did not open"

    # 1. The accessibility tree.
    $ax = @(Invoke-Cdp $app 'ax')
    $has = { param($role, $name) [bool]($ax | Where-Object { $_[0] -eq $role -and ($null -eq $name -or $_[1] -eq $name) }) }
    foreach ($want in @(@('tablist', 'Open documents'), @('tab', 'a.md'), @('tab', 'b.md'), @('navigation', 'Outline'), @('navigation', 'Related files'), @('MathMLMath', $null))) {
      Assert (& $has $want[0] $want[1]) "accessibility tree has no $($want[0]) '$($want[1])'"
    }
    $unnamed = @($ax | Where-Object { $_[0] -in @('button', 'link', 'tab', 'textbox', 'checkbox', 'searchbox') -and -not $_[1].Trim() } | ForEach-Object { $_[0] })
    Assert ($unnamed.Count -eq 0) "unnamed controls: $($unnamed -join ', ')"

    # 2. Keyboard only. Tab around the whole page and note where focus lands.
    $where = '(() => { const e = document.activeElement; if (!e || e === document.body) return "body"; const r = e.closest(".tabbar") ? "tabs" : e.closest("nav.outline") ? "outline" : e.closest("nav.related") ? "related" : e.closest(".spine, .panel-toggle") ? "toggles" : e.closest("#doc") ? "doc" : "other"; return r + ":" + (e.getAttribute("aria-label") || e.textContent.trim().slice(0, 24) || e.tagName); })()'
    $null = Js $app 'document.activeElement?.blur(); true'
    $stops = @()
    for ($i = 0; $i -lt 70; $i++) { $null = Invoke-Cdp $app 'key' 'tab'; $stops += Js $app $where }
    $regions = @($stops | ForEach-Object { $_.Split(':')[0] } | Select-Object -Unique)
    foreach ($r in 'tabs', 'outline', 'related', 'doc') { Assert ($regions -contains $r) "Tab never reached the $r ($($stops -join ' | '))" }
    $tabStops = @($stops | Where-Object { $_ -like 'tabs:*' } | Select-Object -Unique)
    Assert ($tabStops.Count -eq 1 -and $tabStops[0] -eq 'tabs:a.md') "the tab strip is not one stop: $($tabStops -join ', ')"
    $null = Js $app 'document.querySelector(".tab-label[aria-selected=\"true\"]").focus(); true'
    $null = Invoke-Cdp $app 'key' 'arrowright'
    Assert (Wait-Until { (Get-Title $app) -like 'b.md*' } 3000) "ArrowRight in the tab strip did not switch: '$(Get-Title $app)'"
    $null = Invoke-Cdp $app 'key' 'arrowleft'
    Assert (Wait-Until { (Get-Title $app) -like 'a.md*' } 3000) "ArrowLeft did not switch back"
    $null = Invoke-Cdp $app 'key' 'ctrl+f'
    Assert (Wait-Until { Js $app 'document.activeElement === document.querySelector(".find-bar input")' } 3000) "Ctrl+F did not focus the find field"
    $null = Invoke-Cdp $app 'key' 'escape'
    Assert (Wait-Until { Js $app 'document.querySelector(".find-bar").hidden' } 3000) "Escape did not close find"

    # 3. High Contrast, emulated (dark = High Contrast Black, light = White).
    $probe = '(() => { const l = document.querySelector(".tab-label[aria-selected=\"true\"]"); l.focus(); const s = getComputedStyle(l); const cb = document.querySelector(".task-list-item input:checked"); return JSON.stringify({ forced: matchMedia("(forced-colors: active)").matches, focus: s.outlineStyle + " " + s.outlineWidth, box: getComputedStyle(cb).appearance }); })()'
    foreach ($scheme in 'dark', 'light') {
      $hc = (Invoke-Cdp $app 'eval-as' "1280x800 $scheme forced -- $probe") | ConvertFrom-Json
      Assert ($hc.forced -and $hc.focus -eq 'solid 2px' -and $hc.box -eq 'auto') "High Contrast ($scheme): $($hc | ConvertTo-Json -Compress)"
    }
    $shots = Join-Path $Repo 'tools\design\out\task52'   # for review (git-ignored)
    New-Item -ItemType Directory $shots -Force | Out-Null
    foreach ($scheme in 'dark', 'light') { $null = Invoke-Cdp $app 'shot' "$shots\high-contrast-$scheme.png|1280x800 $scheme forced" }
    "tree: tablist + tabs, Outline / Related navigation, MathML, 0 unnamed controls; keyboard: $($stops.Count) Tab stops over tabs/outline/related/doc, strip = 1 stop, arrows switch, find opens/closes; High Contrast Black/White: 2px focus outline, native task boxes"
  } finally {
    $null = Js $app 'localStorage.removeItem("mdv.outline"); localStorage.setItem("mdv.related", "0"); true'   # leave the shared test profile as found
    Stop-App $app
  }
}

Check 'close-53' {
  # Task 53: never an empty window. Ctrl+W on the welcome screen leaves it there; Menu > Close closes the front
  # document (one document: no tab strip, so the menu is the visible way), back to the welcome screen.
  $app = Start-App $Exe $Run "$Run\syntax.md"
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    $isItem = New-Object System.Windows.Automation.AndCondition((ByName 'Close'),
      (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::MenuItem)))
    $null = Open-AppMenu $app 'Open Recent'
    $deadline = (Get-Date).AddSeconds(3)
    do { $item = Find-InApp $app $isItem; if (-not $item) { Start-Sleep -Milliseconds 200 } } until ($item -or (Get-Date) -gt $deadline)
    Assert ([bool]$item) "no Close item in the menu"
    $item.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .welcome")' } 5000) "Menu > Close did not return to the welcome screen"
    $null = Js $app 'document.querySelector("#doc .drop-target").blur(); true'
    foreach ($n in 1..3) { $null = Invoke-Cdp $app 'key' 'ctrl+w'; Start-Sleep -Milliseconds 300 }
    Assert (Js $app '!!document.querySelector("#doc .welcome .drop-target")') "Ctrl+W emptied the welcome screen"
    "Menu > Close -> welcome; Ctrl+W x3 on welcome -> still there"
  } finally { Stop-App $app }
}

Check 'vault-51' {
  # Task 51: an Obsidian vault, read-only. Wikilinks open by name (Obsidian's resolution), ![[note#heading]] embeds the
  # section, ![[pic.png]] finds the attachment, a cycle and an embed reaching outside the vault render nothing of the
  # target, tags and folded callouts render, and the related panel lists wikilink targets and backlinks.
  $v = "$Run\v51\vault"
  New-Item -ItemType Directory "$v\.obsidian", "$v\attachments" -Force | Out-Null
  $utf8 = New-Object Text.UTF8Encoding $false
  [IO.File]::WriteAllText("$v\index.md", "# Index`n`nLinks: [[Other]], [[Other#Part|the part]] and a #project tag.`n`n![[Other#Part]]`n`n![[pic.png]]`n`n![[Loop]]`n`n![[../secret]]`n`n> [!tip]- Folded`n> Hidden text.`n", $utf8)
  [IO.File]::WriteAllText("$v\Other.md", "# Other`n`nIntro.`n`n## Part`n`nPart text here.`n`n## Next`n`nAfter the part.`n", $utf8)
  [IO.File]::WriteAllText("$v\Loop.md", "Loop body.`n`n![[index]]`n", $utf8)
  [IO.File]::WriteAllText("$Run\v51\secret.md", "# Secret`n`nTOP SECRET`n", $utf8)
  [IO.File]::WriteAllBytes("$v\attachments\pic.png", [Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='))
  $app = Start-App $Exe $Run "$v\index.md"
  try {
    Assert (Wait-Until { Js $app '(() => { const e = [...document.querySelectorAll("#doc .wiki-embed:not(.wiki-embed .wiki-embed)")]; return e.length === 3 && e.every((x) => x.dataset.path || x.classList.contains("wiki-embed-missing")) && document.querySelector("#doc img")?.naturalWidth > 0; })()' } 15000) "embeds / image not filled: $(Js $app '[...document.querySelectorAll("#doc .wiki-embed")].map((e) => e.className + ":" + e.textContent.slice(0, 40)).join(" | ")')"
    $s = (Js $app 'JSON.stringify({ text: document.querySelector("#doc").textContent, links: document.querySelectorAll("#doc a.wikilink").length, tag: document.querySelector("#doc .tag")?.textContent, folded: !!document.querySelector("#doc details.markdown-alert-tip:not([open]) > summary"), part: [...document.querySelectorAll("#doc .wiki-embed[data-path]")].map((e) => e.textContent).join(" | ") })') | ConvertFrom-Json
    Assert ($s.links -eq 2 -and $s.tag -eq '#project' -and $s.folded) "links $($s.links), tag '$($s.tag)', folded $($s.folded)"
    Assert ($s.part -match 'Part text here' -and $s.part -notmatch 'After the part' -and $s.part -notmatch 'Intro') "section embed: '$($s.part)'"
    Assert ($s.text -match 'Loop body' -and $s.text -match 'cycle') "cycle not stopped: $($s.text)"
    Assert ($s.text -notmatch 'TOP SECRET' -and $s.text -match 'secret \(not found\)') "an embed reached outside the vault: $($s.text)"
    # Related panel: wikilink targets (the note, the attachment); then open Other by its wikilink: index.md is a backlink.
    $null = Invoke-Cdp $app 'key' 'ctrl+shift+f'
    Assert (Wait-Until { (Js $app '(() => { const t = document.querySelector("nav.related")?.textContent ?? ""; return t.includes("Other.md") && t.includes("attachments/pic.png") && t.includes("Loop.md"); })()') } 8000) "related links: $(Js $app 'document.querySelector("nav.related")?.textContent')"
    $null = Js $app 'document.querySelector("#doc a.wikilink[data-wiki=\"Other\"]").click(); true'
    Assert (Wait-Until { (Get-Title $app) -like 'Other.md*' } 5000) "[[Other]] did not open Other.md: '$(Get-Title $app)'"
    Assert (Wait-Until { (Js $app '(() => { const t = document.querySelector("nav.related")?.textContent ?? ""; return !t.includes("Scanning") && t.includes("index.md"); })()') } 8000) "backlinks: $(Js $app 'document.querySelector("nav.related")?.textContent')"
    "2 wikilinks, [[Other]] opens by name, section embed only, attachment by name, cycle stopped, ../secret not embedded, #tag, folded callout, related: targets + backlink"
  } finally {
    $null = Js $app 'localStorage.setItem("mdv.related", "0"); true'   # leave the shared test profile as found (related-18c opens it)
    Stop-App $app
  }
}

Check 'encoding-50' {
  # Task 50: legacy encodings are detected (Big5 / GB18030 / Shift-JIS / UTF-16 without BOM), named in the title, and
  # the decoded text is what find and Copy as Markdown see; a forced encoding is remembered per file and survives a
  # live reload. CJK strings are code-point lists (this script stays ASCII). Uses the real clipboard; the user's is restored.
  $U = { param([int[]]$c) -join ($c | ForEach-Object { [char]$_ }) }
  $tc = @((& $U 0x6703,0x8b70,0x7d00,0x9304), (& $U 0x9019,0x662f,0x6211,0x5011,0x7684,0x6703,0x8b70,0x6587,0x4ef6,0xff0c,0x8acb,0x5927,0x5bb6,0x770b,0x5b8c,0x5f8c,0x56de,0x8986,0x3002))
  $sc = @((& $U 0x4f1a,0x8bae,0x8bb0,0x5f55), (& $U 0x8fd9,0x662f,0x6211,0x4eec,0x7684,0x4f1a,0x8bae,0x6587,0x4ef6,0xff0c,0x8bf7,0x5927,0x5bb6,0x770b,0x5b8c,0x540e,0x56de,0x590d,0x3002))
  $ja = @((& $U 0x8b70,0x4e8b,0x9332), (& $U 0x3053,0x308c,0x306f,0x79c1,0x305f,0x3061,0x306e,0x6587,0x66f8,0x3067,0x3059,0x3002))
  New-Item -ItemType Directory "$Run\e50", "$Run\data" -Force | Out-Null
  $cases = @(
    @{ File = 'big5.md'; Cp = 950; Name = 'Big5'; T = $tc },
    @{ File = 'gb.md'; Cp = 54936; Name = 'GB18030'; T = $sc },
    @{ File = 'sjis.md'; Cp = 932; Name = 'Shift-JIS'; T = $ja },
    @{ File = 'utf16.md'; Cp = 1200; Name = 'UTF-16 LE'; T = $tc }   # GetBytes: no BOM, the harder case
  )
  foreach ($c in $cases) { [IO.File]::WriteAllBytes("$Run\e50\$($c.File)", [Text.Encoding]::GetEncoding($c.Cp).GetBytes("# $($c.T[0])`r`n`r`n$($c.T[1])`r`n")) }
  $saved = Get-Clipboard -Raw -ErrorAction SilentlyContinue
  $selectPara = '(() => { const b = document.querySelector("#doc article").children[1]; const r = document.createRange(); r.selectNodeContents(b); getSelection().removeAllRanges(); getSelection().addRange(r); return true; })()'
  try {
    foreach ($c in $cases) {
      $app = Start-App $Exe $Run "$Run\e50\$($c.File)"
      try {
        Assert (Wait-Until { (Js $app 'document.querySelector("#doc h1")?.textContent ?? ""') -ceq $c.T[0] } 15000) "$($c.File): heading '$(Js $app 'document.querySelector("#doc h1")?.textContent')'"
        Assert ((Get-Title $app) -like "$($c.File)*$($c.Name)*SuzuriMD") "$($c.File): title '$(Get-Title $app)'"
        $null = Invoke-Cdp $app 'key' 'ctrl+f'
        $null = Js $app "(() => { const i = document.querySelector('.find-bar input'); i.value = '$($c.T[1].Substring(0, 4))'; i.dispatchEvent(new Event('input')); return true; })()"
        Assert (Wait-Until { (Js $app 'document.querySelector(".find-bar output").textContent') -eq '1/1' } 3000) "$($c.File): find '$(Js $app 'document.querySelector(".find-bar output").textContent')'"
        $null = Invoke-Cdp $app 'key' 'Escape'
        Set-Clipboard -Value 'sentinel-50'
        $null = Js $app $selectPara
        $null = Invoke-Cdp $app 'key' 'ctrl+shift+c'
        $null = Wait-Until { (Get-Clipboard -Raw) -ne 'sentinel-50' } 3000
        Assert ((Get-Clipboard -Raw) -ceq $c.T[1]) "$($c.File): Copy as Markdown '$(Get-Clipboard -Raw)'"
      } finally { Stop-App $app }
    }
    # A forced encoding (as "Reopen with encoding..." stores it) wins over detection and survives a live reload.
    $forced = "$Run\e50\forced.md"
    [IO.File]::WriteAllBytes($forced, [Text.Encoding]::GetEncoding(950).GetBytes("# $($tc[0])`r`n"))
    [IO.File]::AppendAllText("$Run\data\encodings.txt", "54936`t$forced`r`n")
    $app = Start-App $Exe $Run $forced
    try {
      Assert (Wait-Until { (Get-Title $app) -like 'forced.md*GB18030*' } 15000) "forced: title '$(Get-Title $app)'"
      $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 5000
      $before = Js $app 'document.querySelector("#doc h1").textContent'
      Assert ($before -cne $tc[0]) "forced GB18030 still shows the Big5 text"
      [IO.File]::WriteAllBytes($forced, [Text.Encoding]::GetEncoding(950).GetBytes("# $($tc[1])`r`n"))
      Assert (Wait-Until { (Js $app 'document.querySelector("#doc h1").textContent') -cne $before } 5000) "no live reload"
      Assert ((Get-Title $app) -like 'forced.md*GB18030*') "reload dropped the forced encoding: '$(Get-Title $app)'"
    } finally { Stop-App $app }
    "Big5 / GB18030 / Shift-JIS / UTF-16 (no BOM): heading exact, title names it, find 1/1, Copy as Markdown exact; forced GB18030 kept across a live reload"
  } finally {
    if ($null -ne $saved) { Set-Clipboard -Value $saved } else { Set-Clipboard -Value $null }
  }
}

Check 'copy-17' {
  # Uses the real clipboard: the user's text is saved first and put back afterwards.
  $saved = Get-Clipboard -Raw -ErrorAction SilentlyContinue
  $doc = "$Run\copy.md"
  $md = "# Copy`r`n`r`nSome **bold** and `$x^2`$.`r`n`r`n`$`$`r`n\frac{a}{b}`r`n`$`$`r`n`r`n[ref]: https://x.test`r`n`r`n- one`r`n- two`r`n"
  [IO.File]::WriteAllText($doc, $md, (New-Object Text.UTF8Encoding $false))
  $app = Start-App $Exe $Run $doc
  $clip = { param($before) Wait-Until { (Get-Clipboard -Raw) -ne $before } 3000 | Out-Null; Get-Clipboard -Raw }
  try {
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .katex-display")' } 15000) "document not rendered"
    $select = '(() => { const b = document.querySelector("#doc article").children; const r = document.createRange(); r.setStart(b[FROM], 0); r.setEnd(b[TO], b[TO].childNodes.length); getSelection().removeAllRanges(); getSelection().addRange(r); return true; })()'
    # Ctrl+Shift+C: the blocks' original Markdown, byte for byte (CRLF, the [ref] definition in a gap).
    Set-Clipboard -Value 'sentinel-1'
    $null = Js $app $select.Replace('FROM', '1').Replace('TO', '3')
    $null = Invoke-Cdp $app 'key' 'ctrl+shift+c'
    $got = & $clip 'sentinel-1'
    $want = $md.Substring($md.IndexOf('Some'), $md.IndexOf('- two') + 5 - $md.IndexOf('Some'))
    Assert ($got -ceq $want) "Copy as Markdown: '$got'"
    # Plain Ctrl+C: formulas as TeX instead of KaTeX glyph soup.
    Set-Clipboard -Value 'sentinel-2'
    $null = Js $app $select.Replace('FROM', '1').Replace('TO', '1')
    $null = Invoke-Cdp $app 'key' 'ctrl+c'
    $plain = & $clip 'sentinel-2'
    Assert ($plain.Trim() -ceq 'Some bold and $x^2$.') "Ctrl+C plain text: '$plain'"
    # Right-click a formula -> native menu -> "Copy formula (LaTeX)".
    Set-Clipboard -Value 'sentinel-3'
    $null = Js $app 'getSelection().removeAllRanges(); true'
    $null = Invoke-Cdp $app 'rclick' '.katex-display .katex-html'
    $UIA = [System.Windows.Automation.AutomationElement]
    $byName = New-Object System.Windows.Automation.PropertyCondition($UIA::NameProperty, 'Copy formula (LaTeX)')
    $item = $null
    $null = Wait-Until { $script:item = $UIA::RootElement.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $byName); [bool]$script:item } 5000
    Assert ([bool]$script:item) "context menu has no 'Copy formula (LaTeX)' item"
    $script:item.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    $tex = & $clip 'sentinel-3'
    Assert ($tex -ceq "`$`$`n\frac{a}{b}`n`$`$") "Copy formula: '$tex'"
    "Markdown = source slice (CRLF, refdef), Ctrl+C -> `$x^2`$, context menu Copy formula (LaTeX) exact"
  } finally {
    Stop-App $app
    if ($null -ne $saved) { Set-Clipboard -Value $saved } else { Set-Clipboard -Value $null }
  }
}

Check 'reload-mark-19' {
  $doc = "$Run\mark.md"
  $utf8 = New-Object Text.UTF8Encoding $false
  $orig = "# Mark`n`nFirst paragraph.`n`nSecond paragraph.`n`nThird paragraph.`n"
  [IO.File]::WriteAllText($doc, $orig, $utf8)
  $app = Start-App $Exe $Run $doc
  $rects = '(() => JSON.stringify([...document.querySelectorAll("#doc .md-block")].map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)]; })))()'
  try {
    Assert (Wait-Until { (Js $app 'document.querySelectorAll("#doc .md-block").length') -eq 4 } 15000) "document not rendered"
    $before = Js $app $rects
    [IO.File]::WriteAllText($doc, $orig.Replace('Second paragraph.', 'Second paragraph!'), $utf8)   # same length: same layout
    Assert (Wait-Until { (Js $app 'document.querySelectorAll(".md-changed").length') -gt 0 } 5000) "no block marked after the save"
    $marked = Js $app 'JSON.stringify([...document.querySelectorAll(".md-changed")].map((b) => { const c = b.cloneNode(true); c.querySelectorAll(".rv-del").forEach((d) => d.remove()); return c.textContent.trim(); }))'   # Task 63: without the struck old words
    Assert ($marked -eq '["Second paragraph!"]') "marked: $marked (expected only the edited block)"
    $during = Js $app $rects
    Assert ($during -eq $before) "layout moved while marked: $before -> $during"
    Assert (Wait-Until { (Js $app 'document.querySelectorAll(".md-changed").length') -eq 0 } 5000) "mark did not clear"
    # prefers-reduced-motion: no mark at all.
    $null = Js $app 'window.matchMedia = (q) => ({ matches: q.includes("reduce") }); true'
    [IO.File]::WriteAllText($doc, $orig.Replace('Third paragraph.', 'Third paragraph!'), $utf8)
    Assert (Wait-Until { (Js $app 'document.body.textContent.includes("Third paragraph!")') } 5000) "second save not shown"
    Start-Sleep -Milliseconds 200
    Assert ((Js $app 'document.querySelectorAll(".md-changed").length') -eq 0) "marked despite reduced motion"
    "only the edited block marked, layout unchanged ($during), clears, off under reduced motion"
  } finally { Stop-App $app }
}

Check 'wide-table-19a' {
  $cols = 1..16
  $wide = '| ' + (($cols | ForEach-Object { "Column $_ header" }) -join ' | ') + " |`n|" + (($cols | ForEach-Object { '---' }) -join '|') + "|`n" +
    '| ' + (($cols | ForEach-Object { "value $_ with text" }) -join ' | ') + " |`n"
  $md = "# Tables`n`nA paragraph of ordinary text that sets the reading column.`n`n$wide`n## Narrow`n`n| a | b |`n|---|---|`n| 1 | 2 |`n"
  $doc = "$Run\tables.md"
  [IO.File]::WriteAllText($doc, $md, (New-Object Text.UTF8Encoding $false))
  # The column's guarantees (Task 87 made full width the default; width-87 checks that one).
  New-Item -ItemType Directory -Force "$Run\data" | Out-Null
  [IO.File]::WriteAllText("$Run\data\settings.json", '{"width":"column"}', (New-Object Text.UTF8Encoding $false))
  $app = Start-App $Exe $Run $doc
  $measure = @'
(() => {
  const box = (el) => { const r = el.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width) }; };
  const [wide, narrow] = [...document.querySelectorAll('#doc .md-block.md-table')];
  const para = document.querySelector('#doc .md-block.md-paragraph');
  const nav = document.querySelector('nav.outline');
  const navR = nav && !nav.hidden ? Math.round(nav.getBoundingClientRect().right) : 0;
  const d = getComputedStyle(document.getElementById('doc'));
  const t = wide.querySelector('table');
  // Available = between #doc's side paddings (symmetric: the column stays centred; panels dock in the margins).
  return JSON.stringify({ wide: box(wide), narrow: box(narrow), para: box(para), navR,
    avail: [Math.round(parseFloat(d.paddingLeft)), document.documentElement.clientWidth - Math.round(parseFloat(d.paddingRight))],
    natural: t.scrollWidth, shown: t.clientWidth });
})()
'@
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("nav.outline a")' } 15000
    $out = @(); $paraL = @()
    foreach ($state in 'outline', 'no outline') {
      $m = (Js $app $measure) | ConvertFrom-Json
      $availW = $m.avail[1] - $m.avail[0]
      $paraL += $m.para.l
      Assert ($m.para.w -le 800) "[$state] text column grew: $($m.para.w)"
      Assert ($m.wide.l -ge $m.navR) "[$state] wide table under the outline: $($m.wide.l) < $($m.navR)"
      Assert ($m.wide.l -ge $m.avail[0] - 1 -and $m.wide.r -le $m.avail[1] + 1) "[$state] wide table outside the available area: $($m.wide.l)..$($m.wide.r) vs $($m.avail -join '..')"
      Assert ($m.wide.w -ge [math]::Min($m.natural, $availW) - 2) "[$state] wide table not using the space: $($m.wide.w) px of $availW (natural $($m.natural))"
      Assert ([math]::Abs($m.narrow.l - $m.para.l) -le 1) "[$state] narrow table not aligned with the text: $($m.narrow.l) vs $($m.para.l)"
      $out += "$state $($m.wide.w)/$availW px"
      $null = Invoke-Cdp $app 'key' 'ctrl+shift+o'; Start-Sleep -Milliseconds 400
    }
    Assert ($paraL[0] -eq $paraL[1]) "opening the outline moved the reading column: x $($paraL -join ' -> ')"
    "wide table uses the available width ($($out -join ', ')); narrow aligned with text; column fixed at x=$($paraL[0]) with/without outline"
  } finally { Stop-App $app; Remove-Item "$Run\data\settings.json" -ErrorAction SilentlyContinue }
}

Check 'tabs-18a' {
  $utf8 = New-Object Text.UTF8Encoding $false
  $long = (1..40 | ForEach-Object { "## Part $_`n`n" + ("Text of part $_ that wraps a little. " * 10) + "`n" }) -join "`n"
  [IO.File]::WriteAllText("$Run\ta.md", "# Doc A`n`n[to b](tb.md)`n`n$long", $utf8)
  [IO.File]::WriteAllText("$Run\tb.md", "# Doc B`n`nshort`n", $utf8)
  $app = Start-App $Exe $Run "$Run\ta.md"
  $tabs = 'JSON.stringify([...document.querySelectorAll(".tabbar .tab")].map((t) => (t.querySelector(".tab-label").getAttribute("aria-selected") === "true" ? "*" : "") + t.querySelector(".tab-label").textContent))'
  $partTop = '"top:" + Math.round(document.getElementById("user-content-part-20").getBoundingClientRect().top)'
  try {
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000) "document not rendered"
    Assert (Js $app 'document.querySelector(".tabbar").hidden') "a single document shows a tab strip"
    # Read part 20 of A, then follow the link: B opens in a second tab.
    $null = Js $app '(async () => { const el = document.getElementById("user-content-part-20"); for (let i = 0; i < 8; i++) { el.scrollIntoView(); await new Promise((r) => requestAnimationFrame(r)); } return true; })()'
    $before = Js $app $partTop
    $null = Js $app 'document.querySelector("a[href=\"tb.md\"]").click(); true'   # (cdp click would scroll the link into view first)
    Assert (Wait-Until { (Get-Title $app) -like 'tb.md*' } 5000) "link did not open tb.md: '$(Get-Title $app)'"
    Assert ((Js $app $tabs) -eq '["ta.md","*tb.md"]') "tabs: $(Js $app $tabs)"
    # Background live reload of A while B is in front.
    [IO.File]::WriteAllText("$Run\ta.md", "# Doc A edited`n`n[to b](tb.md)`n`n$long", $utf8)
    Start-Sleep -Milliseconds 800
    Assert ((Js $app 'document.querySelector("#doc h1").textContent') -eq 'Doc B') "a background reload took over the view"
    # Ctrl+Tab back to A: edited, and the reader is back on part 20.
    $null = Invoke-Cdp $app 'key' 'ctrl+tab'
    Assert (Wait-Until { (Get-Title $app) -like 'ta.md*' } 3000) "Ctrl+Tab did not switch (title '$(Get-Title $app)')"
    Start-Sleep -Milliseconds 500
    Assert ((Js $app 'document.querySelector("#doc h1").textContent') -eq 'Doc A edited') "background reload lost"
    $after = Js $app $partTop
    Assert ([math]::Abs([int]$after.Substring(4) - [int]$before.Substring(4)) -le 1) "reading position not restored: $before -> $after"
    # Ctrl+W closes A; B is left; closing B brings the welcome page back.
    $null = Invoke-Cdp $app 'key' 'ctrl+w'
    Assert (Wait-Until { (Get-Title $app) -like 'tb.md*' } 3000) "Ctrl+W: title '$(Get-Title $app)'"
    Assert ((Js $app $tabs) -eq '["*tb.md"]') "after Ctrl+W: $(Js $app $tabs)"
    [IO.File]::WriteAllText("$Run\ta.md", "# Doc A again`n", $utf8)   # its watcher must be gone
    Start-Sleep -Milliseconds 700
    Assert ((Js $app $tabs) -eq '["*tb.md"]') "a closed tab came back on save: $(Js $app $tabs)"
    $null = Invoke-Cdp $app 'key' 'ctrl+w'
    Assert (Wait-Until { (Js $app '!!document.querySelector("#doc .welcome")') } 3000) "closing the last tab did not show the welcome page"
    Assert ((Get-Title $app) -eq 'SuzuriMD') "title after closing all: '$(Get-Title $app)'"
    "link opens a tab, background reload, Ctrl+Tab restores position ($after), Ctrl+W x2 -> welcome, closed watcher gone"
  } finally { Stop-App $app }
}

Check 'recent-18b' {
  $utf8 = New-Object Text.UTF8Encoding $false
  [IO.File]::WriteAllText("$Run\ra.md", "# Recent A`n", $utf8)
  [IO.File]::WriteAllText("$Run\rb.md", "# Recent B`n", $utf8)
  [IO.File]::WriteAllText("$Run\rc.md", "# Recent C`n", $utf8)
  Remove-Item "$Run\data\recent.txt" -ErrorAction SilentlyContinue   # earlier checks share this run's data folder
  $userList =Join-Path $env:LOCALAPPDATA 'MdViewerr\recent.txt'
  $userBefore = if (Test-Path $userList) { (Get-Item $userList).LastWriteTimeUtc } else { $null }
  foreach ($f in 'ra', 'rc', 'rb') { $app = Start-App $Exe $Run "$Run\$f.md"; Start-Sleep -Milliseconds 1500; Stop-App $app }
  Remove-Item "$Run\rc.md"   # missing files are hidden
  $app = Start-App $Exe $Run
  try {
    $items = Get-RecentMenu $app
    $names = @($items | ForEach-Object { $_.Current.Name.Split(' ')[0] })
    Assert (($names -join ',') -eq 'rb.md,ra.md') "Open Recent lists '$($names -join ',')' (expected rb.md,ra.md: newest first, missing rc.md hidden)"
    $items[1].GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    Assert (Wait-Until { (Get-Title $app) -like 'ra.md*' } 5000) "opening from Open Recent failed: '$(Get-Title $app)'"
    Assert (Wait-Until { (Get-Content "$Run\data\recent.txt" -TotalCount 1) -like '*ra.md' } 3000) "reopening did not move ra.md to the front: $((Get-Content "$Run\data\recent.txt") -join ' | ')"
    $userAfter = if (Test-Path $userList) { (Get-Item $userList).LastWriteTimeUtc } else { $null }
    Assert ($userAfter -eq $userBefore) "the test touched the user's own recent list"
    "newest first, missing file hidden, opens from the menu, persisted in the test's own data folder"
  } finally { Stop-App $app }
}

Check 'related-18c' {
  $utf8 = New-Object Text.UTF8Encoding $false
  $r = "$Run\r18"
  New-Item -ItemType Directory "$r\sub", "$r\img" -Force | Out-Null
  [IO.File]::WriteAllText("$r\index.md", "# Index`n`n[a](a.md) [b](sub/b.md) [gone](gone.md) ![p](img/p.png)`n", $utf8)
  [IO.File]::WriteAllText("$r\a.md", "# A`n`n[home](index.md) [b](sub/b.md)`n", $utf8)
  [IO.File]::WriteAllText("$r\sub\b.md", "# B`n", $utf8)
  [IO.File]::WriteAllText("$r\other.md", "# Other`n`nsee [index](index.md)`n", $utf8)
  Copy-Item "$Run\rel\img\dot.png" "$r\img\p.png"
  $app = Start-App $Exe $Run "$r\index.md"
  $read = '(() => { const t = (s) => [...document.querySelectorAll(s)].map((e) => e.textContent).join(","); return JSON.stringify({ hidden: document.querySelector("nav.related").hidden, top: t(".rel-top .rel"), back: t(".rel-top h2 + p, .rel-top h2:nth-of-type(2) + ul .rel"), folder: t(".rel-bottom .rel") }); })()'
  try {
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000) "document not rendered"
    $null = Invoke-Cdp $app 'key' 'ctrl+shift+f'
    Assert (Wait-Until { (Js $app '!document.querySelector("nav.related").hidden && !document.querySelector("nav.related").textContent.includes("Scanning")') } 8000) "panel not shown / backlinks scan did not finish"
    Assert (Js $app 'document.querySelector(".find-bar").hidden') "Ctrl+Shift+F also opened Find"
    $p = (Js $app $read) | ConvertFrom-Json
    Assert ($p.top -eq 'a.md,index.md,sub/b.md,sub/b.md,gone.md,img/p.png,a.md,other.md') "top section: $($p.top)"
    Assert ($p.folder -eq 'a.md,index.md,other.md') "folder section: $($p.folder)"
    # Trust boundary: a forged request for a path the host never listed opens nothing.
    $null = Js $app ('window.HybridWebView.SendRawMessage(JSON.stringify({ kind: "open-related", data: "' + ("$Run\secret.md" -replace '\\', '\\\\') + '" })); true')
    Start-Sleep -Milliseconds 800
    Assert ((Get-Title $app) -like 'index.md*') "a forged open-related opened '$(Get-Title $app)'"
    # A listed backlink opens in a tab.
    $null = Js $app '[...document.querySelectorAll(".rel-top button.rel")].find((b) => b.textContent === "other.md").click(); true'
    Assert (Wait-Until { (Get-Title $app) -like 'other.md*' } 5000) "clicking a backlink did not open it: '$(Get-Title $app)'"
    # Back on index (Ctrl+Tab), a save that adds a link updates the panel.
    $null = Invoke-Cdp $app 'key' 'ctrl+tab'
    Assert (Wait-Until { (Get-Title $app) -like 'index.md*' } 3000) "Ctrl+Tab back failed"
    [IO.File]::WriteAllText("$r\new.md", "# New`n", $utf8)
    [IO.File]::WriteAllText("$r\index.md", "# Index`n`n[a](a.md) [b](sub/b.md) [gone](gone.md) ![p](img/p.png) [n](new.md)`n", $utf8)
    Assert (Wait-Until { ((Js $app $read) | ConvertFrom-Json).top -like '*new.md*' } 5000) "panel did not update on save"
    "links tree (cycle + missing + image), backlinks, folder; forged path refused; opens in a tab; updates on save"
  } finally { Stop-App $app }
}

Check 'images-30' {
  # Task 30: root grows to the repo; outside images -> placeholder (Load = session, Trust = persisted, confirmed);
  # network never (no SMB attempt); bytes must be an image; the host ignores requests for paths it never reported.
  $png = [Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')
  foreach ($d in 'repo\.git', 'repo\assets', 'repo\docs', 'outside') { New-Item -ItemType Directory "$Run\img30\$d" -Force | Out-Null }
  [IO.File]::WriteAllBytes("$Run\img30\repo\assets\in.png", $png)
  [IO.File]::WriteAllBytes("$Run\img30\outside\out.png", $png)
  [IO.File]::WriteAllBytes("$Run\img30\outside\out2.png", $png)
  [IO.File]::WriteAllText("$Run\img30\repo\assets\fake.png", "MZ this is not an image")
  $abs = ("$Run\img30\outside\out.png").Replace('\', '/')
  $md = "# Images`n`n![in](../assets/in.png)`n`n![out]($abs)`n`n![out2](../../outside/out2.png)`n`n<img src=""\\127.0.0.2\share\x.png"" alt=""unc"">`n`n![fake](../assets/fake.png)`n"
  [IO.File]::WriteAllText("$Run\img30\repo\docs\doc.md", $md, (New-Object Text.UTF8Encoding $false))
  Remove-Item "$Run\data\trusted.txt" -ErrorAction SilentlyContinue
  $state = @'
JSON.stringify({
  in: document.querySelector('img[alt="in"]')?.naturalWidth ?? -1,
  out: document.querySelector('img[alt="out"]')?.naturalWidth ?? -1,
  out2: document.querySelector('img[alt="out2"]')?.naturalWidth ?? -1,
  fake: document.querySelector('img[alt="fake"]')?.naturalWidth ?? -1,
  boxes: [...document.querySelectorAll('#doc .img-blocked')].map((b) => ({ path: b.querySelector('code').textContent, buttons: b.querySelectorAll('button').length }))
})
'@
  $click = { param($app, $file, $label) Js $app "(() => { const b = [...document.querySelectorAll('#doc .img-blocked')].find((x) => x.querySelector('code').textContent.endsWith('$file')); [...b.querySelectorAll('button')].find((x) => x.textContent === '$label').click(); return true; })()" }
  $open = { $a = Start-App $Exe $Run "$Run\img30\repo\docs\doc.md"; $null = Wait-Until { ((Js $a $state) | ConvertFrom-Json).boxes.Count -ge 3 } 15000; Start-Sleep -Milliseconds 500; $a }

  $app = & $open
  try {
    $s = (Js $app $state) | ConvertFrom-Json
    Assert ($s.in -gt 0) "image beside the repo root did not load (root not grown to .git): $($s | ConvertTo-Json -Compress)"
    Assert ($s.fake -le 0) "a non-image named .png was served"
    $byPath = @{}; foreach ($b in $s.boxes) { $byPath[(Split-Path $b.path -Leaf)] = $b.buttons }
    Assert ($byPath['out.png'] -eq 2 -and $byPath['out2.png'] -eq 2) "outside images: expected placeholders with Load/Trust: $($s.boxes | ConvertTo-Json -Compress)"
    Assert ($byPath['x.png'] -eq 0) "network image: expected a placeholder without buttons: $($s.boxes | ConvertTo-Json -Compress)"
    # A forged request (a path the host never reported) is ignored: no confirmation dialog appears.
    $null = Js $app 'window.HybridWebView.SendRawMessage(JSON.stringify({ kind: "image-trust", data: "C:\\Windows\\forged.png" })); true'
    Start-Sleep -Milliseconds 1500
    Assert (-not (Find-InApp $app (ByName 'Trust'))) "a forged trust request opened the dialog"
    # Load this image: this session only.
    $null = & $click $app 'out.png' 'Load this image'
    Assert (Wait-Until { ((Js $app $state) | ConvertFrom-Json).out -gt 0 } 5000) "Load this image did not load it"
    Assert (Wait-Until { @(((Js $app $state) | ConvertFrom-Json).boxes | Where-Object { $_.path -like '*out2.png' }).Count -eq 1 } 3000) "out2 lost its placeholder on retry"
  } finally { Stop-App $app }

  $app = & $open
  try {
    Assert (((Js $app $state) | ConvertFrom-Json).out -le 0) "Load this image outlived the session"
    # Trust this folder: a native confirmation, then persisted.
    $null = & $click $app 'out2.png' 'Trust this folder'
    Assert (Wait-Until { [bool](Find-InApp $app (ByName 'Trust')) } 5000) "no confirmation for Trust this folder"
    (Find-InApp $app (ByName 'Trust')).GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    Assert (Wait-Until { $x = (Js $app $state) | ConvertFrom-Json; $x.out -gt 0 -and $x.out2 -gt 0 } 5000) "trusted folder's images did not load"
    Assert ((Get-Content "$Run\data\trusted.txt" -ErrorAction SilentlyContinue) -like '*img30\outside') "trusted.txt: $(Get-Content "$Run\data\trusted.txt" -Raw)"
  } finally { Stop-App $app }

  $app = & $open
  try {
    Assert (Wait-Until { $x = (Js $app $state) | ConvertFrom-Json; $x.out -gt 0 -and $x.out2 -gt 0 } 5000) "trust did not persist across restarts"
  } finally { Stop-App $app }
  Remove-Item "$Run\data\trusted.txt" -ErrorAction SilentlyContinue

  # Never a network attempt: an SMB connection to 127.0.0.2 would leave a TCP entry (TIME_WAIT lasts minutes).
  $smb = @(Get-NetTCPConnection -RemoteAddress 127.0.0.2 -ErrorAction SilentlyContinue)
  Assert ($smb.Count -eq 0) "network path was touched: $($smb | Select-Object RemotePort, State | ConvertTo-Json -Compress)"
  "root = repo (.git); outside -> placeholder (Load = session, Trust = confirmed + persisted); forged request ignored; UNC never (0 SMB attempts); non-image bytes refused"
}

Check 'bigfile-20' {
  # ~5 MB: sections with headings, lists, code and math, and the last section is unique.
  $section = "## Section NUM`n`nSome **text** with ``code`` and `$x^2`$, wrapping a little further along the line.`n`n- one`n- two`n`n" +
    '```js' + "`nconst n = NUM;`n" + '```' + "`n`n"
  $parts = New-Object System.Text.StringBuilder
  $i = 0
  while ($parts.Length -lt 5000000) { $i++; $null = $parts.Append($section.Replace('NUM', "$i")) }
  $null = $parts.Append("## The very end`n`nlast words`n")
  [IO.File]::WriteAllText("$Run\big5.md", "# Big`n`n" + $parts.ToString(), (New-Object Text.UTF8Encoding $false))
  $app = Start-App $Exe $Run "$Run\big5.md"
  try {
    Assert (Wait-Until { Js $app '!!document.getElementById("user-content-the-very-end")' } 60000) "the full document never finished rendering"
    Start-Sleep -Milliseconds 500
    $m = (Js $app 'JSON.stringify(Object.fromEntries(performance.getEntriesByType("measure").filter((e) => e.name.startsWith("mdv:")).map((e) => [e.name.slice(4), Math.round(e.duration)])))') | ConvertFrom-Json
    $heads = Js $app 'document.querySelectorAll("#doc h2").length'
    Assert ($heads -eq $i + 1) "headings rendered: $heads (expected $($i + 1))"
    Assert ($m.show -lt 150) "first paint took $($m.show) ms (target < 150)"
    Assert ($m.complete -gt 0) "no complete measure: $($m | ConvertTo-Json -Compress)"
    "5 MB ($i sections): first paint $($m.show) ms, complete $($m.complete) ms, all $heads headings"
  } finally { Stop-App $app }
}

Check 'editor-21' {
  # CRLF document whose name carries cmd.exe metacharacters. MDV_EDITOR (lib.ps1) = notepad, never VS Code.
  $doc = "$Run\a & b (x).md"
  $sections = foreach ($i in 1..60) { "## Section $i`r`n`r`n" + ("Line of text for section $i. " * 12) + "`r`n" }
  $md = "# Editor`r`n`r`n" + ($sections -join "`r`n")
  [IO.File]::WriteAllText($doc, $md, (New-Object Text.UTF8Encoding $false))
  $want = [array]::IndexOf(($md -split "`r`n"), '## Section 30') + 1
  $app = Start-App $Exe $Run $doc
  $spawned = { Get-CimInstance Win32_Process -Filter "Name = 'notepad.exe'" | Where-Object { $_.ParentProcessId -eq $app.Process.Id } }
  try {
    Assert (Wait-Until { Js $app '!!document.getElementById("user-content-section-30")' } 15000) "document not rendered"
    $null = Js $app '(async () => { const el = document.getElementById("user-content-section-30"); for (let i = 0; i < 8; i++) { el.scrollIntoView(); await new Promise((r) => requestAnimationFrame(r)); } return true; })()'
    $null = Invoke-Cdp $app 'key' 'ctrl+e'
    Assert (Wait-Until { [bool](& $spawned) } 5000) "Ctrl+E launched nothing"
    $cmd = @(& $spawned)[0].CommandLine
    Assert ($cmd -like "*--goto*`"$doc`:$want`"*") "editor command line: $cmd (expected --goto `"$doc`:$want`")"
    "Ctrl+E -> editor at line $want (CRLF), file name with & ( ) passed as one argument"
  } finally {
    & $spawned | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }   # only the one our test app started
    Stop-App $app
  }
}

Check 'math-strict-22' {
  # The math fixture plus filler, so the page can scroll in both channels (heights differ).
  $doc = "$Run\math-long.md"
  $filler = (1..60 | ForEach-Object { "Filler paragraph $_ with enough words to wrap across the reading column." }) -join "`n`n"
  [IO.File]::WriteAllText($doc, [IO.File]::ReadAllText("$Run\math.md") + "`n`n" + $filler + "`n", (New-Object Text.UTF8Encoding $false))
  $count = 'JSON.stringify({ katex: document.querySelectorAll("#doc .katex").length, strict: document.querySelectorAll("#doc .mdv-math").length, done: document.querySelectorAll("#doc .mdv-math[data-done]").length, errors: document.querySelectorAll("#doc mjx-merror, #doc [data-mjx-error]").length })'
  $app = Start-App $Exe $Run $doc
  try {
    Assert (Wait-Until { (Js $app 'document.querySelectorAll("#doc .katex").length') -gt 0 } 15000) "document not rendered"
    $fast = (Js $app $count) | ConvertFrom-Json
    Assert ($fast.katex -eq 11 -and $fast.strict -eq 0) "fast (default): $($fast | ConvertTo-Json -Compress)"
    $null = Js $app 'window.__csp = []; document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.violatedDirective + " " + e.blockedURI)); true'
    $null = Js $app 'window.scrollTo(0, 400); true'; Start-Sleep -Milliseconds 300
    $anchor = 'JSON.stringify((() => { const b = [...document.querySelectorAll("#doc .md-block")].find((x) => x.getBoundingClientRect().bottom > 0); return [b.dataset.blockId, Math.round(b.getBoundingClientRect().top)]; })())'
    $before = Js $app $anchor
    $null = Invoke-Cdp $app 'key' 'ctrl+shift+m'
    Assert (Wait-Until { ((Js $app $count) | ConvertFrom-Json).done -eq 11 } 15000) "strict did not typeset: $(Js $app $count)"
    $strict = (Js $app $count) | ConvertFrom-Json
    Assert ($strict.katex -eq 0 -and $strict.errors -eq 0) "strict: $($strict | ConvertTo-Json -Compress)"
    Assert ((Js $app 'window.__csp.length') -eq 0) "CSP violations in strict mode: $(Js $app 'JSON.stringify(window.__csp)')"
    $glyphs = Js $app 'JSON.stringify((() => { const uses = [...document.querySelectorAll("#doc .mdv-math use")]; return [uses.length, uses.filter((u) => { const r = u.getAttribute("xlink:href") || u.getAttribute("href") || ""; return !r.startsWith("#") || !u.closest(".mdv-math").querySelector("[id=\"" + r.slice(1) + "\"]"); }).length]; })())'
    $g = $glyphs | ConvertFrom-Json
    Assert ($g[0] -gt 50 -and $g[1] -eq 0) "MathJax glyphs not drawable (uses, unresolved): $glyphs"
    Start-Sleep -Milliseconds 600
    $after = Js $app $anchor
    $b0 = $before | ConvertFrom-Json; $a0 = $after | ConvertFrom-Json
    Assert ($b0[0] -eq $a0[0] -and [math]::Abs($b0[1] - $a0[1]) -le 2) "reading position lost: $before -> $after"
    # The title bar menu shows the channel.
    $checked = ([string][char]0x2713) + ' Math: exact layout (slower)'
    $item = Open-AppMenu $app $checked
    Assert ([bool]$item) "menu does not show strict as on"
  } finally { Stop-App $app }
  # Persisted: a restart (same profile) comes back in strict.
  $app = Start-App $Exe $Run $doc
  try {
    Assert (Wait-Until { ((Js $app $count) | ConvertFrom-Json).done -eq 11 } 20000) "strict not remembered after restart: $(Js $app $count)"
    $null = Invoke-Cdp $app 'key' 'ctrl+shift+m'   # back to fast for the checks after this one
    Assert (Wait-Until { ((Js $app $count) | ConvertFrom-Json).katex -eq 11 } 8000) "could not switch back to fast"
    "fast default (11 KaTeX); Ctrl+Shift+M -> 11 MathJax SVG, 0 errors, 0 CSP violations, position kept ($after); menu check; remembered"
  } finally { Stop-App $app }
}

Check 'math-modes-22' {
  # The user's mode-discrimination documents (fixtures/math-modes). Strict must render everything except
  # the four constructs MathJax 3 does not implement (\intertext \csname \numberwithin \char).
  $bad = '(() => { const f = [...document.querySelectorAll("#doc .mdv-math")]; return JSON.stringify({ n: f.length, done: f.filter((e) => e.dataset.done).length, bad: f.filter((e) => e.querySelector("[data-mjx-error], [data-mml-node=\"mtext\"][fill=\"red\"]")).length, katexErr: document.querySelectorAll("#doc .katex-error").length }); })()'
  $results = @()
  foreach ($case in @(@('mathjax-vs-katex.md', 0), @('math-renderer-test.md', 3))) { # Task 83: MathJax 4 renders one more (4 → 3)
    $app = Start-App $Exe $Run "$Run\math-modes\$($case[0])"
    try {
      Assert (Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000) "$($case[0]) not rendered"
      $fast = (Js $app $bad) | ConvertFrom-Json
      $null = Invoke-Cdp $app 'key' 'ctrl+shift+m'
      Assert (Wait-Until { $r = (Js $app $bad) | ConvertFrom-Json; $r.n -gt 0 -and $r.done -eq $r.n } 20000) "$($case[0]): strict did not finish: $(Js $app $bad)"
      $s = (Js $app $bad) | ConvertFrom-Json
      Assert ($s.bad -eq $case[1]) "$($case[0]): $($s.bad) failing formulas in strict (expected $($case[1])): $(Js $app $bad)"
      if ($case[0] -eq 'math-renderer-test.md') {
        # \href inside a formula: a click goes to the host like any link (never navigates the web view).
        $null = Js $app 'window.__sent = []; const o = window.HybridWebView.SendRawMessage.bind(window.HybridWebView); window.HybridWebView.SendRawMessage = (m) => { window.__sent.push(m); }; true'
        $null = Js $app 'document.querySelector("#doc .mdv-math a[href]").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); true'
        Assert ((Js $app 'JSON.stringify(window.__sent)') -like '*link-clicked*https://example.com*') "formula link not handed to the host: $(Js $app 'JSON.stringify(window.__sent)')"
        Assert ((Js $app 'location.href') -like 'https://0.0.0.1/*') "formula link navigated the web view"
      }
      $null = Invoke-Cdp $app 'key' 'ctrl+shift+m'   # back to fast for the checks after this one
      $results += "$($case[0]): $($s.n) formulas, strict $($s.bad) failing, fast $($fast.katexErr) KaTeX errors"
    } finally { Stop-App $app }
  }
  $results -join '; '
}

Check 'chrome-25' {
  $app = Start-App $Exe $Run "$Run\picked.md"
  $UIA = [System.Windows.Automation.AutomationElement]
  $id = { param($n) New-Object System.Windows.Automation.PropertyCondition($UIA::AutomationIdProperty, $n) }
  try {
    Assert (Wait-Until { [bool](Find-InApp $app (& $id 'MenuButton')) } 10000) "title bar menu button missing"
    $menuBtn = Find-InApp $app (& $id 'MenuButton')
    $openBtn = Find-InApp $app (& $id 'OpenButton')
    Assert ([bool]$openBtn) "title bar Open button missing"
    $isMenuBar = New-Object System.Windows.Automation.PropertyCondition($UIA::ControlTypeProperty, [System.Windows.Automation.ControlType]::MenuBar)
    Assert (-not (Find-InApp $app $isMenuBar)) "a File/View menu bar row is still there"
    Assert ($menuBtn.Current.IsKeyboardFocusable -and $openBtn.Current.IsKeyboardFocusable) "title bar buttons not keyboard focusable"
    Assert ((Get-Title $app) -like 'picked.md*SuzuriMD') "window title does not follow the document: '$(Get-Title $app)'"
    # The title bar's Open opens the dialog.
    $openBtn.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    $dlg = Wait-Dialog $app
    Assert ($dlg -ne [IntPtr]::Zero) "title bar Open did not show the dialog"
    Assert (Close-Dialog $app $dlg) "dialog did not close"
    # Caption buttons still drive the window (maximize / restore).
    $wp = $UIA::FromHandle($app.Process.MainWindowHandle).GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern)
    $wp.SetWindowVisualState([System.Windows.Automation.WindowVisualState]::Maximized); Start-Sleep -Milliseconds 600
    Assert ($wp.Current.WindowVisualState -eq 'Maximized') "window did not maximize"
    $wp.SetWindowVisualState([System.Windows.Automation.WindowVisualState]::Normal); Start-Sleep -Milliseconds 600
    Assert ($wp.Current.WindowVisualState -eq 'Normal') "window did not restore"
    "no menu row; title bar Open + menu (keyboard focusable); title follows the document; Open works; maximize/restore"
  } finally { Stop-App $app }
}

Check 'screens-26' {
  $utf8 = New-Object Text.UTF8Encoding $false
  [IO.File]::WriteAllText("$Run\wa.md", "# Welcome A`n", $utf8)
  Remove-Item "$Run\data\recent.txt" -ErrorAction SilentlyContinue
  $app = Start-App $Exe $Run "$Run\wa.md"; Start-Sleep -Milliseconds 1500; Stop-App $app   # now it's a recent file
  $app = Start-App $Exe $Run
  try {
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .welcome")' } 15000) "welcome screen not shown"
    $w = (Js $app 'JSON.stringify({ words: document.querySelector("#doc .welcome").textContent.trim().split(/\s+/).length, recent: [...document.querySelectorAll(".recent-name")].map((e) => e.textContent), drop: !!document.querySelector(".drop-target") })') | ConvertFrom-Json
    Assert ($w.drop -and ($w.recent -join ',') -eq 'wa.md') "welcome: $($w | ConvertTo-Json -Compress)"
    # The drop overlay, driven the way the host drives it (a real drag is the checkpoint's mouse test).
    $null = Js $app 'window.dispatchEvent(new CustomEvent("HybridWebViewMessageReceived", { detail: { message: JSON.stringify({ type: "drag", state: "over", sentAt: Date.now() }) } })); true'
    Assert ((Js $app '!document.querySelector(".drop-overlay").hidden')) "drop overlay did not show"
    $null = Js $app 'window.dispatchEvent(new CustomEvent("HybridWebViewMessageReceived", { detail: { message: JSON.stringify({ type: "drag", state: "leave", sentAt: Date.now() }) } })); true'
    Assert ((Js $app 'document.querySelector(".drop-overlay").hidden')) "drop overlay did not hide"
    # A recent file opens from the welcome screen.
    $null = Js $app 'document.querySelector(".recent-item").click(); true'
    Assert (Wait-Until { (Get-Title $app) -like 'wa.md*' } 5000) "recent file did not open: '$(Get-Title $app)'"
    "welcome: drop target + recent ($($w.words) words), overlay shows/hides, recent opens"
  } finally { Stop-App $app }
}

Check 'motion-28' {
  # ~1 MB with many headings (outline) and sections; frames are measured while the page scrolls and the
  # animated chrome (find strip, outline) opens and closes.
  $section = "## Section NUM`n`n" + ("Motion test paragraph with enough words to wrap across the column. " * 6) + "`n`n- a`n- b`n`n"
  $sb = New-Object System.Text.StringBuilder; $i = 0
  while ($sb.Length -lt 1000000) { $i++; $null = $sb.Append($section.Replace('NUM', "$i")) }
  [IO.File]::WriteAllText("$Run\motion.md", "# Motion`n`n" + $sb.ToString(), (New-Object Text.UTF8Encoding $false))
  $app = Start-App $Exe $Run "$Run\motion.md"
  $frames = @'
(async () => {
  const key = (k, o = {}) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
  const dts = []; let last = performance.now();
  for (let f = 0; f < 120; f++) {
    if (f === 20) key('f', { ctrlKey: true });                 // find strip slides in
    if (f === 50) key('Escape');                                // and out
    if (f === 70) key('O', { ctrlKey: true, shiftKey: true });  // outline out / in
    if (f === 90) key('O', { ctrlKey: true, shiftKey: true });
    scrollBy(0, 48);
    await new Promise((r) => requestAnimationFrame(r));
    const now = performance.now(); dts.push(now - last); last = now;
  }
  dts.shift();
  const sorted = [...dts].sort((a, b) => a - b);
  return JSON.stringify({ fps: Math.round(1000 / (dts.reduce((a, b) => a + b, 0) / dts.length)), p95: Math.round(sorted[Math.floor(sorted.length * 0.95)]), long: dts.filter((d) => d > 50).length });
})()
'@
  $anims = '(() => { const a = document.querySelector("#doc > .md-doc"); a.classList.remove("enter"); void a.offsetWidth; a.classList.add("enter"); const n = a.getAnimations().length; a.classList.remove("enter"); return "anims:" + n; })()'
  try {
    Assert (Wait-Until { (Js $app 'performance.getEntriesByName("mdv:complete").length') -gt 0 } 60000) "1 MB document never finished rendering"
    # Measure the settled document: blocks are woken in idle batches after paint (wake.ts), and measuring
    # during that made the first run look slower than the second whatever it was.
    Assert (Wait-Until { (Js $app 'document.querySelectorAll(".md-block:not(.awake)").length') -eq 0 } 30000) "blocks never woke"
    Start-Sleep -Milliseconds 800
    # The motion must not cost frames: the same scroll + toggles with animations, then without (reduced
    # motion, same session). Absolute fps on 1 MB depends on the machine (measured 25-57 fps under load, a
    # steady 60 on small documents) and is reported, not gated.
    # Motion, reduced, motion, reduced: the better run of each, so one noisy run (machine load) can't decide it
    # either way (it did, both ways, when only one side got two tries).
    $m = (Js $app $frames) | ConvertFrom-Json
    $r = (Invoke-Cdp $app 'eval-as' "1280x900 light reduce -- $frames") | ConvertFrom-Json
    $m2 = (Js $app $frames) | ConvertFrom-Json
    $r2 = (Invoke-Cdp $app 'eval-as' "1280x900 light reduce -- $frames") | ConvertFrom-Json
    if ($m2.fps -gt $m.fps) { $m = $m2 }
    if ($r2.fps -gt $r.fps) { $r = $r2 }
    Assert ($m.fps -ge [math]::Floor(0.85 * $r.fps)) "animations cost frames: $($m.fps) fps with motion vs $($r.fps) without"
    Assert ((Js $app $anims) -eq 'anims:1') "document enter animation missing"
    $reduced = Invoke-Cdp $app 'eval-as' "1280x900 light reduce -- $anims"
    Assert ($reduced -eq 'anims:0') "reduced motion still animates ($reduced)"
    "1 MB scroll + find/outline toggles: $($m.fps) fps with motion vs $($r.fps) without (p95 $($m.p95)/$($r.p95) ms); reduced motion = no animation"
  } finally { Stop-App $app }
}

Check 'open-dialog' {
  $app = Start-App $Exe $Run
  try {
    Assert (Wait-Until { (Js $app '!!document.querySelector("#doc .welcome")') } 10000) "welcome page not shown"
    Invoke-OpenMenu $app
    $dlg = Wait-Dialog $app
    Assert ($dlg -ne [IntPtr]::Zero) "File > Open did not show the dialog"
    Assert (-not [MdvWin]::IsWindowEnabled($app.Process.MainWindowHandle)) "main window not disabled while the dialog is open"
    Assert ([MdvWin]::TypeAndOpen($dlg, "$Run\picked.md")) "could not type into the dialog"
    Assert (Wait-Until { (Get-Title $app) -like 'picked.md*SuzuriMD' } 5000) "title did not follow: '$(Get-Title $app)'"
    Assert ((Js $app 'document.querySelector("h1")?.textContent') -eq 'Opened via the file dialog') "picked file content not rendered"
    $null = Invoke-Cdp $app 'ctrl-o'
    $dlg2 = Wait-Dialog $app
    Assert ($dlg2 -ne [IntPtr]::Zero) "Ctrl+O in the web view did not open the dialog"
    Assert (Close-Dialog $app $dlg2) "dialog did not close on Cancel"
    # MainWindowTitle reads '' for a moment while the modal dialog goes away (old builds too): wait, don't sample.
    Assert (Wait-Until { (Get-Title $app) -like 'picked.md*' } 3000) "Cancel changed the document: title '$(Get-Title $app)'"
    # The dialog window is gone a few ms before the picker call returns and clears the "already
    # picking" guard; a Ctrl+O inside that gap is dropped (measured 2 of 3 with no pause, 0 of 6 at
    # 150 ms+). No human is that fast, so wait like one: window re-enabled, then a beat.
    Assert (Wait-Until { [MdvWin]::IsWindowEnabled($app.Process.MainWindowHandle) } 3000) "main window not re-enabled after Cancel"
    Start-Sleep -Milliseconds 300
    $null = Invoke-Cdp $app 'ctrl-o'
    $dlg3 = Wait-Dialog $app 8
    Assert ($dlg3 -ne [IntPtr]::Zero) "second Ctrl+O did not open a new dialog (guard not reset)"
    Assert (Close-Dialog $app $dlg3) "second dialog did not close"
    Assert (Wait-Until { [MdvWin]::IsWindowEnabled($app.Process.MainWindowHandle) } 3000) "main window not re-enabled"
    "menu + dialog + Ctrl+O + cancel + modal all OK"
  } finally { Stop-App $app }
}

Check 'signoff-4-links' {
  $app = Start-App $Exe $Run "$Run\links.md"
  try {
    $null = Js $app 'window.__sent = []; window.HybridWebView.SendRawMessage = (m) => window.__sent.push(JSON.parse(m)); true'
    $null = Invoke-Cdp $app 'click' 'a[href^="https"]'; Start-Sleep -Milliseconds 700
    $s = Js $app '({ url: location.href, sent: window.__sent })'
    Assert ($s.url -like 'https://0.0.0.1/*') "external link navigated the web view to $($s.url)"
    Assert (@($s.sent).Count -eq 1 -and $s.sent[0].kind -eq 'link-clicked' -and $s.sent[0].data -eq 'https://example.com/page') "link not handed to the host"
    $null = Js $app 'window.__sent = []; true'
    $null = Invoke-Cdp $app 'click' 'a[href="other.md"]'; Start-Sleep -Milliseconds 700
    $s = Js $app '({ url: location.href, sent: window.__sent })'
    Assert ($s.url -like 'https://0.0.0.1/*' -and @($s.sent).Count -eq 1 -and $s.sent[0].kind -eq 'doc-link') "relative link navigated, or was not handed to the host as doc-link"
    $null = Js $app 'scrollTo(0, 0); true'
    $null = Invoke-Cdp $app 'click' 'a[href="#target-heading"]'; Start-Sleep -Milliseconds 700
    Assert ((Js $app 'scrollY') -gt 300) "in-page #link did not scroll"
    $null = Js $app 'location.href = "https://example.com/"; true'; Start-Sleep -Milliseconds 1500
    Assert ((Js $app 'location.href') -like 'https://0.0.0.1/*') "scripted navigation away was not cancelled"
    $before = @(Get-Process SystemSettings -ErrorAction SilentlyContinue).Count
    $null = Js $app 'window.open("ms-settings:privacy"); true'; Start-Sleep -Milliseconds 1500
    Assert (@(Get-Process SystemSettings -ErrorAction SilentlyContinue).Count -le $before) "ms-settings: was launched"
    "external -> host, relative -> doc-link, #anchor scrolls, navigation cancelled, ms-settings refused"
  } finally { Stop-App $app }
}

Check 'signoff-3-live-reload' {
  $doc = "$Run\live.md"
  $utf8 = New-Object Text.UTF8Encoding $false
  $sections = foreach ($i in 1..40) {
    $title = if ($i -eq 25) { 'Testing Strategy' } else { "Section $i" }
    "## $title`n`n" + (("Paragraph text for section $i. " * 12) + "`n`n") + "- point one`n- point two`n"
  }
  $orig = "# Live reload fixture`n`n" + ($sections -join "`n")
  [IO.File]::WriteAllText($doc, $orig, $utf8)
  $app = Start-App $Exe $Run $doc
  $topJs = '(() => { const b = [...document.querySelectorAll(".md-block")].find((x) => x.getBoundingClientRect().bottom > 1); return (b ? b.textContent.trim().slice(0, 40) : ""); })()'
  try {
    # content-visibility estimates off-screen heights; blocks rendered after the jump shift the
    # target, so re-anchor until the layout settles (same issue Tasks 13/15 must handle in-app).
    for ($i = 0; $i -lt 6; $i++) {
      $null = Js $app '[...document.querySelectorAll("h2")].find((h) => h.textContent === "Testing Strategy").closest(".md-block").scrollIntoView(); true'
      Start-Sleep -Milliseconds 300
      $anchor = Js $app $topJs
      if ($anchor -eq 'Testing Strategy') { break }
    }
    Assert ($anchor -eq 'Testing Strategy') "could not scroll to the anchor (top = '$anchor')"
    $saves = [ordered]@{
      'append at end'    = $orig + "`n`nLIVE-MARKER at the end`n"
      'insert at top'    = "LIVE-MARKER at the top`n`n" + $orig
      'edit in the middle' = $orig.Replace("## Testing Strategy`n", "## Testing Strategy`n`nLIVE-MARKER mid edit`n")
    }
    foreach ($k in $saves.Keys) {
      [IO.File]::WriteAllText($doc, $saves[$k], $utf8)
      Assert (Wait-Until { Js $app 'document.body.textContent.includes("LIVE-MARKER")' } 4000) "$k`: view did not update"
      Start-Sleep -Milliseconds 300
      $top = Js $app $topJs
      Assert ($top -eq 'Testing Strategy') "$k`: reading position lost (top = '$top')"
      [IO.File]::WriteAllText($doc, $orig, $utf8)
      $null = Wait-Until { -not (Js $app 'document.body.textContent.includes("LIVE-MARKER")') } 4000
    }
    "3 save styles update the view; reader stays on 'Testing Strategy'"
  } finally { Stop-App $app }
}

Check 'error-path' {
  $locked = "$Run\locked.md"; Set-Content $locked "# x" -Encoding ascii
  $fs = [IO.File]::Open($locked, 'Open', 'ReadWrite', 'None')
  try {
    $app = Start-App $Exe $Run $locked
    try {
      Start-Sleep -Seconds 2
      Assert (-not $app.Process.HasExited) "app crashed on an unreadable file"
      $e = (Js $app 'JSON.stringify({ file: document.querySelector("#doc .error-screen .error-file")?.textContent, why: document.querySelector("#doc .error-why")?.textContent ?? "" })') | ConvertFrom-Json
      Assert ($e.file -eq 'locked.md' -and $e.why -eq 'Another program is using this file. Try again in a moment.') "no designed error screen: $($e | ConvertTo-Json -Compress)"
      "locked file -> error screen (file + plain reason + Open another), app alive"
    } finally { Stop-App $app }
  } finally { $fs.Dispose() }
}

Check 'errors-54' {
  # Task 54: a file named on the command line that isn't there (a stale shortcut) -> the error screen in plain words,
  # not a silent welcome; no find bar on the error / welcome screens (nothing to search).
  $app = Start-App $Exe $Run "$Run\gone\missing.md"
  try {
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .error-screen")' } 15000) "missing file: no error screen"
    $why = Js $app 'document.querySelector("#doc .error-why").textContent'
    Assert ($why -eq "This file isn't there any more. It may have been moved, renamed or deleted.") "reason: $why"
    $null = Invoke-Cdp $app 'key' 'ctrl+f'; Start-Sleep -Milliseconds 400
    Assert (Js $app 'document.querySelector(".find-bar")?.hidden !== false') "find bar opened on the error screen"
    $null = Invoke-Cdp $app 'key' 'ctrl+w'
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .welcome")' } 5000) "closing the error screen did not show the welcome screen"
    $null = Invoke-Cdp $app 'key' 'ctrl+f'; Start-Sleep -Milliseconds 400
    Assert (Js $app 'document.querySelector(".find-bar")?.hidden !== false') "find bar opened on the welcome screen"
    "missing argument -> plain error; Ctrl+W -> welcome; no find bar on either"
  } finally { Stop-App $app }
}
Check 'files-55' {
  # Task 55: files that aren't Markdown. Empty -> "This file is empty"; an image renamed .md -> the error screen in
  # plain words (not garbage); a .txt keeps its line breaks; the host's notice (a drop with no Markdown file) shows as
  # text and goes away. (The drop itself is a real OLE drag: the mouse checkpoint; the file filter has C# tests.)
  $utf8 = New-Object Text.UTF8Encoding $false
  [IO.File]::WriteAllText("$Run\empty55.md", "", $utf8)
  Copy-Item "$Run\secret.png" "$Run\photo55.md"
  [IO.File]::WriteAllText("$Run\notes55.txt", "first line`nsecond line`nthird line`n", $utf8)
  $app = Start-App $Exe $Run "$Run\empty55.md"
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc .md-doc")' } 15000
    $c = Js $app 'getComputedStyle(document.querySelector("#doc .md-doc"), "::before").content'
    Assert ($c -eq '"This file is empty."') "empty file: $c"
  } finally { Stop-App $app }
  $app = Start-App $Exe $Run "$Run\photo55.md"
  try {
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .error-screen")' } 15000) "binary file: no error screen"
    $why = Js $app 'document.querySelector("#doc .error-why").textContent'
    Assert ($why -like "This doesn't look like a text file.*") "binary reason: $why"
  } finally { Stop-App $app }
  $app = Start-App $Exe $Run "$Run\notes55.txt"
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc .md-doc p")' } 15000
    $lines = Js $app '(() => { const p = document.querySelector("#doc .md-doc p"); return Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight)); })()'
    Assert ($lines -eq 3) ".txt: $lines visual lines, expected 3"
    $box = Js $app '(() => { dispatchEvent(new CustomEvent("HybridWebViewMessageReceived", { detail: { message: JSON.stringify({ type: "notice", text: "SuzuriMD opens Markdown files (.md, .markdown, .txt)." }) } })); const b = document.querySelector(".notice"); return b && !b.hidden && b.getBoundingClientRect().height > 0 ? b.textContent : ""; })()'
    Assert ($box -like 'SuzuriMD opens Markdown files*') "notice not shown: $box"
    "empty -> note; PNG renamed .md -> plain error; .txt -> 3 lines kept; notice shown"
  } finally { Stop-App $app }
}
Check 'images-56' {
  # Task 56: a missing local image names the file (no broken-image icon); a web image says it isn't fetched.
  $utf8 = New-Object Text.UTF8Encoding $false
  New-Item -ItemType Directory "$Run\img56" -Force | Out-Null
  [IO.File]::WriteAllText("$Run\img56\readme.md", "# Images`n`n![logo](logo.png)`n`n![chart](https://example.com/chart.png)`n", $utf8)
  $app = Start-App $Exe $Run "$Run\img56\readme.md"
  try {
    Assert (Wait-Until { (Js $app 'document.querySelectorAll("#doc .img-missing").length') -eq 2 } 15000) "missing-image placeholders not shown"
    $r = (Js $app 'JSON.stringify([...document.querySelectorAll("#doc .img-missing")].map(b => [b.querySelector(".img-blocked-why").textContent, b.querySelector("code").textContent, b.getBoundingClientRect().height > 0]))') | ConvertFrom-Json
    Assert ($r[0][0] -eq 'Image not found' -and $r[0][1] -like '*logo.png' -and $r[0][2]) "local: $($r[0] -join ' | ')"
    Assert ($r[1][0] -like 'Web image*' -and $r[1][1] -eq 'https://example.com/chart.png') "web: $($r[1] -join ' | ')"
    Assert ((Js $app '[...document.querySelectorAll("#doc img")].every(i => i.hidden && i.getClientRects().length === 0)') -eq $true) "a broken <img> is still on screen (hidden but displayed: found in the Phase 8 walkthrough)"
    "logo.png -> 'Image not found $($r[0][1])'; web image -> not loaded (offline)"
  } finally { Stop-App $app }
}
Check 'links-57' {
  # Task 57: a link to a missing file is marked before the click and, clicked, leaves you on the page with a notice
  # (no error tab); a link to a local PDF offers "Show in folder" (the click is intercepted here: no Explorer window
  # on the desktop -- the launch itself is EditorLauncher.ShowInFolder, unit-tested).
  $utf8 = New-Object Text.UTF8Encoding $false
  New-Item -ItemType Directory "$Run\l57" -Force | Out-Null
  [IO.File]::WriteAllText("$Run\l57\a.md", "# A`n`nSee [the guide](guide.md), [the spec](spec.pdf) and [b](b.md).`n", $utf8)
  [IO.File]::WriteAllText("$Run\l57\b.md", "# B`n", $utf8)
  [IO.File]::WriteAllText("$Run\l57\spec.pdf", "%PDF-1.4", $utf8)
  $app = Start-App $Exe $Run "$Run\l57\a.md"
  try {
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc a.link-missing[href=\"guide.md\"]")' } 15000) "missing-target link not marked"
    Assert (-not (Js $app '!!document.querySelector("#doc a.link-missing[href=\"b.md\"]")')) "an existing link is marked missing"
    $null = Invoke-Cdp $app 'click' 'a[href="guide.md"]'
    Assert (Wait-Until { Js $app '(() => { const n = document.querySelector(".notice"); return !!n && !n.hidden && n.textContent.startsWith("guide.md isn") })()' } 5000) "no notice for the missing link"
    Start-Sleep -Milliseconds 500
    Assert ((Js $app '!document.querySelector("#doc .error-screen") && document.querySelector("#doc h1")?.textContent === "A"') -eq $true) "the missing link left the page / opened an error tab"
    $null = Invoke-Cdp $app 'click' 'a[href="spec.pdf"]'
    Assert (Wait-Until { Js $app '(() => { const b = document.querySelector(".notice:not([hidden]) .notice-action"); return !!b && b.textContent === "Show in folder" })()' } 5000) "no Show in folder for the PDF link"
    $null = Js $app 'window.__sent = []; window.HybridWebView.SendRawMessage = (m) => window.__sent.push(JSON.parse(m)); document.querySelector(".notice-action").click(); true'
    $sent = @((Js $app 'JSON.stringify(window.__sent)') | ConvertFrom-Json | ForEach-Object { $_ })
    Assert ($sent.Count -eq 1 -and $sent[0].kind -eq 'show-in-folder' -and $sent[0].data -eq "$Run\l57\spec.pdf") "show-in-folder not asked for the PDF: $($sent | ConvertTo-Json -Compress)"
    "guide.md marked + notice, no error tab; spec.pdf -> Show in folder -> host asked for its path"
  } finally { Stop-App $app }
}
Check 'tabs-58' {
  # Task 58: 12 tabs at 1280 px. The front tab is fully in view after every open and every Ctrl+Tab; long names are
  # ellipsised with the full path as tooltip; a faded edge marks hidden tabs; the wheel scrolls the strip.
  $utf8 = New-Object Text.UTF8Encoding $false
  New-Item -ItemType Directory "$Run\t58" -Force | Out-Null
  [IO.File]::WriteAllText("$Run\t58\start.md", "# Start`n", $utf8)
  1..11 | ForEach-Object { [IO.File]::WriteAllText("$Run\t58\a-rather-long-meeting-notes-file-name-$_.md", "# Note $_`n", $utf8) }
  $app = Start-App $Exe $Run "$Run\t58\start.md"
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    $inView = '(() => { const b = document.querySelector(".tabbar").getBoundingClientRect(), a = document.querySelector(".tab.active")?.getBoundingClientRect(); return !!a && a.left >= b.left - 0.5 && a.right <= b.right + 0.5; })()'
    foreach ($i in 1..11) {
      $null = Js $app ("window.HybridWebView.SendRawMessage(JSON.stringify({ kind: 'doc-link', data: 'a-rather-long-meeting-notes-file-name-$i.md' })); true")
      Assert (Wait-Until { (Js $app "document.querySelector('#doc h1')?.textContent === 'Note $i'") -eq $true } 5000) "note $i did not open"
      Start-Sleep -Milliseconds 150
      Assert ((Js $app $inView) -eq $true) "after opening note $i the front tab is not fully visible"
    }
    Assert ((Js $app 'document.querySelectorAll(".tab").length') -eq 12) "expected 12 tabs"
    Assert ((Js $app 'document.querySelector(".tabbar").scrollWidth > document.querySelector(".tabbar").clientWidth') -eq $true) "12 tabs fit without overflow: test too weak"
    foreach ($k in 1..12) {
      $null = Invoke-Cdp $app 'key' 'ctrl+tab'; Start-Sleep -Milliseconds 150
      Assert ((Js $app $inView) -eq $true) "after Ctrl+Tab #$k the front tab is not fully visible"
    }
    $e = (Js $app 'JSON.stringify((() => { const t = [...document.querySelectorAll(".tab:not(.active)")].find(x => /name-3\.md$/.test(x.dataset.path)); const l = t.querySelector(".tab-label"); return { text: l.textContent, whole: l.scrollWidth <= l.clientWidth, label: l.getAttribute("aria-label"), title: t.title }; })())') | ConvertFrom-Json
    Assert ($e.text -like 'a-rathe*name-3.md' -and $e.text.Contains([string][char]0x2026) -and $e.whole) "inactive long name not shortened in the middle (or still cut): $($e | ConvertTo-Json -Compress)"
    Assert ($e.label -eq 'a-rather-long-meeting-notes-file-name-3.md' -and $e.title -eq "$Run\t58\a-rather-long-meeting-notes-file-name-3.md") "no full name for screen readers / full-path tooltip: $($e | ConvertTo-Json -Compress)"
    $fade = Js $app '(() => { const b = document.querySelector(".tabbar"); return b.classList.contains("more-left") || b.classList.contains("more-right"); })()'
    Assert ($fade -eq $true) "no faded edge with hidden tabs"
    $moved = Js $app '(() => { const b = document.querySelector(".tabbar"); b.scrollLeft = 0; const before = b.scrollLeft; b.dispatchEvent(new WheelEvent("wheel", { deltaY: 120, bubbles: true, cancelable: true })); return b.scrollLeft - before; })()'
    Assert ($moved -gt 0) "the wheel did not scroll the strip"
    "12 tabs: front tab visible after 11 opens + 12 Ctrl+Tab; names shortened in the middle + full name / path; edge fades; wheel scrolls"
  } finally { Stop-App $app }
}
Check 'zoom-59' {
  # Task 59: text size. Ctrl+= / Ctrl+- / Ctrl+0 and Ctrl+wheel zoom the page (keeping the block at the top), the menu's
  # Text size items do too, the level survives a restart, and at 200 % the side panels become pop-overs instead of
  # squeezing the text (html.narrow follows the zoomed width). Resets the shared profile's zoom at the end.
  $utf8 = New-Object Text.UTF8Encoding $false
  $long = "# Zoom`n`n" + ((1..40 | ForEach-Object { "## Section $_`n`nSome text for section $_, long enough to wrap across the column at the default size.`n" }) -join "`n")
  [IO.File]::WriteAllText("$Run\zoom59.md", $long, $utf8)
  $app = Start-App $Exe $Run "$Run\zoom59.md"
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    $null = Js $app 'localStorage.removeItem("mdv.zoom"); true'
    $null = Js $app '(() => { const h = [...document.querySelectorAll("#doc h2")][19]; h.scrollIntoView(); return true; })()'; Start-Sleep -Milliseconds 400
    $top = '(() => { const hs = [...document.querySelectorAll("#doc .md-block")]; return hs.findIndex(b => b.getBoundingClientRect().bottom > 0); })()'
    $before = Js $app $top
    $null = Invoke-Cdp $app 'key' 'ctrl+='; $null = Invoke-Cdp $app 'key' 'ctrl+='; Start-Sleep -Milliseconds 600
    $z = Js $app 'document.documentElement.style.zoom'
    Assert ($z -eq '1.25') "Ctrl+= x2 -> zoom $z (expected 1.25)"
    $after = Js $app $top
    Assert ([math]::Abs($after - $before) -le 1) "zoom lost the reading place: top block $before -> $after"
    Assert ((Js $app 'document.querySelector(".notice:not([hidden])")?.textContent') -eq 'Zoom 125 %') "no zoom notice"
    $null = Invoke-Cdp $app 'key' 'ctrl+-'; Start-Sleep -Milliseconds 300
    Assert ((Js $app 'document.documentElement.style.zoom') -eq '1.1') "Ctrl+- did not step down"
    $null = Js $app 'document.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, ctrlKey: true, bubbles: true, cancelable: true })); true'
    Assert ((Js $app 'document.documentElement.style.zoom') -eq '1.25') "Ctrl+wheel did not zoom"
    $sub = Open-AppMenu $app 'Text size'
    $sub.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Expand()
    $bigger = 'Bigger  (Ctrl+=)'
    Assert (Wait-Until { [bool](Find-InApp $app (ByName $bigger)) } 4000) "Text size > Bigger missing"
    (Find-InApp $app (ByName $bigger)).GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    Assert (Wait-Until { (Js $app 'document.documentElement.style.zoom') -eq '1.5' } 4000) "menu Bigger did not zoom"
  } finally { Stop-App $app }
  $app = Start-App $Exe $Run "$Run\zoom59.md"
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    Assert ((Js $app 'document.documentElement.style.zoom') -eq '1.5') "zoom not remembered across a restart"
    # 200 % at 1440 px: the related panel must open over the text (pop-over), and nothing scrolls sideways.
    $null = Invoke-Cdp $app 'key' 'ctrl+0'
    foreach ($i in 1..5) { $null = Invoke-Cdp $app 'key' 'ctrl+=' }   # 1.1 1.25 1.5 1.75 2
    Assert ((Js $app 'document.documentElement.style.zoom') -eq '2') "could not reach 200 %"
    Assert ((Js $app 'document.documentElement.classList.contains("narrow")') -eq $true) "200 %: layout not narrow (panels would squeeze the text)"
    $null = Invoke-Cdp $app 'key' 'ctrl+shift+f'; Start-Sleep -Milliseconds 500
    $lay = (Js $app 'JSON.stringify({ peek: document.querySelector("nav.related").classList.contains("peek"), sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth })') | ConvertFrom-Json
    Assert ($lay.peek -and $lay.sideways -le 1) "200 %: related panel not a pop-over or page scrolls sideways: $($lay | ConvertTo-Json -Compress)"
    $shots = Join-Path $Repo 'tools\design\out\task59'; New-Item -ItemType Directory $shots -Force | Out-Null
    $null = Invoke-Cdp $app 'shot' "$shots\zoom200-related.png"
    $null = Invoke-Cdp $app 'key' 'escape'
    "Ctrl+= / - / wheel / menu step through levels, place kept, notice; remembered after restart; 200 %: narrow, related as pop-over, no sideways scroll"
  } finally { $null = Js $app 'localStorage.removeItem("mdv.zoom"); localStorage.setItem("mdv.related", "0"); true'; Stop-App $app }
}
Check 'help-60' {
  # Task 60: help you can find. F1 / Ctrl+/ / Menu > Keyboard shortcuts open the sheet (Esc closes it); Menu > About
  # names the version and the offline promise; the welcome row says it opens a file too.
  $app = Start-App $Exe $Run
  try {
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .welcome")' } 15000) "no welcome screen"
    $label = Js $app 'document.querySelector(".drop-target .drop-label").textContent'
    Assert ($label -like 'Open a Markdown file*drop it here') "welcome row: $label"
    $null = Invoke-Cdp $app 'key' 'f1'
    Assert (Wait-Until { Js $app '!!document.querySelector("dialog.shortcuts[open]")' } 3000) "F1 did not open the shortcuts sheet"
    $n = Js $app 'document.querySelectorAll("dialog.shortcuts dt").length'
    Assert ($n -ge 15) "sheet lists only $n shortcuts"
    $null = Invoke-Cdp $app 'key' 'escape'
    Assert (Wait-Until { Js $app '!document.querySelector("dialog.shortcuts")' } 3000) "Esc did not close the sheet"
    $null = Invoke-Cdp $app 'key' 'ctrl+/'
    Assert (Wait-Until { Js $app '!!document.querySelector("dialog.shortcuts[open]")' } 3000) "Ctrl+/ did not open the sheet"
    $null = Invoke-Cdp $app 'key' 'escape'
    $null = Wait-Until { Js $app '!document.querySelector("dialog.shortcuts")' } 3000
    $item = Open-AppMenu $app 'Keyboard shortcuts'
    $item.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    Assert (Wait-Until { Js $app '!!document.querySelector("dialog.shortcuts[open]")' } 3000) "Menu > Keyboard shortcuts did not open the sheet"
    $null = Invoke-Cdp $app 'key' 'escape'
    $about = Open-AppMenu $app 'About SuzuriMD'
    $about.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    $text = $null
    $deadline = (Get-Date).AddSeconds(5)
    do {
      $t = @(Find-InApp $app (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Text)) -All |
        ForEach-Object { $_.Current.Name } | Where-Object { $_ -like 'SuzuriMD 1*' })
      if ($t.Count) { $text = $t[0] } else { Start-Sleep -Milliseconds 200 }
    } until ($text -or (Get-Date) -gt $deadline)
    Assert ($text -and $text -like '*works offline*') "About: no version / offline text ($text)"
    $ok = Find-InApp $app (ByName 'OK')
    if ($ok) { $ok.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() }
    "welcome row names Open; F1 / Ctrl+/ / menu open the sheet ($n shortcuts), Esc closes; About: '$(($text -split "`n")[0])'"
  } finally { Stop-App $app }
}
Check 'words-61' {
  # Task 61: words a beginner understands. The menu has plain names (no "Strict Math (MathJax)", "Reopen with
  # encoding...", "Trusted folders...", "Clear review history...", "Copy for Office"); every visible button in the page
  # either says what it does in words or has a tooltip (an icon or a lone "x" needs one).
  $app = Start-App $Exe $Run "$Run\syntax.md"
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    $null = Js $app "window.HybridWebView.SendRawMessage(JSON.stringify({ kind: 'doc-link', data: 'links.md' })); true"
    $null = Wait-Until { (Js $app 'document.querySelectorAll(".tab").length') -eq 2 } 5000
    if (Js $app 'document.querySelector("nav.outline")?.hidden !== false') { $null = Invoke-Cdp $app 'key' 'ctrl+shift+o' }
    if (Js $app 'document.querySelector("nav.related").hidden') { $null = Invoke-Cdp $app 'key' 'ctrl+shift+f' }
    $null = Invoke-Cdp $app 'key' 'ctrl+f'; Start-Sleep -Milliseconds 800
    $bad = Js $app 'JSON.stringify([...document.querySelectorAll("button")].filter(b => b.getClientRects().length && getComputedStyle(b).visibility !== "hidden").filter(b => !/[\p{L}\p{N}]/u.test(b.textContent) && !(b.title || "").trim()).map(b => b.className + " [" + b.textContent.trim() + "]"))'
    $badList = @($bad | ConvertFrom-Json | ForEach-Object { $_ })
    $count = Js $app '[...document.querySelectorAll("button")].filter(b => b.getClientRects().length).length'
    Assert ($badList.Count -eq 0) "buttons with neither words nor a tooltip: $($badList -join ', ')"
    $null = Invoke-Cdp $app 'key' 'escape'
    foreach ($name in @(([char]0x2026 | ForEach-Object { "Fix garbled text$_" }), 'Copy for Word / Outlook', 'Math: exact layout (slower)')) {
      $null = Open-AppMenu $app $name   # throws when missing
    }
    foreach ($old in @('Strict Math (MathJax)', ('Reopen with encoding' + [char]0x2026), ('Trusted folders' + [char]0x2026), ('Clear review history' + [char]0x2026), 'Copy for Office')) {
      Assert (-not (Find-InApp $app (ByName $old))) "old menu name still there: $old"
    }
    "menu: plain names, none of the old ones; $count visible buttons, every one with words or a tooltip (outline, related, find, tabs open)"
  } finally { $null = Js $app 'localStorage.setItem("mdv.related", "0"); localStorage.removeItem("mdv.outline"); true'; Stop-App $app }
}
Check 'recent-62' {
  # Task 62: two README.md from different folders are told apart on the welcome screen (shortest distinguishing folder,
  # full path as tooltip); x removes one entry (persisted across a restart); Clear list empties it.
  $utf8 = New-Object Text.UTF8Encoding $false
  foreach ($d in 'r62\alpha\docs', 'r62\beta\docs') { New-Item -ItemType Directory "$Run\$d" -Force | Out-Null; [IO.File]::WriteAllText("$Run\$d\README.md", "# $d`n", $utf8) }
  $a = "$Run\r62\alpha\docs\README.md"; $b = "$Run\r62\beta\docs\README.md"
  foreach ($f in $a, $b) { $app = Start-App $Exe $Run $f; try { $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000 } finally { Stop-App $app } }
  $row = { param($p) '(() => { const b = [...document.querySelectorAll(".recent-item")].find(x => x.title === ' + (ConvertTo-Json $p) + '); return b ? b.querySelector(".recent-folder")?.textContent ?? "" : null; })()' }
  $app = Start-App $Exe $Run
  try {
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .recent-item")' } 15000) "no recent list on the welcome screen"
    $fa = Js $app (& $row $a); $fb = Js $app (& $row $b)
    Assert ($fa -and $fb -and $fa -ne $fb -and $fa -like '*alpha*docs' -and $fb -like '*beta*docs') "same-named files not told apart: '$fa' vs '$fb'"
    $null = Js $app ('[...document.querySelectorAll(".recent li")].find(li => li.querySelector(".recent-item").title === ' + (ConvertTo-Json $a) + ').querySelector(".recent-remove").click(); true')
    Assert (Wait-Until { (Js $app (& $row $a)) -eq $null } 5000) "x did not remove the entry"
    Assert ($null -ne (Js $app (& $row $b))) "x removed the wrong entry"
  } finally { Stop-App $app }
  $app = Start-App $Exe $Run
  try {
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .recent-item")' } 15000) "no recent list after restart"
    Assert ($null -eq (Js $app (& $row $a))) "the removed entry came back after a restart"
    $null = Js $app 'document.querySelector(".recent-clear").click(); true'
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .welcome") && !document.querySelector("#doc .recent-item")' } 5000) "Clear list did not empty the list"
    "'$fa' vs '$fb' for two README.md; x removes one (kept after restart); Clear list empties it"
  } finally { Stop-App $app }
}
Check 'words-63' {
  # Task 63: an agent rewrites one word of a paragraph, one list item and one table cell while the file is open: only
  # those words are marked (new underlined, old struck beside it), no ghost for them; find doesn't see the old words;
  # "Hide removed words" hides them.
  $utf8 = New-Object Text.UTF8Encoding $false
  $v1 = "# Plan`n`nMove the nightly export to the job queue without changing its output.`n`n- freeze the format`n- port the job`n`n| Step | Owner |`n|---|---|`n| port | Ana |`n"
  $v2 = "# Plan`n`nMove the nightly export to the job queue without changing its format.`n`n- freeze the format`n- port the job carefully`n`n| Step | Owner |`n|---|---|`n| port | Ben |`n"
  [IO.File]::WriteAllText("$Run\words63.md", $v1, $utf8)
  $app = Start-App $Exe $Run "$Run\words63.md"
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    Start-Sleep -Milliseconds 800
    [IO.File]::WriteAllText("$Run\words63.md", $v2, $utf8)
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc ins.rv-ins")' } 10000) "no word marks after the rewrite"
    Start-Sleep -Milliseconds 500
    $m = (Js $app 'JSON.stringify({ ins: [...document.querySelectorAll("#doc ins.rv-ins")].map(e => e.textContent), del: [...document.querySelectorAll("#doc .rv-del")].map(e => e.textContent), ghosts: document.querySelectorAll("#doc .review-deleted").length })') | ConvertFrom-Json
    Assert ((@($m.ins) -join '|') -eq 'format|carefully|Ben' -and (@($m.del) -join '|') -eq 'output|Ana' -and $m.ghosts -eq 0) "marks: $($m | ConvertTo-Json -Compress)"
    $null = Invoke-Cdp $app 'key' 'ctrl+f'
    $hits = { param($q) Js $app ('(() => { const i = document.querySelector(".find-bar input"); i.value = ' + (ConvertTo-Json $q) + '; i.dispatchEvent(new Event("input")); return CSS.highlights.get("find")?.size ?? 0; })()') }
    $old = & $hits 'output'; $new = & $hits 'format'
    Assert ($old -eq 0 -and $new -eq 2) "find: 'output' (struck) $old hits, 'format' $new hits (expected 0 and 2)"
    $null = Invoke-Cdp $app 'key' 'escape'
    $shots = Join-Path $Repo 'tools\design\out\task63'; New-Item -ItemType Directory $shots -Force | Out-Null
    $null = Invoke-Cdp $app 'shot' "$shots\words-light.png|1280x800 light"
    $null = Invoke-Cdp $app 'shot' "$shots\words-dark.png|1280x800 dark"
    $null = Js $app 'document.querySelector(".review-words").click(); true'
    Assert ((Js $app '[...document.querySelectorAll("#doc .rv-del")].every(e => e.getClientRects().length === 0)') -eq $true) "Hide removed words did not hide them"
  } finally { Stop-App $app }
  # Struck words take room: a paragraph above the screen that grows must not move what the reader is looking at.
  $paras = (1..40 | ForEach-Object { "Paragraph $_ says something ordinary about the migration and its schedule for the team." }) -join "`n`n"
  [IO.File]::WriteAllText("$Run\words63b.md", "# Long`n`n$paras`n", $utf8)
  $app = Start-App $Exe $Run "$Run\words63b.md"
  try {
    $null = Wait-Until { (Js $app 'document.querySelectorAll("#doc .md-block").length') -gt 40 } 15000
    $null = Js $app '(() => { [...document.querySelectorAll("#doc .md-block")][30].scrollIntoView(); scrollBy(0, -40); return true; })()'
    Start-Sleep -Milliseconds 600
    $pos = '(() => { const b = [...document.querySelectorAll("#doc .md-block")].find((x) => x.textContent.includes("Paragraph 31 ")); return Math.round(b.getBoundingClientRect().top); })()'
    $before = Js $app $pos
    $grown = "Paragraph 2 says something quite unusual and rather extraordinary about the migration and its schedule for everyone."
    [IO.File]::WriteAllText("$Run\words63b.md", "# Long`n`n" + $paras.Replace("Paragraph 2 says something ordinary about the migration and its schedule for the team.", $grown) + "`n", $utf8)
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc ins.rv-ins")' } 10000) "no word marks in the long document"
    Start-Sleep -Milliseconds 600
    $after = Js $app $pos
    Assert ([math]::Abs($after - $before) -le 2) "the reader's place moved when a paragraph above got word marks: $before -> $after"
  } finally { Stop-App $app }
  "format / carefully / Ben marked, output / Ana struck, no ghost; find skips struck words; hide toggle works; place held when a paragraph above grows"
}
Check 'code-64' {
  # Task 64: an agent changes one line of a highlighted TypeScript block while it's open: that line is painted
  # (CSS highlight), the old line sits struck right above it, the head says "+1 -1", Copy copies the new code only.
  $utf8 = New-Object Text.UTF8Encoding $false
  $fence = { param($b) "# Code`n`n" + '```ts' + "`nconst a = 1;`nconst b = $b;`nconst c = a + b;`nconsole.log(c);`n" + '```' + "`n" }
  [IO.File]::WriteAllText("$Run\code64.md", (& $fence '2'), $utf8)
  $app = Start-App $Exe $Run "$Run\code64.md"
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc .code-block span.tok-keyword")' } 15000
    Start-Sleep -Milliseconds 600
    [IO.File]::WriteAllText("$Run\code64.md", (& $fence '20'), $utf8)
    Assert (Wait-Until { (Js $app '(CSS.highlights.get("rv-code-add")?.size ?? 0)') -eq 1 } 10000) "no painted added line"
    Start-Sleep -Milliseconds 300
    $r = (Js $app 'JSON.stringify({ added: [...CSS.highlights.get("rv-code-add")].map(r => r.toString()), gone: [...document.querySelectorAll("#doc .rv-del-line")].map(e => e.textContent), sum: document.querySelector("#doc .rv-code-sum")?.textContent, ghosts: document.querySelectorAll("#doc .review-deleted").length, highlighted: !!document.querySelector("#doc code span.tok-keyword") })') | ConvertFrom-Json
    Assert ((@($r.added) -join '|') -eq 'const b = 20;' -and (@($r.gone) -join '|') -eq "const b = 2;`n" -and $r.sum -eq ('+1 ' + [char]0x2212 + '1') -and $r.ghosts -eq 0 -and $r.highlighted) "code marks: $($r | ConvertTo-Json -Compress)"
    $null = Js $app 'window.__sent = []; window.HybridWebView.SendRawMessage = (m) => window.__sent.push(JSON.parse(m)); document.querySelector("#doc .code-copy").click(); true'
    $copied = Js $app 'window.__sent.find((m) => m.kind === "copy-text")?.data ?? ""'
    Assert ($copied -eq "const a = 1;`nconst b = 20;`nconst c = a + b;`nconsole.log(c);`n") "Copy took the struck line too: '$copied'"
    $shots = Join-Path $Repo 'tools\design\out\task64'; New-Item -ItemType Directory $shots -Force | Out-Null
    $null = Invoke-Cdp $app 'shot' "$shots\code-light.png|1280x800 light"
    $null = Invoke-Cdp $app 'shot' "$shots\code-dark.png|1280x800 dark"
    "1 line painted, the old one struck above it, '+1 -1', Copy = new code only, highlighting intact"
  } finally { Stop-App $app }
}
Check 'versions-65' {
  # Task 65: an agent writes a file three times while it's open. The change list says "Version 4 of 4"; comparing with
  # "the write before this one" marks only the last write's change; an earlier version or "what you last read" marks
  # all three. Memory only.
  $utf8 = New-Object Text.UTF8Encoding $false
  $doc = "$Run\versions65.md"
  $text = @{ a = 'Alpha says one thing.'; b = 'Beta says another thing.'; c = 'Gamma says a third thing.' }
  $write = { [IO.File]::WriteAllText($doc, "# Versions`n`n$($text.a)`n`n$($text.b)`n`n$($text.c)`n", $utf8) }
  & $write
  $app = Start-App $Exe $Run $doc
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    if (Js $app 'document.querySelector("nav.related").hidden') { $null = Invoke-Cdp $app 'key' 'ctrl+shift+f' }
    Start-Sleep -Milliseconds 700
    foreach ($k in 'a', 'b', 'c') {
      $text[$k] = $text[$k].Replace('says', 'now says')
      & $write
      Assert (Wait-Until { (Js $app ('document.querySelector("#doc").textContent.includes(' + (ConvertTo-Json $text[$k]) + ')')) -eq $true } 8000) "write $k not shown"
      Start-Sleep -Milliseconds 700
    }
    Assert (Wait-Until { (Js $app 'document.querySelector(".versions-now")?.textContent ?? ""') -like 'Version 4 of 4*' } 5000) "no 'Version 4 of 4': $(Js $app 'document.querySelector(".versions-now")?.textContent ?? "none"')"
    $marked = '[...document.querySelectorAll("#doc ins.rv-ins")].map((e) => e.closest(".md-block").textContent.trim().split(" ")[0]).join(",")'
    $pick = { param($v) Js $app ('(() => { const s = document.querySelector(".versions-pick"); s.value = ' + $v + '; s.dispatchEvent(new Event("change")); return true; })()') }
    Assert ((Js $app $marked) -eq 'Alpha,Beta,Gamma') "since last read: $(Js $app $marked)"
    $null = & $pick '"last"'
    Assert (Wait-Until { (Js $app $marked) -eq 'Gamma' } 3000) "last write only: $(Js $app $marked)"
    Assert ((Js $app 'document.querySelector("#doc .review-bar span").textContent') -like 'Since the write before*') "the pill doesn't name the comparison"
    $null = & $pick 's.options[3].value'   # version 2 (after the first write): the last two writes
    Assert (Wait-Until { (Js $app $marked) -eq 'Beta,Gamma' } 3000) "since version 2: $(Js $app $marked)"
    $null = & $pick '"read"'
    Assert (Wait-Until { (Js $app $marked) -eq 'Alpha,Beta,Gamma' } 3000) "back to last read: $(Js $app $marked)"
    "4 versions; last write -> Gamma only; since version 2 -> Beta, Gamma; since last read -> all three"
  } finally { $null = Js $app 'localStorage.setItem("mdv.related", "0"); true'; Stop-App $app }
}
Check 'seen-66' {
  # Task 66: review change by change. F7 puts the focus on a change, Space ticks it off and goes on; the list's check
  # does the same; the pill counts "n of 3 seen" and, all seen, highlights Mark as read; a change edited again is new
  # again; the ticks are stored beside the baseline (seen.json in the test's data folder).
  $utf8 = New-Object Text.UTF8Encoding $false
  $doc = "$Run\seen66.md"
  $p = @('Alpha keeps its first wording here.', 'Beta keeps its first wording here.', 'Gamma keeps its first wording here.')
  $write = { [IO.File]::WriteAllText($doc, "# Seen`n`n$($p[0])`n`n$($p[1])`n`n$($p[2])`n", $utf8) }
  & $write
  $app = Start-App $Exe $Run $doc
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    if (Js $app 'document.querySelector("nav.related").hidden') { $null = Invoke-Cdp $app 'key' 'ctrl+shift+f' }
    Start-Sleep -Milliseconds 700
    for ($i = 0; $i -lt 3; $i++) { $p[$i] = $p[$i].Replace('first', 'second') }
    & $write
    Assert (Wait-Until { (Js $app 'document.querySelectorAll("#doc .review-changed").length') -eq 3 } 8000) "three changes not marked"
    # (F7 from the top would start at the first change below the reading line - here the last one: Task 43's rule.)
    $null = Js $app 'document.querySelector(".rel-changes .change").click(); true'; Start-Sleep -Milliseconds 500
    $null = Invoke-Cdp $app 'key' 'space'; Start-Sleep -Milliseconds 500
    $null = Invoke-Cdp $app 'key' 'space'; Start-Sleep -Milliseconds 500
    $count = { Js $app 'document.querySelector("#doc .review-seen-count")?.textContent ?? ""' }
    Assert ((& $count) -eq '2 of 3 seen') "after the first change, Space, Space: '$(& $count)'"
    Assert ((Js $app 'document.querySelectorAll("#doc .md-block.review-seen").length') -eq 2) "seen blocks not faded"
    $null = Js $app '[...document.querySelectorAll(".rel-changes .change-seen")].find((b) => b.getAttribute("aria-pressed") === "false").click(); true'
    Assert (Wait-Until { (& $count) -eq '3 of 3 seen' -and (Js $app 'document.querySelector("#doc .review-bar").classList.contains("all-seen")') } 3000) "all seen not shown: '$(& $count)'"
    $stored = Get-ChildItem "$Run\data\review" -Filter *.seen.json -ErrorAction SilentlyContinue
    Assert ($stored.Count -eq 1 -and (Get-Content $stored[0].FullName -Raw) -match '^\[".+",".+",".+"\]$') "seen not stored beside the baseline"
    $p[1] = $p[1].Replace('second', 'third')
    & $write
    Assert (Wait-Until { (& $count) -eq '2 of 3 seen' } 8000) "a change edited again stayed seen: '$(& $count)'"
    "first change + Space x2 -> 2 of 3 seen (faded); list check -> all seen, Mark as read highlighted; stored beside the baseline; re-edited -> new again"
  } finally { $null = Js $app 'localStorage.setItem("mdv.related", "0"); true'; Stop-App $app }
}
Check 'changed-files-67' {
  # Task 67: while plan.md is open, an agent writes three other files in its folder: b.md (read earlier in the app, so
  # it has a baseline -> "+1 -1"), a.md and c.md (never read -> "new to you"). The related panel lists them newest first;
  # Ctrl+F7 opens the newest; once read, a file leaves the list.
  $utf8 = New-Object Text.UTF8Encoding $false
  $dir = "$Run\p67"; New-Item -ItemType Directory $dir -Force | Out-Null
  [IO.File]::WriteAllText("$dir\plan.md", "# Plan`n`nSee [b](b.md).`n", $utf8)
  foreach ($n in 'a', 'b', 'c') { [IO.File]::WriteAllText("$dir\$n.md", "# $n`n`nfirst version`n", $utf8) }
  $app = Start-App $Exe $Run "$dir\plan.md"
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    if (Js $app 'document.querySelector("nav.related").hidden') { $null = Invoke-Cdp $app 'key' 'ctrl+shift+f' }
    # Read b.md in the app (open, then close: leaving counts as read -> a baseline).
    $null = Js $app "window.HybridWebView.SendRawMessage(JSON.stringify({ kind: 'doc-link', data: 'b.md' })); true"
    Assert (Wait-Until { (Js $app 'document.querySelector("#doc h1")?.textContent') -eq 'b' } 5000) "b.md did not open"
    $null = Invoke-Cdp $app 'key' 'ctrl+w'
    Assert (Wait-Until { (Js $app 'document.querySelector("#doc h1")?.textContent') -eq 'Plan' } 5000) "back to plan.md failed"
    foreach ($n in 'a', 'b', 'c') { [IO.File]::WriteAllText("$dir\$n.md", "# $n`n`nsecond version`n", $utf8); Start-Sleep -Milliseconds 400 }
    $rows = 'JSON.stringify([...document.querySelectorAll(".rel-changed button.rel")].map((b) => b.childNodes[b.childNodes.length - 2]?.textContent + "|" + (b.querySelector(".rel-detail")?.textContent ?? "")))'
    Assert (Wait-Until { (Js $app 'document.querySelectorAll(".rel-changed button.rel").length') -eq 3 } 8000) "changed files not listed: $(Js $app $rows)"
    $list = @((Js $app $rows) | ConvertFrom-Json | ForEach-Object { $_ })
    Assert (($list -join ',') -eq ('c.md|new to you,b.md|+1 ' + [char]0x2212 + '1,a.md|new to you')) "changed files: $($list -join ', ')"
    Assert ((Js $app 'document.querySelector(".rel-changed h2").textContent') -like 'Changed files*3') "no 'Changed files' heading"
    $null = Invoke-Cdp $app 'key' 'ctrl+f7'
    Assert (Wait-Until { (Js $app 'document.querySelector("#doc h1")?.textContent') -eq 'c' } 5000) "Ctrl+F7 did not open the newest changed file"
    $null = Invoke-Cdp $app 'key' 'ctrl+tab'   # leave c.md: it counts as read
    Assert (Wait-Until { -not ((Js $app $rows) -like '*c.md*') -and (Js $app 'document.querySelectorAll(".rel-changed button.rel").length') -eq 2 } 8000) "c.md still listed after reading it: $(Js $app $rows)"
    "c.md new / b.md +1 -1 / a.md new, newest first; Ctrl+F7 opens c.md; read -> off the list"
  } finally { $null = Js $app 'localStorage.setItem("mdv.related", "0"); true'; Stop-App $app }
}
Check 'only-68' {
  # Task 68: a long document (40 sections x 12 paragraphs) gets three edits while open. "Only changes" (pill / Ctrl+Shift+H)
  # leaves three short stretches with their headings and folds the rest; a fold opens on click; find opens the fold its
  # match is in; turning it off brings the whole document back with the reader on the same block.
  $utf8 = New-Object Text.UTF8Encoding $false
  $doc = "$Run\only68.md"
  $make = { param($edited) "# Long`n`n" + ((1..40 | ForEach-Object { $s = $_; "## Section $s`n`n" + ((1..12 | ForEach-Object { $n = $s * 100 + $_; if ($edited -contains $n) { "Paragraph $n has been rewritten by the agent with new words." } else { "Paragraph $n says something ordinary about the plan." } }) -join "`n`n") }) -join "`n`n") + "`n" }
  [IO.File]::WriteAllText($doc, (& $make @()), $utf8)
  $app = Start-App $Exe $Run $doc
  try {
    $null = Wait-Until { (Js $app 'document.querySelectorAll("#doc .md-block").length') -gt 500 } 20000
    Start-Sleep -Milliseconds 800
    [IO.File]::WriteAllText($doc, (& $make @(305, 1806, 3709)), $utf8)
    Assert (Wait-Until { (Js $app 'document.querySelectorAll("#doc .review-changed").length') -eq 3 } 10000) "three edits not marked"
    $null = Js $app 'document.querySelector("#doc .review-only").click(); true'
    $shown = 'JSON.stringify([...document.querySelectorAll("#doc .md-block:not(.rv-fold-hidden)")].map((b) => b.textContent.trim().split(" ").slice(0, 2).join(" ")))'
    $vis = @((Js $app $shown) | ConvertFrom-Json | ForEach-Object { $_ })
    Assert (($vis -join ',') -eq 'Section 3,Paragraph 304,Paragraph 305,Paragraph 306,Section 18,Paragraph 1805,Paragraph 1806,Paragraph 1807,Section 37,Paragraph 3708,Paragraph 3709,Paragraph 3710') "only changes shows: $($vis -join ', ')"
    Assert ((Js $app 'document.querySelector("#doc .review-only").getAttribute("aria-pressed")') -eq 'true') "pill button not pressed"
    $folds = Js $app 'document.querySelectorAll("#doc .rv-fold").length'
    $null = Js $app 'document.querySelectorAll("#doc .rv-fold")[1].click(); true'
    Assert ((Js $app 'document.querySelectorAll("#doc .rv-fold").length') -eq ($folds - 1)) "a fold did not open on click"
    $null = Invoke-Cdp $app 'key' 'ctrl+f'
    $null = Js $app 'const i = document.querySelector(".find-bar input"); i.value = "Paragraph 2512 "; i.dispatchEvent(new Event("input")); i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); true'
    Assert (Wait-Until { (Js $app '(() => { const b = [...document.querySelectorAll("#doc .md-block")].find((x) => x.textContent.includes("Paragraph 2512 ")); return !b.classList.contains("rv-fold-hidden") && b.getClientRects().length > 0; })()') -eq $true } 3000) "find did not open the fold of its match"
    $null = Invoke-Cdp $app 'key' 'escape'
    $null = Js $app '(() => { [...document.querySelectorAll("#doc .md-block")].find((x) => x.textContent.includes("Paragraph 1806")).scrollIntoView(); scrollBy(0, -30); return true; })()'
    Start-Sleep -Milliseconds 300
    $pos = '(() => Math.round([...document.querySelectorAll("#doc .md-block")].find((x) => x.textContent.includes("Paragraph 1806")).getBoundingClientRect().top))()'
    $before = Js $app $pos
    $null = Invoke-Cdp $app 'key' 'ctrl+shift+h'
    Start-Sleep -Milliseconds 300
    Assert ((Js $app 'document.querySelectorAll("#doc .rv-fold-hidden, #doc .rv-fold").length') -eq 0) "Ctrl+Shift+H did not bring the whole document back"
    $after = Js $app $pos
    Assert ([math]::Abs($after - $before) -le 2) "position lost leaving only-changes: $before -> $after"
    "3 edits in 480 paragraphs -> 3 stretches with headings ($folds folds); fold opens; find opens its fold; off -> all back, place kept"
  } finally { Stop-App $app }
}
Check 'moved-69' {
  # Task 69: an agent moves a paragraph from "Risks" to "Steps" (and edits a word in it) while the file is open: one move
  # (double bar, "Moved from Risks", word marks), a margin marker where it was that goes there, no removal ghost, the
  # change list says "moved", the pill counts it.
  $utf8 = New-Object Text.UTF8Encoding $false
  $doc = "$Run\moved69.md"
  $p = 'The old scheduler retries silently, so the port must add explicit retries.'
  $v1 = "# Plan`n`n## Steps`n`nFreeze the format first.`n`nPort the job next.`n`n## Risks`n`n$p`n`nThe queue may be slow at night.`n"
  $v2 = "# Plan`n`n## Steps`n`nFreeze the format first.`n`nPort the job next.`n`n$($p.Replace('silently', 'quietly'))`n`n## Risks`n`nThe queue may be slow at night.`n"
  [IO.File]::WriteAllText($doc, $v1, $utf8)
  $app = Start-App $Exe $Run $doc
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    if (Js $app 'document.querySelector("nav.related").hidden') { $null = Invoke-Cdp $app 'key' 'ctrl+shift+f' }
    Start-Sleep -Milliseconds 700
    [IO.File]::WriteAllText($doc, $v2, $utf8)
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .review-moved")' } 8000) "no moved block"
    Start-Sleep -Milliseconds 400
    $r = (Js $app 'JSON.stringify({ title: document.querySelector("#doc .review-moved").title, ins: [...document.querySelectorAll("#doc .review-moved ins.rv-ins")].map(e => e.textContent), marker: document.querySelector("#doc .review-moved-from")?.getAttribute("aria-label"), ghosts: document.querySelectorAll("#doc .review-deleted").length, others: document.querySelectorAll("#doc .review-added, #doc .review-changed").length, pill: document.querySelector("#doc .review-bar span").textContent, list: [...document.querySelectorAll(".rel-changes .change")].map(b => b.className) })') | ConvertFrom-Json
    Assert ($r.title -eq ('Moved from ' + [char]0x201C + 'Risks' + [char]0x201D) -and (@($r.ins) -join '|') -eq 'quietly' -and $r.marker -eq ('Moved to ' + [char]0x201C + 'Steps' + [char]0x201D) -and $r.ghosts -eq 0 -and $r.others -eq 0 -and $r.pill -like '*1 moved*' -and (@($r.list) -join ' ') -like '*change-moved*') "move review: $($r | ConvertTo-Json -Compress)"
    $null = Js $app 'scrollTo(0, document.body.scrollHeight); document.querySelector("#doc .review-moved-from").click(); true'
    Assert (Wait-Until { (Js $app 'document.activeElement?.classList.contains("review-moved") ?? false') -eq $true } 3000) "the marker didn't go to the moved block"
    $shots = Join-Path $Repo 'tools\design\out\task69'; New-Item -ItemType Directory $shots -Force | Out-Null
    $null = Js $app 'scrollTo(0, 0); true'; Start-Sleep -Milliseconds 400
    $null = Invoke-Cdp $app 'shot' "$shots\moved-light.png|1440x900 light"
    "1 move (from Risks, 'quietly' marked), marker -> moved block, no ghost, 'moved' in list and pill"
  } finally { $null = Js $app 'localStorage.setItem("mdv.related", "0"); true'; Stop-App $app }
}
Check 'sections-70' {
  # Task 70: three edits in "Install" and one in "Usage": the outline shows 3 beside Install and 1 beside Usage
  # (spoken "Install, 3 changes"), the change list groups its entries under those headings.
  $utf8 = New-Object Text.UTF8Encoding $false
  $doc = "$Run\sections70.md"
  $v1 = "# Guide`n`n## Install`n`nStep one is plain.`n`nStep two is plain.`n`nStep three is plain.`n`n## Usage`n`nRun the tool.`n`n## Notes`n`nNothing here.`n"
  $v2 = $v1.Replace('one is plain', 'one is now clearer').Replace('two is plain', 'two is now clearer').Replace('three is plain', 'three is now clearer').Replace('Run the tool.', 'Run the tool daily.')
  [IO.File]::WriteAllText($doc, $v1, $utf8)
  $app = Start-App $Exe $Run $doc
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    if (Js $app 'document.querySelector("nav.outline")?.hidden !== false') { $null = Invoke-Cdp $app 'key' 'ctrl+shift+o' }
    if (Js $app 'document.querySelector("nav.related").hidden') { $null = Invoke-Cdp $app 'key' 'ctrl+shift+f' }
    Start-Sleep -Milliseconds 700
    [IO.File]::WriteAllText($doc, $v2, $utf8)
    $badges = 'JSON.stringify([...document.querySelectorAll(".outline .ol-changes")].map((b) => b.previousElementSibling.textContent + ":" + b.textContent))'
    Assert (Wait-Until { (Js $app $badges) -eq '["Install:3","Usage:1"]' } 8000) "outline counts: $(Js $app $badges)"
    $label = Js $app '[...document.querySelectorAll(".outline a")].find((a) => a.textContent === "Install").getAttribute("aria-label")'
    Assert ($label -eq 'Install, 3 changes') "spoken label: $label"
    $groups = Js $app 'JSON.stringify([...document.querySelectorAll(".rel-changes .change-section")].map((e) => e.textContent))'
    Assert ($groups -eq '["Install","Usage"]') "change list groups: $groups"
    $shots = Join-Path $Repo 'tools\design\out\task70'; New-Item -ItemType Directory $shots -Force | Out-Null
    $null = Invoke-Cdp $app 'shot' "$shots\sections-light.png|1440x900 light"
    "outline Install 3 / Usage 1 ('Install, 3 changes'); change list grouped under Install, Usage"
  } finally { $null = Js $app 'localStorage.setItem("mdv.related", "0"); localStorage.removeItem("mdv.outline"); true'; Stop-App $app }
}
Check 'sbs-71' {
  # Task 71: after an agent's edit (one paragraph changed, one removed, one added), "Side by side" shows the compared
  # text left and the document right, rows aligned (same top per row: one scroll), word marks both sides; no sideways
  # scroll at 1280 px and at 200 %; Esc returns.
  $utf8 = New-Object Text.UTF8Encoding $false
  $doc = "$Run\sbs71.md"
  $v1 = "# Plan`n`nKeep the old scheduler running for a week.`n`nThis paragraph will be removed.`n`nUnchanged tail paragraph.`n"
  $v2 = "# Plan`n`nKeep the old scheduler running for two weeks.`n`nUnchanged tail paragraph.`n`nA new closing paragraph.`n"
  [IO.File]::WriteAllText($doc, $v1, $utf8)
  $app = Start-App $Exe $Run $doc
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    Start-Sleep -Milliseconds 700
    [IO.File]::WriteAllText($doc, $v2, $utf8)
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .review-sbs")' } 8000) "no Side by side in the pill"
    $null = Js $app 'document.querySelector("#doc .review-sbs").click(); true'
    Assert (Wait-Until { Js $app '!!document.querySelector(".sbs")' } 3000) "side by side did not open"
    $r = (Js $app 'JSON.stringify({ kinds: [...document.querySelectorAll(".sbs-row")].map(r => r.className.replace("sbs-row sbs-", "")), right: document.querySelector(".sbs-changed .sbs-right ins.rv-ins")?.textContent, left: document.querySelector(".sbs-changed .sbs-left ins.rv-ins")?.textContent, aligned: [...document.querySelectorAll(".sbs-row")].every(r => { const c = r.querySelectorAll(".sbs-cell"); return Math.abs(c[0].getBoundingClientRect().top - c[1].getBoundingClientRect().top) < 1; }), sideways: document.querySelector(".sbs").scrollWidth - document.querySelector(".sbs").clientWidth })') | ConvertFrom-Json
    Assert ((@($r.kinds) -join ',') -eq 'same,changed,removed,same,added' -and $r.right -eq 'two weeks' -and $r.left -eq 'a week' -and $r.aligned -and $r.sideways -le 1) "side by side: $($r | ConvertTo-Json -Compress)"
    $shots = Join-Path $Repo 'tools\design\out\task71'; New-Item -ItemType Directory $shots -Force | Out-Null
    $null = Invoke-Cdp $app 'shot' "$shots\sbs-1280.png|1280x800 light"
    foreach ($i in 1..5) { $null = Invoke-Cdp $app 'key' 'ctrl+=' }
    Start-Sleep -Milliseconds 400
    $wide = Js $app 'document.querySelector(".sbs").scrollWidth - document.querySelector(".sbs").clientWidth'
    $null = Invoke-Cdp $app 'shot' "$shots\sbs-200.png|1280x800 light"
    Assert ($wide -le 1) "200 %: side by side scrolls sideways by $wide px"
    $null = Invoke-Cdp $app 'key' 'ctrl+0'
    $null = Invoke-Cdp $app 'key' 'escape'
    Assert (Wait-Until { -not (Js $app '!!document.querySelector(".sbs")') } 3000) "Esc did not close side by side"
    "rows same/changed/removed/same/added, aligned; 'two weeks' new right, 'a week' struck left; no sideways scroll at 1280 px / 200 %; Esc"
  } finally { $null = Js $app 'localStorage.removeItem("mdv.zoom"); true'; Stop-App $app }
}
Check 'copy-changes-72' {
  # Task 72: "Copy changes" hands the review on as text: sections, kinds, exact lines in a CRLF file, word changes as
  # ~~old~~ **new**, removed text quoted. (The text the page hands the host is compared; the host only puts it on the
  # clipboard, as for every other copy - copy-17 covers that path.)
  $utf8 = New-Object Text.UTF8Encoding $false
  $doc = "$Run\copy72.md"
  $v1 = (@('# Plan', '', '## Steps', '', 'Keep the old scheduler for a week.', '', 'Middle stays.', '', 'This paragraph goes away.', '', '## Risks', '', 'Queues may be slow.', '') -join "`r`n")
  $v2 = (@('# Plan', '', '## Steps', '', 'Keep the old scheduler for two weeks.', '', 'Middle stays.', '', '## Risks', '', 'Queues may be slow.', '', 'A brand new risk appears here.', '') -join "`r`n")
  [IO.File]::WriteAllText($doc, $v1, $utf8)
  $app = Start-App $Exe $Run $doc
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    if (Js $app 'document.querySelector("nav.related").hidden') { $null = Invoke-Cdp $app 'key' 'ctrl+shift+f' }
    Start-Sleep -Milliseconds 700
    [IO.File]::WriteAllText($doc, $v2, $utf8)
    Assert (Wait-Until { Js $app '!!document.querySelector(".rel-changes .copy-changes")' } 8000) "no Copy changes button"
    $null = Js $app 'window.__sent = []; window.HybridWebView.SendRawMessage = (m) => window.__sent.push(JSON.parse(m)); document.querySelector(".rel-changes .copy-changes").click(); true'
    $text = Js $app 'window.__sent.find((m) => m.kind === "copy-text")?.data ?? ""'
    $expected = (@("Changes in $doc (since you last read): 3 changes", '', '## Steps', '', '1. Changed (line 5)', '   Keep the old scheduler for ~~a week~~ **two weeks**.', '', '2. Removed (was line 9)', '> This paragraph goes away.', '', '## Risks', '', '3. New (line 13)', '> A brand new risk appears here.', '') -join "`n")
    Assert ($text -ceq $expected) "copied text differs:`n$text`n--- expected ---`n$expected"
    "3 changes under Steps / Risks, lines 5 / was 9 / 13 (CRLF), ~~a week~~ **two weeks**, removed text quoted"
  } finally { $null = Js $app 'localStorage.setItem("mdv.related", "0"); true'; Stop-App $app }
}
Check 'single-73' {
  # Task 73: one window. With a window open, a second launch "SuzuriMD.exe b.md" (same user, same data folder) hands
  # b.md over and exits - b.md opens as a tab in the first window; a launch with no file just exits. A launch with
  # another data folder (as every test run has) stays a window of its own.
  $utf8 = New-Object Text.UTF8Encoding $false
  [IO.File]::WriteAllText("$Run\single-a.md", "# A`n", $utf8)
  [IO.File]::WriteAllText("$Run\single-b.md", "# B`n", $utf8)
  $launch = { param([string]$file, [string]$data)
    $env:MDV_DATA_DIR = $data; $env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $Run "wv2-profile"; $env:MDV_EDITOR = Join-Path $env:SystemRoot "System32\notepad.exe"
    try { if ($file) { Start-Process $Exe -ArgumentList "`"$file`"" -PassThru } else { Start-Process $Exe -PassThru } }
    finally { Remove-Item Env:MDV_DATA_DIR, Env:WEBVIEW2_USER_DATA_FOLDER, Env:MDV_EDITOR -ErrorAction SilentlyContinue }
  }
  $app = Start-App $Exe $Run "$Run\single-a.md"
  $other = $null
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    Start-Sleep -Milliseconds 800
    $second = & $launch "$Run\single-b.md" "$Run\data"
    Assert ($second.WaitForExit(10000)) "the second launch did not exit (it should hand over and leave)"
    Assert ($second.ExitCode -eq 0) "second launch exit code $($second.ExitCode)"
    Assert (Wait-Until { (Js $app 'document.querySelector("#doc h1")?.textContent') -eq 'B' } 5000) "b.md did not open in the first window"
    Assert ((Js $app 'document.querySelectorAll(".tab").length') -eq 2) "b.md not a second tab"
    $third = & $launch '' "$Run\data"
    Assert ($third.WaitForExit(10000) -and $third.ExitCode -eq 0) "a launch without a file did not just exit"
    Assert ((Js $app 'document.querySelectorAll(".tab").length') -eq 2) "a bare launch changed the tabs"
    $other = & $launch "$Run\single-b.md" "$Run\data-other"
    Start-Sleep -Seconds 4
    $other.Refresh()
    Assert (-not $other.HasExited -and $other.MainWindowHandle -ne 0) "a launch with another data folder handed over instead of opening its own window"
    "second launch -> tab B in the first window, exit 0; bare launch -> exit; another data folder -> its own window"
  } finally {
    if ($other -and -not $other.HasExited) { Stop-Process -Id $other.Id -Confirm:$false -ErrorAction SilentlyContinue }
    Stop-App $app
  }
}
Check 'colorblind-74' {
  # Task 74: every kind of change differs in shape, not only colour: new = solid bar + "+", changed = dashed bar,
  # removed = "-" marker, moved = double bar + arrow marker, words underlined / struck (computed styles); the pill's
  # tooltip and the shortcuts sheet explain them; screenshots under simulated deuteranopia / protanopia / tritanopia /
  # achromatopsia, light and dark, for review.
  $utf8 = New-Object Text.UTF8Encoding $false
  $doc = "$Run\cb74.md"
  $v1 = "# Plan`n`n## Steps`n`nFreeze the format first and record a run.`n`nUnchanged middle paragraph.`n`nThis paragraph will go away.`n`n## Risks`n`nThe old scheduler retries silently and the port must add retries.`n`nQueues may be slow.`n"
  $v2 = "# Plan`n`n## Steps`n`nFreeze the format first and record two runs.`n`nUnchanged middle paragraph.`n`nThe old scheduler retries silently and the port must add retries.`n`n## Risks`n`nQueues may be slow.`n`nA brand new risk paragraph.`n"
  [IO.File]::WriteAllText($doc, $v1, $utf8)
  $app = Start-App $Exe $Run $doc
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    Start-Sleep -Milliseconds 700
    [IO.File]::WriteAllText($doc, $v2, $utf8)
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .review-moved") && !!document.querySelector("#doc .review-added")' } 8000) "review kinds not all shown"
    Start-Sleep -Milliseconds 400
    $shape = (Js $app 'JSON.stringify((() => { const st = (sel, pseudo) => { const e = document.querySelector(sel); return e ? getComputedStyle(e, pseudo) : null; }; return {
      changed: st("#doc .md-block.review-changed")?.outlineStyle === "dashed",
      added: st("#doc .review-added-mark", "::before")?.content,
      removed: st("#doc .review-deleted > summary", "::before")?.content,
      moved: (st("#doc .md-block.review-moved")?.boxShadow.match(/px/g) ?? []).length >= 16,
      movedFrom: st("#doc .review-moved-from", "::before")?.content,
      ins: st("#doc ins.rv-ins")?.textDecorationLine, del: st("#doc .rv-del")?.textDecorationLine,
      legend: document.querySelector("#doc .review-bar span").title }; })())') | ConvertFrom-Json
    Assert ($shape.changed -and $shape.added -eq '"+"' -and $shape.removed -like '*' + [char]0x2212 + '*' -and $shape.moved -and $shape.movedFrom -like '*' + [char]0x21B7 + '*' -and $shape.ins -like '*underline*' -and $shape.del -like '*line-through*' -and $shape.legend -like '*dashed frame: changed*') "shapes: $($shape | ConvertTo-Json -Compress)"
    $shots = Join-Path $Repo 'tools\design\out\task74'; New-Item -ItemType Directory $shots -Force | Out-Null
    foreach ($scheme in 'light', 'dark') { foreach ($v in 'deuteranopia', 'protanopia', 'tritanopia', 'achromatopsia') { $null = Invoke-Cdp $app 'shot' "$shots\$v-$scheme.png|1280x800 $scheme $v" } }
    $null = Invoke-Cdp $app 'key' 'f1'
    Assert (Wait-Until { (Js $app '[...document.querySelectorAll("dialog.shortcuts h3")].some((h) => h.textContent === "Change marks")') -eq $true } 3000) "no legend on the shortcuts sheet"
    $null = Invoke-Cdp $app 'key' 'escape'
    "new +, changed dashed frame, removed -, moved double + arrow, words underline / strike; legend in the pill and on F1; 8 simulated-vision shots"
  } finally { Stop-App $app }
}
Check 'writing-75' {
  # Task 75: an agent streams a file - bursts of 12 writes, the 6th an empty file (truncate-then-write). The pill says
  # "Being written..." during the burst; the page never empties and never shows a flood of removals; one settled review
  # at the end with the final text.
  $utf8 = New-Object Text.UTF8Encoding $false
  $doc = "$Run\writing75.md"
  $base = "# Plan`n`n" + ((1..12 | ForEach-Object { "Paragraph $_ explains part of the plan in a sentence." }) -join "`n`n") + "`n"
  [IO.File]::WriteAllText($doc, $base, $utf8)
  $app = Start-App $Exe $Run $doc
  try {
    $null = Wait-Until { (Js $app 'document.querySelectorAll("#doc .md-block").length') -ge 13 } 15000
    Start-Sleep -Milliseconds 800
    $null = Js $app 'window.__w = { emptied: false, maxGhosts: 0, pill: false }; new MutationObserver(() => { const d = document.querySelector("#doc"); if (!d.querySelector(".md-block")) window.__w.emptied = true; window.__w.maxGhosts = Math.max(window.__w.maxGhosts, d.querySelectorAll(".review-deleted").length); if (document.querySelector(".writing-pill")) window.__w.pill = true; }).observe(document.body, { childList: true, subtree: true, characterData: true }); true'
    # Two bursts: 100 ms apart (the host's 150 ms debounce folds them into one reload), then 300 ms apart (an agent
    # writing in chunks: each reaches the page) - each with an empty write in the middle.
    $text = $base
    foreach ($gap in 100, 300) {
      for ($i = 1; $i -le 12; $i++) {
        if ($i -eq 6) { [IO.File]::WriteAllText($doc, "", $utf8) }
        else { $text = $text.Replace("Paragraph $i explains", "Paragraph $i now explains"); [IO.File]::WriteAllText($doc, $text + "`nWrite $gap-$i.`n", $utf8) }
        Start-Sleep -Milliseconds $gap
      }
      if ($gap -eq 100) { Start-Sleep -Milliseconds 2500; $text = $text.Replace('now explains', 'explains') }
    }
    Assert (Wait-Until { (Js $app '!document.querySelector(".writing-pill") && !!document.querySelector("#doc .review-bar")') -eq $true } 8000) "the review did not settle after the burst"
    $w = (Js $app 'JSON.stringify(window.__w)') | ConvertFrom-Json
    Assert ($w.pill) "no 'Being written' pill during the burst"
    Assert (-not $w.emptied) "the page went empty mid-burst (the empty write was shown)"
    Assert ($w.maxGhosts -le 1) "a flood of removals was shown mid-burst ($($w.maxGhosts) ghosts)"
    Assert ((Js $app 'document.querySelector("#doc").textContent.includes("Write 300-12.")') -eq $true) "the final text is not shown"
    # And a burst with no empty write: the pill comes from the writes alone (it once didn't: the count was reset).
    $null = Js $app 'window.__w.pill = false; true'
    foreach ($i in 1..4) { [IO.File]::WriteAllText($doc, $text + "`nChunk $i.`n", $utf8); Start-Sleep -Milliseconds 300 }
    $sawPill = Js $app 'window.__w.pill'
    Assert ($sawPill -eq $true) "no 'Being written' pill for a plain burst of writes"
    Assert (Wait-Until { (Js $app '!document.querySelector(".writing-pill") && !!document.querySelector("#doc .review-bar")') -eq $true } 8000) "the plain burst did not settle"
    "bursts of 12 at 100 ms (folded by the host) and 300 ms (writing pill), each with an empty write: never empty, no removal flood, settled review with the final text; a plain burst shows the pill too"
  } finally { Stop-App $app }
}
Check 'i18n-77' {
  # Task 77: started in Traditional Chinese (as Windows would pick), the page's chrome, the review and the native menu
  # speak it; ⋯ > Language > 简体中文 switches everything live (no reload: the session's versions survive), and
  # "Copy changes" follows the language.
  $utf8 = New-Object Text.UTF8Encoding $false
  $doc = "$Run\lang77.md"
  [IO.File]::WriteAllText($doc, "# Plan`n`n## Steps`n`nKeep the old scheduler for a week.`n`n## Risks`n`nQueues may be slow.`n", $utf8)
  $env:MDV_LANG_KEEP = '1'; $env:MDV_LANG = 'zh-TW'
  try { $app = Start-App $Exe $Run $doc } finally { Remove-Item Env:MDV_LANG_KEEP, Env:MDV_LANG -ErrorAction SilentlyContinue }
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    if (Js $app 'document.querySelector("nav.related").hidden') { $null = Invoke-Cdp $app 'key' 'ctrl+shift+f' }
    Start-Sleep -Milliseconds 700
    [IO.File]::WriteAllText($doc, "# Plan`n`n## Steps`n`nKeep the old scheduler for two weeks.`n`n## Risks`n`nQueues may be slow.`n", $utf8)
    Assert (Wait-Until { Js $app '!!document.querySelector(".review-bar")' } 8000) "no review after the rewrite"
    $tw = (Js $app 'JSON.stringify({ lang: document.documentElement.lang, outline: document.querySelector("nav.outline").getAttribute("aria-label"), related: document.querySelector("nav.related").getAttribute("aria-label"), bar: document.querySelector(".review-bar").textContent })') | ConvertFrom-Json
    Assert ($tw.lang -eq 'zh-TW' -and $tw.outline -eq ([string][char]0x5927 + [char]0x7DB1) -and $tw.bar -like ('*' + [char]0x6A19 + [char]0x70BA + [char]0x5DF2 + [char]0x8B80 + '*')) "zh-TW page: $($tw | ConvertTo-Json -Compress)"
    # the native menu: Traditional, with the language submenu still readable in English
    $sub = Open-AppMenu $app ([string][char]0x8A9E + [char]0x8A00 + ' (Language)')
    $sub.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Expand()
    $cn = [string][char]0x7B80 + [char]0x4F53 + [char]0x4E2D + [char]0x6587
    $item = $null; $deadline = (Get-Date).AddSeconds(4)
    do { Start-Sleep -Milliseconds 300; $item = Find-InApp $app (ByName $cn) } until ($item -or (Get-Date) -gt $deadline)
    Assert ($null -ne $item) "no 简体中文 in the Language submenu"
    $item.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    Assert (Wait-Until { (Js $app 'document.documentElement.lang') -eq 'zh-CN' } 10000) "the page did not switch to zh-CN"
    Start-Sleep -Milliseconds 500
    $cnPage = (Js $app 'JSON.stringify({ outline: document.querySelector("nav.outline").getAttribute("aria-label"), bar: document.querySelector(".review-bar")?.textContent ?? "", ins: document.querySelectorAll("#doc ins.rv-ins").length })') | ConvertFrom-Json
    Assert ($cnPage.outline -eq ([string][char]0x5927 + [char]0x7EB2) -and $cnPage.bar -like ('*' + [char]0x6807 + [char]0x4E3A + [char]0x5DF2 + [char]0x8BFB + '*') -and $cnPage.ins -ge 1) "zh-CN page after the switch: $($cnPage | ConvertTo-Json -Compress)"
    $null = Js $app 'window.__sent = []; window.HybridWebView.SendRawMessage = (m) => window.__sent.push(JSON.parse(m)); document.querySelector(".rel-changes .copy-changes").click(); true'
    $text = Js $app 'window.__sent.find((m) => m.kind === "copy-text")?.data ?? ""'
    Assert ($text -like ('*' + [char]0x7684 + [char]0x66F4 + [char]0x6539 + '*') -and $text -like '*~~a week~~ **two weeks***') "Copy changes is not in Simplified Chinese: $text"
    "zh-TW at start (page, review bar, native menu); ⋯ > Language > 简体中文 relabelled the page live with the review intact; Copy changes in zh-CN"
  } finally { $null = Js $app 'localStorage.setItem("mdv.related", "0"); true'; Stop-App $app }
}
Check 'i18n-ja' {
  # Japanese: Windows in Japanese starts SuzuriMD in Japanese (page chrome, the edit button, the native menu with
  # Language still readable in English).
  $doc = "$Run\ja.md"
  [IO.File]::WriteAllText($doc, "# Plan`n`n## Steps`n`ntext`n", (New-Object Text.UTF8Encoding $false))
  $env:MDV_LANG_KEEP = '1'; $env:MDV_LANG = 'ja'
  try { $app = Start-App $Exe $Run $doc } finally { Remove-Item Env:MDV_LANG_KEEP, Env:MDV_LANG -ErrorAction SilentlyContinue }
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    $ja = (Js $app 'JSON.stringify({ lang: document.documentElement.lang, outline: document.querySelector("nav.outline").getAttribute("aria-label"), edit: document.querySelector(".toggle-edit").textContent, font: getComputedStyle(document.querySelector(".toggle-edit")).fontFamily })') | ConvertFrom-Json
    $outline = [string][char]0x30A2 + [char]0x30A6 + [char]0x30C8 + [char]0x30E9 + [char]0x30A4 + [char]0x30F3   # アウトライン
    Assert ($ja.lang -eq 'ja' -and $ja.outline -eq $outline -and $ja.edit -eq ([string][char]0x7DE8 + [char]0x96C6) -and $ja.font -like '*Yu Gothic UI*') "ja page: $($ja | ConvertTo-Json -Compress)"
    $sub = Open-AppMenu $app ([string][char]0x8A00 + [char]0x8A9E + ' (Language)')   # 言語 (Language)
    $sub.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Expand()
    $item = $null; $deadline = (Get-Date).AddSeconds(4)
    $tick = [string][char]0x2713 + ' ' + [char]0x65E5 + [char]0x672C + [char]0x8A9E   # ✓ 日本語
    do { Start-Sleep -Milliseconds 300; $item = Find-InApp $app (ByName $tick) } until ($item -or (Get-Date) -gt $deadline)
    Assert ($null -ne $item) "no ticked 日本語 in the Language submenu"
    $null = Invoke-Cdp $app 'key' 'escape'
    "ja at start: page (lang, outline, Edit button, Yu Gothic UI) and the native menu (言語 (Language), ✓ 日本語)"
  } finally { Stop-App $app }
}
Check 'panel-motion' {
  # The user, 2026-12-07: when the related panel's content changes it animates (rows slide, new rows fade in) instead
  # of jumping. Another file written in the folder adds "Changed files" above the rest: the rows below must move by
  # animation, the new ones fade in, and the panel ends exactly as before (only transforms / opacity, nothing left over).
  $utf8 = New-Object Text.UTF8Encoding $false
  New-Item -ItemType Directory "$Run\motion" -Force | Out-Null
  [IO.File]::WriteAllText("$Run\motion\a.md", "# A`n`nSee [b](b.md).`n", $utf8)
  [IO.File]::WriteAllText("$Run\motion\b.md", "# B`n", $utf8)
  $app = Start-App $Exe $Run "$Run\motion\a.md"
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    if (Js $app 'document.querySelector("nav.related").hidden') { $null = Invoke-Cdp $app 'key' 'ctrl+shift+f' }
    Assert (Wait-Until { Js $app '!!document.querySelector("nav.related .rel-bottom button")' } 8000) "related panel not filled"
    Start-Sleep -Milliseconds 500
    $null = Js $app '(() => { window.__anim = { slide: 0, fade: 0 }; const a = Element.prototype.animate; Element.prototype.animate = function (f, o) { if (this.closest && this.closest("nav.related")) { if (f?.[0]?.opacity === 0) window.__anim.fade++; else if (String(f?.[0]?.transform ?? "").startsWith("translate")) window.__anim.slide++; } return a.call(this, f, o); }; window.__y0 = document.querySelector("nav.related .rel-bottom h2").getBoundingClientRect().top; return true; })()'
    [IO.File]::WriteAllText("$Run\motion\c.md", "# C`n", $utf8)
    Assert (Wait-Until { Js $app '!!document.querySelector("nav.related .rel-changed:not([hidden]) button")' } 8000) "Changed files did not appear"
    Start-Sleep -Milliseconds 400
    $m = (Js $app 'JSON.stringify({ anim: window.__anim, running: document.getAnimations().filter((a) => a.effect?.target?.closest?.("nav.related") && a.playState === "running").length, moved: Math.round(document.querySelector("nav.related .rel-bottom h2").getBoundingClientRect().top - window.__y0), transform: [...document.querySelectorAll("nav.related *")].filter((e) => e.style.transform || e.style.opacity).length })') | ConvertFrom-Json
    Assert ($m.moved -gt 0) "the rows below did not move down (Changed files above them): $($m | ConvertTo-Json -Compress)"
    Assert ($m.anim.slide -gt 0 -and $m.anim.fade -gt 0) "no slide / fade-in animations: $($m | ConvertTo-Json -Compress)"
    Assert ($m.running -eq 0 -and $m.transform -eq 0) "animations left running or styles left behind after 400 ms: $($m | ConvertTo-Json -Compress)"
    "c.md written: Changed files appeared above; $($m.anim.slide) rows slid ($($m.moved) px), $($m.anim.fade) faded in, all done within 400 ms"
  } finally { $null = Js $app 'localStorage.setItem("mdv.related", "0"); true'; Stop-App $app }
}
Check 'jump-79' {
  # Task 79: an outline click is seen as movement — the last screen glides (many intermediate scroll positions, in
  # the direction of travel) — and still lands EXACTLY on the heading (Task 13), far down and back up.
  $utf8 = New-Object Text.UTF8Encoding $false
  $md = "# Jumps`n`n" + ((1..80 | ForEach-Object { "## Part $_`n`n" + ("Words about part $_. " * 40) + "`n" }) -join "`n")
  [IO.File]::WriteAllText("$Run\jump79.md", $md, $utf8)
  $app = Start-App $Exe $Run "$Run\jump79.md"
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    if (Js $app 'document.querySelector("nav.outline").hidden') { $null = Invoke-Cdp $app 'key' 'ctrl+shift+o' }
    Start-Sleep -Milliseconds 500
    $rec = 'window.__ys = []; (function rec(t0) { window.__ys.push(Math.round(scrollY)); if (performance.now() - t0 < 1500) requestAnimationFrame(() => rec(t0)); })(performance.now()); true'
    foreach ($target in 'part-70', 'part-5') {
      $null = Js $app $rec
      $null = Invoke-Cdp $app 'click' "nav.outline a[href=`"#user-content-$target`"]"
      Start-Sleep -Milliseconds 1600
      $r = (Js $app "JSON.stringify({ top: Math.round(document.getElementById('user-content-$target').getBoundingClientRect().top), ys: window.__ys })") | ConvertFrom-Json
      $ys = @($r.ys); $final = $ys[-1]
      $glide = @($ys | Select-Object -Unique | Where-Object { $_ -ne $final -and $_ -ne $ys[0] }).Count
      Assert ([math]::Abs($r.top) -le 1) "${target} landed at $($r.top), not exactly at the top"
      Assert ($glide -ge 4) "${target}: no glide ($glide intermediate positions: $(($ys | Select-Object -Unique) -join ','))"
    }
    "part-70 (down) and part-5 (up): each glides the last screen through several positions and lands exactly"
  } finally { Stop-App $app }
}
Check 'git-diff-45' {
  # Task 45: a document in a git repo can be compared with HEAD (and its commits / branches) — the rendered review of
  # Task 42 against the committed text: a table cell, a formula and a list item change at block level; the pill says
  # "Since HEAD". Once with git.exe, once with git hidden (MDV_GIT=none → LibGit2Sharp, bundled).
  $git = (Get-Command git.exe -ErrorAction SilentlyContinue).Source
  Assert ($null -ne $git) "git.exe not found (needed to build the fixture repo)"
  $utf8 = New-Object Text.UTF8Encoding $false
  $repo = "$Run\git45"
  New-Item -ItemType Directory $repo -Force | Out-Null
  $gitRun = { param([string[]]$a) & $git -C $repo -c user.name=e2e -c user.email=e2e@example.invalid -c commit.gpgsign=false -c core.autocrlf=false -c core.safecrlf=false @a | Out-Null; if ($LASTEXITCODE) { throw "git $a failed" } }
  & $gitRun @('init', '-q', '-b', 'main')
  $v1 = "# Plan`n`n| Step | Owner |`n|---|---|`n| port | Ana |`n`n`$`$E = mc^2`$`$`n`n- one`n- two`n"
  $v2 = "# Plan`n`n| Step | Owner |`n|---|---|`n| port | Ben |`n`n`$`$E = mc^3`$`$`n`n- one`n- two`n- three`n"
  [IO.File]::WriteAllText("$repo\plan.md", $v1, $utf8)
  & $gitRun @('add', 'plan.md'); & $gitRun @('commit', '-q', '-m', 'first')
  [IO.File]::WriteAllText("$repo\plan.md", $v2, $utf8)
  $results = @()
  foreach ($mode in 'git.exe', 'libgit2') {
    if ($mode -eq 'libgit2') { $env:MDV_GIT = 'none' }
    try { $app = Start-App $Exe $Run "$repo\plan.md" } finally { Remove-Item Env:MDV_GIT -ErrorAction SilentlyContinue }
    try {
      $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
      if (Js $app 'document.querySelector("nav.related").hidden') { $null = Invoke-Cdp $app 'key' 'ctrl+shift+f' }
      Assert (Wait-Until { Js $app '!!document.querySelector(".versions-pick option[value=\"git:HEAD\"]")' } 10000) "${mode}: no 'Compare with' git choices"
      $null = Js $app '(() => { const s = document.querySelector(".versions-pick"); s.value = "git:HEAD"; s.dispatchEvent(new Event("change")); return true; })()'
      Assert (Wait-Until { Js $app '!!document.querySelector("#doc .review-bar")' } 10000) "${mode}: no review against HEAD"
      Start-Sleep -Milliseconds 400
      $r = (Js $app 'JSON.stringify({ bar: document.querySelector("#doc .review-bar").textContent, changed: document.querySelectorAll("#doc .review-changed").length, added: document.querySelectorAll("#doc .review-added").length, ins: [...document.querySelectorAll("#doc ins.rv-ins")].map((e) => e.textContent), table: !!document.querySelector("#doc .review-changed table, #doc table.review-changed, #doc .md-table.review-changed"), math: !!document.querySelector("#doc .review-changed .katex, #doc .review-changed.mdv-math-block, #doc .review-changed .mdv-math-block"), list: !!document.querySelector("#doc ul.review-changed, #doc .review-changed ul") })') | ConvertFrom-Json
      Assert ($r.bar -like '*HEAD*') "${mode}: the pill doesn't say HEAD: $($r.bar)"
      Assert ($r.changed -eq 3 -and $r.table -and $r.math -and $r.list -and (@($r.ins) -contains 'Ben')) "${mode}: block-level marks: $($r | ConvertTo-Json -Compress)" # a list is one block: an added item marks it changed
      $results += "$mode $($r.changed) changed"
    } finally { $null = Js $app 'localStorage.setItem("mdv.related", "0"); true'; Stop-App $app }
  }
  "compared with HEAD: " + ($results -join '; ') + " (table cell Ana→Ben, formula, list item; pill 'Since HEAD')"
}
Check 'csp-81' {
  # Task 81: the page's CSP backs "no network" on its own: an <img> that bypasses images.ts (planted straight into the
  # DOM) is refused by img-src — a securitypolicyviolation, no picture — while the document's own local image, served
  # from https://mdv-local.example by the host, still loads.
  $utf8 = New-Object Text.UTF8Encoding $false
  New-Item -ItemType Directory "$Run\csp81" -Force | Out-Null
  Copy-Item "$Run\secret.png" "$Run\csp81\pic.png"
  [IO.File]::WriteAllText("$Run\csp81\doc.md", "# CSP`n`n![pic](pic.png)`n", $utf8)
  $app = Start-App $Exe $Run "$Run\csp81\doc.md"
  try {
    Assert (Wait-Until { Js $app '(() => { const i = document.querySelector("#doc img"); return !!i && i.complete && i.naturalWidth > 0; })()' } 15000) "the local image didn't load"
    $local = Js $app 'new URL(document.querySelector("#doc img").currentSrc).host'
    $null = Js $app '(() => { window.__csp = []; document.addEventListener("securitypolicyviolation", (e) => window.__csp.push({ uri: e.blockedURI, dir: e.effectiveDirective })); const i = document.createElement("img"); i.id = "planted"; i.src = "https://example.com/tracker.png"; document.body.append(i); return true; })()'
    Assert (Wait-Until { (Js $app 'window.__csp.length') -gt 0 } 5000) "no CSP violation for a planted web image"
    Start-Sleep -Milliseconds 300
    $v = (Js $app 'JSON.stringify({ csp: window.__csp, w: document.getElementById("planted").naturalWidth })') | ConvertFrom-Json
    Assert ($v.csp[0].dir -eq 'img-src' -and $v.csp[0].uri -like 'https://example.com*' -and $v.w -eq 0) "planted image: $($v | ConvertTo-Json -Compress)"
    "local image from $local loads; a planted https://example.com image is refused by img-src (securitypolicyviolation, nothing drawn)"
  } finally { Stop-App $app }
}
Check 'mermaid-82' {
  # Task 82: mermaid fences are drawn — flowchart, sequence, class, state, gantt, ER; a broken one keeps its source and
  # says why; the hostile corpus (markup and script in labels, click callbacks, javascript: links, %%{init}%% asking for
  # securityLevel loose + HTML labels) leaves nothing that runs; an edited diagram is reviewed on its source (changed,
  # "+n" in its header, Source shows the marked lines); a document without diagrams never loads mermaid.
  $utf8 = New-Object Text.UTF8Encoding $false
  $f = '```'
  $types = @("flowchart LR`n  A[Start] --> B{Ready?}`n  B -->|yes| C[Ship]", "sequenceDiagram`n  Alice->>Bob: Hello", "classDiagram`n  class Plan { +steps }`n  Plan <|-- Task",
    "stateDiagram-v2`n  [*] --> Draft`n  Draft --> [*]", "gantt`n  dateFormat YYYY-MM-DD`n  section A`n  Port :a1, 2026-12-01, 3d", "erDiagram`n  PLAN ||--o{ TASK : has")
  $hostile = @("flowchart LR`n  X[`"<img src=x onerror=alert(1)><script>alert(2)</script>`"] --> Y`n  click X call alert(3)`n  click Y href `"javascript:alert(4)`"",
    "%%{init: {`"securityLevel`": `"loose`", `"flowchart`": {`"htmlLabels`": true}}}%%`nflowchart LR`n  P[`"<b onmouseover=alert(5)>bold</b>`"] --> Q")
  $body = (($types + @("flowchart LR`n  A -->") + $hostile) | ForEach-Object { "$f mermaid`n$_`n$f" }) -join "`n`n"
  [IO.File]::WriteAllText("$Run\mermaid82.md", "# Diagrams`n`n$body`n", $utf8)
  [IO.File]::WriteAllText("$Run\plain82.md", "# Plain`n`n$f js`nlet x = 1`n$f`n", $utf8)
  $app = Start-App $Exe $Run "$Run\plain82.md"
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    Start-Sleep -Milliseconds 800
    Assert ((Js $app 'performance.getEntriesByType("resource").some((e) => /mermaid-engine/.test(e.name))') -eq $false) "a document without diagrams loaded mermaid"
  } finally { Stop-App $app }
  $app = Start-App $Exe $Run "$Run\mermaid82.md"
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    $null = Js $app 'window.__alerts = []; window.alert = (m) => window.__alerts.push(String(m)); true'
    Assert (Wait-Until { Js $app '[...document.querySelectorAll(".mermaid-block")].every((b) => b.dataset.state === "done" || b.dataset.state === "error")' } 30000) "diagrams never settled"
    $r = (Js $app 'JSON.stringify({ states: [...document.querySelectorAll(".mermaid-block")].map((b) => b.dataset.state), err: document.querySelectorAll(".mermaid-block")[6].querySelector(".mermaid-error").textContent, alerts: window.__alerts, bad: [...document.querySelectorAll(".mermaid-diagram *")].filter((e) => /^(script|a|foreignobject|img|iframe)$/i.test(e.tagName) || [...e.attributes].some((a) => /^on/i.test(a.name) || /javascript:/i.test(a.value))).length })') | ConvertFrom-Json
    Assert ((@($r.states) -join ',') -eq 'done,done,done,done,done,done,error,done,done') "states: $(@($r.states) -join ',')"
    Assert ($r.err -like '*Parse error*') "the broken diagram doesn't say why: $($r.err)"
    Assert (@($r.alerts).Count -eq 0 -and $r.bad -eq 0) "hostile corpus: $($r | ConvertTo-Json -Compress)"
    # an edit to the first diagram: reviewed on its source
    Start-Sleep -Milliseconds 500
    [IO.File]::WriteAllText("$Run\mermaid82.md", "# Diagrams`n`n" + $body.Replace("B -->|yes| C[Ship]", "B -->|yes| C[Ship]`n  C --> D[Done]") + "`n", $utf8)
    Assert (Wait-Until { Js $app '!!document.querySelector("#doc .mermaid-block.review-changed .rv-code-sum, #doc .review-changed .mermaid-block .rv-code-sum")' } 10000) "the edited diagram isn't reviewed on its source"
    $sum = Js $app 'document.querySelector("#doc .rv-code-sum").textContent'
    $null = Js $app '(() => { const b = document.querySelector("#doc .rv-code-sum").closest(".mermaid-block"); b.querySelector(".mermaid-toggle").click(); return b.dataset.view; })()'
    Assert ((Js $app 'getComputedStyle(document.querySelector("#doc .rv-code-sum").closest(".mermaid-block").querySelector("pre")).display !== "none"') -eq $true) "Source didn't show the marked source"
    "6 types drawn, the broken one says '$(($r.err -split ':')[0])…', hostile corpus inert (0 alerts, 0 scripts / links / handlers); an edit reviewed on its source ($sum); no mermaid chunk for a plain document"
  } finally { Stop-App $app }
}
Check 'mathjax-83' {
  # Task 83: MathJax 4 in the strict channel, checked where jsdom can't look: every formula draws its glyphs (each
  # <use> resolves inside its SVG — once lost to a scrub, caught by a screenshot) and its assistive MathML is there for
  # screen readers but visually hidden (MathJax 4 leaves that CSS to the page: without it each formula showed twice).
  $app = Start-App $Exe $Run "$Run\math.md"
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    Start-Sleep -Milliseconds 500
    if ((Js $app 'document.querySelectorAll("#doc .mdv-math").length') -eq 0) { $null = Invoke-Cdp $app 'key' 'ctrl+shift+m' } # strict may be remembered already
    Assert (Wait-Until { Js $app '(() => { const m = [...document.querySelectorAll("#doc .mdv-math")]; return m.length > 0 && m.every((e) => e.dataset.done); })()' } 30000) "strict typesetting did not finish"
    $r = (Js $app 'JSON.stringify((() => { const m = [...document.querySelectorAll("#doc .mdv-math")]; return { n: m.length, drawn: m.filter((e) => { const svg = e.querySelector("svg"); return svg && [...svg.querySelectorAll("use")].every((u) => svg.querySelector(u.getAttribute("href") || u.getAttribute("xlink:href"))) && svg.getBoundingClientRect().width > 2; }).length, mml: m.filter((e) => e.querySelector("mjx-assistive-mml math")).length, shown: m.filter((e) => { const a = e.querySelector("mjx-assistive-mml"); return a && a.getBoundingClientRect().width > 2 && getComputedStyle(a).clipPath === "none"; }).length, errs: document.querySelectorAll("#doc [data-mjx-error]").length }; })())') | ConvertFrom-Json
    Assert ($r.n -gt 0 -and $r.drawn -eq $r.n -and $r.mml -eq $r.n -and $r.shown -eq 0 -and $r.errs -eq 0) "strict formulas: $($r | ConvertTo-Json -Compress)"
    "$($r.n) formulas: glyphs drawn, MathML present and visually hidden, 0 errors (MathJax 4)"
  } finally { $null = Js $app 'localStorage.removeItem("mdv.math"); true'; Stop-App $app }
}
Check 'sbs-list-84' {
  # Task 84: side by side covers the document's change list, so it carries its own: the same entries (order, count),
  # a click brings that change's row to the top of both columns, F7 steps through the comparison, a tick there is the
  # tick in the document's list; in a narrow window the list starts hidden and opens over the columns.
  Add-Type -Namespace E2E -Name Win84 -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);' -ErrorAction SilentlyContinue
  $utf8 = New-Object Text.UTF8Encoding $false
  $paras = (1..30 | ForEach-Object { "Paragraph $_ about the export and its schedule for the team." })
  $v1 = "# Plan`n`n" + ($paras -join "`n`n") + "`n"
  $v2p = $paras.Clone(); $v2p[3] = "Paragraph 4 about the nightly export and its schedule for the team."; $v2p[14] = $null; $v2p[26] = "Paragraph 27 rewritten for the queue."
  $v2 = "# Plan`n`n" + (($v2p | Where-Object { $_ }) -join "`n`n") + "`n`nA new closing line.`n"
  [IO.File]::WriteAllText("$Run\sbs84.md", $v1, $utf8)
  $app = Start-App $Exe $Run "$Run\sbs84.md"
  try {
    [E2E.Win84]::SetWindowPos($app.Process.MainWindowHandle, [IntPtr]::Zero, 40, 40, 1800, 1000, 0x0044) | Out-Null
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    if (Js $app 'document.querySelector("nav.related").hidden') { $null = Invoke-Cdp $app 'key' 'ctrl+shift+f' }
    Start-Sleep -Milliseconds 700
    [IO.File]::WriteAllText("$Run\sbs84.md", $v2, $utf8)
    Assert (Wait-Until { Js $app '!!document.querySelector(".rel-changes button.change")' } 10000) "no review"
    $docList = Js $app 'JSON.stringify([...document.querySelectorAll(".rel-changes button.change")].map((b) => b.textContent))'
    $null = Js $app '(() => { [...document.querySelectorAll(".review-bar button")].find((x) => /side by side/i.test(x.textContent)).click(); return true; })()'
    Assert (Wait-Until { Js $app '!!document.querySelector(".sbs .sbs-changes button.change")' } 5000) "side by side has no change list"
    $sbsList = Js $app 'JSON.stringify([...document.querySelectorAll(".sbs .sbs-changes button.change")].map((b) => b.textContent))'
    Assert ($sbsList -eq $docList) "lists differ: doc $docList / side by side $sbsList"
    Assert ((Js $app '[...document.querySelectorAll(".sbs .sbs-changes button.change")].every((b) => !b.hasAttribute("aria-disabled"))') -eq $true) "a change has no row"
    $null = Js $app '(() => { [...document.querySelectorAll(".sbs .sbs-changes button.change")][1].click(); return true; })()'
    Start-Sleep -Milliseconds 900
    $top = Js $app '(() => { const s = document.querySelector(".sbs"); const head = s.querySelector(".sbs-head").getBoundingClientRect().bottom; const key = [...s.querySelectorAll(".sbs-changes button.change")][1].dataset.key; const row = [...s.querySelectorAll(".sbs-row[data-change]")].find((r) => r.dataset.change === key); return Math.round(row.getBoundingClientRect().top - head); })()'
    Assert ($top -ge 0 -and $top -le 24) "the clicked change's row isn't at the top of the view ($top px below the header)"
    $before = Js $app 'document.querySelector(".sbs").scrollTop'
    $null = Invoke-Cdp $app 'key' 'shift+f7'
    Start-Sleep -Milliseconds 900
    Assert ((Js $app 'document.querySelector(".sbs").scrollTop') -lt $before) "Shift+F7 didn't step back inside side by side"
    $null = Js $app '(() => { document.querySelector(".sbs .sbs-changes .change-seen").click(); return true; })()'
    Start-Sleep -Milliseconds 300
    Assert ((Js $app 'document.querySelector(".rel-changes .change-seen").getAttribute("aria-pressed") + "/" + document.querySelector(".sbs .sbs-changes .change-seen").getAttribute("aria-pressed")') -eq 'true/true') "the tick isn't shared with the document's list"
    $null = Invoke-Cdp $app 'key' 'escape'
    # narrow: the list starts hidden, opens over the columns
    [E2E.Win84]::SetWindowPos($app.Process.MainWindowHandle, [IntPtr]::Zero, 40, 40, 900, 900, 0x0044) | Out-Null
    Assert (Wait-Until { (Js $app 'document.documentElement.classList.contains("narrow")') -eq $true } 4000) "900 px is not narrow"
    $null = Js $app '(() => { [...document.querySelectorAll(".review-bar button")].find((x) => /side by side/i.test(x.textContent)).click(); return true; })()'
    Assert (Wait-Until { Js $app '!!document.querySelector(".sbs")' } 4000) "side by side didn't reopen"
    $n = (Js $app 'JSON.stringify({ off: document.querySelector(".sbs").classList.contains("sbs-list-off"), margin: getComputedStyle(document.querySelector(".sbs-grid")).marginRight })') | ConvertFrom-Json
    $null = Js $app 'document.querySelector(".sbs-list-toggle").click(); true'
    $shown = Js $app 'getComputedStyle(document.querySelector(".sbs-changes")).display !== "none" && getComputedStyle(document.querySelector(".sbs-grid")).marginRight === "0px"'
    Assert ($n.off -and $shown) "narrow: hidden first ($($n.off)), then over the columns ($shown)"
    "$([regex]::Matches($sbsList, '","').Count + 1) changes listed as in the document; a click brings its row to the top ($top px), Shift+F7 steps back, the tick is shared; narrow: hidden, then over the columns"
  } finally { $null = Js $app 'localStorage.setItem("mdv.related", "0"); localStorage.removeItem("mdv.sbs.list"); true'; Stop-App $app }
}
Check 'tick-next-85' {
  # Task 85: ticking a change moves on — to the next change not yet seen (skipping seen ones), its ✓ focused so Space
  # walks the review; unticking stays; the last tick offers Mark as read; the same inside side by side.
  $utf8 = New-Object Text.UTF8Encoding $false
  $fill = (1..12 | ForEach-Object { "Filler paragraph $_ keeps the changes apart on screen." }) -join "`n`n"
  $v1 = "# Ticks`n`nOne.`n`n$fill`n`nTwo.`n`n$fill`n`nThree.`n`n$fill`n`nFour.`n`n$fill`n"
  $v2 = $v1.Replace("One.", "One changed.").Replace("Two.", "Two changed.").Replace("Three.", "Three changed.").Replace("Four.", "Four changed.")
  [IO.File]::WriteAllText("$Run\tick85.md", $v1, $utf8)
  $app = Start-App $Exe $Run "$Run\tick85.md"
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    if (Js $app 'document.querySelector("nav.related").hidden') { $null = Invoke-Cdp $app 'key' 'ctrl+shift+f' }
    Start-Sleep -Milliseconds 700
    [IO.File]::WriteAllText("$Run\tick85.md", $v2, $utf8)
    Assert (Wait-Until { (Js $app 'document.querySelectorAll(".rel-changes .change-seen").length') -eq 4 } 10000) "4 changes not listed"
    $state = '(() => { const f = document.activeElement; const li = f && f.closest("li"); return JSON.stringify({ focus: li ? li.querySelector("button.change").textContent : "", seen: document.querySelectorAll(".rel-changes .change-seen[aria-pressed=true]").length, inView: [...document.querySelectorAll("#doc .review-changed")].filter((b) => { const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }).map((b) => b.textContent.trim().split(" ")[0]) }); })()'
    $null = Js $app 'document.querySelectorAll(".rel-changes .change-seen")[0].click(); true'
    Start-Sleep -Milliseconds 900
    $a = (Js $app $state) | ConvertFrom-Json
    Assert ($a.focus -like 'Two*' -and $a.seen -eq 1 -and (@($a.inView) -contains 'Two')) "after ticking One: $($a | ConvertTo-Json -Compress)"
    $null = Invoke-Cdp $app 'key' 'space'
    Start-Sleep -Milliseconds 900
    $b = (Js $app $state) | ConvertFrom-Json
    Assert ($b.focus -like 'Three*' -and $b.seen -eq 2 -and (@($b.inView) -contains 'Three')) "Space didn't walk on: $($b | ConvertTo-Json -Compress)"
    $y = Js $app 'Math.round(scrollY)'
    $null = Js $app 'document.querySelectorAll(".rel-changes .change-seen")[0].click(); true' # untick One: stays
    Start-Sleep -Milliseconds 700
    Assert ((Js $app 'Math.round(scrollY)') -eq $y) "unticking moved the page"
    # side by side: the next unseen change's row comes up there
    $null = Js $app '(() => { [...document.querySelectorAll(".review-bar button")].find((x) => /side by side/i.test(x.textContent)).click(); return true; })()'
    Assert (Wait-Until { Js $app '!!document.querySelector(".sbs .sbs-changes .change-seen")' } 5000) "no list in side by side"

    $null = Js $app '(() => { const t = [...document.querySelectorAll(".sbs .sbs-changes li")].find((li) => li.textContent.startsWith("Three")); t.querySelector(".change-seen").click(); return true; })()' # tick Three (unseen) → the next unseen: Four
    Start-Sleep -Milliseconds 900
    $s = Js $app '(() => { const s = document.querySelector(".sbs"); const head = s.querySelector(".sbs-head").getBoundingClientRect().bottom; const key = [...s.querySelectorAll(".sbs-changes button.change")].find((b) => b.textContent.startsWith("Four")).dataset.key; const row = [...s.querySelectorAll(".sbs-row[data-change]")].find((r) => r.dataset.change === key); return Math.round(row.getBoundingClientRect().top - head); })()'
    Assert ($s -ge 0 -and $s -le 24) "side by side: the next unseen change's row isn't at the top ($s px)"at ") || !a[i + 1]?.startsWith("at ")))')"
    $null = Invoke-Cdp $app 'key' 'escape'
    # the last one: tick everything left → the notice
    $null = Js $app '(() => { for (const t of document.querySelectorAll(".rel-changes .change-seen[aria-pressed=false]")) t.click(); return true; })()'
    Assert (Wait-Until { Js $app '(() => { const n = document.querySelector(".notice"); return !!n && !n.hidden && n.textContent.includes("All changes seen") && n.querySelector(".notice-action")?.textContent === "Mark as read"; })()' } 3000) "no 'All changes seen' notice after the last tick"
    "tick One -> Two in view, its tick focused; Space -> Three; untick stays; side by side: tick -> Four's row at the top ($s px); last tick -> 'All changes seen' + Mark as read"
  } finally { $null = Js $app 'localStorage.setItem("mdv.related", "0"); true'; Stop-App $app }
}
Check 'data-88' {
  # Task 88: all data in the install folder's data\ — a copy of the build started with no MDV_DATA_DIR keeps recent
  # files there; its first start copies the old folder over (a stand-in under the run folder, never the user's), says
  # so once, and leaves the old folder as it was.
  $utf8 = New-Object Text.UTF8Encoding $false
  $install = "$Run\portable88"
  $legacy = "$Run\legacy"
  $null = robocopy (Split-Path $Exe) $install /E /NFL /NDL /NJH /NJS /NP /XD data
  if ($LASTEXITCODE -ge 8) { throw "robocopy failed ($LASTEXITCODE)" }
  [IO.File]::WriteAllText("$Run\old88.md", "# Old`n", $utf8)
  [IO.File]::WriteAllText("$Run\new88.md", "# New`n", $utf8)
  New-Item -ItemType Directory -Force "$legacy\review" | Out-Null
  [IO.File]::WriteAllText("$legacy\recent.txt", "$Run\old88.md`r`n", $utf8)
  [IO.File]::WriteAllText("$legacy\review\keep.json", "{}", $utf8)
  $exe88 = Join-Path $install (Split-Path $Exe -Leaf)
  $app = Start-App $exe88 $Run "$Run\new88.md" -Portable
  try {
    Assert (Wait-Until { Js $app '(() => { const n = document.querySelector(".notice"); return !!n && !n.hidden && n.textContent.includes("copied into SuzuriMD") && !!n.querySelector(".notice-action"); })()' } 15000) "no 'copied' notice on the first start"
    Assert (Wait-Until { (Test-Path "$install\data\recent.txt") -and ((Get-Content "$install\data\recent.txt") -contains "$Run\new88.md") } 8000) "recent files not kept in the install folder's data\"
    $recent = @(Get-Content "$install\data\recent.txt")
    Assert ($recent -contains "$Run\old88.md") "the old recent list didn't come along: $($recent -join ' | ')"
    Assert (Test-Path "$install\data\review\keep.json") "the reading history didn't come along"
    Assert ((Get-Content "$legacy\recent.txt") -eq "$Run\old88.md") "the old folder changed (copy, never move)"
  } finally { Stop-App $app }
  Start-Sleep -Milliseconds 800
  $app = Start-App $exe88 $Run "$Run\old88.md" -Portable
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    Start-Sleep -Milliseconds 1500
    Assert ((Js $app '(() => { const n = document.querySelector(".notice"); return !!n && !n.hidden && n.textContent.includes("copied into SuzuriMD"); })()') -eq $false) "the notice came again on the second start"
    "first start: old recent list + reading history copied into <copy>\data, notice with Show in folder, old folder untouched; recent kept there; second start: no notice"
  } finally { Stop-App $app }
}
Check 'reading-88' {
  # Task 88: ⋯ > Settings… — the installed fonts listed; font, CJK font, size and appearance apply live with the reading
  # place kept; the CJK font draws only the CJK text; panels keep their size; remembered across a restart; a font
  # that's gone falls back to the default and is named in the dialog.
  $utf8 = New-Object Text.UTF8Encoding $false
  $cjkText = [string][char]0x4F60 + [char]0x597D + [char]0x4E16 + [char]0x754C
  $paras = (1..40 | ForEach-Object { "Paragraph $_ of the reading test, long enough to wrap once or twice at the default column width." }) -join "`n`n"
  [IO.File]::WriteAllText("$Run\reading88.md", "# Reading`n`nMixed line: Hello $cjkText world.`n`nSee [the guide](https://example.com/guide).`n`n$paras`n", $utf8)
  $settingsFile = "$Run\data\settings.json"
  Remove-Item $settingsFile -ErrorAction SilentlyContinue
  $place = '(() => { const b = [...document.querySelectorAll("#doc .md-block")]; const i = b.findIndex((x) => x.getBoundingClientRect().bottom > 0); /* the block keepPlace anchors (tabs.ts topOf) */ return JSON.stringify({ i, top: Math.round(b[i].getBoundingClientRect().top) }); })()'
  $app = Start-App $Exe $Run "$Run\reading88.md"
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    $panel = Js $app 'getComputedStyle(document.querySelector("nav.outline")).fontSize'
    $null = Js $app 'document.querySelectorAll("#doc .md-block")[20].scrollIntoView(); true'
    Start-Sleep -Milliseconds 500
    $before = (Js $app $place) | ConvertFrom-Json
    $item = Open-AppMenu $app ('Settings' + [char]0x2026)
    $item.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    Assert (Wait-Until { Js $app '!!document.querySelector("dialog.settings[open]")' } 8000) "Settings didn't open"
    $fonts = (Js $app 'JSON.stringify([...document.querySelectorAll("#set-body option")].map((o) => o.value))') | ConvertFrom-Json
    Assert ($fonts.Count -gt 10 -and $fonts -contains 'Georgia') "installed fonts not listed ($($fonts.Count))"
    $cjk = @('Microsoft YaHei', 'SimSun', 'MingLiU', 'Yu Gothic', 'MS Gothic') | Where-Object { $fonts -contains $_ } | Select-Object -First 1
    Assert ($null -ne $cjk) "no second CJK font installed to test with"
    $set = { param($id, $v) $null = Js $app "(() => { const e = document.querySelector('#$id'); e.value = '$v'; e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()" }
    & $set 'set-body' 'Georgia'
    & $set 'set-cjk' $cjk
    & $set 'set-size' '22'
    $null = Js $app '(() => { const r = document.querySelector("input[name=appearance][value=dark]"); r.checked = true; r.dispatchEvent(new Event("input", { bubbles: true })); return true; })()'
    Start-Sleep -Milliseconds 900
    $after = (Js $app $place) | ConvertFrom-Json
    Assert ($after.i -eq $before.i -and [Math]::Abs($after.top - $before.top) -le 1) "reading place moved: $($before | ConvertTo-Json -Compress) -> $($after | ConvertTo-Json -Compress)"
    $live = (Js $app 'JSON.stringify({ size: getComputedStyle(document.querySelector("#doc p")).fontSize, panel: getComputedStyle(document.querySelector("nav.outline")).fontSize, dark: matchMedia("(prefers-color-scheme: dark)").matches })') | ConvertFrom-Json
    Assert ($live.size -eq '22px' -and $live.panel -eq $panel -and $live.dark) "live: $($live | ConvertTo-Json -Compress) (panel was $panel)"
    $null = Js $app 'document.querySelectorAll("#doc .md-block")[0].scrollIntoView(); true'
    Start-Sleep -Milliseconds 300
    $drawn = @(Invoke-Cdp $app 'fonts' '#doc p')
    $byFont = ($drawn | ForEach-Object { "$($_.familyName)=$($_.glyphCount)" }) -join ', '
    $cjkGlyphs = ($drawn | Where-Object { $_.familyName -eq $cjk } | Measure-Object glyphCount -Sum).Sum
    Assert (($drawn | Where-Object { $_.familyName -eq 'Georgia' }) -and $cjkGlyphs -eq 4) "mixed paragraph: Latin in Georgia, the 4 CJK characters in $cjk; drawn with $byFont"
    # detailed settings: Animations off (the app's motion stops), links underlined on hover only
    $null = Js $app '(() => { document.querySelector("details.set-detailed").open = true; for (const [id, v] of [["set-motion", false]]) { const e = document.querySelector("#" + id); e.checked = v; e.dispatchEvent(new Event("input", { bubbles: true })); } const u = document.querySelector("input[name=underline][value=hover]"); u.checked = true; u.dispatchEvent(new Event("input", { bubbles: true })); return true; })()'
    Start-Sleep -Milliseconds 700
    $det = (Js $app 'JSON.stringify({ motion: document.documentElement.classList.contains("no-motion"), trans: getComputedStyle(document.querySelector("#doc a")).transitionDuration, line: getComputedStyle(document.querySelector("#doc a")).textDecorationLine })') | ConvertFrom-Json
    Assert ($det.motion -and $det.trans -eq '0s' -and $det.line -eq 'none') "detailed: $($det | ConvertTo-Json -Compress)"
    # High Contrast still wins over Appearance = dark: the page takes the system colours
    $hcProbe = '(() => { const p = document.createElement("div"); p.style.backgroundColor = "Canvas"; document.body.append(p); const c = getComputedStyle(p).backgroundColor; p.remove(); return JSON.stringify({ forced: matchMedia("(forced-colors: active)").matches, page: getComputedStyle(document.documentElement).backgroundColor, canvas: c }); })()'
    $hc = (Invoke-Cdp $app 'eval-as' "1280x800 light forced -- $hcProbe") | ConvertFrom-Json
    Assert ($hc.forced -and $hc.page -eq $hc.canvas) "High Contrast didn't win over Appearance: $($hc | ConvertTo-Json -Compress)"
    # every control in the dialog has a name (what Narrator reads)
    $unnamed = @(Invoke-Cdp $app 'ax' | Where-Object { $_[0] -in @('combobox', 'slider', 'checkbox', 'radio', 'spinbutton') -and -not $_[1] })
    Assert ($unnamed.Count -eq 0) "unnamed controls: $($unnamed | ForEach-Object { $_[0] })"
    $saved = Get-Content $settingsFile -Raw | ConvertFrom-Json
    Assert ($saved.motion -eq $false -and $saved.underline -eq 'hover') "detailed not remembered: $(Get-Content $settingsFile -Raw)"
    Assert ($saved.body -eq 'Georgia' -and $saved.size -eq 22 -and $saved.appearance -eq 'dark') "not remembered: $(Get-Content $settingsFile -Raw)"
    $null = Invoke-Cdp $app 'key' 'escape'
  } finally { Stop-App $app }
  # restart: remembered; and a font that's gone (uninstalled since) falls back, named in the dialog
  $saved.body = 'Gone Font 88'
  [IO.File]::WriteAllText($settingsFile, ($saved | ConvertTo-Json -Compress), $utf8)
  Start-Sleep -Milliseconds 800
  $app = Start-App $Exe $Run "$Run\reading88.md"
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    Start-Sleep -Milliseconds 500
    $r = (Js $app 'JSON.stringify({ size: getComputedStyle(document.querySelector("#doc p")).fontSize, dark: matchMedia("(prefers-color-scheme: dark)").matches })') | ConvertFrom-Json
    Assert ($r.size -eq '22px' -and $r.dark) "after a restart: $($r | ConvertTo-Json -Compress)"
    $latin = (@(Invoke-Cdp $app 'fonts' '#doc p') | Sort-Object glyphCount -Descending | Select-Object -First 1).familyName
    Assert ($latin -eq 'Sitka Text') "a missing font didn't fall back to the default (drawn with $latin)"
    $item = Open-AppMenu $app ('Settings' + [char]0x2026)
    $item.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    Assert (Wait-Until { Js $app '(() => { const m = document.querySelector("dialog.settings .set-missing"); return !!m && !m.hidden && m.textContent.includes("Gone Font 88"); })()' } 8000) "the missing font isn't named in Settings"
    "$($fonts.Count) fonts listed; Georgia + $cjk + 22 px + dark applied live, reading place kept ($($before.top) -> $($after.top) px), panels unchanged ($panel); mixed paragraph: $byFont; detailed: Animations off + links on hover applied and remembered; High Contrast wins over Appearance; every control named; remembered after a restart; a gone font falls back to Sitka Text, named in Settings"
  } finally { Stop-App $app; Remove-Item $settingsFile -ErrorAction SilentlyContinue }
}
Check 'style-86' {
  # Task 86: style templates. ⋯ > Style > Book switches live (no reload: the review mark and the reading place stay);
  # Settings lists the built-ins and own templates; an own template applies its token values only (junk ignored); one
  # failing the contrast guard rail is skipped, named in a notice; remembered across a restart; High Contrast still
  # wins; the template is a stylesheet of the page, so Export HTML takes it along.
  $utf8 = New-Object Text.UTF8Encoding $false
  $styles = "$Run\data\styles"
  New-Item -ItemType Directory -Force $styles | Out-Null
  [IO.File]::WriteAllText("$styles\ocean.json", '{"name":"Ocean","tokens":{"--text":"17px","--evil":"x"},"light":{"--bg":"#f2f8ff","--accent":"url(https://example.com/x)"},"dark":{"--bg":"#0e1620"}}', $utf8)
  [IO.File]::WriteAllText("$styles\grey.json", '{"light":{"--fg":"#bbbbbb"}}', $utf8)
  $settingsFile = "$Run\data\settings.json"
  Remove-Item $settingsFile -ErrorAction SilentlyContinue
  $doc = "$Run\style86.md"
  $paras = @(1..40 | ForEach-Object { "Paragraph $_ of the style test, long enough to wrap once or twice at the default column width." })
  $write = { [IO.File]::WriteAllText($doc, "# Style`n`n" + ($paras -join "`n`n") + "`n", $utf8) }
  & $write
  $place = '(() => { const b = [...document.querySelectorAll("#doc .md-block")]; const i = b.findIndex((x) => x.getBoundingClientRect().bottom > 0); return JSON.stringify({ i, top: Math.round(b[i].getBoundingClientRect().top) }); })()'
  $look = 'JSON.stringify({ style: document.documentElement.dataset.style, size: getComputedStyle(document.querySelector("#doc p")).fontSize, bg: getComputedStyle(document.documentElement).backgroundColor, accent: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim(), marks: document.querySelectorAll("#doc .review-changed").length, evil: getComputedStyle(document.documentElement).getPropertyValue("--evil") })'
  $pick = { param($id) $null = Js $app "(() => { const r = [...document.querySelectorAll('input[name=style]')].find((x) => x.value === '$id'); r.checked = true; r.dispatchEvent(new Event('input', { bubbles: true })); return true; })()" }
  $app = Start-App $Exe $Run $doc
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    Assert (Wait-Until { (Js $app 'document.querySelector(".notice")?.textContent ?? ""') -like '*grey.json*' } 8000) "the broken template wasn't named in a notice"
    Start-Sleep -Milliseconds 700
    $paras[22] = $paras[22].Replace('style test', 'style check')
    & $write
    Assert (Wait-Until { (Js $app 'document.querySelectorAll("#doc .review-changed").length') -eq 1 } 8000) "the change wasn't marked"
    $null = Js $app 'document.querySelectorAll("#doc .md-block")[20].scrollIntoView(); true'
    Start-Sleep -Milliseconds 500
    $before = (Js $app $place) | ConvertFrom-Json
    $base = (Js $app $look) | ConvertFrom-Json
    $sub = Open-AppMenu $app 'Style'
    $sub.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Expand()
    $item = $null; $deadline = (Get-Date).AddSeconds(4)
    do { Start-Sleep -Milliseconds 300; $item = Find-InApp $app (ByName 'Book') } until ($item -or (Get-Date) -gt $deadline)
    Assert ($null -ne $item) "no Book in the Style submenu"
    $item.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    Assert (Wait-Until { (Js $app 'document.documentElement.dataset.style') -eq 'book' } 8000) "Book wasn't applied"
    Start-Sleep -Milliseconds 700
    $after = (Js $app $place) | ConvertFrom-Json
    $book = (Js $app $look) | ConvertFrom-Json
    Assert ($after.i -eq $before.i -and [Math]::Abs($after.top - $before.top) -le 1) "reading place moved: $($before | ConvertTo-Json -Compress) -> $($after | ConvertTo-Json -Compress)"
    Assert ($book.size -eq '19px' -and $book.bg -ne $base.bg -and $book.marks -eq 1) "Book: $($book | ConvertTo-Json -Compress) (was $($base | ConvertTo-Json -Compress))"
    $item = Open-AppMenu $app ('Settings' + [char]0x2026)
    $item.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    Assert (Wait-Until { Js $app '!!document.querySelector("dialog.settings[open]")' } 8000) "Settings didn't open"
    $list = (Js $app '[...document.querySelectorAll("input[name=style]")].map((r) => r.value + (r.checked ? "*" : "")).join(",")')
    Assert ($list -eq ',sumi,github,book*,ocean.json') "Settings' styles: $list"
    & $pick 'ocean.json'
    Start-Sleep -Milliseconds 700
    $ocean = (Js $app $look) | ConvertFrom-Json
    Assert ($ocean.style -eq 'ocean.json' -and $ocean.size -eq '17px' -and $ocean.bg -in @('rgb(242, 248, 255)', 'rgb(14, 22, 32)') -and $ocean.accent -eq $base.accent -and -not $ocean.evil) "own template: $($ocean | ConvertTo-Json -Compress)"
    $hcProbe = '(() => { const p = document.createElement("div"); p.style.backgroundColor = "Canvas"; document.body.append(p); const c = getComputedStyle(p).backgroundColor; p.remove(); return JSON.stringify({ forced: matchMedia("(forced-colors: active)").matches, page: getComputedStyle(document.documentElement).backgroundColor, canvas: c }); })()'
    $hc = (Invoke-Cdp $app 'eval-as' "1280x800 light forced -- $hcProbe") | ConvertFrom-Json
    Assert ($hc.forced -and $hc.page -eq $hc.canvas) "High Contrast didn't win over the template: $($hc | ConvertTo-Json -Compress)"
    & $pick 'github'
    Start-Sleep -Milliseconds 900
    $sheet = Js $app '[...document.styleSheets].some((s) => s.ownerNode?.id === "mdv-style" && s.ownerNode.textContent.includes("--bg: #ffffff"))'
    Assert ($sheet -eq $true) "the template isn't one of the page's stylesheets (Export HTML reads those)"
    $saved = Get-Content $settingsFile -Raw | ConvertFrom-Json
    Assert ($saved.style -eq 'github') "not remembered: $(Get-Content $settingsFile -Raw)"
    $null = Invoke-Cdp $app 'key' 'escape'
  } finally { Stop-App $app }
  Start-Sleep -Milliseconds 800
  $app = Start-App $Exe $Run $doc
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    $gh = (Js $app $look) | ConvertFrom-Json
    Assert ($gh.style -eq 'github' -and $gh.size -eq '16px' -and $gh.bg -in @('rgb(255, 255, 255)', 'rgb(13, 17, 23)')) "after a restart: $($gh | ConvertTo-Json -Compress)"
    "Style > Book live: 19 px, paper $($base.bg) -> $($book.bg), review mark kept, reading place kept ($($before.top) -> $($after.top) px); Settings lists $list; Ocean: 17 px + its paper, url() accent and unknown variable ignored; grey.json skipped with a notice; High Contrast wins; GitHub remembered after a restart"
  } finally { Stop-App $app; Remove-Item $settingsFile, $styles -Recurse -ErrorAction SilentlyContinue }
}
Check 'width-87' {
  # Task 87: full width by default — paragraphs reach the content area's edges at 1280 / 1920 / 2560 px, with the
  # panels docked or not; a narrow table keeps its width; Ctrl+Shift+W switches to the column with the top block held;
  # a review mark still sits in the gutter beside its block; ... > Text width > Column is remembered across a restart.
  $utf8 = New-Object Text.UTF8Encoding $false
  $settingsFile = "$Run\data\settings.json"
  Remove-Item $settingsFile -ErrorAction SilentlyContinue
  $doc = "$Run\width87.md"
  $paras = @(1..40 | ForEach-Object { "Paragraph $_ of the width test. " * 6 })
  $write = { [IO.File]::WriteAllText($doc, "# Width`n`n| a | b |`n|---|---|`n| 1 | 2 |`n`n" + ($paras -join "`n`n") + "`n", $utf8) }
  & $write
  $edges = '(() => { const d = document.querySelector("#doc"), cs = getComputedStyle(d), r = d.getBoundingClientRect(); const p = [...document.querySelectorAll("#doc p")][3].getBoundingClientRect(); const t = document.querySelector("#doc table").getBoundingClientRect(); return JSON.stringify({ w: innerWidth, l: Math.round(p.left - (r.left + parseFloat(cs.paddingLeft))), r: Math.round(r.right - parseFloat(cs.paddingRight) - p.right), pw: Math.round(p.width), tw: Math.round(t.width), tl: Math.round(t.left - p.left), narrow: document.documentElement.classList.contains("narrow") }); })()'
  $place = '(() => { const b = [...document.querySelectorAll("#doc .md-block")]; const i = b.findIndex((x) => x.getBoundingClientRect().bottom > 0); return JSON.stringify({ i, top: Math.round(b[i].getBoundingClientRect().top) }); })()'
  $app = Start-App $Exe $Run $doc
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    Assert ((Js $app 'document.documentElement.classList.contains("width-full")') -eq $true) "full width isn't the default"
    $seen = @()
    foreach ($panels in @($false, $true)) {
      if ($panels) {
        $null = Js $app '(() => { if (!document.body.classList.contains("outline-shown")) document.querySelector(".toggle-outline")?.click(); if (!document.body.classList.contains("related-shown")) document.querySelector(".toggle-related")?.click(); return true; })()'
        Start-Sleep -Milliseconds 600
      }
      foreach ($w in @(1280, 1920, 2560)) {
        $e = (Invoke-Cdp $app 'eval-as' "${w}x900 -- $edges") | ConvertFrom-Json
        Assert ([Math]::Abs($e.l) -le 2 -and [Math]::Abs($e.r) -le 2) "$w px, panels $panels`: text doesn't reach the content edges: $($e | ConvertTo-Json -Compress)"
        Assert ($e.tw -lt 400 -and [Math]::Abs($e.tl) -le 1) "$w px: the 2-column table stretched or not at the text's left edge: $($e | ConvertTo-Json -Compress)"
        $seen += "$w$(if ($panels) { '+panels' }): $($e.pw) px"
      }
    }
    Start-Sleep -Milliseconds 500
    $paras[25] = $paras[25].Replace('width test', 'width check')
    & $write
    Assert (Wait-Until { (Js $app 'document.querySelectorAll("#doc .review-changed").length') -eq 1 } 8000) "the change wasn't marked"
    $null = Js $app 'document.querySelectorAll("#doc .md-block")[20].scrollIntoView(); true'
    Start-Sleep -Milliseconds 500
    $before = (Js $app $place) | ConvertFrom-Json
    $wideW = [int](Js $app 'Math.round([...document.querySelectorAll("#doc p")][3].getBoundingClientRect().width)')
    $null = Invoke-Cdp $app 'key' 'ctrl+shift+w'
    Assert (Wait-Until { (Js $app 'document.documentElement.classList.contains("width-full")') -eq $false } 4000) "Ctrl+Shift+W didn't switch to the column"
    Start-Sleep -Milliseconds 700
    $after = (Js $app $place) | ConvertFrom-Json
    Assert ($after.i -eq $before.i -and [Math]::Abs($after.top - $before.top) -le 1) "top block moved: $($before | ConvertTo-Json -Compress) -> $($after | ConvertTo-Json -Compress)"
    $colW = [int](Js $app 'Math.round([...document.querySelectorAll("#doc p")][3].getBoundingClientRect().width)')
    Assert ($colW -lt $wideW -and $colW -le 660) "column: $colW px (full width was $wideW)"
    $mark = (Js $app '(() => { const b = document.querySelector("#doc .review-changed"); const s = getComputedStyle(b); return JSON.stringify({ shadow: s.boxShadow.includes("-12px"), left: Math.round(b.getBoundingClientRect().left) }); })()') | ConvertFrom-Json
    Assert ($mark.shadow) "the review bar is gone: $($mark | ConvertTo-Json -Compress)"
    $null = Invoke-Cdp $app 'key' 'ctrl+shift+w'
    Assert (Wait-Until { (Js $app 'document.documentElement.classList.contains("width-full")') -eq $true } 4000) "Ctrl+Shift+W didn't switch back"
    $sub = Open-AppMenu $app 'Text width'
    $sub.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Expand()
    $item = $null; $deadline = (Get-Date).AddSeconds(4)
    do { Start-Sleep -Milliseconds 300; $item = Find-InApp $app (ByName 'Column  (Ctrl+Shift+W)') } until ($item -or (Get-Date) -gt $deadline)
    Assert ($null -ne $item) "no Column in Text width"
    $item.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    Assert (Wait-Until { (Js $app 'document.documentElement.classList.contains("width-full")') -eq $false } 6000) "... > Text width > Column didn't apply"
    Start-Sleep -Milliseconds 500
    $saved = Get-Content $settingsFile -Raw | ConvertFrom-Json
    Assert ($saved.width -eq 'column') "not remembered: $(Get-Content $settingsFile -Raw)"
  } finally { Stop-App $app }
  Start-Sleep -Milliseconds 800
  $app = Start-App $Exe $Run $doc
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    Assert ((Js $app 'document.documentElement.classList.contains("width-full")') -eq $false) "Column not remembered after a restart"
    "full width by default: $($seen -join ', '), edges within 2 px, a narrow table kept narrow; Ctrl+Shift+W -> column $colW px with the top block held ($($before.top) -> $($after.top) px), review bar kept; ... > Text width > Column remembered after a restart"
  } finally { Stop-App $app; Remove-Item $settingsFile -ErrorAction SilentlyContinue }
}
Check 'webview-missing' {
  # Without a working WebView2 runtime the window would stay blank: SuzuriMD says so, with where to get or repair it.
  # Simulated by pointing WebView2 at an empty folder (the real case seen: a Windows Sandbox image that registers a
  # runtime version it doesn't hold). The link isn't followed: it would open the browser.
  $empty = "$Run\no-webview2"
  New-Item -ItemType Directory -Force $empty | Out-Null
  [IO.File]::WriteAllText("$Run\wv2.md", "# WebView2`n", (New-Object Text.UTF8Encoding $false))
  $env:WEBVIEW2_BROWSER_EXECUTABLE_FOLDER = $empty
  try { $app = Start-App $Exe $Run "$Run\wv2.md" } finally { Remove-Item Env:WEBVIEW2_BROWSER_EXECUTABLE_FOLDER -ErrorAction SilentlyContinue }
  try {
    $title = 'SuzuriMD needs the WebView2 runtime'
    $sw = [Diagnostics.Stopwatch]::StartNew()
    Assert (Wait-Until { [bool](Find-InApp $app (ByName $title)) } 25000) "no '$title' message"
    $shown = $sw.ElapsedMilliseconds
    Assert ([bool](Find-InApp $app (ByName 'Get WebView2'))) "no Get WebView2 button"
    Assert ([bool](Find-InApp $app (ByName 'Close'))) "no Close button"
    $repair = @(Find-InApp $app (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Text)) -All |
      Where-Object { $_.Current.Name -like '*Microsoft Edge WebView2 Runtime > Modify*' })
    Assert ($repair.Count -ge 1) "the message doesn't say how to repair it"
    "message within $([math]::Round($shown / 1000, 1)) s after the window: '$title', how to repair, Get WebView2 / Close"
  } finally { Stop-App $app }
}
Check 'assoc-89' {
  # Task 89: Settings > Files > "Open Markdown files with SuzuriMD" writes the installer's per-user keys and takes them
  # back; the state shown is read from the registry. MDV_ASSOC_ROOT moves every key under a test key of its own: this
  # check never touches the real HKCU\Software\Classes. Default apps is only looked at (it opens Windows Settings).
  $root = "Software\MdvTest-" + [guid]::NewGuid().ToString('N')
  $hk = "HKCU:\$root"
  [IO.File]::WriteAllText("$Run\assoc.md", "# Files`n", (New-Object Text.UTF8Encoding $false))
  $env:MDV_ASSOC_ROOT = $root
  try { $app = Start-App $Exe $Run "$Run\assoc.md" } finally { Remove-Item Env:MDV_ASSOC_ROOT -ErrorAction SilentlyContinue }
  $open = {
    $item = Open-AppMenu $app ('Settings' + [char]0x2026)
    $item.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    Assert (Wait-Until { Js $app '!!document.querySelector("dialog.settings[open] #set-files")' } 8000) "Settings has no file types switch"
  }
  $toggle = '(() => { const b = document.querySelector("#set-files"); b.checked = !b.checked; b.dispatchEvent(new Event("change", { bubbles: true })); return b.checked; })()'
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    & $open
    Assert ((Js $app 'document.querySelector("#set-files").checked') -eq $false) "shown as on before anything was registered"
    Assert ((Js $app '!!document.querySelector(".set-default-apps")') -eq $true) "no Default apps button"
    Assert ((Js $app $toggle) -eq $true) "the switch didn't turn on"
    Assert (Wait-Until { Test-Path "$hk\Classes\SuzuriMD.Markdown\shell\open\command" } 5000) "nothing registered under the test key"
    $cmd = (Get-ItemProperty "$hk\Classes\SuzuriMD.Markdown\shell\open\command").'(default)'
    $icon = (Get-ItemProperty "$hk\Classes\SuzuriMD.Markdown\DefaultIcon").'(default)'
    $exts = @('.md', '.markdown', '.mdown', '.mkd' | Where-Object { (Get-ItemProperty "$hk\Classes\$_\OpenWithProgids" -ErrorAction SilentlyContinue).PSObject.Properties.Name -contains 'SuzuriMD.Markdown' })
    Assert ($cmd -like '*SuzuriMD.exe" "%1"' -and $icon -like '*markdown.ico' -and $exts.Count -eq 4) "keys: $cmd / $icon / $($exts -join ',')"
    Assert ((Get-ItemProperty "$hk\RegisteredApplications").SuzuriMD -eq 'Software\SuzuriMD\Capabilities') "not listed for Default apps"
    $null = Invoke-Cdp $app 'key' 'escape'; Start-Sleep -Milliseconds 400
    & $open   # reopened: the state comes from the registry
    Assert ((Js $app 'document.querySelector("#set-files").checked') -eq $true) "reopened Settings doesn't show it on"
    Assert ((Js $app $toggle) -eq $false) "the switch didn't turn off"
    Assert (Wait-Until { -not (Test-Path "$hk\Classes\SuzuriMD.Markdown") } 5000) "the document type is still registered"
    $left = @('.md', '.markdown', '.mdown', '.mkd' | Where-Object { (Get-ItemProperty "$hk\Classes\$_\OpenWithProgids" -ErrorAction SilentlyContinue).PSObject.Properties.Name -contains 'SuzuriMD.Markdown' })
    Assert ($left.Count -eq 0 -and -not (Test-Path "$hk\SuzuriMD") -and -not ((Get-ItemProperty "$hk\RegisteredApplications" -ErrorAction SilentlyContinue).PSObject.Properties.Name -contains 'SuzuriMD')) "left behind: $($left -join ',')"
    "on: document type ($cmd), icon, Open with x4, Default apps listing; reopened Settings reads it back; off: all of it gone (under a test key, never Software\Classes)"
  } finally { Stop-App $app; Remove-Item $hk -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'panes-resize' {
  # The user, 2026-12-07: a divider on each side panel drags its width (remembered, the column stays centred); a closed
  # panel's window edge shows a tab that opens it. Mouse steps go through CDP (the real cursor never moves).
  Add-Type -Namespace E2E -Name Win -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);' -ErrorAction SilentlyContinue
  $utf8 = New-Object Text.UTF8Encoding $false
  $md = "# Panes`n`n" + ((1..12 | ForEach-Object { "## Section $_`n`n" + ("Text about section $_. " * 30) + "`n" }) -join "`n")
  [IO.File]::WriteAllText("$Run\panes.md", $md, $utf8)
  $app = Start-App $Exe $Run "$Run\panes.md"
  try {
    [E2E.Win]::SetWindowPos($app.Process.MainWindowHandle, [IntPtr]::Zero, 40, 40, 1800, 1000, 0x0044) | Out-Null
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    Assert (Wait-Until { (Js $app '!document.documentElement.classList.contains("narrow")') -eq $true } 5000) "1800 px window is still narrow (panels can't dock)"
    $null = Js $app '(() => { if (!document.body.classList.contains("related-shown")) document.querySelector(".toggle-related").click(); if (!document.body.classList.contains("outline-shown")) document.querySelector(".toggle-outline").click(); return true; })()'
    Start-Sleep -Milliseconds 400
    $r = (Js $app 'JSON.stringify({ o: document.querySelector(".split-outline").getBoundingClientRect().x + 4, r: document.querySelector(".split-related").getBoundingClientRect().x + 4, mid: (() => { const b = document.querySelector("#doc h1").getBoundingClientRect(); return b.x + b.width / 2; })() })') | ConvertFrom-Json
    $null = Invoke-Cdp $app 'mouse' "move $($r.o) 400; down $($r.o) 400; move $($r.o + 50) 400; move $($r.o + 100) 400; up $($r.o + 100) 400"
    $null = Invoke-Cdp $app 'mouse' "move $($r.r) 400; down $($r.r) 400; move $($r.r - 60) 400; up $($r.r - 60) 400"
    Start-Sleep -Milliseconds 300
    $a = (Js $app 'JSON.stringify({ o: document.querySelector(".outline").getBoundingClientRect().width, r: document.querySelector(".related").getBoundingClientRect().width, saved: localStorage.getItem("mdv.outline.w") + "/" + localStorage.getItem("mdv.related.w"), mid: (() => { const b = document.querySelector("#doc h1").getBoundingClientRect(); return b.x + b.width / 2; })() })') | ConvertFrom-Json
    Assert ($a.o -eq 364 -and $a.r -eq 324 -and $a.saved -eq '364/324') "dragged widths: $($a | ConvertTo-Json -Compress) (expected outline 364, related 324, saved)"
    Assert ([math]::Abs($a.mid - $r.mid) -le 1) "the reading column moved: $($r.mid) -> $($a.mid)"
    # From the minimum, dragged far past the room there is (the user saw both panels collapse): it stops where it still docks.
    $null = Js $app 'document.querySelector(".split-outline").dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true })); true'
    $x = Js $app 'document.querySelector(".split-outline").getBoundingClientRect().x + 4'
    $null = Invoke-Cdp $app 'mouse' "move $x 400; down $x 400; move $($x + 200) 400; move $($x + 500) 400; move $($x + 900) 400; up $($x + 900) 400"
    Start-Sleep -Milliseconds 300
    $f = (Js $app 'JSON.stringify({ narrow: document.documentElement.classList.contains("narrow"), o: document.body.classList.contains("outline-shown"), r: document.body.classList.contains("related-shown"), w: document.querySelector(".outline").getBoundingClientRect().width, fit: Math.min(560, Math.floor(264 + (innerWidth - 1352) / 2)) })') | ConvertFrom-Json
    Assert (-not $f.narrow -and $f.o -and $f.r -and $f.w -eq $f.fit) "dragging the outline wide from its minimum: $($f | ConvertTo-Json -Compress) (expected both panels still docked, width = room $($f.fit))"
    $null = Invoke-Cdp $app 'key' 'ctrl+shift+o'; Start-Sleep -Milliseconds 300
    $null = Invoke-Cdp $app 'mouse' 'move 40 300; move 4 300'
    Start-Sleep -Milliseconds 200
    Assert ((Js $app 'getComputedStyle(document.querySelector(".edge-outline .edge-pill")).opacity === "1"') -eq $true) "no 'Outline' tab at the left edge while it is closed"
    $null = Invoke-Cdp $app 'mouse' 'down 4 300; up 4 300'
    Assert (Wait-Until { (Js $app 'document.body.classList.contains("outline-shown")') -eq $true } 3000) "clicking the left edge tab did not open the outline"
    "dividers dragged the outline to 364 px and related to 324 px (remembered), column unmoved; from its minimum, dragged far wider, the outline stopped at the room ($($f.fit) px) with both panels docked; the left edge tab opened the closed outline"
  } finally { Stop-App $app }
}
$edge = Find-Edge
Check 'csp-layer' -SkipReason $(if (-not $edge) { 'Microsoft Edge not found' } else { '' }) -Body {
  $index = Join-Path (Split-Path $Exe) "webview\index.html"
  $csp = [regex]::Match((Get-Content $index -Raw), 'content="(default-src[^"]+)"').Groups[1].Value
  Assert ([bool]$csp) "no CSP in $index"
  $payload = @'
<script>document.title = 'PWNED:inline-script'</script>
<img src="x" onerror="document.title = 'PWNED:onerror'">
<iframe src="data:text/html,<script>parent.document.title='PWNED:iframe'</script>"></iframe>
'@
  $page = { param($head) "<!DOCTYPE html><html><head><meta charset=`"utf-8`">$head<title>safe</title></head><body>$payload</body></html>" }
  Set-Content "$Run\attack.html" (& $page "<meta http-equiv=`"Content-Security-Policy`" content=`"$csp`">") -Encoding utf8
  Set-Content "$Run\control.html" (& $page "") -Encoding utf8
  # Edge logs harmless diagnostics to stderr; under 'Stop' PowerShell 5.1 turns those into errors.
  $title = { param($f) $ErrorActionPreference = 'Continue'
    $d = & $edge --headless=new --disable-gpu --no-first-run --user-data-dir="$Run\edge-profile" --dump-dom ("file:///" + ($f -replace '\\', '/')) 2>$null | Out-String
    [regex]::Match($d, '<title>(.*?)</title>').Groups[1].Value }
  $withCsp = & $title "$Run\attack.html"; $without = & $title "$Run\control.html"
  Assert ($without -like 'PWNED*') "control page did not execute the payload (test would prove nothing): '$without'"
  Assert ($withCsp -eq 'safe') "CSP let a payload run: '$withCsp'"
  "payloads run without CSP ('$without'), blocked with it"
}

$mouseSkip = if (-not $IncludeMouse) { 'needs -IncludeMouse (moves the mouse)' } else { '' }
Check 'signoff-2-drag-drop' -SkipReason $mouseSkip -Body {
  $app = Start-App $Exe $Run
  try {
    $r = powershell -NoProfile -STA -ExecutionPolicy Bypass -File "$E2E\drag-sim.ps1" -File "$Run\picked.md" -TargetHwnd $app.Process.MainWindowHandle.ToInt64()
    Assert ("$r" -notmatch 'CANCELLED') "drag cancelled by the safety guard: $r"
    Assert (Wait-Until { (Get-Title $app) -like 'picked.md*SuzuriMD' } 5000) "drop did not open the file ($r)"
    # Task 26: the full-window overlay appeared during the drag, within 100 ms of the host's DragEnter.
    $lat = Js $app 'JSON.stringify(window.__mdvDrop ? window.__mdvDrop.latencies : null)'
    $l = @($lat | ConvertFrom-Json | ForEach-Object { $_ }) # flattened: PS 5.1 hands a JSON array on as ONE object (broke with 2 readings)
    Assert ($l.Count -ge 1) "drop overlay never showed during the drag ($lat)"
    Assert ([int]$l[0] -lt 100) "drag-over feedback took $($l[0]) ms (target < 100)"
    Assert (Js $app 'document.querySelector(".drop-overlay").hidden') "overlay still showing after the drop"
    $script:dragLatency = $l[0]
  } finally { Stop-App $app }
  $app = Start-App $Exe $Run
  try {
    $null = powershell -NoProfile -STA -ExecutionPolicy Bypass -File "$E2E\drag-sim.ps1" -File "$Run\picked.md" -TargetHwnd $app.Process.MainWindowHandle.ToInt64() -QuickExit
    Start-Sleep -Seconds 2
    Assert (-not $app.Process.HasExited) ("app crashed when the drag source vanished, exit 0x{0:X8}" -f $app.Process.ExitCode)
  } finally { Stop-App $app }
  # Task 55 (checkpoint): a drop with no Markdown file says why; two Markdown files open in two tabs.
  $app = Start-App $Exe $Run
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc .welcome")' } 15000
    # Notices hide after 5 s, about when the drag tool returns: record them as they arrive.
    $null = Js $app 'window.__notes = []; addEventListener("HybridWebViewMessageReceived", (e) => { try { const m = JSON.parse(e.detail?.message ?? "{}"); if (m.type === "notice") window.__notes.push(m.text); } catch {} }); true'
    $r = powershell -NoProfile -STA -ExecutionPolicy Bypass -File "$E2E\drag-sim.ps1" -File "$Run\secret.png" -TargetHwnd $app.Process.MainWindowHandle.ToInt64()
    Assert ("$r" -notmatch 'CANCELLED') "drag cancelled by the safety guard: $r"
    Assert (Wait-Until { Js $app '(window.__notes ?? []).some((t) => t.startsWith("SuzuriMD opens Markdown files")) && document.querySelector(".notice")?.textContent.startsWith("SuzuriMD opens Markdown files")' } 5000) "no notice for a drop without a Markdown file ($r)"
    Assert ((Js $app '!!document.querySelector("#doc .welcome")') -eq $true) "a non-Markdown drop left the welcome screen"
    $r = powershell -NoProfile -STA -ExecutionPolicy Bypass -File "$E2E\drag-sim.ps1" -File "$Run\picked.md" -More "$Run\links.md" -TargetHwnd $app.Process.MainWindowHandle.ToInt64()
    Assert ("$r" -notmatch 'CANCELLED') "drag cancelled by the safety guard: $r"
    Assert (Wait-Until { (Js $app 'document.querySelectorAll(".tab").length') -eq 2 } 8000) "two dropped Markdown files did not open two tabs ($r)"
  } finally { Stop-App $app }
  "real drag opens the file (overlay after $script:dragLatency ms); survives the source vanishing; a PNG drop -> notice; two files -> two tabs"
}

Check 'save-91' {
  # Task 91: the only write path. Off by default; on, it keeps the BOM and the line endings, writes only the open
  # document, and refuses while the file is being written or when it's read-only.
  $doc = "$Run\save91.md"; $other = "$Run\save91-other.md"
  $bomUtf8 = New-Object Text.UTF8Encoding $true
  [IO.File]::WriteAllText($doc, "# Save`r`n`r`nfirst line`r`nsecond line`r`n", $bomUtf8)
  [IO.File]::WriteAllText($other, "untouched`n", (New-Object Text.UTF8Encoding $false))
  $before = [IO.File]::ReadAllBytes($doc)
  $esc = { param($p) $p -replace '\\', '\\' }
  $save = { param($a, $path, $text) Js $a ('window.HybridWebView.SendRawMessage(JSON.stringify({ kind: "doc-save", data: JSON.stringify({ path: "' + (& $esc $path) + '", text: ' + ($text | ConvertTo-Json) + ' }) })); true') }
  New-Item -ItemType Directory -Force "$Run\data" | Out-Null
  Remove-Item "$Run\data\settings.json" -ErrorAction SilentlyContinue
  $app = Start-App $Exe $Run $doc
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    $null = & $save $app $doc "# Save`r`n`r`nEDITED`r`nsecond line`r`n"
    Assert (Wait-Until { (Js $app 'document.querySelector(".notice")?.textContent ?? ""') -like 'Editing is off*' } 5000) "no 'Editing is off' notice"
    Assert ([Convert]::ToBase64String([IO.File]::ReadAllBytes($doc)) -eq [Convert]::ToBase64String($before)) "wrote the file with editing off"
  } finally { Stop-App $app }

  [IO.File]::WriteAllText("$Run\data\settings.json", '{"editing":true}', (New-Object Text.UTF8Encoding $false))
  $app = Start-App $Exe $Run $doc
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    $edited = "# Save`r`n`r`nfirst line, edited`r`nsecond line`r`n"
    $null = & $save $app $doc $edited
    $expect = [byte[]](0xEF, 0xBB, 0xBF) + (New-Object Text.UTF8Encoding $false).GetBytes($edited)
    Assert (Wait-Until { [Convert]::ToBase64String([IO.File]::ReadAllBytes($doc)) -eq [Convert]::ToBase64String($expect) } 5000) "saved bytes differ (BOM / CRLF / text)"
    Assert (Wait-Until { (Js $app 'document.querySelector("#doc").textContent.includes("first line, edited")') -eq $true } 5000) "the page doesn't show the saved text"
    # The stored baseline is the saved text: reopened, the user's own save is not "changed since you last read it".
    # (Live, the page already holds the text it saves from Task 93 on; this host-only check can't stage that.)
    Stop-App $app
    $app = Start-App $Exe $Run $doc
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    Start-Sleep -Milliseconds 900
    Assert ((Js $app '!document.querySelector("#doc .review-bar")') -eq $true) "reopened: the user's own save shows as a change"
    Start-Sleep -Milliseconds 1200   # past the watcher's quiet window after the reopen

    $null = & $save $app $other "forged`n"   # not an open document: ignored
    Start-Sleep -Milliseconds 500
    Assert ([IO.File]::ReadAllText($other) -eq "untouched`n") "wrote a file that isn't open"

    [IO.File]::WriteAllText($doc, "# Save`r`n`r`nagent text`r`n", $bomUtf8)   # an agent writes: a save right after is refused
    Start-Sleep -Milliseconds 400
    $null = & $save $app $doc "# Save`r`n`r`nmine`r`n"
    Assert (Wait-Until { (Js $app 'document.querySelector(".notice")?.textContent ?? ""') -like '*still being written*' } 5000) "no 'still being written' notice"
    Assert ((Read-Text $doc).Contains('agent text')) "overwrote the agent's write"

    Start-Sleep -Milliseconds 1800
    (Get-Item $doc).IsReadOnly = $true
    $null = & $save $app $doc "# Save`r`n`r`nmine`r`n"
    Assert (Wait-Until { (Js $app 'document.querySelector(".notice")?.textContent ?? ""') -like '*read-only*' } 5000) "no read-only notice"
    Assert ((Read-Text $doc).Contains('agent text')) "wrote a read-only file"
    "off: refused with a notice, bytes intact; on: BOM + CRLF kept, no review of own save; other file, mid-write and read-only refused"
  } finally {
    Stop-App $app
    if (Test-Path $doc) { (Get-Item $doc).IsReadOnly = $false }
    Remove-Item "$Run\data\settings.json" -ErrorAction SilentlyContinue
  }
}

Check 'editing-92' {
  # Task 92: Settings > Editing (off by default, kept by Reset all, saved); "doc-dirty" puts a dot in the title;
  # closing with unsaved edits asks, Cancel keeps the window, Don't save closes it.
  $doc = "$Run\edit92.md"
  [IO.File]::WriteAllText($doc, "# Edit 92`n`ntext`n", (New-Object Text.UTF8Encoding $false))
  New-Item -ItemType Directory -Force "$Run\data" | Out-Null
  Remove-Item "$Run\data\settings.json" -ErrorAction SilentlyContinue
  $app = Start-App $Exe $Run $doc
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    $item = Open-AppMenu $app ('Settings' + [char]0x2026)
    $item.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    Assert (Wait-Until { Js $app '!!document.querySelector("dialog.settings[open] #set-editing")' } 8000) "no Editing switch in Settings"
    Assert ((Js $app 'document.querySelector("#set-editing").checked') -eq $false) "editing on by default"
    $null = Js $app '(() => { const e = document.querySelector("#set-editing"); e.checked = true; e.dispatchEvent(new Event("change", { bubbles: true })); e.dispatchEvent(new Event("input", { bubbles: true })); return true; })()'
    Assert (Wait-Until { (Test-Path "$Run\data\settings.json") -and ((Get-Content "$Run\data\settings.json" -Raw) -match '"editing":\s*true') } 5000) "editing not saved"
    $null = Js $app '[...document.querySelectorAll("dialog.settings .actions button")].find((b) => b.textContent === "Reset all").click(); true'
    Start-Sleep -Milliseconds 600
    Assert ((Js $app 'document.querySelector("#set-editing").checked') -eq $true) "Reset all turned editing off"
    $null = Js $app 'document.querySelector("dialog.settings").close(); true'

    $path = $doc -replace '\\', '\\'
    $null = Js $app ('window.HybridWebView.SendRawMessage(JSON.stringify({ kind: "doc-dirty", data: JSON.stringify({ path: "' + $path + '", dirty: true }) })); true')
    # (Windows PowerShell reads window titles through the ANSI code page: on a Big5 system U+2022 comes back as U+2027.)
    Assert (Wait-Until { $t = Get-Title $app; ([int]$t[0] -eq 0x2022 -or [int]$t[0] -eq 0x2027) -and $t.Substring(1).StartsWith(' edit92.md') } 5000) "no unsaved dot in the title: $(((Get-Title $app).ToCharArray() | ForEach-Object { [int]$_ }) -join ',')"

    $null = $app.Process.CloseMainWindow()
    $cancel = $null; $deadline = (Get-Date).AddSeconds(6)
    do { Start-Sleep -Milliseconds 300; $cancel = Find-InApp $app (ByName 'Cancel') } until ($cancel -or (Get-Date) -gt $deadline)
    Assert ($null -ne $cancel) "closing with unsaved edits didn't ask"
    Assert ($null -ne (Find-InApp $app (ByName "Don't save"))) "no Don't save choice"
    $cancel.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    Start-Sleep -Milliseconds 1200
    Assert (-not $app.Process.HasExited) "Cancel closed the window"

    $null = $app.Process.CloseMainWindow()
    $discard = $null; $deadline = (Get-Date).AddSeconds(6)
    do { Start-Sleep -Milliseconds 300; $discard = Find-InApp $app (ByName "Don't save") } until ($discard -or (Get-Date) -gt $deadline)
    Assert ($null -ne $discard) "second close didn't ask"
    $discard.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    Assert ($app.Process.WaitForExit(8000)) "Don't save didn't close the window"
    Assert ((Read-Text $doc) -eq "# Edit 92`n`ntext`n") "the file changed"
    "Editing off by default, saved, kept by Reset all; title dot; close asks: Cancel stays, Don't save closes; file untouched"
  } finally {
    Stop-App $app
    Remove-Item "$Run\data\settings.json" -ErrorAction SilentlyContinue
  }
}

Check 'theme' {
  # Light / dark by hand: Ctrl+Shift+L switches to the other one (remembered); ⋯ > Appearance > Follow Windows goes back.
  $doc = "$Run\theme.md"
  [IO.File]::WriteAllText($doc, "# Theme`n`ntext`n", (New-Object Text.UTF8Encoding $false))
  New-Item -ItemType Directory -Force "$Run\data" | Out-Null
  Remove-Item "$Run\data\settings.json" -ErrorAction SilentlyContinue
  $app = Start-App $Exe $Run $doc
  $dark = 'matchMedia("(prefers-color-scheme: dark)").matches'
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    $was = Js $app $dark
    $null = Invoke-Cdp $app 'key' 'ctrl+shift+l'
    Assert (Wait-Until { (Js $app $dark) -ne $was } 4000) "Ctrl+Shift+L didn't switch (dark was $was)"
    $want = if ($was) { 'light' } else { 'dark' }
    Assert (Wait-Until { (Test-Path "$Run\data\settings.json") -and ((Get-Content "$Run\data\settings.json" -Raw) -match ('"appearance":\s*"' + $want + '"')) } 5000) "not remembered as $want"
    $null = Invoke-Cdp $app 'key' 'ctrl+shift+l'
    Assert (Wait-Until { (Js $app $dark) -eq $was } 4000) "the second Ctrl+Shift+L didn't switch back"

    $sub = Open-AppMenu $app 'Appearance'
    $sub.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Expand()
    $item = $null; $deadline = (Get-Date).AddSeconds(4)
    do { Start-Sleep -Milliseconds 300; $item = Find-InApp $app (ByName 'Follow Windows') } until ($item -or (Get-Date) -gt $deadline)
    Assert ($null -ne $item) "no Follow Windows in Appearance"
    $item.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    Assert (Wait-Until { (Get-Content "$Run\data\settings.json" -Raw) -match '"appearance":\s*"follow"' } 5000) "Follow Windows not remembered"
    Assert ((Js $app $dark) -eq $was) "Follow Windows isn't Windows' scheme"
    "Ctrl+Shift+L: $(if ($was) { 'dark -> light -> dark' } else { 'light -> dark -> light' }), remembered; menu Appearance > Follow Windows"
  } finally {
    Stop-App $app
    Remove-Item "$Run\data\settings.json" -ErrorAction SilentlyContinue
  }
}

Check 'diagnostics-98' {
  # An uncaught page error lands in errors.log (data folder, local only); Copy diagnostic info puts the version,
  # Windows and that error on the clipboard (restored afterwards).
  $doc = "$Run\diag.md"
  [IO.File]::WriteAllText($doc, "# Diag`n`ntext`n", (New-Object Text.UTF8Encoding $false))
  New-Item -ItemType Directory -Force "$Run\data" | Out-Null
  Remove-Item "$Run\data\errors.log" -ErrorAction SilentlyContinue
  $saved = Get-Clipboard -Raw -ErrorAction SilentlyContinue
  $app = Start-App $Exe $Run $doc
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    $null = Js $app 'setTimeout(() => { throw new Error("e2e-boom") }); true'
    Assert (Wait-Until { (Test-Path "$Run\data\errors.log") -and ((Get-Content "$Run\data\errors.log" -Raw) -match 'page: .*e2e-boom') } 5000) "the page error isn't in errors.log"
    Set-Clipboard -Value 'mdv-before'
    $item = Open-AppMenu $app 'Copy diagnostic info'
    $item.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    Assert (Wait-Until { (Get-Clipboard -Raw) -ne 'mdv-before' } 4000) "nothing copied"
    $clip = Get-Clipboard -Raw
    Assert ($clip -match '^SuzuriMD \S+ \(portable, X64\)' -and $clip -match 'Windows 10\.' -and $clip -match 'WebView2 \d' -and $clip -match 'e2e-boom') "diagnostic info: $($clip.Substring(0, [Math]::Min(300, $clip.Length)))"
    "errors.log has the page error; Copy diagnostic info: $(($clip -split "`n")[0].Trim())"
  } finally {
    Stop-App $app
    if ($null -ne $saved) { Set-Clipboard -Value $saved } else { Set-Clipboard -Value $null }
  }
}

Check 'edit-button' {
  # The edit bar at the reading column's bottom right: Edit turns Settings > Editing on (saved); an own edit shows
  # Save beside it and never a "Changes" panel; turning off with unsaved edits keeps the block and offers Save.
  $doc = "$Run\editbtn.md"
  [IO.File]::WriteAllText($doc, "# Button`n`nA paragraph.`n", (New-Object Text.UTF8Encoding $false))
  New-Item -ItemType Directory -Force "$Run\data" | Out-Null
  Remove-Item "$Run\data\settings.json" -ErrorAction SilentlyContinue
  $app = Start-App $Exe $Run $doc
  $btn = 'document.querySelector(".toggle-edit")'
  $save = 'document.querySelector(".edit-save")'
  $para = '#doc .md-block.md-paragraph'
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    Assert (Wait-Until { Js $app '!document.querySelector(".edit-bar").hidden' } 5000) "no edit button"
    Assert ((Js $app "(() => { const r = $btn.getBoundingClientRect(); return r.bottom > innerHeight - 60 && r.right > innerWidth / 2; })()") -eq $true) "the edit button isn't at the bottom right"
    Assert ((Js $app "$btn.getAttribute('aria-pressed') + '|' + $btn.textContent + '|' + $save.hidden") -eq 'false|Edit|true') "off state: $(Js $app "$btn.getAttribute('aria-pressed') + '|' + $btn.textContent")"
    Assert ((Js $app "$btn.title") -match 'double-click a block') "the tooltip doesn't say double-click: $(Js $app "$btn.title")"
    $null = Invoke-Cdp $app 'dblclick' $para
    Start-Sleep -Milliseconds 600
    Assert ((Js $app '!document.querySelector(".block-edit")') -eq $true) "double-click edited before the button"

    $null = Invoke-Cdp $app 'key' 'ctrl+shift+f'   # the related panel open, where "Changes" would show
    $null = Js $app "$btn.click(); true"
    Assert ((Js $app "$btn.getAttribute('aria-pressed') + '|' + $btn.textContent + '|' + document.body.classList.contains('editing-on')") -eq 'true|Done editing|true') "the button didn't turn editing on"
    Assert (Wait-Until { (Test-Path "$Run\data\settings.json") -and ((Get-Content "$Run\data\settings.json" -Raw) -match '"editing":\s*true') } 5000) "editing not saved"
    $null = Invoke-Cdp $app 'dblclick' $para
    Assert (Wait-Until { Js $app '!!document.querySelector(".block-edit .cm-content")' } 8000) "double-click didn't edit after the button"
    $null = Invoke-Cdp $app 'key' 'end'
    $null = Invoke-Cdp $app 'type' ' More.'
    $null = Invoke-Cdp $app 'key' 'escape'
    Assert (Wait-Until { Js $app "!document.querySelector('.block-edit') && document.querySelector('$para').textContent.trim() === 'A paragraph. More.'" } 3000) "Esc didn't keep the typing: $(Js $app "JSON.stringify([!!document.querySelector('.block-edit'), document.querySelector('$para').textContent])")"
    Assert (Wait-Until { Js $app "!$save.hidden" } 3000) "no Save button with unsaved edits"
    Assert ((Js $app '!document.querySelector(".rel-changes")') -eq $true) "an own edit showed a Changes section: $(Js $app 'document.querySelector(".rel-changes")?.textContent')"

    $null = Invoke-Cdp $app 'dblclick' $para
    $null = Wait-Until { Js $app '!!document.querySelector(".block-edit .cm-content")' } 8000
    $null = Invoke-Cdp $app 'key' 'end'
    $null = Invoke-Cdp $app 'type' ' Again.'
    $null = Js $app "$btn.click(); true"   # with the block open and unsaved edits: kept, still on, Save offered
    Assert ((Js $app "$btn.getAttribute('aria-pressed')") -eq 'true') "turned off with unsaved edits"
    Assert ((Js $app "!document.querySelector('.block-edit') && document.querySelector('$para').textContent.trim() === 'A paragraph. More. Again.'") -eq $true) "the open block wasn't kept"
    Assert (Wait-Until { Js $app '[...document.querySelectorAll(".notice")].some((n) => n.textContent.includes("You have unsaved edits."))' } 3000) "no notice about unsaved edits"
    $null = Js $app "$save.click(); true"
    Assert (Wait-Until { (Read-Text $doc) -eq "# Button`n`nA paragraph. More. Again.`n" } 5000) "Save didn't write: $(Read-Text $doc)"
    Assert (Wait-Until { Js $app "$save.hidden && [...document.querySelectorAll('.notice')].some((n) => n.textContent.includes('Saved.'))" } 3000) "no Saved notice, or Save stayed"
    Start-Sleep -Milliseconds 900
    Assert ((Js $app '!document.querySelector(".rel-changes") && !document.querySelector("#doc .review-bar")') -eq $true) "an own save showed changes"

    $null = Js $app "$btn.click(); true"
    Assert ((Js $app "$btn.getAttribute('aria-pressed')") -eq 'false') "the button didn't turn editing off"
    Assert (Wait-Until { (Get-Content "$Run\data\settings.json" -Raw) -match '"editing":\s*false' } 5000) "off not saved"
    $null = Invoke-Cdp $app 'dblclick' $para
    Start-Sleep -Milliseconds 600
    Assert ((Js $app '!document.querySelector(".block-edit")') -eq $true) "double-click edited after turning off"
    "Edit bar bottom right (tooltip: double-click): on (saved); Esc keeps; Save appears, no Changes panel; off with unsaved edits keeps the block and offers Save; Save writes, Saved; off (saved)"
  } finally {
    Stop-App $app
    Remove-Item "$Run\data\settings.json" -ErrorAction SilentlyContinue
  }
}

Check 'edit-93' {
  # Task 93: one block in CodeMirror; Esc keeps (Ctrl+Z takes it back), Ctrl+Enter applies, IME composes once, Ctrl+S saves only that
  # block's bytes (CRLF and the link reference kept), Ctrl+Z / Ctrl+Y undo / redo, F2, closing asks.
  $doc = "$Run\edit93.md"
  $orig = "# Edit 93`r`n`r`nFirst paragraph with a [link][r].`r`n`r`nSecond paragraph stays.`r`n`r`n[r]: https://example.com/`r`n`r`n``````js`r`nlet x = 1;`r`n```````r`n"
  [IO.File]::WriteAllText($doc, $orig, (New-Object Text.UTF8Encoding $false))
  New-Item -ItemType Directory -Force "$Run\data" | Out-Null
  Remove-Item "$Run\data\settings.json" -ErrorAction SilentlyContinue
  $app = Start-App $Exe $Run $doc
  $para = '#doc .md-block.md-paragraph'
  $cm = 'document.querySelector(".block-edit .cm-content")'
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    $null = Invoke-Cdp $app 'dblclick' $para
    Start-Sleep -Milliseconds 800
    Assert ((Js $app '!document.querySelector(".block-edit")') -eq $true) "editing opened with Settings > Editing off"

    $item = Open-AppMenu $app ('Settings' + [char]0x2026)
    $item.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    $null = Wait-Until { Js $app '!!document.querySelector("dialog.settings[open] #set-editing")' } 8000
    $null = Js $app '(() => { const e = document.querySelector("#set-editing"); e.checked = true; e.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector("dialog.settings").close(); return true; })()'
    Start-Sleep -Milliseconds 400

    $null = Invoke-Cdp $app 'dblclick' $para
    Assert (Wait-Until { Js $app "!!$cm" } 8000) "double-click didn't open the editor"
    Assert ((Js $app "$cm.textContent") -eq 'First paragraph with a link.') "editor text: $(Js $app "$cm.textContent")"   # Task 94: the reference is hidden until the cursor is in the link
    Assert ((Js $app 'document.activeElement?.classList.contains("cm-content")') -eq $true) "the editor has no focus"
    $null = Invoke-Cdp $app 'type' 'NOPE '
    $null = Invoke-Cdp $app 'key' 'escape'
    Start-Sleep -Milliseconds 400
    Assert ((Js $app '!document.querySelector(".block-edit") && document.querySelector("#doc").textContent.includes("NOPE")') -eq $true) "Esc didn't keep the typing"
    $null = Invoke-Cdp $app 'key' 'ctrl+z'
    Assert (Wait-Until { Js $app '!document.querySelector("#doc").textContent.includes("NOPE")' } 3000) "Ctrl+Z didn't take the Esc-kept edit back"

    $null = Invoke-Cdp $app 'dblclick' $para
    $null = Wait-Until { Js $app "!!$cm" } 8000
    $null = Invoke-Cdp $app 'key' 'end'
    $null = Invoke-Cdp $app 'type' ' Edited'
    $null = Invoke-Cdp $app 'key' 'ctrl+enter'
    Assert (Wait-Until { (Js $app '!document.querySelector(".block-edit") && document.querySelector("#doc").textContent.includes("[link][r]") === false && document.querySelector("#doc .md-block.md-paragraph").textContent.includes("Edited")') -eq $true } 5000) "Ctrl+Enter didn't apply (or the reference stopped resolving)"
    Assert ((Js $app '!!document.querySelector("#doc .md-block.md-paragraph a[href=\"https://example.com/\"]")') -eq $true) "the link reference no longer resolves"
    Assert (Wait-Until { $t = Get-Title $app; [int]$t[0] -eq 0x2022 -or [int]$t[0] -eq 0x2027 } 4000) "no unsaved dot: $(Get-Title $app)"

    $null = Invoke-Cdp $app 'dblclick' $para
    $null = Wait-Until { Js $app "!!$cm" } 8000
    $null = Invoke-Cdp $app 'key' 'end'
    $null = Invoke-Cdp $app 'ime' ([string][char]0x3113 + '|' + [char]0x3113 + [char]0x3128 + '|' + [char]0x4E2D + [char]0x6587)
    Start-Sleep -Milliseconds 300
    $null = Invoke-Cdp $app 'key' 'ctrl+enter'
    $want = 'First paragraph with a [link][r]. Edited' + [char]0x4E2D + [char]0x6587
    Assert (Wait-Until { (Js $app '(document.querySelector("#doc .md-block.md-paragraph").textContent.match(new RegExp(String.fromCharCode(0x4e2d, 0x6587), "g")) ?? []).length') -eq 1 } 5000) "IME text missing or doubled: $(Js $app 'document.querySelector("#doc .md-block.md-paragraph").textContent')"

    $null = Invoke-Cdp $app 'key' 'ctrl+s'
    $expect = $orig.Replace('First paragraph with a [link][r].', $want)
    Assert (Wait-Until { (Read-Text $doc) -eq $expect } 5000) "saved file differs:`n$((Read-Text $doc))"
    Assert (Wait-Until { $t = Get-Title $app; -not ([int]$t[0] -eq 0x2022 -or [int]$t[0] -eq 0x2027) } 4000) "dot stayed after saving: $(Get-Title $app)"
    Start-Sleep -Milliseconds 900
    Assert ((Js $app '!document.querySelector("#doc .review-bar")') -eq $true) "the user's own edits show as a review"

    $null = Js $app 'document.activeElement?.blur(); true'
    $null = Invoke-Cdp $app 'key' 'ctrl+z'
    Assert (Wait-Until { (Js $app 'document.querySelector("#doc .md-block.md-paragraph").textContent.includes(String.fromCharCode(0x4e2d))') -eq $false } 4000) "Ctrl+Z didn't undo the last edit"
    $null = Invoke-Cdp $app 'key' 'ctrl+y'
    Assert (Wait-Until { (Js $app 'document.querySelector("#doc .md-block.md-paragraph").textContent.includes(String.fromCharCode(0x4e2d, 0x6587))') -eq $true } 4000) "Ctrl+Y didn't redo"

    $null = Js $app '(() => { const p = document.querySelectorAll("#doc .md-block.md-paragraph")[1]; const r = document.createRange(); r.selectNodeContents(p); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; })()'
    $null = Invoke-Cdp $app 'key' 'f2'
    Assert (Wait-Until { (Js $app "$($cm)?.textContent ?? ''") -eq 'Second paragraph stays.' } 5000) "F2 didn't open the selected block"
    $null = Invoke-Cdp $app 'type' 'X'
    $null = Invoke-Cdp $app 'key' 'ctrl+enter'
    $null = Wait-Until { Js $app '!document.querySelector(".block-edit")' } 3000
    $null = Invoke-Cdp $app 'key' 'ctrl+w'
    Assert (Wait-Until { Js $app '!!document.querySelector("dialog.confirm-close[open]")' } 4000) "closing a tab with unsaved edits didn't ask"
    $null = Js $app '[...document.querySelectorAll("dialog.confirm-close button")].find((b) => b.textContent === "Don''t save").click(); true'
    Assert (Wait-Until { Js $app '![...document.querySelectorAll(".tab")].some((t) => (t.dataset.path ?? "").endsWith("edit93.md"))' } 4000) "Don't save didn't close the tab: $(Js $app 'JSON.stringify([...document.querySelectorAll(".tab")].map((t) => t.dataset.path))')"
    Assert ((Read-Text $doc) -eq $expect) "Don't save wrote the file"
    "off: no editor; Esc keeps, Ctrl+Z undoes; Ctrl+Enter applies (reference still resolves); IME once; Ctrl+S = only that block's bytes, CRLF kept, no review; undo/redo; F2; close asks"
  } finally {
    Stop-App $app
    Remove-Item "$Run\data\settings.json" -ErrorAction SilentlyContinue
  }
}

Check 'close-save-93' {
  # Task 92 + 93: closing the window with an unsaved edit, Save writes it (save-all) and then the window closes.
  $doc = "$Run\close93.md"
  [IO.File]::WriteAllText($doc, "# Close`n`nKeep me.`n", (New-Object Text.UTF8Encoding $false))
  New-Item -ItemType Directory -Force "$Run\data" | Out-Null
  [IO.File]::WriteAllText("$Run\data\settings.json", '{"editing":true}', (New-Object Text.UTF8Encoding $false))
  $app = Start-App $Exe $Run $doc
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    $null = Invoke-Cdp $app 'dblclick' '#doc .md-block.md-paragraph'
    $null = Wait-Until { Js $app '!!document.querySelector(".block-edit .cm-content")' } 8000
    $null = Invoke-Cdp $app 'key' 'end'
    $null = Invoke-Cdp $app 'type' ' Saved on close.'
    $null = Invoke-Cdp $app 'key' 'ctrl+enter'
    Start-Sleep -Milliseconds 600
    $null = $app.Process.CloseMainWindow()
    $save = $null; $deadline = (Get-Date).AddSeconds(6)
    do { Start-Sleep -Milliseconds 300; $save = Find-InApp $app (ByName 'Save') } until ($save -or (Get-Date) -gt $deadline)
    Assert ($null -ne $save) "closing didn't ask"
    $save.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    if (-not $app.Process.WaitForExit(8000)) {
      $why = try { Js $app 'JSON.stringify({ notice: document.querySelector(".notice")?.textContent ?? null, title: document.title })' } catch { "?" }
      throw "the window didn't close after saving: $why; title '$(Get-Title $app)'; file: $((Read-Text $doc))"
    }
    Assert ((Read-Text $doc) -eq "# Close`n`nKeep me. Saved on close.`n") "not saved: $((Read-Text $doc))"
    "close with an unsaved edit -> Save -> written, window closed"
  } finally {
    Stop-App $app
    Remove-Item "$Run\data\settings.json" -ErrorAction SilentlyContinue
  }
}

Check 'preview-94' {
  # Task 94: opening a paragraph or heading moves nothing below it by more than 2 px (Default / Sumi / GitHub / Book);
  # the markers are hidden until the cursor is in their span; clicking into one shows it with the caret still there.
  $doc = "$Run\preview94.md"
  $md = "# Preview 94`n`nA plain start, then **bold words**, *slanted*, ``code`` and a [link](https://example.com/) to end a paragraph long enough to wrap onto a second line in the column.`n`nNext block.`n`n## A heading`n`nAfter the heading.`n"
  [IO.File]::WriteAllText($doc, $md, (New-Object Text.UTF8Encoding $false))
  New-Item -ItemType Directory -Force "$Run\data" | Out-Null
  [IO.File]::WriteAllText("$Run\data\settings.json", '{"editing":true}', (New-Object Text.UTF8Encoding $false))
  $app = Start-App $Exe $Run $doc
  $top = { param($i) [double](Js $app "Math.round(document.querySelectorAll('#doc .md-block')[$i].getBoundingClientRect().top * 10) / 10") }
  $out = @()
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    foreach ($style in 'sumi', 'github', 'book', '') {
      $item = Open-AppMenu $app ('Settings' + [char]0x2026)
      $item.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
      $null = Wait-Until { Js $app '!!document.querySelector("dialog.settings[open]")' } 8000
      $null = Js $app ("(() => { const r = document.querySelector('dialog.settings input[name=style][value=""$style""]'); r.checked = true; r.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('dialog.settings').close(); return true; })()")
      Start-Sleep -Milliseconds 700
      $name = if ($style) { $style } else { 'default' }

      $before = & $top 2   # "Next block."
      $rendered = (Js $app 'document.querySelectorAll("#doc .md-block")[1].textContent.replace(/\s+/g, " ").trim()')
      $null = Invoke-Cdp $app 'dblclick' '#doc .md-block.md-paragraph'
      Assert (Wait-Until { Js $app '!!document.querySelector(".block-edit .cm-content")' } 8000) "[$name] no editor"
      Start-Sleep -Milliseconds 300
      $after = & $top 2
      Assert ([math]::Abs($after - $before) -le 2) "[$name] opening the paragraph moved the next block $before -> $after"
      $shown = (Js $app 'document.querySelector(".block-edit .cm-content").textContent.replace(/\s+/g, " ").trim()')
      Assert ($shown -eq $rendered) "[$name] the editor doesn't read as rendered:`n  $shown`n  $rendered"
      $null = Invoke-Cdp $app 'click' '.block-edit .tok-strong'
      Assert (Wait-Until { (Js $app 'document.querySelector(".block-edit .cm-content").textContent.includes("**bold words**")') -eq $true } 3000) "[$name] clicking into the bold text didn't show its markers"
      Assert ((Js $app '(() => { const n = getSelection().anchorNode; const e = n?.nodeType === 3 ? n.parentElement : n; return !!e?.closest(".tok-strong"); })()') -eq $true) "[$name] the caret left the bold text when its markers appeared"
      Assert ((Js $app 'document.querySelector(".block-edit .cm-content").textContent.includes("https://example.com/")') -eq $false) "[$name] the link target shows while the cursor is elsewhere"
      $null = Invoke-Cdp $app 'key' 'escape'
      $null = Wait-Until { Js $app '!document.querySelector(".block-edit")' } 3000

      $hBefore = & $top 4   # "After the heading."
      $null = Invoke-Cdp $app 'dblclick' '#doc .md-block.md-heading h2'
      Assert (Wait-Until { Js $app '!!document.querySelector(".block-edit h2.block-edit-host .cm-content")' } 8000) "[$name] the heading isn't edited in an h2"
      Start-Sleep -Milliseconds 300
      $hAfter = & $top 4
      Assert ([math]::Abs($hAfter - $hBefore) -le 2) "[$name] opening the heading moved the next block $hBefore -> $hAfter"
      Assert ((Js $app 'document.querySelector(".block-edit .cm-content").textContent') -eq '## A heading') "[$name] heading text: $(Js $app 'document.querySelector(".block-edit .cm-content").textContent')"
      $null = Invoke-Cdp $app 'key' 'escape'
      $null = Wait-Until { Js $app '!document.querySelector(".block-edit")' } 3000
      $out += "$name p $([math]::Abs($after - $before)) / h $([math]::Abs($hAfter - $hBefore)) px"
    }
    "next block moved: $($out -join ', '); markers hidden until the cursor is in their span; caret stays"
  } finally {
    Stop-App $app
    Remove-Item "$Run\data\settings.json" -ErrorAction SilentlyContinue
  }
}

Check 'blocks-95' {
  # Task 95: Enter on an empty last line -> a new block below; split + join gives back every byte; no join across a
  # link reference; HTML paste -> Markdown, literal in a fence (synthetic paste events: the clipboard is never used).
  $doc = "$Run\blocks95.md"
  $f = '```'
  $orig = "# B`n`nFirst para.`n`nSecond para.`n`n[r]: https://x.test/`n`nThird para.`n`n$f`ncode`n$f`n"
  [IO.File]::WriteAllText($doc, $orig, (New-Object Text.UTF8Encoding $false))
  New-Item -ItemType Directory -Force "$Run\data" | Out-Null
  [IO.File]::WriteAllText("$Run\data\settings.json", '{"editing":true}', (New-Object Text.UTF8Encoding $false))
  $app = Start-App $Exe $Run $doc
  $cm = 'document.querySelector(".block-edit .cm-content")'
  $paras = { (Js $app 'JSON.stringify([...document.querySelectorAll("#doc .md-block.md-paragraph")].map((p) => p.textContent.trim()))') | ConvertFrom-Json | ForEach-Object { $_ } }   # unrolled: PS 5.1 passes a JSON array as one object
  $paste = { param($html, $text) Js $app ("(() => { const d = new DataTransfer(); d.setData('text/html', " + ($html | ConvertTo-Json) + "); d.setData('text/plain', " + ($text | ConvertTo-Json) + "); document.querySelector('.block-edit .cm-content').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); return true; })()") }
  $open = { param($sel) $null = Invoke-Cdp $app 'dblclick' $sel; Assert (Wait-Until { Js $app "!!$cm" } 8000) "no editor for $sel" }
  $closed = { $null = Wait-Until { Js $app '!document.querySelector(".block-edit")' } 4000 }
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    # A new block: End, Enter, Enter.
    & $open '#doc .md-block.md-paragraph'
    $null = Invoke-Cdp $app 'key' 'end'
    $null = Invoke-Cdp $app 'key' 'enter'
    $null = Invoke-Cdp $app 'key' 'enter'
    Assert (Wait-Until { Js $app '!!document.querySelector(".block-edit-new .cm-content")' } 5000) "Enter on an empty last line didn't open a new block"
    $null = Invoke-Cdp $app 'type' 'Inserted para.'
    $null = Invoke-Cdp $app 'key' 'ctrl+enter'
    & $closed
    Assert (Wait-Until { (@(& $paras)[0..2] -join '|') -eq 'First para.|Inserted para.|Second para.' } 4000) "new block: $((& $paras) -join '|')"

    # Split "Second para." inside a word ("Sec|ond": CodeMirror's Enter eats a space after the caret), then join it back.
    $null = Invoke-Cdp $app 'dblclick' '#doc .md-block.md-paragraph:nth-of-type(4)'
    $null = Wait-Until { (Js $app "$($cm)?.textContent ?? ''") -eq 'Second para.' } 5000
    Assert ((Js $app "$cm.textContent") -eq 'Second para.') "opened the wrong block: $(Js $app "$cm.textContent")"
    $null = Invoke-Cdp $app 'key' 'home'
    foreach ($k in 1..3) { $null = Invoke-Cdp $app 'key' 'arrowright' }
    $null = Invoke-Cdp $app 'key' 'enter'
    $null = Invoke-Cdp $app 'key' 'enter'
    $null = Invoke-Cdp $app 'key' 'ctrl+enter'
    & $closed
    Assert (Wait-Until { $p = @(& $paras); ($p -contains 'Sec') -and ($p -contains 'ond para.') } 4000) "split: $((& $paras) -join '|')"
    $i = [array]::IndexOf([string[]](& $paras), 'ond para.')
    $null = Invoke-Cdp $app 'dblclick' "#doc .md-block.md-paragraph:nth-of-type($($i + 2))"
    $null = Wait-Until { (Js $app "$($cm)?.textContent ?? ''") -match 'para\.$' } 5000
    $null = Invoke-Cdp $app 'key' 'home'
    $null = Invoke-Cdp $app 'key' 'backspace'
    Assert (Wait-Until { (Js $app "$($cm)?.textContent ?? ''") -eq 'Second para.' } 5000) "Backspace didn't join: $(Js $app "$($cm)?.textContent ?? ''")"
    $null = Invoke-Cdp $app 'key' 'escape'
    & $closed

    # No join across the link reference.
    $i = [array]::IndexOf([string[]](& $paras), 'Third para.')   # blocks are div siblings: paragraph i is div i + 2 (after the h1)
    $null = Invoke-Cdp $app 'dblclick' "#doc .md-block.md-paragraph:nth-of-type($($i + 2))"
    $null = Wait-Until { (Js $app "$($cm)?.textContent ?? ''") -eq 'Third para.' } 5000
    $null = Invoke-Cdp $app 'key' 'home'
    $null = Invoke-Cdp $app 'key' 'backspace'
    Assert (Wait-Until { (Js $app 'document.querySelector(".notice")?.textContent ?? ""') -like 'Something sits between*' } 4000) "no notice for a join across a reference"
    Assert ((Js $app "$($cm)?.textContent ?? ''") -eq 'Third para.') "the paragraph changed"
    $null = Invoke-Cdp $app 'key' 'escape'
    & $closed

    # Paste HTML as Markdown, and literally inside a fence.
    & $open '#doc .md-block.md-paragraph'
    $null = Invoke-Cdp $app 'key' 'end'
    $null = Invoke-Cdp $app 'type' ' '
    $null = & $paste '<b>pasted</b>' 'pasted'
    $null = Invoke-Cdp $app 'key' 'ctrl+enter'
    & $closed
    & $open '#doc .md-block.md-fence pre'
    $null = Invoke-Cdp $app 'key' 'ctrl+home'
    $null = Invoke-Cdp $app 'key' 'arrowdown'
    $null = Invoke-Cdp $app 'key' 'end'
    $null = & $paste '<b>plain</b>' ' plain'
    $null = Invoke-Cdp $app 'key' 'ctrl+enter'
    & $closed

    $null = Invoke-Cdp $app 'key' 'ctrl+s'
    $expect = "# B`n`nFirst para. **pasted**`n`nInserted para.`n`nSecond para.`n`n[r]: https://x.test/`n`nThird para.`n`n$f`ncode plain`n$f`n"
    if (-not (Wait-Until { (Read-Text $doc) -eq $expect } 5000)) {
      $got = (Read-Text $doc)
      $note = Js $app 'document.querySelector(".notice")?.textContent ?? "-"'
      $page = Js $app 'document.querySelector("#doc .md-doc")?.innerText ?? "-"'
      throw "saved ($($got.Length) chars, notice '$note', title '$(Get-Title $app)'):`n$got`n--- page:`n$page"
    }
    "new block below; split + join = same bytes; no join across a reference; HTML -> **pasted**; fence paste literal; saved"
  } finally {
    Stop-App $app
    Remove-Item "$Run\data\settings.json" -ErrorAction SilentlyContinue
  }
}

Check 'merge-96' {
  # Task 96: an agent writes while there are unsaved edits. Untouched blocks take the file's version, the edited block
  # stays; a block both changed opens a side-by-side choice, and saving waits until it is decided.
  $doc = "$Run\merge96.md"
  $utf8 = New-Object Text.UTF8Encoding $false
  [IO.File]::WriteAllText($doc, "# M`n`nGoal: ship.`n`nSteps: one.`n`nRisks: none.`n", $utf8)
  New-Item -ItemType Directory -Force "$Run\data" | Out-Null
  [IO.File]::WriteAllText("$Run\data\settings.json", '{"editing":true}', $utf8)
  $app = Start-App $Exe $Run $doc
  $cm = 'document.querySelector(".block-edit .cm-content")'
  $text = { Js $app '(() => { const c = document.querySelector("#doc .md-doc").cloneNode(true); c.querySelectorAll("del, details, .review-bar").forEach((e) => e.remove()); return c.textContent; })()' }   # without the review's removed words
  $edit = { param($n, $add)
    $null = Invoke-Cdp $app 'dblclick' "#doc .md-block.md-paragraph:nth-of-type($n)"
    Assert (Wait-Until { Js $app "!!$cm" } 8000) "no editor for paragraph $n"
    $null = Invoke-Cdp $app 'key' 'home'
    $null = Invoke-Cdp $app 'type' $add
    $null = Invoke-Cdp $app 'key' 'ctrl+enter'
    $null = Wait-Until { Js $app '!document.querySelector(".block-edit")' } 4000 }
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    & $edit 2 'Now '   # "Goal: ship." (div 2, after the h1) -> "Now Goal: ship.", unsaved
    [IO.File]::WriteAllText($doc, "# M`n`nGoal: ship.`n`nSteps: one, three.`n`nRisks: the queue.`n", $utf8)
    Assert (Wait-Until { $t = & $text; $t.Contains('Now Goal: ship.') -and $t.Contains('Steps: one, three.') -and $t.Contains('Risks: the queue.') } 6000) "no clean merge: $(& $text)"
    Assert ((Js $app '!document.querySelector("dialog.merge")') -eq $true) "a clean merge asked anyway"

    & $edit 3 'Mine '   # "Steps: one, three." -> "Mine Steps: one, three."
    [IO.File]::WriteAllText($doc, "# M`n`nGoal: ship.`n`nSteps: one, three, five.`n`nRisks: the queue.`n", $utf8)
    Assert (Wait-Until { Js $app '!!document.querySelector("dialog.merge[open]")' } 6000) "a block changed on both sides didn't ask"
    $sides = (Js $app 'JSON.stringify([...document.querySelectorAll("dialog.merge .merge-text")].map((p) => p.textContent))') | ConvertFrom-Json | ForEach-Object { $_ }
    Assert (($sides -join '|') -eq 'Mine Steps: one, three.|Steps: one, three, five.') "sides: $($sides -join '|')"
    $null = Js $app '[...document.querySelectorAll("dialog.merge button")].find((b) => b.textContent === "Decide later").click(); true'
    Start-Sleep -Milliseconds 1700   # past the host's "still being written" window
    $null = Invoke-Cdp $app 'key' 'ctrl+s'
    Assert (Wait-Until { Js $app '!!document.querySelector("dialog.merge[open]")' } 4000) "Ctrl+S with an undecided block didn't bring the choice back"
    Assert ((Read-Text $doc).Contains('five') -and -not (Read-Text $doc).Contains('Now')) "saved with an undecided block"
    $null = Js $app '[...document.querySelectorAll("dialog.merge button")].find((b) => b.textContent.startsWith("Use the file")).click(); true'
    Assert (Wait-Until { Js $app '!document.querySelector("dialog.merge")' } 3000) "the dialog stayed after the last choice"
    Assert (Wait-Until { (& $text).Contains('Steps: one, three, five.') } 3000) "the file's version wasn't taken: $(& $text)"

    $null = Invoke-Cdp $app 'key' 'ctrl+s'
    $expect = "# M`n`nNow Goal: ship.`n`nSteps: one, three, five.`n`nRisks: the queue.`n"
    Assert (Wait-Until { (Read-Text $doc) -eq $expect } 5000) "saved:`n$((Read-Text $doc))"
    "clean merge (mine kept, theirs in); conflict shown side by side; save refused until decided; file's version taken; saved"
  } finally {
    Stop-App $app
    Remove-Item "$Run\data\settings.json" -ErrorAction SilentlyContinue
  }
}

Check 'undo-97' {
  # Task 97: undo one change from the review. The file gets that change's earlier text back (bytes exact, CRLF kept),
  # the others stay; the review keeps its baseline, so the change leaves it; the undo can be undone once; refused while
  # the file is being written; "Undo all" puts back the compared version exactly.
  $doc = "$Run\undo97.md"
  $utf8 = New-Object Text.UTF8Encoding $false
  $j = { param([string[]]$xs) ($xs -join "`r`n`r`n") + "`r`n" }
  $base = & $j '# U', 'Alpha.', 'Bravo.', 'Charlie.', 'Delta.', 'Echo.'
  $agent = & $j '# U', 'Alpha, changed.', 'Bravo.', 'Charlie, changed.', 'Delta.', 'Echo.', 'Foxtrot is new.'
  [IO.File]::WriteAllText($doc, $base, $utf8)
  New-Item -ItemType Directory -Force "$Run\data" | Out-Null
  [IO.File]::WriteAllText("$Run\data\settings.json", '{"editing":true}', $utf8)
  $app = Start-App $Exe $Run $doc
  $count = { Js $app 'document.querySelectorAll(".rel-changes .change-undo").length' }
  $undo = { param($n)
    $null = Js $app "document.querySelectorAll('.rel-changes .change-undo')[$n].click(); true"
    Assert (Wait-Until { Js $app '!!document.querySelector("dialog.confirm-close[open]")' } 3000) "undo didn't ask"
    $null = Js $app '[...document.querySelectorAll("dialog.confirm-close button")].find((b) => b.textContent === "Undo").click(); true' }
  try {
    $null = Wait-Until { Js $app '!!document.querySelector("#doc h1")' } 15000
    [IO.File]::WriteAllText($doc, $agent, $utf8)   # the agent's write, while open: reviewed against the version opened
    Assert (Wait-Until { (& $count) -eq 3 } 8000) "undo buttons: $(& $count) (expected 3)"
    Start-Sleep -Milliseconds 1700   # past the host's "still being written" window

    & $undo 1   # "Charlie, changed." -> "Charlie."
    $one = & $j '# U', 'Alpha, changed.', 'Bravo.', 'Charlie.', 'Delta.', 'Echo.', 'Foxtrot is new.'
    Assert (Wait-Until { (Read-Text $doc) -eq $one } 5000) "after undoing one:`n$((Read-Text $doc))"
    Assert (Wait-Until { (& $count) -eq 2 } 4000) "the undone change still listed ($(& $count))"
    Assert (Wait-Until { Js $app '!!document.activeElement?.matches(".review-added") && document.activeElement.textContent.includes("Foxtrot")' } 3000) "focus didn't move on to the next change"

    Assert (Wait-Until { Js $app '!!document.querySelector(".notice:not([hidden]) .notice-action")' } 3000) "no 'Undo' on the notice"
    $null = Js $app 'document.querySelector(".notice .notice-action").click(); true'   # undo the undo
    Assert (Wait-Until { (Read-Text $doc) -eq $agent } 5000) "undo of the undo:`n$((Read-Text $doc))"
    Assert (Wait-Until { (& $count) -eq 3 } 4000) "the change didn't come back to the review ($(& $count))"

    Start-Sleep -Milliseconds 1700
    $busy = & $j '# U', 'Alpha, changed again.', 'Bravo.', 'Charlie, changed.', 'Delta.', 'Echo.', 'Foxtrot is new.'
    [IO.File]::WriteAllText($doc, $busy, $utf8)   # the agent writes again: an undo right now is refused
    $null = Wait-Until { Js $app 'document.querySelector("#doc").textContent.includes("changed again")' } 4000
    & $undo 1
    Start-Sleep -Milliseconds 800
    Assert ((Read-Text $doc) -eq $busy) "an undo was written during a burst"
    Assert (Wait-Until { Js $app 'document.querySelector("#doc").textContent.includes("Charlie, changed.")' } 3000) "the page kept the refused undo"

    Start-Sleep -Milliseconds 1700
    $null = Js $app 'document.querySelector(".review-undo-all").click(); true'
    Assert (Wait-Until { Js $app '!!document.querySelector("dialog.confirm-close[open]")' } 3000) "Undo all didn't ask"
    $null = Js $app '[...document.querySelectorAll("dialog.confirm-close button")].find((b) => b.textContent === "Undo").click(); true'
    Assert (Wait-Until { (Read-Text $doc) -eq $base } 5000) "after Undo all:`n$((Read-Text $doc))"
    Assert (Wait-Until { Js $app '!document.querySelector("#doc .review-bar")' } 4000) "a review left after Undo all"
    "one of three undone (CRLF bytes exact, others kept, focus on the next); undo of the undo; refused mid-write; Undo all = the opened version"
  } finally {
    Stop-App $app
    Remove-Item "$Run\data\settings.json" -ErrorAction SilentlyContinue
  }
}

$perfSkip = if (-not $IncludePerf) { 'needs -IncludePerf' } elseif (-not $edge) { 'Microsoft Edge not found' } else { '' }
Check 'perf-1mb' -SkipReason $perfSkip -Body {
  $engine = Join-Path $Repo "engine"
  $port = Get-FreePort
  $vite = Start-Process node -ArgumentList "node_modules/vite/bin/vite.js", "--port", $port, "--strictPort" -WorkingDirectory $engine -PassThru -WindowStyle Hidden
  try {
    Assert (Wait-Until { try { (Invoke-WebRequest "http://localhost:$port/perf.html" -UseBasicParsing -TimeoutSec 60).StatusCode -eq 200 } catch { $false } } 180000) "vite did not start"
    $ErrorActionPreference = 'Continue'   # Edge stderr diagnostics (see csp-layer)
    $runs = foreach ($i in 1..3) {
      $d = & $edge --headless=new --disable-gpu --no-first-run --user-data-dir="$Run\edge-profile" --dump-dom "http://localhost:$port/perf.html?bytes=1000000" 2>$null | Out-String
      ([regex]::Match($d, '<pre id="result">(.*?)</pre>').Groups[1].Value | ConvertFrom-Json).renderAttachLayoutMs
    }
    $median = ($runs | Sort-Object)[1]
    Assert ($median -lt 1000) "1 MB median $median ms - gross regression (target < 500 on a quiet machine)"
    $note = if ($median -lt 500) { 'within target' } else { 'over 500: re-measure on a quiet machine' }
    "1 MB render+layout median $median ms ($($runs -join '/')) - $note"
  } finally { Stop-Process -Id $vite.Id -Confirm:$false -ErrorAction SilentlyContinue }
}

# ---------------------------------------------------------------------------------------------
Remove-Item $Run -Recurse -Force -ErrorAction SilentlyContinue
Write-Host ""
Write-Host ("MdViewerr e2e - " + $Exe)
$results | Format-Table -AutoSize -Wrap | Out-String -Width 220 | Write-Host
$failed = @($results | Where-Object Result -eq 'FAIL').Count
$passed = @($results | Where-Object Result -eq 'PASS').Count
if ($failed) { Write-Host "$failed check(s) FAILED"; exit 1 }
if (-not $passed) { Write-Host "NO checks ran (check -Only names) - not a pass"; exit 2 }
Write-Host "$passed check(s) passed"; exit 0
