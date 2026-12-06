# AstrBot 聊天桥接
# ------------------------------------------------------------
# 跑在部署 AstrBot 的那台电脑上。它主动去网站取待回答的消息，
# 本地问 AstrBot，再把答案送回网站 —— 全程不需要任何入站连接，
# 不用公网 IP，不用配路由器。
#
# 用法：双击「启动聊天桥.bat」
#
# 需要的文件（都在同目录）：
#   submissions-token.txt   管理员 token（从网站后台拿，不进 git）
#   astrbot-config.txt      AstrBot 地址和 API Key，格式见下
#
# astrbot-config.txt 内容示例：
#   url=http://127.0.0.1:6185
#   key=abk_xxxxxxxxxxxxxxxx
#   # 可选，默认 1500 毫秒
#   interval=1500
# ------------------------------------------------------------

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Site = "https://samlamp.top"
$TokenFile = Join-Path $Here "submissions-token.txt"
$ConfFile = Join-Path $Here "astrbot-config.txt"
$LogFile = Join-Path $Here "chat-bridge.log"

# 单个文档最多塞多少字给模型。太大既烧 token 又会把上下文顶掉。
$script:MaxDocChars = 20000
# 一次消息里所有文档合计上限
$script:MaxDocCharsTotal = 30000
# WSL 里既没 pdftotext 也没 python 时置 true，避免每次 PDF 都白等一遍
$script:WslBroken = $false

# ---------- 读取配置 ----------
if (-not (Test-Path $TokenFile)) {
    Write-Host "缺少 submissions-token.txt" -ForegroundColor Red
    Write-Host "把管理员 token 单独一行写进去。"
    Read-Host "按回车退出"; exit 1
}
$Token = (Get-Content $TokenFile -Raw).Trim()

if (-not (Test-Path $ConfFile)) {
    @"
# AstrBot 连接配置（本文件不会进 git）
# url 是 AstrBot 的 WebUI 地址，默认端口 6185
url=http://127.0.0.1:6185
# key 在 AstrBot WebUI 的「设置 → OpenAPI」里创建，形如 abk_xxx
key=
# 多久去网站取一次消息（毫秒）
interval=1500
"@ | Set-Content $ConfFile -Encoding UTF8
    Write-Host "已生成 astrbot-config.txt，请填好 url 和 key 后重新运行。" -ForegroundColor Yellow
    Read-Host "按回车退出"; exit 1
}

$Conf = @{}
foreach ($line in Get-Content $ConfFile -Encoding UTF8) {
    $t = $line.Trim()
    if (-not $t -or $t.StartsWith("#")) { continue }
    $i = $t.IndexOf("=")
    if ($i -lt 1) { continue }
    $Conf[$t.Substring(0, $i).Trim()] = $t.Substring($i + 1).Trim()
}

$AstrUrl = if ($Conf["url"]) { $Conf["url"].TrimEnd("/") } else { "http://127.0.0.1:6185" }
$AstrKey = $Conf["key"]
$Interval = 1500
if ($Conf["interval"]) { try { $Interval = [int]$Conf["interval"] } catch { } }

if (-not $AstrKey) {
    Write-Host "astrbot-config.txt 里还没填 key。" -ForegroundColor Red
    Write-Host "去 AstrBot 的 WebUI「设置 → OpenAPI」创建一个 API Key（形如 abk_xxx）。"
    Read-Host "按回车退出"; exit 1
}

function Log([string]$msg, [string]$color = "Gray") {
    $line = "[{0}] {1}" -f (Get-Date -Format "HH:mm:ss"), $msg
    Write-Host $line -ForegroundColor $color
    try { Add-Content -Path $LogFile -Value $line -Encoding UTF8 } catch { }
}

# ---------- JSON 序列化 ----------
# PowerShell 5.1 的 ConvertTo-Json 有个坑：只有一个元素的数组会被写成一个对象，
# 而不是 [ {...} ]。AstrBot 收到非数组的 message 会直接当空消息，
# 于是报 "Message content is empty (reply only is not allowed)"。
# 这里自己写一份，数组永远输出数组。
function ConvertTo-JsonStrict($Value) {
    if ($null -eq $Value) { return 'null' }

    if ($Value -is [string]) {
        $sb = New-Object System.Text.StringBuilder
        [void]$sb.Append('"')
        foreach ($ch in $Value.ToCharArray()) {
            $code = [int]$ch
            if ($ch -eq '\') { [void]$sb.Append('\\') }
            elseif ($ch -eq '"') { [void]$sb.Append('\"') }
            elseif ($ch -eq "`n") { [void]$sb.Append('\n') }
            elseif ($ch -eq "`r") { [void]$sb.Append('\r') }
            elseif ($ch -eq "`t") { [void]$sb.Append('\t') }
            elseif ($code -lt 32) { [void]$sb.Append(('\u{0:x4}' -f $code)) }
            else { [void]$sb.Append($ch) }
        }
        [void]$sb.Append('"')
        return $sb.ToString()
    }

    if ($Value -is [bool]) { if ($Value) { return 'true' } else { return 'false' } }

    if ($Value -is [int] -or $Value -is [long] -or $Value -is [double] -or $Value -is [decimal] -or $Value -is [single]) {
        return ([string]$Value).Replace(',', '.')
    }

    if ($Value -is [System.Collections.IDictionary]) {
        $items = New-Object System.Collections.ArrayList
        foreach ($k in $Value.Keys) {
            [void]$items.Add('"' + [string]$k + '":' + (ConvertTo-JsonStrict $Value[$k]))
        }
        return '{' + ($items.ToArray() -join ',') + '}'
    }

    if ($Value -is [System.Collections.IEnumerable]) {
        $items = New-Object System.Collections.ArrayList
        foreach ($x in $Value) { [void]$items.Add((ConvertTo-JsonStrict $x)) }
        return '[' + ($items.ToArray() -join ',') + ']'
    }

    return (ConvertTo-JsonStrict ([string]$Value))
}

# ---------- HTTP 工具（统一按 UTF-8 解码，否则中文会乱码） ----------
function Invoke-Utf8 {
    param(
        [string]$Url,
        [string]$Method = "GET",
        $Body = $null,
        [hashtable]$Headers = @{},
        [int]$TimeoutSec = 60
    )
    $params = @{
        Uri         = $Url
        Method      = $Method
        Headers     = $Headers
        TimeoutSec  = $TimeoutSec
        ErrorAction = "Stop"
    }
    if ($null -ne $Body) {
        $json = if ($Body -is [string]) { $Body } else { ConvertTo-JsonStrict $Body }
        $params["Body"] = [System.Text.Encoding]::UTF8.GetBytes($json)
        $params["ContentType"] = "application/json; charset=utf-8"
    }
    $resp = Invoke-WebRequest @params
    $bytes = $resp.RawContentStream.ToArray()
    return [System.Text.Encoding]::UTF8.GetString($bytes)
}

# ---------- 附件 ----------

# 扩展名 → MIME。AstrBot 靠它决定 attachment.type，
# 填错了图片会被当成普通文件，模型就不当图看了。
function Get-MimeByExt([string]$Ext) {
    switch ($Ext.ToLower()) {
        ".jpg"  { "image/jpeg" }
        ".jpeg" { "image/jpeg" }
        ".png"  { "image/png" }
        ".gif"  { "image/gif" }
        ".webp" { "image/webp" }
        ".pdf"  { "application/pdf" }
        ".txt"  { "text/plain" }
        ".md"   { "text/markdown" }
        ".docx" { "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }
        ".xlsx" { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }
        ".pptx" { "application/vnd.openxmlformats-officedocument.presentationml.presentation" }
        ".zip"  { "application/zip" }
        default { "application/octet-stream" }
    }
}

# 从网站把附件下到本地临时目录
function Save-RemoteAttachment([string]$Url, [string]$Dir, [string]$Name) {
    if (-not (Test-Path $Dir)) { New-Item -ItemType Directory -Path $Dir -Force | Out-Null }
    $safe = if ($Name) { [System.IO.Path]::GetFileName($Name) } else { "" }
    if (-not $safe) { $safe = "attachment" }
    $dst = Join-Path $Dir $safe
    $null = Invoke-WebRequest -Uri $Url -OutFile $dst -UseBasicParsing -TimeoutSec 60
    return $dst
}

# 上传给 AstrBot 换一个 attachment_id。
# PowerShell 5.1 没有 Invoke-RestMethod -Form，只能手搓 multipart。
function Send-AstrBotFile([string]$LocalPath) {
    Add-Type -AssemblyName System.Net.Http -ErrorAction SilentlyContinue

    $client = New-Object System.Net.Http.HttpClient
    $client.Timeout = [TimeSpan]::FromSeconds(120)
    $client.DefaultRequestHeaders.Authorization =
        New-Object System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", $AstrKey)

    $form = New-Object System.Net.Http.MultipartFormDataContent
    try {
        $bytes = [System.IO.File]::ReadAllBytes($LocalPath)
        $part = New-Object System.Net.Http.ByteArrayContent -ArgumentList (,$bytes)
        $part.Headers.ContentType =
            [System.Net.Http.Headers.MediaTypeHeaderValue]::Parse((Get-MimeByExt ([System.IO.Path]::GetExtension($LocalPath))))
        $form.Add($part, "file", [System.IO.Path]::GetFileName($LocalPath))

        $resp = $client.PostAsync("$AstrUrl/api/v1/file", $form).Result
        $body = $resp.Content.ReadAsStringAsync().Result

        if (-not $resp.IsSuccessStatusCode) {
            $head = $body.Substring(0, [Math]::Min(200, $body.Length))
            throw ("上传失败 " + [int]$resp.StatusCode + "：" + $head)
        }

        $j = $body | ConvertFrom-Json
        if (-not $j.data -or -not $j.data.attachment_id) { throw ("返回里没有 attachment_id：" + $body) }
        return @{ id = $j.data.attachment_id; type = $j.data.type; name = $j.data.filename }
    }
    finally {
        $form.Dispose()
        $client.Dispose()
    }
}

# ---------- 文档文本抽取 ----------
# 为什么需要这一段：
# AstrBot 收到 file 类型的消息段时，只会往 prompt 里塞一行
#   [File Attachment: name 报告.pdf, path /app/data/attachments/报告.pdf]
# 也就是说模型只看到文件名和路径，正文一个字都没给。
# 想让模型真的读得懂，只能在桥接这边先把文本抽出来，当普通文字发过去。

function Add-ZipAssembly {
    try { Add-Type -AssemblyName System.IO.Compression.FileSystem -ErrorAction Stop } catch { }
}

function ConvertFrom-XmlEscape([string]$s) {
    if (-not $s) { return "" }
    return [System.Net.WebUtility]::HtmlDecode($s)
}

function Read-ZipEntryText([string]$ZipPath, [string]$EntryName) {
    Add-ZipAssembly
    $zip = [System.IO.Compression.ZipFile]::OpenRead($ZipPath)
    try {
        $entry = $null
        foreach ($e in $zip.Entries) {
            if ($e.FullName -eq $EntryName) { $entry = $e; break }
        }
        if (-not $entry) { return $null }
        $stream = $entry.Open()
        try {
            $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::UTF8)
            try { return $reader.ReadToEnd() } finally { $reader.Dispose() }
        }
        finally { $stream.Dispose() }
    }
    finally { $zip.Dispose() }
}

function Get-PlainFileText([string]$Path) {
    $bytes = [System.IO.File]::ReadAllBytes($Path)
    if ($null -eq $bytes -or $bytes.Length -eq 0) { return "" }

    if ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) {
        return [System.Text.Encoding]::UTF8.GetString($bytes, 3, $bytes.Length - 3)
    }
    if ($bytes.Length -ge 2 -and $bytes[0] -eq 0xFF -and $bytes[1] -eq 0xFE) {
        return [System.Text.Encoding]::Unicode.GetString($bytes, 2, $bytes.Length - 2)
    }
    if ($bytes.Length -ge 2 -and $bytes[0] -eq 0xFE -and $bytes[1] -eq 0xFF) {
        return [System.Text.Encoding]::BigEndianUnicode.GetString($bytes, 2, $bytes.Length - 2)
    }

    $u = [System.Text.Encoding]::UTF8.GetString($bytes)
    # 出现替换符说明不是 UTF-8，退回 GBK（Windows 记事本默认）
    if ($u.IndexOf([char]0xFFFD) -ge 0) {
        try {
            $gbk = [System.Text.Encoding]::GetEncoding(936).GetString($bytes)
            if ($gbk.IndexOf([char]0xFFFD) -lt 0) { return $gbk }
        } catch { }
    }
    return $u
}

function Get-DocxText([string]$Path) {
    $xml = Read-ZipEntryText -ZipPath $Path -EntryName "word/document.xml"
    if (-not $xml) { return $null }

    # 先保留结构，再整体去标签
    $xml = $xml -replace '<w:tab[^>]*/>', "`t"
    $xml = $xml -replace '<w:br[^>]*/>', "`n"
    $xml = $xml -replace '</w:p>', "`n"
    $txt = [regex]::Replace($xml, '<[^>]+>', '')
    $txt = ConvertFrom-XmlEscape $txt
    return $txt
}

function Get-PptxText([string]$Path) {
    Add-ZipAssembly
    $zip = [System.IO.Compression.ZipFile]::OpenRead($Path)
    try {
        $slides = New-Object System.Collections.ArrayList
        foreach ($e in $zip.Entries) {
            if ($e.FullName -match '^ppt/slides/slide\d+\.xml$') {
                $m = [regex]::Match($e.FullName, 'slide(\d+)\.xml$')
                [void]$slides.Add([pscustomobject]@{ N = [int]$m.Groups[1].Value; Name = $e.FullName })
            }
        }
        if ($slides.Count -eq 0) { return $null }
        $sorted = @($slides | Sort-Object -Property N)

        $out = New-Object System.Text.StringBuilder
        foreach ($s in $sorted) {
            $x = Read-ZipEntryText -ZipPath $Path -EntryName $s.Name
            if (-not $x) { continue }
            [void]$out.AppendLine("--- 第 " + $s.N + " 页 ---")
            $buf = New-Object System.Text.StringBuilder
            foreach ($m in [regex]::Matches($x, '<a:t>(.*?)</a:t>', 'Singleline')) {
                [void]$buf.Append((ConvertFrom-XmlEscape $m.Groups[1].Value))
                [void]$buf.Append(" ")
            }
            $line = $buf.ToString().Trim()
            if ($line) { [void]$out.AppendLine($line) }
        }
        return $out.ToString()
    }
    finally { $zip.Dispose() }
}

function Get-XlsxText([string]$Path) {
    Add-ZipAssembly
    $zip = [System.IO.Compression.ZipFile]::OpenRead($Path)
    try {
        # 共享字符串表
        $shared = New-Object System.Collections.ArrayList
        foreach ($e in $zip.Entries) {
            if ($e.FullName -ne "xl/sharedStrings.xml") { continue }
            $ss = Read-ZipEntryText -ZipPath $Path -EntryName "xl/sharedStrings.xml"
            if ($ss) {
                foreach ($m in [regex]::Matches($ss, '<si>(.*?)</si>', 'Singleline')) {
                    $inner = [regex]::Replace($m.Groups[1].Value, '<[^>]+>', '')
                    [void]$shared.Add((ConvertFrom-XmlEscape $inner))
                }
            }
            break
        }

        # 工作表名
        $names = New-Object System.Collections.ArrayList
        $wb = Read-ZipEntryText -ZipPath $Path -EntryName "xl/workbook.xml"
        if ($wb) {
            foreach ($m in [regex]::Matches($wb, '<sheet\b[^>]*\bname="([^"]*)"')) {
                [void]$names.Add((ConvertFrom-XmlEscape $m.Groups[1].Value))
            }
        }

        $sheets = New-Object System.Collections.ArrayList
        foreach ($e in $zip.Entries) {
            if ($e.FullName -match '^xl/worksheets/sheet\d+\.xml$') {
                $m = [regex]::Match($e.FullName, 'sheet(\d+)\.xml$')
                [void]$sheets.Add([pscustomobject]@{ N = [int]$m.Groups[1].Value; Name = $e.FullName })
            }
        }
        if ($sheets.Count -eq 0) { return $null }
        $sorted = @($sheets | Sort-Object -Property N)

        $out = New-Object System.Text.StringBuilder
        foreach ($s in $sorted) {
            $label = "工作表 $($s.N)"
            if ($s.N -le $names.Count) { $label = "工作表 $($s.N)：$($names[$s.N - 1])" }
            [void]$out.AppendLine("--- $label ---")

            $sx = Read-ZipEntryText -ZipPath $Path -EntryName $s.Name
            if (-not $sx) { continue }

            foreach ($rm in [regex]::Matches($sx, '<row[^>]*>(.*?)</row>', 'Singleline')) {
                $cells = New-Object System.Collections.ArrayList
                foreach ($cm in [regex]::Matches($rm.Groups[1].Value, '<c\b([^>]*)>(.*?)</c>', 'Singleline')) {
                    $attr = $cm.Groups[1].Value
                    $body = $cm.Groups[2].Value

                    $vm = [regex]::Match($body, '<v>(.*?)</v>', 'Singleline')
                    if (-not $vm.Success) {
                        $ism = [regex]::Match($body, '<is>(.*?)</is>', 'Singleline')
                        if ($ism.Success) {
                            [void]$cells.Add((ConvertFrom-XmlEscape ([regex]::Replace($ism.Groups[1].Value, '<[^>]+>', ''))))
                        } else {
                            [void]$cells.Add("")
                        }
                        continue
                    }

                    $val = ConvertFrom-XmlEscape $vm.Groups[1].Value
                    if ($attr -match 't="s"' -and $val -match '^\d+$') {
                        $idx = [int]$val
                        if ($idx -ge 0 -and $idx -lt $shared.Count) { $val = $shared[$idx] }
                    }
                    [void]$cells.Add($val)
                }
                if ($cells.Count -gt 0) {
                    $line = (($cells -join "`t") -replace "`t+$", "").Trim()
                    if ($line) { [void]$out.AppendLine($line) }
                }
            }
        }
        return $out.ToString()
    }
    finally { $zip.Dispose() }
}

function Get-ZipListing([string]$Path) {
    Add-ZipAssembly
    $zip = [System.IO.Compression.ZipFile]::OpenRead($Path)
    try {
        $out = New-Object System.Text.StringBuilder
        foreach ($e in $zip.Entries) {
            [void]$out.AppendLine($e.FullName + "`t" + $e.Length + " 字节")
        }
        return $out.ToString()
    }
    finally { $zip.Dispose() }
}

# --- PDF ---

function ConvertTo-WslPath([string]$WinPath) {
    $p = $WinPath.Replace('\', '/')
    $m = [regex]::Match($p, '^([A-Za-z]):/(.*)$')
    if ($m.Success) { return "/mnt/" + $m.Groups[1].Value.ToLower() + "/" + $m.Groups[2].Value }
    return $p
}

function Test-ExeExists([string]$Name) {
    $c = Get-Command $Name -ErrorAction SilentlyContinue
    if ($c) { return $c.Source }
    return $null
}

# 判断一段输出到底是不是抽出来的正文（别把 wsl / python 的报错当正文）
function Test-IsExtractedText([string]$Txt) {
    if (-not $Txt) { return $false }
    $t = $Txt.Trim()
    if ($t.Length -lt 2) { return $false }
    if ($t -match 'command not found|No such file or directory|not recognized as|Traceback \(most recent call last\)|ModuleNotFoundError|ImportError|SyntaxError: |is not recognized') { return $false }
    return $true
}

# pdftotext 直接抽（$ViaWsl 表示走 wsl.exe -e pdftotext）
# 必须看退出码 —— 否则 wsl.exe 的报错会被当成正文喂给模型。
function Get-PdfTextByPdftotext([string]$Exe, [string]$ArgPath, [switch]$ViaWsl) {
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $raw = if ($ViaWsl) {
            & $Exe "-e" "pdftotext" "-layout" "-enc" "UTF-8" $ArgPath "-" 2>$null
        } else {
            & $Exe "-layout" "-enc" "UTF-8" $ArgPath "-" 2>$null
        }
        if ($null -ne $LASTEXITCODE -and $LASTEXITCODE -ne 0) { return $null }
        $txt = ($raw | Out-String).Trim()
        if (Test-IsExtractedText $txt) { return $txt }
    } catch { }
    finally { $ErrorActionPreference = $prev }
    return $null
}

# WSL 里的 python 抽（pypdf / PyPDF2 / fitz 谁在用谁）
function Get-PdfTextByWslPython([string]$Path) {
    $pyScriptPath = Join-Path $env:TEMP ("pdfx-" + [Guid]::NewGuid().ToString("N").Substring(0, 8) + ".py")
    $code = @'
import sys
path = sys.argv[1]
def emit(t):
    if t:
        sys.stdout.write(t)
try:
    import fitz
    d = fitz.open(path)
    for pg in d:
        emit(pg.get_text())
    raise SystemExit(0)
except SystemExit:
    raise
except Exception:
    pass
for mod in ("pypdf", "PyPDF2"):
    try:
        m = __import__(mod, fromlist=["PdfReader"])
        r = m.PdfReader(path)
        for p in r.pages:
            try:
                emit(p.extract_text() or "")
            except Exception:
                pass
        raise SystemExit(0)
    except SystemExit:
        raise
    except Exception:
        continue
raise SystemExit(2)
'@
    try {
        [System.IO.File]::WriteAllText($pyScriptPath, $code, [System.Text.UTF8Encoding]::new($false))
        $wsl = Test-ExeExists "wsl.exe"
        if (-not $wsl) { return $null }
        $raw = & $wsl "-e" "python3" (ConvertTo-WslPath $pyScriptPath) (ConvertTo-WslPath $Path) 2>$null
        if ($null -ne $LASTEXITCODE -and $LASTEXITCODE -ne 0) { return $null }
        $txt = ($raw | Out-String).Trim()
        if (Test-IsExtractedText $txt) { return $txt }
    } catch { }
    finally {
        if (Test-Path $pyScriptPath) { Remove-Item $pyScriptPath -Force -ErrorAction SilentlyContinue }
    }
    return $null
}

# 最后兜底：自己解 FlateDecode 流，捞 (..)Tj
function Get-PdfTextByDotNet([string]$Path) {
    try {
        $bytes = [System.IO.File]::ReadAllBytes($Path)
        $enc = [System.Text.Encoding]::GetEncoding(28591)
        $latin = $enc.GetString($bytes)
        $sb = New-Object System.Text.StringBuilder

        foreach ($m in [regex]::Matches($latin, 'stream\r?\n', 'Singleline')) {
            $start = $m.Index + $m.Length
            $end = $latin.IndexOf("endstream", $start)
            if ($end -lt 0 -or $end -le $start) { continue }
            $chunk = $latin.Substring($start, $end - $start)
            $cb = $enc.GetBytes($chunk)

            $decoded = $null
            for ($skip = 0; $skip -le 4 -and -not $decoded; $skip++) {
                try {
                    $ms = New-Object System.IO.MemoryStream(,$cb)
                    $ms.Position = [Math]::Min($skip, $cb.Length)
                    $ds = New-Object System.IO.Compression.DeflateStream($ms, [System.IO.Compression.CompressionMode]::Decompress)
                    $outMs = New-Object System.IO.MemoryStream
                    $ds.CopyTo($outMs)
                    $ds.Dispose(); $ms.Dispose()
                    $arr = $outMs.ToArray()
                    $outMs.Dispose()
                    if ($arr.Length -gt 0) { $decoded = $enc.GetString($arr) }
                } catch { $decoded = $null }
            }
            if (-not $decoded) {
                # 有些 PDF 的流根本没压缩，直接当原文用
                if ($chunk -match '\((?:\\.|[^\\()])*\)') { $decoded = $chunk }
            }
            if (-not $decoded) { continue }
            if ($decoded -notmatch '\bTj\b|\bTJ\b') { continue }

            foreach ($t in [regex]::Matches($decoded, '\((?:\\.|[^\\()])*\)')) {
                $s = $t.Value
                if ($s.Length -le 2) { continue }
                $s = $s.Substring(1, $s.Length - 2)
                $s = $s -replace '\\\(', '(' -replace '\\\)', ')' -replace '\\\\', '\'
                $s = $s -replace '\\n', " " -replace '\\r', " " -replace '\\t', " "
                [void]$sb.Append($s)
            }
            [void]$sb.Append(" ")
        }

        $text = $sb.ToString()
        if (-not $text -or $text.Trim().Length -lt 20) { return $null }
        # 中文 PDF 是 CID 编码，这里捞出来必然乱码 —— 检测到大量不可打印就放弃
        $bad = 0
        foreach ($ch in $text.ToCharArray()) {
            if ([int]$ch -lt 32 -and $ch -ne "`n" -and $ch -ne "`r" -and $ch -ne "`t") { $bad++ }
        }
        if ($bad -gt ($text.Length * 0.05)) { return $null }
        return $text
    } catch { return $null }
}

function Get-PdfText([string]$Path) {
    $exe = Test-ExeExists "pdftotext"
    if ($exe) {
        $r = Get-PdfTextByPdftotext -Exe $exe -ArgPath $Path
        if ($r) { return @{ ok = $true; text = $r; how = "pdftotext" } }
    }

    $wsl = Test-ExeExists "wsl.exe"
    if ($wsl -and -not $script:WslBroken) {
        try {
            $r = Get-PdfTextByPdftotext -Exe $wsl -ArgPath (ConvertTo-WslPath $Path) -ViaWsl
            if ($r) { return @{ ok = $true; text = $r; how = "WSL pdftotext" } }
        } catch { }
        $r = Get-PdfTextByWslPython $Path
        if ($r) { return @{ ok = $true; text = $r; how = "WSL python" } }
        # WSL 里既没有 pdftotext 也没有能用的 python，后面不用每次都去撞一遍
        $script:WslBroken = $true
    }

    $r = Get-PdfTextByDotNet $Path
    if ($r) { return @{ ok = $true; text = $r; how = "内置解析（可能不完整）" } }

    return @{ ok = $false; text = ""; how = "没有可用的 PDF 抽取工具（pdftotext / WSL python 都没成功）" }
}

function Extract-DocumentText([string]$Path, [string]$Name) {
    $res = @{ ok = $false; text = ""; how = "" }
    $ext = ([System.IO.Path]::GetExtension($Path)).ToLower()

    try {
        if ($ext -eq ".pdf") {
            $r = Get-PdfText $Path
            if ($r.ok) {
                $res.ok = $true; $res.text = $r.text; $res.how = $r.how
            } else {
                $res.how = $r.how
            }
        }
        elseif ($ext -eq ".docx") {
            $t = Get-DocxText $Path
            if ($t -and $t.Trim()) { $res.ok = $true; $res.text = $t; $res.how = "docx 解包" }
            else { $res.how = "docx 里没读到正文" }
        }
        elseif ($ext -eq ".xlsx") {
            $t = Get-XlsxText $Path
            if ($t -and $t.Trim()) { $res.ok = $true; $res.text = $t; $res.how = "xlsx 解包" }
            else { $res.how = "xlsx 里没读到单元格" }
        }
        elseif ($ext -eq ".pptx") {
            $t = Get-PptxText $Path
            if ($t -and $t.Trim()) { $res.ok = $true; $res.text = $t; $res.how = "pptx 解包" }
            else { $res.how = "pptx 里没读到文字" }
        }
        elseif ($ext -eq ".zip") {
            $t = Get-ZipListing $Path
            if ($t -and $t.Trim()) { $res.ok = $true; $res.text = "（这是压缩包，只能列出内容，正文没有解压）`n" + $t; $res.how = "zip 目录" }
            else { $res.how = "压缩包是空的" }
        }
        elseif ($ext -in @(".txt", ".md", ".markdown", ".csv", ".tsv", ".json", ".xml", ".html", ".htm", ".log", ".ini", ".yaml", ".yml", ".js", ".css")) {
            $t = Get-PlainFileText $Path
            if ($t -and $t.Trim()) { $res.ok = $true; $res.text = $t; $res.how = "纯文本" }
            else { $res.how = "文本文件是空的" }
        }
        elseif ($ext -eq ".doc") {
            $res.how = "老式 .doc 格式读不了，请在 Word 里另存为 .docx 再发"
        }
        else {
            $res.how = "不支持的文件类型 $ext"
        }
    }
    catch {
        $res.ok = $false
        $res.how = "抽取出错：" + $_.Exception.Message
    }

    if ($res.ok) {
        $t = [string]$res.text
        $t = $t -replace "`r`n", "`n" -replace "`r", "`n"
        $t = [regex]::Replace($t, '(\n\s*){3,}', "`n`n")
        $t = $t.Trim()
        if (-not $t) {
            $res.ok = $false
            $res.how = "抽出来是空的"
            $res.text = ""
        } elseif ($t.Length -gt $script:MaxDocChars) {
            $orig = $t.Length
            $t = $t.Substring(0, $script:MaxDocChars) + "`n……（原文共 $orig 字，太长已截断）"
        }
        $res.text = $t
    }

    return $res
}

# ---------- 调 AstrBot ----------
# 返回 @{ text = "..."; error = "" }
function Ask-AstrBot([string]$Text, [string]$Username, [string]$SessionId, $Attachments) {
    # 有附件就走三步：下载 → 文档抽文本 / 图片上传换 id → message 拼成 parts 数组。
    # 附件这一步失败不能把整条文字消息也弄丢，所以出错就退回纯文本。
    $parts = $null
    if ($Attachments -and @($Attachments).Count -gt 0) {
        $tmpDir = Join-Path $env:TEMP ("astrbot-att-" + [Guid]::NewGuid().ToString("N").Substring(0, 8))
        try {
            $ids = New-Object System.Collections.ArrayList
            $docChunks = New-Object System.Collections.ArrayList
            $docTotal = 0

            foreach ($a in @($Attachments)) {
                $url = [string]$a.url
                if ($url -notmatch '^https?://') {
                    if ($url.StartsWith('/')) { $url = $Site + $url } else { $url = $Site + '/' + $url }
                }
                $local = Save-RemoteAttachment -Url $url -Dir $tmpDir -Name $a.name
                $leaf = [System.IO.Path]::GetFileName($local)
                $mime = Get-MimeByExt ([System.IO.Path]::GetExtension($local))
                $isImage = $mime.StartsWith("image/")

                # 图片走原来的上传路线；文档先在本地抽出正文
                if (-not $isImage) {
                    $ex = Extract-DocumentText -Path $local -Name $leaf
                    if ($ex.ok) {
                        $t = [string]$ex.text
                        if (($docTotal + $t.Length) -gt $script:MaxDocCharsTotal) {
                            $room = $script:MaxDocCharsTotal - $docTotal
                            if ($room -lt 500) { $room = 500 }
                            if ($t.Length -gt $room) {
                                $t = $t.Substring(0, $room) + "`n……（合计字数到上限，后面截断）"
                            }
                        }
                        $docTotal += $t.Length
                        [void]$docChunks.Add("[用户上传了文件：$leaf]`n$t`n[文件 $leaf 结束]")
                        Log ("  读取文档 " + $leaf + " → " + $t.Length + " 字（" + $ex.how + "）") "DarkGray"
                        continue
                    }
                    Log ("  文档读不出正文 " + $leaf + "：" + $ex.how + "，改走附件上传") "Yellow"
                    [void]$docChunks.Add("[用户上传了文件：$leaf，但正文无法提取（$($ex.how)）。请如实说明看不到内容，不要编造。]")
                }

                try {
                    $got = Send-AstrBotFile -LocalPath $local
                    [void]$ids.Add($got)
                    Log ("  附件 " + $got.name + " → type=" + $got.type + " id=" + $got.id) "DarkGray"
                }
                catch {
                    Log ("  附件上传失败 " + $leaf + "：" + $_.Exception.Message) "Yellow"
                    if ($isImage) {
                        [void]$docChunks.Add("[用户发了一张图片 $leaf，但上传失败，你看不到这张图]")
                    }
                }
            }

            if ($ids.Count -gt 0 -or $docChunks.Count -gt 0) {
                $parts = New-Object System.Collections.ArrayList

                # AstrBot 在消息里只有 media 段、没有文字时会回
                # "Message content is empty (reply only is not allowed)"。
                # 所以永远至少塞一个 plain 段。
                $plainText = [string]$Text
                if (-not $plainText) {
                    if ($docChunks.Count -gt 0) { $plainText = "请读一下下面这个文件。" }
                    elseif ($ids.Count -gt 0) { $plainText = "（看一下这张图）" }
                }
                if ($docChunks.Count -gt 0) {
                    $plainText = $plainText + "`n`n" + ($docChunks -join "`n`n")
                }

                [void]$parts.Add(@{ type = "plain"; text = $plainText })
                foreach ($i in $ids) { [void]$parts.Add(@{ type = $i.type; attachment_id = $i.id }) }

                $kinds = @()
                foreach ($i in $ids) { $kinds += ($i.type + ":" + $i.name) }
                if ($docChunks.Count -gt 0) { $kinds += ("text:" + $docChunks.Count + " 个文档") }
                Log ("  message parts: " + ($kinds -join ", ")) "DarkGray"
            }
        }
        catch {
            Log ("  附件处理失败：" + $_.Exception.Message) "Red"
            $parts = $null
        }
        finally {
            if (Test-Path $tmpDir) { Remove-Item $tmpDir -Recurse -Force -ErrorAction SilentlyContinue }
        }
    }

    # 单元素数组千万不能写在 if 表达式里 —— PowerShell 的输出流会把单元素数组
    # 展开成标量，message 就变成对象而不是数组，AstrBot 直接判成空消息。
    $msgValue = $Text
    if ($parts -and $parts.Count -gt 0) {
        $msgValue = $parts.ToArray()
    }

    $payload = @{
        message          = $msgValue
        username         = $Username
        session_id       = $SessionId
        enable_streaming = $false
    }
    try {
        $raw = Invoke-Utf8 -Url "$AstrUrl/api/v1/chat" -Method "POST" -Body $payload `
            -Headers @{ Authorization = "Bearer $AstrKey" } -TimeoutSec 120
    }
    catch {
        $detail = $_.Exception.Message
        try {
            $r = $_.Exception.Response
            if ($r) {
                $sr = New-Object System.IO.StreamReader($r.GetResponseStream())
                $errBody = $sr.ReadToEnd()
                if ($errBody) { $detail = $errBody.Substring(0, [Math]::Min(300, $errBody.Length)) }
            }
        } catch { }
        return @{ text = ""; error = "AstrBot 请求失败：" + $detail }
    }

    $raw = $raw.Trim()
    if (-not $raw) { return @{ text = ""; error = "AstrBot 返回了空内容" } }

    # 情况一：直接就是 JSON
    if ($raw.StartsWith("{") -or $raw.StartsWith("[")) {
        try {
            $obj = $raw | ConvertFrom-Json
            foreach ($k in @("text", "content", "reply", "message", "data")) {
                if ($obj.PSObject.Properties.Name -contains $k) {
                    $v = $obj.$k
                    if ($v -is [string] -and $v.Trim()) { return @{ text = $v; error = "" } }
                    if ($v -and $v.PSObject.Properties.Name -contains "text") { return @{ text = [string]$v.text; error = "" } }
                }
            }
            return @{ text = $raw; error = "" }
        } catch {
            return @{ text = $raw; error = "" }
        }
    }

    # 情况二：SSE 流（data: 开头），把各段拼起来
    $chunks = New-Object System.Collections.Generic.List[string]
    foreach ($line in ($raw -split "`r?`n")) {
        $l = $line.Trim()
        if (-not $l.StartsWith("data:")) { continue }
        $chunk = $l.Substring(5).Trim()
        if ($chunk -eq "[DONE]" -or -not $chunk) { continue }
        $added = $false
        try {
            $o = $chunk | ConvertFrom-Json
            foreach ($k in @("text", "content", "delta", "reply")) {
                if ($o.PSObject.Properties.Name -contains $k) {
                    $v = $o.$k
                    if ($v -is [string]) { $chunks.Add($v); $added = $true }
                    elseif ($v -and $v.PSObject.Properties.Name -contains "text") { $chunks.Add([string]$v.text); $added = $true }
                }
            }
        } catch { }
        if (-not $added) { $chunks.Add($chunk) }
    }

    $text = ($chunks -join "").Trim()
    if (-not $text) {
        # 实在解析不出来，把原文写进日志，方便排查
        try {
            $dump = Join-Path $Here "astrbot-last-response.txt"
            Set-Content -Path $dump -Value $raw -Encoding UTF8
            Log "解析不出回复内容，原始响应已存到 astrbot-last-response.txt" "Yellow"
        } catch { }
        return @{ text = ""; error = "AstrBot 的回复格式看不懂，请把 astrbot-last-response.txt 发给我" }
    }
    return @{ text = $text; error = "" }
}

# ---------- 主循环 ----------
Log "聊天桥启动" "Cyan"
Log ("AstrBot: " + $AstrUrl)
Log ("轮询间隔: " + $Interval + " 毫秒")

# 启动时报一下文档抽取能力，省得以后还要猜
$caps = @()
if (Test-ExeExists "pdftotext") { $caps += "pdftotext" }
if (Test-ExeExists "wsl.exe") { $caps += "wsl" }
$caps += "docx/xlsx/pptx 内置"
Log ("文档读取能力: " + ($caps -join " / ")) "DarkGray"
Write-Host ""
Log "按 Ctrl+C 停止"

$okCount = 0
$errCount = 0

while ($true) {
    $body = $null
    try {
        $raw = Invoke-Utf8 -Url "$Site/api/chat-bridge?token=$Token" -Method "GET" -TimeoutSec 60
        $body = $raw | ConvertFrom-Json
    }
    catch {
        Log ("取消息失败：" + $_.Exception.Message) "Red"
        Start-Sleep -Milliseconds ([Math]::Max($Interval, 3000))
        continue
    }

    if (-not $body.ok) {
        Log ("网站返回错误：" + $body.error) "Red"
        Start-Sleep -Milliseconds 5000
        continue
    }

    foreach ($item in @($body.items)) {
        if (-not $item -or -not $item.id) { continue }
        $show = $item.text
        if (-not $show) { $show = "（无文字）" }
        if ($show.Length -gt 30) { $show = $show.Substring(0, 30) + "…" }
        Log ("收到 [" + $item.name + "/SID " + $item.sid + "] " + $show) "DarkGray"

        $t0 = Get-Date
        $res = Ask-AstrBot -Text $item.text -Username ("web-" + $item.sid) -SessionId $item.sessionId -Attachments $item.attachments
        $ms = [int]((Get-Date) - $t0).TotalMilliseconds

        $payload = @{ id = $item.id }
        if ($res.error) { $payload["error"] = $res.error }
        else { $payload["text"] = $res.text }

        try {
            $null = Invoke-Utf8 -Url "$Site/api/chat-bridge?token=$Token" -Method "POST" -Body $payload -TimeoutSec 60
            if ($res.error) {
                $errCount++
                Log ("  失败（" + $ms + "ms）：" + $res.error) "Red"
            } else {
                $okCount++
                $preview = $res.text
                if ($preview.Length -gt 40) { $preview = $preview.Substring(0, 40) + "…" }
                Log ("  已回复（" + $ms + "ms）：" + $preview) "Green"
            }
        }
        catch {
            Log ("  回写失败：" + $_.Exception.Message) "Red"
        }
    }

    Start-Sleep -Milliseconds $Interval
}
