# Build an optional LAN + MCP bundle. Only the listed assets and runtime files
# are archived, even if a previous output directory contains unrelated files.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$target = Join-Path $root 'dist/Nightfront-PC'
$cache = Join-Path $root 'build/pc'
$assets = Join-Path $root 'app/src/main/assets'
$bundle = "$target.zip"
$node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
$version = & $node -v
if ($version -notmatch '^v\d+\.\d+\.\d+$') { throw "Unexpected Node version $version" }
& $node "$PSScriptRoot/standalone.cjs"
if ($LASTEXITCODE -ne 0) { throw 'Offline HTML build failed' }

$web = 'app/src/main/assets'
New-Item -ItemType Directory -Force -Path "$target/ai/example", "$target/pc", "$target/mcp", "$target/$web", $cache | Out-Null
$license = Join-Path (Split-Path -Parent $node) 'LICENSE'
if (!(Test-Path -LiteralPath $license)) {
    $license = Join-Path $cache "LICENSE-node-$version.txt"
    if (!(Test-Path -LiteralPath $license)) {
        Invoke-WebRequest "https://raw.githubusercontent.com/nodejs/node/$version/LICENSE" -OutFile $license
    }
}
if (!(Select-String -LiteralPath $license -Pattern 'Node.js is licensed' -Quiet)) {
    throw 'Node.js LICENSE required'
}

$files = @{
    'LICENSE' = (Join-Path (Split-Path -Parent $root) 'LICENSE')
    'Nightfront-PC.html' = "$root/dist/Nightfront-PC.html"
    'ai/train.cjs' = "$root/ai/train.cjs"
    'ai/serve.cjs' = "$root/ai/serve.cjs"
    'ai/README.md' = "$root/ai/README.md"
    'ai/example/model.json' = "$root/ai/example/model.json"
    'ai/example/results.jsonl' = "$root/ai/example/results.jsonl"
    'pc/node.exe' = $node
    'pc/LICENSE-node.txt' = $license
    'pc/link.cjs' = "$PSScriptRoot/link.cjs"
    'pc/update.cjs' = "$PSScriptRoot/update.cjs"
    'pc/server.cjs' = "$PSScriptRoot/server.cjs"
    'pc/room.js' = "$PSScriptRoot/room.js"
    'mcp/server.cjs' = "$root/mcp/server.cjs"
    'mcp/player.cjs' = "$root/mcp/player.cjs"
    'mcp/proxy.cjs' = "$root/mcp/proxy.cjs"
    'mcp/README.md' = "$root/mcp/README.md"
    '启动夜幕战线.cmd' = "$PSScriptRoot/start.cmd"
    'Start Nightfront.cmd' = "$PSScriptRoot/start.cmd"
    '使用说明.txt' = "$PSScriptRoot/README.md"
    'README.txt' = "$PSScriptRoot/README.md"
}
Get-ChildItem -LiteralPath $assets -File | Where-Object { $_.Name -match '^[\w-]+\.(js|css|html)$' } | ForEach-Object {
    $files["$web/$($_.Name)"] = $_.FullName
}
$html = Get-Content -LiteralPath "$assets/index.html" -Encoding UTF8 -Raw
foreach ($item in [regex]::Matches($html, '(src|href)="([^"]+)"')) {
    if (!$files.ContainsKey("$web/$($item.Groups[2].Value)")) { throw "Missing resource $item" }
}
foreach ($file in $files.GetEnumerator()) {
    Copy-Item -LiteralPath $file.Value -Destination (Join-Path $target $file.Key) -Force
}
# cmd.exe expects CRLF even when Git has checked the source out as LF.
$launcher = Join-Path $target '启动夜幕战线.cmd'
$content = [IO.File]::ReadAllText($launcher) -replace '\r?\n', "`r`n"
[IO.File]::WriteAllText($launcher, $content, [Text.Encoding]::ASCII)
Copy-Item -LiteralPath $launcher -Destination "$target/Start Nightfront.cmd" -Force

Add-Type -AssemblyName System.IO.Compression.FileSystem
$stream = [IO.File]::Create($bundle)
try {
    $zip = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($name in $files.Keys) {
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                $zip, (Join-Path $target $name), "Nightfront-PC/$name", [IO.Compression.CompressionLevel]::Optimal)
        }
    } finally { $zip.Dispose() }
} finally { $stream.Dispose() }

Write-Output "$bundle (Node.js $version, $($files.Count) files)"
