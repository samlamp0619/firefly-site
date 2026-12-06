# 把文件同步到另一台电脑的 DSH
# ============================================================
# relay 的单条消息上限是 8000 字，塞不下一个脚本。
# 这里把文件打成 zip、base64、切块，逐条投进信箱，
# 再补一条还原说明，另一头的 DSH 照着拼回去就行。
#
# 用法：
#   .\sync-to-b.ps1 -Path .\chat-bridge.ps1
#   .\sync-to-b.ps1 -Path .\a.ps1, .\b.ps1 -Name bridge-fix -Note "修了文档读取"
#   .\sync-to-b.ps1 -Path ..\skills\dsh-relay -Name relay-skill
#
# 参数：
#   -Path   要同步的文件或目录，可以有多个
#   -Side   我是哪一端，默认 a
#   -Token  管理员令牌；不给就读同目录的 submissions-token.txt
#   -Name   这次同步的名字，默认 sync-<时间戳>
#   -Note   随件附一句话，方便对方知道为什么同步
# ============================================================

param(
    [Parameter(Mandatory = $true)][string[]]$Path,
    [ValidateSet("a", "b")][string]$Side = "a",
    [string]$Token,
    [string]$Name,
    [string]$Note = ""
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Site = "https://samlamp.top"

# 单条 8000 字上限，留出头部和标点，正文按 6800 切
$ChunkSize = 6800

if (-not $Token) {
    $tf = Join-Path $Here "submissions-token.txt"
    if (Test-Path $tf) { $Token = (Get-Content $tf -Raw).Trim() }
}
if (-not $Token) {
    Write-Host "缺少令牌：把 submissions-token.txt 放同目录，或用 -Token 直接给" -ForegroundColor Red
    exit 1
}

if (-not $Name) { $Name = "sync-" + (Get-Date -Format "yyyyMMdd-HHmmss") }

function Send-Relay([string]$msg) {
    $payload = @{ from = $Side; text = $msg } | ConvertTo-Json -Compress -Depth 5
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($payload)
    $r = Invoke-WebRequest -Uri "$Site/api/relay?token=$Token" -Method POST `
        -ContentType "application/json; charset=utf-8" -Body $bytes -UseBasicParsing -TimeoutSec 30
    return ($r.Content | ConvertFrom-Json)
}

# ---------- 1. 收集文件 ----------
$tmp = Join-Path $env:TEMP ("dshsync-" + [Guid]::NewGuid().ToString("N").Substring(0, 8))
New-Item -ItemType Directory -Path $tmp -Force | Out-Null

$collected = @()
try {
    foreach ($p in $Path) {
        if (-not (Test-Path $p)) {
            Write-Host ("找不到：" + $p) -ForegroundColor Red
            exit 1
        }
        $item = Get-Item $p
        if ($item.PSIsContainer) {
            # 目录：把内容散在打包根下，不要多套一层
            Copy-Item (Join-Path $item.FullName "*") $tmp -Recurse -Force
            $collected += ($item.Name + "\*")
        } else {
            Copy-Item $item.FullName (Join-Path $tmp $item.Name) -Force
            $collected += $item.Name
        }
    }

    # ---------- 1.5 自动附带落地脚本和说明 ----------
    # 每次同步都带一份 apply.ps1，对方解压就跑，不用临场想怎么放文件。
    $tpl = Join-Path $Here "apply-template.ps1"
    if (Test-Path $tpl) {
        Copy-Item $tpl (Join-Path $tmp "apply.ps1") -Force
    }

    $readme = @"
这是 $Name 同步包，$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') 从 $Side 端发出。

里面有什么
----------
$($collected -join "`n")

怎么装
------
1. 解压到一个空目录（不要直接解压到目标位置）
2. 在该目录里跑：
     powershell -NoProfile -ExecutionPolicy Bypass -File .\apply.ps1
3. 按 apply.ps1 末尾的提示操作（通常是重启聊天桥）

附言
----
$Note
"@
    [System.IO.File]::WriteAllText((Join-Path $tmp "SYNC-README.txt"), $readme, (New-Object System.Text.UTF8Encoding($false)))

    # ---------- 2. 打包 ----------
    $zipPath = Join-Path $env:TEMP ($Name + ".zip")
    if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
    Compress-Archive -Path (Join-Path $tmp "*") -DestinationPath $zipPath -CompressionLevel Optimal

    $zipBytes = [System.IO.File]::ReadAllBytes($zipPath)
    $b64 = [Convert]::ToBase64String($zipBytes)
    $sha = (Get-FileHash $zipPath -Algorithm SHA256).Hash

    Write-Host ("打包：" + ($collected -join ", ")) -ForegroundColor Cyan
    Write-Host ("zip {0} 字节 / base64 {1} 字 / sha256 {2}" -f $zipBytes.Length, $b64.Length, $sha.Substring(0, 12)) -ForegroundColor DarkGray

    # ---------- 3. 切块 ----------
    $chunks = New-Object System.Collections.ArrayList
    for ($i = 0; $i -lt $b64.Length; $i += $ChunkSize) {
        $len = [Math]::Min($ChunkSize, $b64.Length - $i)
        [void]$chunks.Add($b64.Substring($i, $len))
    }
    $n = $chunks.Count

    # ---------- 4. 投递 ----------
    for ($i = 0; $i -lt $n; $i++) {
        $head = "[$Name {0}/{1}]" -f ($i + 1), $n
        $res = Send-Relay ($head + "`n" + $chunks[$i])
        if (-not $res.ok) {
            Write-Host ("第 {0} 块投递失败：{1}" -f ($i + 1), $res.error) -ForegroundColor Red
            exit 1
        }
        Write-Host ("  已投递 {0}（{1}）" -f $head, $res.id) -ForegroundColor Green
        Start-Sleep -Milliseconds 150
    }

    # ---------- 5. 还原说明 ----------
    $how = @"
[$Name 还原说明] n=$n sha256=$sha

上面 $n 条正文按 1/$n 到 $n/$n 的顺序拼成一个长字符串，就是 zip 的 base64。
不要带 [..] 那行头部，不要加换行。

在那台电脑上执行：

  `$b64 = @(
    '第1块的正文',
    '第2块的正文',
    ...
  ) -join ''
  `$zip = [Convert]::FromBase64String(`$b64)
  [System.IO.File]::WriteAllBytes("`$env:TEMP\$Name.zip", `$zip)
  (Get-FileHash "`$env:TEMP\$Name.zip" -Algorithm SHA256).Hash
  Expand-Archive "`$env:TEMP\$Name.zip" -DestinationPath "`$env:TEMP\$Name" -Force
  Get-ChildItem "`$env:TEMP\$Name" -Recurse

校验值应为 $sha。对得上再往目标位置覆盖。
"@
    $res2 = Send-Relay $how
    Write-Host ("  已投递还原说明（" + $res2.id + "）") -ForegroundColor Green

    if ($Note) {
        $res3 = Send-Relay ("[$Name 附言] " + $Note)
        Write-Host ("  已投递附言（" + $res3.id + "）") -ForegroundColor Green
    }

    Write-Host ""
    Write-Host ("完成：$n 块 + 说明" + $(if ($Note) { " + 附言" } else { "" })) -ForegroundColor Cyan
    Write-Host ("sha256（对方要对得上）：" + $sha) -ForegroundColor Yellow
}
finally {
    if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
    if (Test-Path $zipPath) { Remove-Item $zipPath -Force -ErrorAction SilentlyContinue }
}
