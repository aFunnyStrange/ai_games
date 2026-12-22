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
        Copy-Item -LiteralPath 'dist/Nightfront-PC.html' -Destination "$dist/nightfront_pc_v$version.html" -Force
        Copy-Item -LiteralPath 'dist/Nightfront-PC.zip' -Destination "$dist/nightfront_pc_v$version.zip" -Force
        Copy-Item -LiteralPath 'app/build/outputs/apk/debug/app-debug.apk' -Destination 'dist/Nightfront-debug.apk' -Force
        # Preserve the APK exactly as signed by the Android build.
        Copy-Item -LiteralPath 'dist/Nightfront-debug.apk' -Destination "$dist/nightfront_v$version.apk" -Force
    } finally { Pop-Location }
}
if ($Game -eq 'all') {
    & "$PSScriptRoot/package-web.ps1"
} elseif ($Game -ne 'nightfront') {
    & "$PSScriptRoot/package-web.ps1" -Game $Game
}
