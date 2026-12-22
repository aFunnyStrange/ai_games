#Requires -Version 7.0
# Run npm --prefix iron-delta ci --ignore-scripts --omit=dev before packaging Iron Delta.
param(
    [ValidateSet('iron-delta', 'redshift-wing')]
    [string[]]$Game = @('iron-delta', 'redshift-wing')
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force -Path $dist | Out-Null

function Write-GameArchive($name, $version, $files) {
    if ($version -notmatch '^\d+\.\d+\.\d+$') { throw "Invalid version for $name" }
    $files['LICENSE'] = Join-Path $root 'LICENSE'
    $files['README.md'] = Join-Path $root "$name/README.md"
    foreach ($source in $files.Values) {
        if (!(Test-Path -LiteralPath $source -PathType Leaf)) { throw "Missing file $source" }
    }
    $target = Join-Path $dist "$($name)_v$version.zip"
    $temp = "$target.$([guid]::NewGuid()).partial"
    $archive = [IO.Compression.ZipFile]::Open($temp, 'Create')
    try {
        foreach ($path in ($files.Keys | Sort-Object)) {
            $entry = "$name/$path"
            if ($path -eq 'start.bat') {
                # A checkout on another platform may have LF line endings.
                $bytes = [Text.Encoding]::ASCII.GetBytes(([IO.File]::ReadAllText($files[$path]) -replace '\r?\n',"`r`n"))
                $out = $archive.CreateEntry($entry).Open()
                try { $out.Write($bytes) } finally { $out.Dispose() }
            } else {
                [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $files[$path], $entry)
            }
        }
    } finally { $archive.Dispose() }
    Move-Item -LiteralPath $temp -Destination $target -Force
    Write-Output "$target ($($files.Count) files)"
}

if ('redshift-wing' -in $Game) {
    $base = Join-Path $root 'redshift-wing'
    $version = [IO.File]::ReadAllText("$base/VERSION").Trim()
    $files = @{ 'index.html' = "$base/index.html"; 'VERSION' = "$base/VERSION" }
    # Only the stylesheet and scripts actually loaded by the offline page.
    $html = [IO.File]::ReadAllText("$base/index.html")
    foreach ($ref in [regex]::Matches($html, '(?:src|href)="([^"]+)"')) {
        $path = $ref.Groups[1].Value
        if ($path -notmatch '^src/[\w-]+\.(js|css)$') { throw "Unexpected asset $path" }
        $files[$path] = Join-Path $base $path
    }
    if (!$files.ContainsKey('src/game.js')) { throw 'Missing Redshift Wing entry point' }
    Write-GameArchive 'redshift-wing' $version $files
}

if ('iron-delta' -in $Game) {
    $base = Join-Path $root 'iron-delta'
    $version = (Get-Content -LiteralPath "$base/package.json" -Raw | ConvertFrom-Json).version
    $lock = Get-Content -LiteralPath "$base/package-lock.json" -Raw | ConvertFrom-Json -AsHashtable
    if ($version -ne $lock.version) { throw 'Iron Delta package and lockfile versions differ' }

    $node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
    $runtime = & $node -v
    if ($runtime -notmatch '^v(\d+)\.\d+\.\d+$' -or [int]$Matches[1] -lt 22 -or (& $node -p 'process.arch') -ne 'x64') {
        throw 'Packaging Iron Delta requires Windows x64 Node.js 22 or newer'
    }
    $license = Join-Path (Split-Path -Parent $node) 'LICENSE'
    if (!(Test-Path -LiteralPath $license)) {
        $license = "$root/nightfront/build/pc/LICENSE-node-$runtime.txt"
        if (!(Test-Path -LiteralPath $license)) {
            $license = "$base/node_modules/LICENSE-node-$runtime.txt"
            if (!(Test-Path -LiteralPath $license)) {
                Invoke-WebRequest "https://raw.githubusercontent.com/nodejs/node/$runtime/LICENSE" -OutFile $license
            }
        }
    }
    if (!(Select-String -LiteralPath $license -Pattern 'Node.js is licensed' -Quiet)) {
        throw 'Missing Node.js license'
    }
    $files = @{ 'runtime/node.exe' = $node; 'runtime/LICENSE-node.txt' = $license }
    foreach ($path in 'start.bat','server.js','match.js','package.json','package-lock.json',
                       'public/index.html','public/style.css','public/game.js','public/shared.js') {
        $files[$path] = Join-Path $base $path
    }
    # Bundle the server import graph. Omit CLI tools, examples, tests and coverage.
    $deps = @{
        'three' = @('LICENSE','build/three.module.js')
        'ws' = @('LICENSE','index.js','wrapper.mjs','lib')
        'qrcode' = @('license','lib')
        'dijkstrajs' = @('LICENSE.md','dijkstra.js')
        'pngjs' = @('LICENSE','lib')
    }
    foreach ($package in $deps.Keys) {
        $dir = "node_modules/$package"
        $manifest = "$base/$dir/package.json"
        $installed = Get-Content -LiteralPath $manifest -Raw | ConvertFrom-Json
        if ($installed.version -ne $lock.packages[$dir].version) { throw "Run npm ci in iron-delta to restore $package" }
        $files["$dir/package.json"] = $manifest
        foreach ($path in $deps[$package]) {
            if ($path -eq 'lib') {
                foreach ($file in Get-ChildItem -LiteralPath "$base/$dir/lib" -Recurse -Filter '*.js' -File) {
                    $relative = [IO.Path]::GetRelativePath($base, $file.FullName).Replace('\','/')
                    $files[$relative] = $file.FullName
                }
            } else {
                $files["$dir/$path"] = "$base/$dir/$path"
            }
        }
    }
    Write-GameArchive 'iron-delta' $version $files
}
