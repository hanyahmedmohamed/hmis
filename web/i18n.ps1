param([Parameter(Mandatory = $true)][string[]]$Files)

$A = '\u0600-\u06FF'
$trim = [char[]](' ', "`t", ':', '|', '-', ',', '.', '?', '!', '/', '(', [char]0x060C, [char]0x061F)
$cls = '[^<>{}''"`\r\n]*'
$textPat = '(?<=[>}])(' + $cls + '[' + $A + ']' + $cls + ')(?=[<{])'
$attrPat = '\b([A-Za-z]+)="([^"{}]*[' + $A + '][^"{}]*)"'
$quotePat = '''([^''<>{}\r\n]*[' + $A + '][^''<>{}\r\n]*)'''

$attrEval = { param($m) $m.Groups[1].Value + '={t("' + $m.Groups[2].Value + '")}' }
$textEval = {
  param($m)
  $s = $m.Value
  $core = $s.Trim($trim)
  if (-not $core) { return $s }
  $i = $s.IndexOf($core, [StringComparison]::Ordinal)
  $s.Substring(0, $i) + '{t("' + $core + '")}' + $s.Substring($i + $core.Length)
}
$quoteEval = { param($m) "t('" + $m.Groups[1].Value + "')" }

foreach ($f in $Files) {
  $c = Get-Content $f -Raw -Encoding UTF8
  if ($c -match "from '\.\./lang'") { "skip (already done): $f"; continue }

  $c = [regex]::Replace($c, $attrPat, $attrEval)
  $c = [regex]::Replace($c, $textPat, $textEval)
  $c = [regex]::Replace($c, $quotePat, $quoteEval)

  $c = $c.Replace('`السعر النهائي: ', '`${t("السعر النهائي")}: ')
  $c = $c.Replace('style={{ textAlign: ''right'' }}', 'style={{ textAlign: dir() === ''rtl'' ? ''right'' : ''left'' }}')
  $c = $c.Replace('width: ''100%'', textAlign: ''right''', 'width: ''100%'', textAlign: ''start''')
  $c = $c.Replace('dir="rtl"', 'dir={dir()}')

  $hook = [regex]::IsMatch($c, 'export default function \w+\(\) \{')
  if ($hook) { $c = [regex]::Replace($c, '(export default function \w+\(\) \{\r?\n)', '$1  useLang();' + "`r`n") }

  $names = @()
  if ($c -match '\bt\(') { $names += 't' }
  if ($hook) { $names += 'useLang' }
  if ($c.Contains('dir()')) { $names += 'dir' }
  $c = "import { " + ($names -join ', ') + " } from '../lang';`r`n" + $c

  Set-Content $f $c -Encoding UTF8
  "converted: $f"
}
