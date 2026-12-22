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
    'nightfront' = @('nightfront/Nightfront-debug.apk')
    'nightfront_pc' = @('Nightfront-PC/index.html','Nightfront-PC/pc/node.exe','Nightfront-PC/pc/LICENSE-node.txt','Nightfront-PC/Nightfront-PC.html')
    'iron-delta' = @('iron-delta/start.bat','iron-delta/runtime/node.exe','iron-delta/runtime/LICENSE-node.txt')
    'redshift-wing' = @('redshift-wing/index.html','redshift-wing/src/game.js')
}
$packages = foreach ($id in $versions.Keys) {
    if ($Game -ne 'all' -and ($id -replace '_pc$','') -ne $Game) { continue }
    $version = $versions[$id]
    if ($version -notmatch '^\d+\.\d+\.\d+$') { throw "Invalid version for $id" }
    $file = Get-Item -LiteralPath "$root/dist/$($id)_v$version.zip"
    $zip = [IO.Compression.ZipFile]::OpenRead($file.FullName)
    try {
        $top = $required[$id][0].Split('/')[0]
        foreach ($path in ($required[$id] + "$top/LICENSE")) {
            if (!$zip.GetEntry($path)) { throw "$file is missing $path" }
        }
        foreach ($entry in $zip.Entries) {
            if (!$entry.FullName.StartsWith("$top/") -or $entry.FullName -match '(^|/)(\.\.|\.git|\.env|local\.properties)(/|$)|\\|\.(jks|keystore|log|pem)$') {
                throw "Unexpected ZIP entry $($entry.FullName)"
            }
        }
    } finally { $zip.Dispose() }
    $hash = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    Write-Host "$hash  $($file.Name)"
    [pscustomobject]@{ Id=$id; Name=$file.Name; File=$file; Digest="sha256:$hash" }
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
    $new = Invoke-RestMethod -Method Post -Uri $uri -Headers $headers -InFile $pkg.File.FullName -ContentType 'application/zip' -TimeoutSec 600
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
    $pattern = '^' + [regex]::Escape($pkg.Id) + '_v\d+\.\d+\.\d+\.zip$'
    foreach ($old in $fresh | Where-Object { $_.name -match $pattern -and $_.name -ne $pkg.Name }) {
        $null = Invoke-ReleaseApi DELETE "releases/assets/$($old.id)"
    }
}
$fresh = Invoke-ReleaseApi GET "$path/assets?per_page=100"
$checks = foreach ($a in ($fresh | Sort-Object name)) {
    if ($a.name -match '^[\w-]+_v\d+\.\d+\.\d+\.zip$') { ($a.digest -replace '^sha256:','')+'  '+$a.name }
}
$body = @'
## 游戏下载

本页长期更新，每款游戏保留当前版本。请从下方 Assets 下载对应 ZIP，完整解压后运行。

| 游戏 | 文件名前缀 | 启动方式 |
| --- | --- | --- |
| 夜幕战线 · Android | nightfront_v | 安装包内的签名调试 APK，Android 8.0 及以上 |
| 夜幕战线 · Windows | nightfront_pc_v | 双击「启动夜幕战线.cmd」联机，或打开 Nightfront-PC.html 单机游玩 |
| 钢铁三角洲 | iron-delta_v | Windows x64 双击 start.bat 开服，同网手机扫码加入 |
| 赤霞联队 | redshift-wing_v | 浏览器打开 index.html，支持本地多人 |

夜幕战线的手机和 PC 请使用相同版本。PC 按 F1 改键，F2 打开人机设置，F3 开关键盘鼠标。开启无限兵力可能导致设备卡死或游戏崩溃。

原创内容限非商业使用，二次分发须保留署名和许可。第三方组件遵循各自许可。页面底部自动生成的 Source code 对应首次发布标签，最新版源码请查看 main。

### SHA-256
'@
$body += "`n`n" + (($checks | ForEach-Object { '    ' + $_ }) -join "`n")
$body += "`n`n[本次发布的源码](https://github.com/$repo/tree/$head) · [使用许可](https://github.com/$repo/blob/main/LICENSE)"
$result = Invoke-ReleaseApi PATCH $path @{ name='游戏下载 · Game downloads'; body=$body; draft=$false; prerelease=$false }
Write-Output $result.html_url
