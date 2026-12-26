# Run from the bundle root. Use a fresh directory, or resume the same run.
param([string]$Directory = "rematch", [string]$Models = "data")
$ErrorActionPreference = "Stop"
function Wait-ArenaCapacity {
    do {
        $os = Get-CimInstance -ClassName Win32_OperatingSystem
        $cpu = (Get-CimInstance -ClassName Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average
        $free = $os.FreePhysicalMemory / 1MB
        $used = 100 * (1 - $os.FreePhysicalMemory / $os.TotalVisibleMemorySize)
        $line = "{0:HH:mm:ss} RAM {1:N1}% free {2:N2}GiB CPU {3}%" -f (Get-Date),$used,$free,$cpu
        Write-Output $line
        Add-Content -LiteralPath "$Directory/resources.log" -Value $line -Encoding UTF8
        $ready = $free -gt 1.2 -and $cpu -lt 40
        if (!$ready) { Start-Sleep -Seconds 15 }
    } until ($ready)
}
function Invoke-ArenaJob {
    Wait-ArenaCapacity
    node --max-old-space-size=144 --v8-pool-size=1 ai/arena.cjs $Directory @args
    if ($LASTEXITCODE) { throw "Pair failed" }
    Start-Sleep -Seconds 3
}
function Invoke-ArenaStage([string]$Stage,[string]$Marker,[string]$Script = "ai/league.cjs") {
    if (!(Test-Path -LiteralPath "$Directory/$Marker")) {
        Wait-ArenaCapacity
        node --max-old-space-size=128 --v8-pool-size=1 $Script $Directory $Stage
        if ($LASTEXITCODE) { throw "Stage failed: $Stage" }
    }
}
function Start-ArenaPair([string]$Phase,[string]$Left,[string]$Right,[long]$Seed) {
    if (!(Test-Path -LiteralPath "$Directory/${Phase}_${Left}_${Right}_${Seed}.json")) {
        Invoke-ArenaJob $Phase $Left $Right $Seed
    }
}
New-Item -ItemType Directory -Path $Directory -Force | Out-Null
foreach ($model in "Field-1.json","Right-1.json") {
    if (!(Test-Path -LiteralPath "$Directory/$model")) {
        Copy-Item -LiteralPath "$Models/$model" -Destination $Directory
    }
    if ((Get-FileHash -LiteralPath "$Directory/$model").Hash -ne (Get-FileHash -LiteralPath "$Models/$model").Hash) {
        throw "Original weights changed. Select a new output directory."
    }
}
foreach ($seed in 701437,1328513,2143711,3112549,4523177,5717639,6739919,7923457) {
    Start-ArenaPair baseline Field-1 Right-1 $seed
}
Invoke-ArenaStage start "protocol.json"
$p = Get-Content -LiteralPath "$Directory/protocol.json" -Raw | ConvertFrom-Json
foreach ($n in "Cross-F","Cross-R") { Start-ArenaPair train $n $p.best $p.test[0] }
Invoke-ArenaStage adapt "training1.json"
$winner = (Get-Content -LiteralPath "$Directory/training1.json" -Raw | ConvertFrom-Json)[0].name
foreach ($n in "Reply","Cross-2",$winner) { Start-ArenaPair train $n $p.best $p.test[1] }
Invoke-ArenaStage freeze "League-1.json"
foreach ($seed in $p.holdout) {
    foreach ($n in $p.parents) { Start-ArenaPair validation League-1 $n $seed }
}
Invoke-ArenaStage report "games.csv"

Invoke-ArenaStage start "protocol2.json" "ai/league-round2.cjs"
$second = Get-Content -LiteralPath "$Directory/protocol2.json" -Raw | ConvertFrom-Json
foreach ($n in $second.challengers) {
    foreach ($parent in $second.parents) { Start-ArenaPair mutual $n $parent $second.tournament[0] }
}
Invoke-ArenaStage select "League-2.json" "ai/league-round2.cjs"
foreach ($seed in $second.holdout) {
    foreach ($parent in $second.parents) { Start-ArenaPair final League-2 $parent $seed }
}
Invoke-ArenaStage report "all-games.csv" "ai/league-round2.cjs"
