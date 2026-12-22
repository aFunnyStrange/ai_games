#Requires -Version 7.0
param(
    [ValidateSet('all','nightfront','iron-delta','redshift-wing')]
    [string]$Game = 'all',
    [switch]$Offline
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force -Path $dist | Out-Null

if ($Game -in 'all','nightfront') {
    Push-Location (Join-Path $root 'nightfront')
    try {
        $config = Get-Content -LiteralPath app/build.gradle -Raw
        if ($config -notmatch "versionName\s+'(\d+\.\d+\.\d+)'") { throw 'Invalid Nightfront version' }
        $version = $Matches[1]
        $flags = @()
        if ($Offline) { $flags += '--offline' }
        & .\gradlew.bat @flags :app:assembleDebug
        if ($LASTEXITCODE) { throw 'Failed to build Android APK' }
        & ./pc/package.ps1
        Copy-Item -LiteralPath 'dist/Nightfront-PC.zip' -Destination "$dist/nightfront_pc_v$version.zip" -Force
        Copy-Item -LiteralPath 'app/build/outputs/apk/debug/app-debug.apk' -Destination 'dist/Nightfront-debug.apk' -Force
        $files = @{
            'Nightfront-debug.apk' = 'dist/Nightfront-debug.apk'
            'README.md' = 'ANDROID.md'
            'LICENSE' = '../LICENSE'
        }
        $name = "$dist/nightfront_v$version.zip"
        $tmp = "$name.$([guid]::NewGuid()).partial"
        $archive = [IO.Compression.ZipFile]::Open($tmp,'Create')
        try {
            foreach ($entry in $files.GetEnumerator()) {
                [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
                    $archive,(Resolve-Path -LiteralPath $entry.Value).Path,"nightfront/$($entry.Key)")
            }
        } finally { $archive.Dispose() }
        Move-Item -LiteralPath $tmp -Destination $name -Force
    } finally { Pop-Location }
}
if ($Game -eq 'all') {
    & "$PSScriptRoot/package-web.ps1"
} elseif ($Game -ne 'nightfront') {
    & "$PSScriptRoot/package-web.ps1" -Game $Game
}
