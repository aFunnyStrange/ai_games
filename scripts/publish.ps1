#Requires -Version 7.0
# Local verification is the default. Only -Publish contacts GitHub.
param(
    [ValidateSet('all','nightfront','iron-delta','redshift-wing')]
    [string]$Game = 'all',
    [switch]$Publish
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$repo = 'aFunnyStrange/ai_games'
$tag = 'games'
$api = "https://api.github.com/repos/$repo"
$gradle = Get-Content -LiteralPath "$root/nightfront/app/build.gradle" -Raw
if ($gradle -notmatch "versionName\s+'(\d+\.\d+\.\d+)'") { throw 'Missing Nightfront version' }
$night = $Matches[1]
$versions = [ordered]@{
    'nightfront' = $night
    'nightfront_pc' = $night
    'iron-delta' = (Get-Content -LiteralPath "$root/iron-delta/package.json" -Raw | ConvertFrom-Json).version
    'redshift-wing' = [IO.File]::ReadAllText("$root/redshift-wing/VERSION").Trim()
}
$required = @{
    'nightfront' = @('AndroidManifest.xml','classes.dex','resources.arsc')
    'nightfront_pc' = @(
        'Nightfront-PC/Nightfront-PC.html','Nightfront-PC/app/src/main/assets/index.html',
        'Nightfront-PC/app/src/main/assets/sim.js','Nightfront-PC/app/src/main/assets/tactics.js',
        'Nightfront-PC/pc/node.exe','Nightfront-PC/pc/LICENSE-node.txt','Nightfront-PC/pc/link.cjs',
        'Nightfront-PC/pc/room.js','Nightfront-PC/pc/update.cjs','Nightfront-PC/pc/server.cjs','Nightfront-PC/Start Nightfront.cmd',
        'Nightfront-PC/app/src/main/assets/mcp.js','Nightfront-PC/mcp/proxy.cjs',
        'Nightfront-PC/mcp/server.cjs','Nightfront-PC/mcp/player.cjs','Nightfront-PC/mcp/README.md'
    )
    'iron-delta' = @('iron-delta/start.bat','iron-delta/runtime/node.exe','iron-delta/runtime/LICENSE-node.txt')
    'redshift-wing' = @('redshift-wing/index.html','redshift-wing/src/game.js')
}
function New-ReleasePackage($id, $file, $mime) {
    $hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    Write-Host "$hash  $($file.Name)"
    [pscustomobject]@{ Id=$id; Name=$file.Name; File=$file; ContentType=$mime; Digest="sha256:$hash" }
}
$packages = foreach ($id in $versions.Keys) {
    if ($Game -ne 'all' -and ($id -replace '_pc$','') -ne $Game) { continue }
    $version = $versions[$id]
    if ($version -notmatch '^\d+\.\d+\.\d+$') { throw "Invalid version for $id" }
    $isApk = $id -eq 'nightfront'
    $suffix = if ($isApk) { 'apk' } else { 'zip' }
    $mime = if ($isApk) { 'application/vnd.android.package-archive' } else { 'application/zip' }
    $file = Get-Item -LiteralPath "$root/dist/$($id)_v$version.$suffix"
    # Both formats have a ZIP directory. Inspect without rewriting the APK.
    $zip = [IO.Compression.ZipFile]::OpenRead($file.FullName)
    try {
        $expected = $required[$id]
        if ($isApk) {
            $sources = @{ 'assets/LICENSE' = "$root/LICENSE"; 'assets/ANDROID.md' = "$root/nightfront/ANDROID.md" }
            foreach ($asset in Get-ChildItem -LiteralPath "$root/nightfront/app/src/main/assets" -File) {
                if ($asset.Name -match '^[\w-]+\.(js|css|html)$') { $sources["assets/$($asset.Name)"] = $asset.FullName }
            }
            # Android adds the offline classic policy and its script tag during prepareGame.
            $generated = "$root/nightfront/app/build/generated/nightfrontAssets"
            $sources['assets/index.html'] = "$generated/index.html"
            $sources['assets/pool.js'] = "$generated/pool.js"
            $sourcePage = [IO.File]::ReadAllText("$root/nightfront/app/src/main/assets/index.html")
            $expectedPage = $sourcePage.Replace('<script src="commander.js"></script>', '<script src="commander.js"></script><script src="pool.js"></script>')
            if (($expectedPage -replace '\r?\n',"`n").TrimEnd() -cne ([IO.File]::ReadAllText("$generated/index.html") -replace '\r?\n',"`n").TrimEnd()) {
                throw 'Android entry page is stale'
            }
            $policy = [IO.File]::ReadAllText("$generated/pool.js") -replace '\r?\n',"`n"
            foreach ($part in 'ai/field.cjs','ai/counter.cjs','app/src/pool/Pool-2.json','app/src/pool/android.js') {
                if (!$policy.Contains(([IO.File]::ReadAllText("$root/nightfront/$part") -replace '\r?\n',"`n").Trim())) {
                    throw "Android policy is stale: $part"
                }
            }
            foreach ($path in $sources.Keys) {
                $entry = $zip.GetEntry($path)
                if (!$entry) { throw "$file is missing $path" }
                $stream = $entry.Open()
                try {
                    if ((Get-FileHash -InputStream $stream).Hash -ne (Get-FileHash -LiteralPath $sources[$path]).Hash) {
                        throw "$file contains a stale copy of $path"
                    }
                } finally { $stream.Dispose() }
            }
        } else {
            $top = $expected[0].Split('/')[0]
            $expected += "$top/LICENSE"
        }
        foreach ($path in $expected) {
            if (!$zip.GetEntry($path).Length) { throw "$file is missing $path" }
        }
        if ($id -eq 'nightfront_pc') {
            $page = Get-Item -LiteralPath "$root/dist/nightfront_pc_v$version.html"
            $html = [IO.File]::ReadAllText($page.FullName)
            if ($html -notmatch '<!doctype html>' -or $html -notmatch '<style>' -or
                $html -notmatch '<script>' -or $html -notmatch 'RTCPeerConnection' -or
                $html -match '<(?:script|link)\b[^>]*\b(?:src|href)=') {
                throw "$page must be a standalone game with browser PvP"
            }
            $license = [IO.File]::ReadAllText("$root/LICENSE").Trim() -replace '\r\n?',"`n"
            if (!(($html -replace '\r\n?',"`n").Contains($license))) { throw "$page is missing LICENSE" }
            $standalone = New-ReleasePackage $id $page 'text/html'
            $stream = $zip.GetEntry('Nightfront-PC/Nightfront-PC.html').Open()
            try {
                if ('sha256:' + (Get-FileHash -InputStream $stream).Hash -ne $standalone.Digest) {
                    throw "Standalone HTML does not match the copy in $file"
                }
            } finally { $stream.Dispose() }
            $standalone
        }
        foreach ($entry in $zip.Entries) {
            if ((!$isApk -and !$entry.FullName.StartsWith("$top/")) -or
                ($isApk -and $entry.FullName.StartsWith('assets/') -and !$sources.ContainsKey($entry.FullName)) -or
                $entry.FullName -match '(^|/)(\.\.|\.git|\.env|local\.properties)(/|$)|\\|\.(jks|keystore|log|pem)$') {
                throw "Unexpected archive entry $($entry.FullName)"
            }
        }
    } finally { $zip.Dispose() }
    New-ReleasePackage $id $file $mime
}
if (!$Publish) { return }

$token = $env:GH_TOKEN ?? $env:GITHUB_TOKEN
if (!$token) { throw 'Set GH_TOKEN or GITHUB_TOKEN for this process.' }
$headers = @{ Authorization="Bearer $token"; Accept='application/vnd.github+json' }
function Invoke-ReleaseApi($method, $path, $data=$null) {
    $params = @{ Uri="$api/$path"; Method=$method; Headers=$headers; TimeoutSec=60 }
    if ($null -ne $data) {
        $params.ContentType = 'application/json; charset=utf-8'
        $params.Body = ConvertTo-Json $data -Depth 6 -Compress
    }
    Invoke-RestMethod @params
}
$head = git -C $root rev-parse HEAD
if ($LASTEXITCODE -or !$head -or $head -ne (Invoke-ReleaseApi GET 'commits/main').sha) {
    throw 'Push the release commit to main first.'
}
$list = Invoke-ReleaseApi GET 'releases?per_page=100'
$release = $list | Where-Object tag_name -eq $tag
if (!$release) {
    if ($list.Count -or $Game -ne 'all') { throw 'Initial publication requires all games and an empty releases list.' }
    $release = Invoke-ReleaseApi POST 'releases' @{ tag_name=$tag; target_commitish=$head; draft=$true; name='游戏下载' }
}
if ($release.immutable) { throw 'The existing release is immutable. No other release will be created.' }
$path = "releases/$($release.id)"
$assets = Invoke-ReleaseApi GET "$path/assets?per_page=100"
function Test-ReleaseAsset($asset, $pkg) {
    $asset.state -eq 'uploaded' -and $asset.size -eq $pkg.File.Length -and $asset.digest -eq $pkg.Digest
}
foreach ($pkg in $packages) {
    $current = $assets | Where-Object name -eq $pkg.Name
    if (Test-ReleaseAsset $current $pkg) { continue }
    # A same-name rebuild uses a temporary name. Never remove the previous
    # download before GitHub confirms the new digest and byte count.
    $name = if ($current) { "$($pkg.Name).new-$([guid]::NewGuid())" } else { $pkg.Name }
    $uri = "https://uploads.github.com/repos/$repo/$path/assets?name=$name"
    Write-Host "Uploading $($pkg.Name)"
    $new = Invoke-RestMethod -Method Post -Uri $uri -Headers $headers -InFile $pkg.File.FullName -ContentType $pkg.ContentType -TimeoutSec 600
    if (!(Test-ReleaseAsset $new $pkg)) { throw "Invalid upload for $name" }
    if ($current) {
        $backup = "$($pkg.Name).old-$($current.id)"
        $oldPath = "releases/assets/$($current.id)"
        $null = Invoke-ReleaseApi PATCH $oldPath @{name=$backup}
        try { $null = Invoke-ReleaseApi PATCH "releases/assets/$($new.id)" @{name=$pkg.Name} }
        catch {
            $null = Invoke-ReleaseApi PATCH $oldPath @{name=$pkg.Name}
            throw
        }
        $null = Invoke-ReleaseApi DELETE $oldPath
    }
}
$fresh = Invoke-ReleaseApi GET "$path/assets?per_page=100"
foreach ($pkg in $packages) {
    $asset = $fresh | Where-Object name -eq $pkg.Name
    if (!(Test-ReleaseAsset $asset $pkg)) { throw "Unable to verify $($pkg.Name)" }
}
foreach ($pkg in $packages) {
    # The browser page and the PC bundle share a basename. Replace each
    # extension separately, except for migrating Android's legacy ZIP.
    $extensions = if ($pkg.Id -eq 'nightfront') { '(?:apk|zip)' } else { [regex]::Escape($pkg.File.Extension.TrimStart('.')) }
    $pattern = '^' + [regex]::Escape($pkg.Id) + '_v\d+\.\d+\.\d+\.' + $extensions + '$'
    foreach ($old in $fresh | Where-Object { $_.name -match $pattern -and $_.name -ne $pkg.Name }) {
        $null = Invoke-ReleaseApi DELETE "releases/assets/$($old.id)"
    }
}
$fresh = Invoke-ReleaseApi GET "$path/assets?per_page=100"
$checks = foreach ($a in ($fresh | Sort-Object name)) {
    if ($a.name -match '^[\w-]+_v\d+\.\d+\.\d+\.(?:apk|html|zip)$') { ($a.digest -replace '^sha256:','')+'  '+$a.name }
}
function Get-ChangelogLink($id, $title) {
    $major = $versions[$id].Split('.')[0]
    "[$title](https://github.com/$repo/blob/main/$id/changelog/changelog_v$major.md)"
}
$body = @"
## 游戏下载

本页长期更新。请从下方 Assets 下载对应文件。夜幕战线的 Android 版直接安装 APK，电脑游玩优先下载单个 HTML。ZIP 需要完整解压后运行。

| 游戏 | 下载文件 | 启动方式 |
| --- | --- | --- |
| 夜幕战线 · Android | nightfront_v版本号.apk | Android 8.0 及以上，直接安装签名调试 APK |
| 夜幕战线 · PC 网页版 | nightfront_pc_v版本号.html | 双击打开，支持人机及同网两个 HTML 之间的邀请对战 |
| 夜幕战线 · PC 扩展包 | nightfront_pc_v版本号.zip | 包含同一份 HTML，另提供 IP 联机及 MCP。Windows x64 可双击「启动夜幕战线.cmd」。macOS、Linux 等安装 Node.js 22+ 后在解压目录运行 node pc/server.cjs |
| 钢铁三角洲 | iron-delta_v版本号.zip | Windows x64 双击 start.bat 开服，同网手机扫码加入 |
| 赤霞联队 | redshift-wing_v版本号.zip | 浏览器打开 index.html，支持本地多人 |

夜幕战线联机请使用同版本并连接同一 Wi-Fi 或热点。双方进入房间后都点「准备」才会开战。

- 两台电脑都打开 HTML 时，房主发送邀请码，访客返回回执，房主再导入回执。
- Android 和 PC 扩展包的房主或来宾都能开启本方 MCP，支持真人对 Agent 和 Agent 对 Agent，两部手机也能玩。观战时可滑动画面，关闭 MCP 后恢复手动操作。人机对战选好难度后，点「MCP 观战 → 开启 MCP」即可让 Agent 挑战内置机器人。该局禁用修改器，结算与复盘标记 MCP。Agent 只能通过本方 MCP 端口观察与下令。详见 [MCP 配置和实战提示词](https://github.com/aFunnyStrange/ai_games/blob/main/nightfront/mcp/README.md)。

PC 按 F1 改键，F2 打开人机设置，F3 开关键盘鼠标。开启无限兵力可能导致设备卡死或游戏崩溃。

下载区只保留最新版。历史更新请查看 $(Get-ChangelogLink 'nightfront' '夜幕战线') · $(Get-ChangelogLink 'iron-delta' '钢铁三角洲') · $(Get-ChangelogLink 'redshift-wing' '赤霞联队')。

原创内容限非商业使用，二次分发须保留署名和许可。第三方组件遵循各自许可。页面底部自动生成的 Source code 对应首次发布标签，最新版源码请查看 main。

### SHA-256
"@
$body += "`n`n" + (($checks | ForEach-Object { '    ' + $_ }) -join "`n")
$body += "`n`n[本次发布的源码](https://github.com/$repo/tree/$head) · [使用许可](https://github.com/$repo/blob/main/LICENSE)"
$result = Invoke-ReleaseApi PATCH $path @{ name='游戏下载 · Game downloads'; body=$body; draft=$false; prerelease=$false }
Write-Output $result.html_url
