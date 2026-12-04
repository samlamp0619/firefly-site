@echo off
chcp 65001 >nul
title AstrBot 能力探测
echo.
echo   ┌─────────────────────────────────────────────┐
echo   │  检测 AstrBot 的 OpenAPI：收不收附件        │
echo   │                                             │
echo   │  需要 AstrBot 正在运行                      │
echo   │  （浏览器能打开 http://127.0.0.1:6185）     │
echo   └─────────────────────────────────────────────┘
echo.
echo   结果会存到桌面：astrbot-探测结果.txt
echo.
pause
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command "$p='%~f0';$t=[IO.File]::ReadAllText($p,[Text.Encoding]::UTF8);$k=$t.LastIndexOf('#PSSTART#');$f=Join-Path $env:TEMP 'astrbot-probe.ps1';[IO.File]::WriteAllText($f,$t.Substring($k+9),(New-Object Text.UTF8Encoding $true));& $f"
echo.
echo   跑完了。桌面上那个 astrbot-探测结果.txt 发给 DSH 就行。
pause
exit /b

#PSSTART#
# AstrBot 能力探测
# ============================================================
# 目的：搞清楚 AstrBot 的 OpenAPI 到底收不收附件（图片 / 文档），
#       以及有没有别的接口能干这事。
#

$ErrorActionPreference = "Continue"
$here = [Environment]::GetFolderPath("Desktop")
$out  = Join-Path $here "astrbot-探测结果.txt"
$buf  = New-Object System.Collections.Generic.List[string]

function W($s) {
    $buf.Add([string]$s) | Out-Null
    Write-Host $s
}

W "AstrBot 能力探测"
W ("=" * 58)
W "时间：$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
W "脚本位置：$here"
W ""

# ---------- 1. 端口 ----------
W "[1] 端口 6185"
$alive = $false
try {
    $t = Test-NetConnection -ComputerName 127.0.0.1 -Port 6185 -WarningAction SilentlyContinue
    $alive = [bool]$t.TcpTestSucceeded
} catch { }
if ($alive) {
    W "    通了"
} else {
    W "    不通 —— AstrBot 没在跑，或者不在这台机器上"
    W ""
    W "先启动 AstrBot 再跑这个脚本。启动方式看你的装法："
    W "  · 有启动器的话双击启动器的 exe"
    W "  · 命令行：到 AstrBot 目录下跑  python main.py  或  uv run main.py"
    W "  · Docker：docker start astrbot"
    W ""
    W "等 WebUI 能打开（浏览器访问 http://127.0.0.1:6185）再跑一次。"
    $buf -join "`r`n" | Out-File -FilePath $out -Encoding UTF8
    Write-Host ""
    Write-Host "结果已写到：$out" -ForegroundColor Yellow
    Read-Host "按回车关闭"
    exit
}

# ---------- 2. 首页 ----------
W ""
W "[2] WebUI 首页"
try {
    $r = Invoke-WebRequest "http://127.0.0.1:6185/" -TimeoutSec 8 -UseBasicParsing
    W "    HTTP $($r.StatusCode)  $($r.RawContentLength) 字节"
} catch {
    W "    失败：$($_.Exception.Message)"
}

# ---------- 3. OpenAPI 文档 ----------
W ""
W "[3] 找 OpenAPI 文档"
$spec = $null
$specPath = ""
foreach ($p in @("/api/openapi.json", "/openapi.json", "/api/v1/openapi.json", "/openapi.yaml")) {
    try {
        $r = Invoke-WebRequest "http://127.0.0.1:6185$p" -TimeoutSec 8 -UseBasicParsing
        W ("    {0,-24} HTTP {1}  {2} 字节" -f $p, $r.StatusCode, $r.RawContentLength)
        if ($r.StatusCode -eq 200 -and $p -like "*.json" -and -not $spec) {
            try { $spec = $r.Content | ConvertFrom-Json; $specPath = $p } catch { W "      （不是合法 JSON）" }
        }
    } catch {
        W ("    {0,-24} 失败" -f $p)
    }
}

if (-not $spec) {
    W ""
    W "    没拿到 OpenAPI 文档。那就在 WebUI 里手动看："
    W "    设置 → OpenAPI → 应该有接口说明页，把那一页截图发过来也行。"
} else {
    W ""
    W "    [3.1] 版本：$($spec.info.version)   标题：$($spec.info.title)"

    W ""
    W "    [3.2] 所有接口"
    $pathNames = @()
    if ($spec.paths) {
        $pathNames = $spec.paths.PSObject.Properties.Name
        foreach ($n in $pathNames) {
            $methods = $spec.paths.$n.PSObject.Properties.Name -join "/"
            W ("      {0,-42} {1}" -f $n, $methods.ToUpper())
        }
    }

    W ""
    W "    [3.3] 和附件有关的接口"
    $hits = $pathNames | Where-Object { $_ -match "file|upload|image|attach|media|multipart" }
    if ($hits) { $hits | ForEach-Object { W "      $_" } }
    else { W "      一个都没有" }

    W ""
    W "    [3.4] /api/v1/chat 收什么参数"
    $chat = $null
    if ($spec.paths -and $spec.paths."/api/v1/chat") { $chat = $spec.paths."/api/v1/chat" }
    if ($chat -and $chat.post -and $chat.post.requestBody) {
        $content = $chat.post.requestBody.content
        $keys = $content.PSObject.Properties.Name
        W "      请求体类型：$($keys -join ', ')"
        foreach ($k in $keys) {
            $schema = $content.$k.schema
            if ($schema.properties) {
                foreach ($prop in $schema.properties.PSObject.Properties) {
                    $t = $prop.Value.type
                    if ($prop.Value.items) { $t = "array<" + $prop.Value.items.type + ">" }
                    $note = ""
                    if ($prop.Value.description) { $note = "  // " + $prop.Value.description }
                    W ("        {0,-16} {1}{2}" -f $prop.Name, $t, $note)
                }
            } elseif ($schema.'$ref') {
                W "        （schema 是引用：$($schema.'$ref')，展开要另查）"
            }
        }
        $required = $chat.post.requestBody.content.$($keys[0]).schema.required
        if ($required) { W "      必填：$($required -join ', ')" }
    } else {
        W "      没有 /api/v1/chat，或者它不收 JSON 请求体"
    }
}

# ---------- 4. 版本接口 ----------
W ""
W "[4] 版本信息"
foreach ($p in @("/api/version", "/api/v1/version", "/api/status", "/api/v1/status")) {
    try {
        $r = Invoke-WebRequest "http://127.0.0.1:6185$p" -TimeoutSec 6 -UseBasicParsing
        $body = $r.Content
        if ($body.Length -gt 200) { $body = $body.Substring(0, 200) + "…" }
        W ("    {0,-20} {1}" -f $p, $body)
    } catch { }
}

# ---------- 5. 落盘 ----------
W ""
W ("=" * 58)
W "完成。把同目录下的 astrbot-探测结果.txt 发给 DSH 就行。"

$buf -join "`r`n" | Out-File -FilePath $out -Encoding UTF8
Write-Host ""
Write-Host "结果已写到：$out" -ForegroundColor Green
Read-Host "按回车关闭"
