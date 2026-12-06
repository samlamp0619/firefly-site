# 两台电脑之间的 DSH 信箱
# ============================================================
# 用法（在本机 PowerShell 里跑）：
#   发：  .\relay.ps1 -Side b -Text "帮我看下 AstrBot 的 file scope 配好了没"
#   收：  .\relay.ps1 -Side b -Read
#   长驻：.\relay.ps1 -Side b -Watch
#
# -Side 表示「我是哪一端」：a 或 b。
#   收件时只会收到「不是自己发的」消息，所以两台机器各用一边就行。
#
# 收件位置记在同目录 relay-state.json，下次接着往后取，不会重复。
# 令牌从 submissions-token.txt 读，和聊天桥共用。
# ============================================================

param(
    [Parameter(Mandatory = $true)][ValidateSet("a", "b")][string]$Side,
    [string]$Text,
    [switch]$Read,
    [switch]$Watch,
    [int]$Interval = 5000,
    # 直接给令牌，省得依赖 submissions-token.txt 在不在同目录
    [string]$Token
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$TokenFile = Join-Path $Here "submissions-token.txt"
$StateFile = Join-Path $Here ("relay-state-" + $Side + ".json")
$Site = "https://samlamp.top"

if (-not $Token) {
    if (Test-Path $TokenFile) {
        $Token = (Get-Content $TokenFile -Raw).Trim()
    }
}
if (-not $Token) {
    Write-Host "缺少令牌：要么把 submissions-token.txt 放同目录，要么用 -Token 直接给" -ForegroundColor Red
    exit 1
}

function Get-Cursor {
    if (-not (Test-Path $StateFile)) { return 0 }
    try {
        $s = Get-Content $StateFile -Raw | ConvertFrom-Json
        if ($s.cursor) { return [int64]$s.cursor }
    } catch { }
    return 0
}

function Set-Cursor([int64]$v) {
    @{ cursor = $v } | ConvertTo-Json | Set-Content -Path $StateFile -Encoding UTF8
}

function Send-Relay([string]$msg) {
    $payload = @{ from = $Side; text = $msg } | ConvertTo-Json -Compress -Depth 5
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($payload)
    $r = Invoke-WebRequest -Uri "$Site/api/relay?token=$Token" -Method POST `
        -ContentType "application/json; charset=utf-8" -Body $bytes -UseBasicParsing -TimeoutSec 30
    return ($r.Content | ConvertFrom-Json)
}

function Receive-Relay {
    $since = Get-Cursor
    $r = Invoke-WebRequest -Uri "$Site/api/relay?token=$Token&to=$Side&since=$since" `
        -UseBasicParsing -TimeoutSec 30
    $j = $r.Content | ConvertFrom-Json
    if ($j.cursor -and [int64]$j.cursor -gt $since) { Set-Cursor ([int64]$j.cursor) }
    return $j
}

# ---------- 发一条 ----------
if ($Text) {
    $res = Send-Relay $Text
    if ($res.ok) {
        Write-Host ("已投递（" + $res.id + "）") -ForegroundColor Green
    } else {
        Write-Host ("投递失败：" + $res.error) -ForegroundColor Red
        exit 1
    }
    if (-not $Read -and -not $Watch) { exit 0 }
}

# ---------- 收一次 ----------
if ($Read) {
    $j = Receive-Relay
    if (-not $j.ok) {
        Write-Host ("取件失败：" + $j.error) -ForegroundColor Red
        exit 1
    }
    if (-not $j.count) {
        Write-Host "没有新消息" -ForegroundColor DarkGray
    } else {
        foreach ($m in $j.items) {
            $t = [DateTimeOffset]::FromUnixTimeMilliseconds([int64]$m.ts).ToLocalTime().ToString("HH:mm:ss")
            Write-Host ("[" + $t + "] 来自 " + $m.from + "：") -ForegroundColor Cyan
            Write-Host ("  " + $m.text)
            Write-Host ""
        }
    }
    if (-not $Watch) { exit 0 }
}

# ---------- 长驻轮询 ----------
if ($Watch) {
    Write-Host ("信箱监听中（我是 " + $Side + "），每 " + $Interval + " 毫秒查一次，Ctrl+C 停止") -ForegroundColor Yellow
    while ($true) {
        try {
            $j = Receive-Relay
            if ($j.ok -and $j.count -gt 0) {
                foreach ($m in $j.items) {
                    $t = [DateTimeOffset]::FromUnixTimeMilliseconds([int64]$m.ts).ToLocalTime().ToString("HH:mm:ss")
                    Write-Host ("[" + $t + "] 来自 " + $m.from + "：") -ForegroundColor Cyan
                    Write-Host ("  " + $m.text)
                    Write-Host ""
                }
            }
        } catch {
            Write-Host ("轮询失败：" + $_.Exception.Message) -ForegroundColor DarkRed
        }
        Start-Sleep -Milliseconds $Interval
    }
}

if (-not $Text -and -not $Read -and -not $Watch) {
    Write-Host "用法：" -ForegroundColor Yellow
    Write-Host "  .\relay.ps1 -Side a -Text ""要说的话"""
    Write-Host "  .\relay.ps1 -Side a -Read"
    Write-Host "  .\relay.ps1 -Side a -Watch"
}
