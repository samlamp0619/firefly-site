# 同步包落地脚本
# ============================================================
# 这个文件由 sync-to-b.ps1 自动塞进每个同步包，对方解压后直接跑：
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\apply.ps1
#
# 它会：
#   1. 自动找到聊天桥所在目录（靠 astrbot-config.txt / chat-bridge.log 认）
#   2. 覆盖 chat-bridge.ps1 / relay.ps1 / sync-to-b.ps1
#   3. 更新 %USERPROFILE%\.dsh\skills\dsh-relay\ 下的 skill 文件
#   4. 报告字节数、BOM 状态，以及包里没能自动处理的文件
#
# 路径找错了就手动指定：
#   .\apply.ps1 -BridgeDir "C:\Users\samlamp\Downloads\新建文件夹\新建文件夹"
# ============================================================

param(
    [string]$BridgeDir,
    [string]$SkillDir = (Join-Path $env:USERPROFILE ".dsh\skills\dsh-relay")
)

$ErrorActionPreference = "Stop"
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path

function Say($m, $c = "Gray") { Write-Host $m -ForegroundColor $c }

Say "同步包目录：$Here" "Cyan"
Say ""

# ---------- 找桥接目录 ----------
if (-not $BridgeDir) {
    $hits = @()
    foreach ($name in @("astrbot-config.txt", "chat-bridge.log")) {
        $hits += Get-ChildItem -Path $env:USERPROFILE -Recurse -Filter $name -ErrorAction SilentlyContinue -Depth 6
    }
    $dirs = @($hits | ForEach-Object { $_.DirectoryName } | Select-Object -Unique)

    if ($dirs.Count -eq 1) {
        $BridgeDir = $dirs[0]
    }
    elseif ($dirs.Count -gt 1) {
        Say "找到多个可能的桥接目录：" "Yellow"
        foreach ($d in $dirs) { Say ("  " + $d) }
        $BridgeDir = $dirs[0]
        Say ("先用第一个：" + $BridgeDir) "Yellow"
    }
    else {
        Say "没找到桥接目录（没有 astrbot-config.txt）。" "Red"
        Say "手动指定一下，例如：" "Yellow"
        Say '  .\apply.ps1 -BridgeDir "C:\Users\samlamp\Downloads\新建文件夹\新建文件夹"'
        exit 1
    }
}

Say ("桥接目录：" + $BridgeDir) "Green"
Say ("Skill 目录：" + $SkillDir) "Green"
Say ""

function Copy-One($src, $dst) {
    if (-not (Test-Path $src)) {
        Say ("  跳过（包里没有）：" + (Split-Path $src -Leaf)) "DarkGray"
        return
    }
    $dir = Split-Path -Parent $dst
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    Copy-Item $src $dst -Force
    $b = [System.IO.File]::ReadAllBytes($dst)
    $hasBom = ($b.Length -ge 3 -and $b[0] -eq 0xEF -and $b[1] -eq 0xBB -and $b[2] -eq 0xBF)
    $flag = if ($dst.EndsWith(".ps1")) { "  BOM=" + $hasBom } else { "" }
    Say ("  写入 " + (Split-Path $dst -Leaf) + "（" + $b.Length + " 字节" + $flag + "）") "Gray"
}

Say "覆盖桥接文件：" "Cyan"
Copy-One (Join-Path $Here "chat-bridge.ps1") (Join-Path $BridgeDir "chat-bridge.ps1")
Copy-One (Join-Path $Here "relay.ps1")       (Join-Path $BridgeDir "relay.ps1")
Copy-One (Join-Path $Here "sync-to-b.ps1")   (Join-Path $BridgeDir "sync-to-b.ps1")

Say ""
Say "更新 skill：" "Cyan"
Copy-One (Join-Path $Here "SKILL.md")        (Join-Path $SkillDir "SKILL.md")
Copy-One (Join-Path $Here "relay.ps1")       (Join-Path $SkillDir "relay.ps1")
Copy-One (Join-Path $Here "sync-to-b.ps1")   (Join-Path $SkillDir "sync-to-b.ps1")

# ---------- 包里其它没自动处理的东西 ----------
$handled = @("apply.ps1", "SYNC-README.txt", "README.txt",
             "chat-bridge.ps1", "relay.ps1", "sync-to-b.ps1", "SKILL.md")
$rest = @(Get-ChildItem $Here -File -ErrorAction SilentlyContinue |
          Where-Object { $handled -notcontains $_.Name })
if ($rest.Count -gt 0) {
    Say ""
    Say "包里还有这些没自动处理，需要你手动放到对应位置：" "Yellow"
    foreach ($r in $rest) { Say ("  " + $r.Name + "（" + $r.Length + " 字节）") }
}

Say ""
Say "改好了，还要手动做两件事：" "Cyan"
Say "  1. 重启聊天桥：关掉原来那个黑窗口，重新双击「启动聊天桥.bat」"
Say "  2. 中文 PDF 需要 poppler，在 WSL 里装一次（只需一次）："
Say "       sudo apt update && sudo apt install -y poppler-utils"
Say ""
Say "重启后日志里应该能看到：文档读取能力: wsl / docx/xlsx/pptx 内置" "Yellow"
