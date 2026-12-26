# Run from nightfront after copying two immutable checkpoints into the results folder.
param([string]$Directory = "training/scout-run")
$ErrorActionPreference = "Stop"
function Wait-ScoutCapacity {
    do {
        $os = Get-CimInstance -ClassName Win32_OperatingSystem
        $cpu = (Get-CimInstance -ClassName Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average
        $free = $os.FreePhysicalMemory / 1MB
        $used = 100 * (1 - $os.FreePhysicalMemory / $os.TotalVisibleMemorySize)
        $ready = $free -gt 1.2 -and $cpu -lt 40
        $line = "{0:HH:mm:ss} RAM {1:N1}% free {2:N2}GiB CPU {3}%" -f (Get-Date),$used,$free,$cpu
        Write-Output $line
        Add-Content -LiteralPath "$Directory/resources.log" -Value $line -Encoding UTF8
        if (!$ready) { Start-Sleep -Seconds 15 }
    } until ($ready)
}
# Refuse to mix checkpoints if the series is resumed.
$hashes = (Get-FileHash -LiteralPath @("$Directory/before.json","$Directory/after.json")).Hash -join " "
$stamp = "$Directory/checkpoints.txt"
if (Test-Path -LiteralPath $stamp) {
    if ($hashes -ne (Get-Content -LiteralPath $stamp)) { throw "Checkpoints changed. Choose a new directory." }
} else {
    Set-Content -LiteralPath $stamp -Value $hashes
}
foreach ($seed in @("84","141","2654435769","1013904242")) {
    $targets = @("0","1","2","3","4")
    if ($seed -in @("84","141")) { $targets += @("1500","810") }
    foreach ($target in $targets) {
        if (Test-Path -LiteralPath "$Directory/pair-$target-$seed.json") { continue }
        Wait-ScoutCapacity
        node --max-old-space-size=128 --v8-pool-size=1 tests/scout-match.cjs $Directory $target $seed
        if ($LASTEXITCODE) { throw "Match failed at $target $seed" }
        Start-Sleep -Seconds 3
    }
}
