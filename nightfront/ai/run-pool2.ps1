param([string]$Directory = "training/pool2",[string]$Source = "training/pool")
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $Directory | Out-Null
function Wait-PoolResources {
    do {
        $os = Get-CimInstance -ClassName Win32_OperatingSystem
        $cpu = (Get-CimInstance -ClassName Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average
        $free = $os.FreePhysicalMemory / 1MB
        $used = 100 * (1 - $os.FreePhysicalMemory / $os.TotalVisibleMemorySize)
        $line = "{0:HH:mm:ss} RAM {1:N1}% free {2:N2}GiB CPU {3}%" -f (Get-Date),$used,$free,$cpu
        Add-Content -LiteralPath "$Directory/resources.log" -Value $line -Encoding UTF8
        $ready = $used -lt 88 -and $free -gt 1.2 -and $cpu -lt 40
        if (!$ready) { Write-Output $line; Start-Sleep -Seconds 15 }
    } until ($ready)
}
function Invoke-PoolStage {
    Wait-PoolResources
    node --max-old-space-size=144 --v8-pool-size=1 ai/pool2.cjs $Directory @args
    if ($LASTEXITCODE) { throw "Pool job failed: $args" }
}
function Start-PoolPairs([string]$Stage,[string[]]$Entrants) {
    foreach ($seed in $config.seeds.$Stage) {
        foreach ($opponent in $config.opponents) {
            foreach ($entrant in $Entrants) {
                if (Test-Path -LiteralPath "$Directory/${Stage}_${entrant}_${opponent}_${seed}.json") {continue}
                Invoke-PoolStage pair $Stage $entrant $opponent $seed
                Start-Sleep -Seconds 3
            }
        }
    }
}
foreach($model in "Pool-1","Field-1","Right-1","League-2"){
    if (!(Test-Path -LiteralPath "$Directory/$model.json")) { Copy-Item -LiteralPath "$Source/$model.json" -Destination $Directory }
    if ((Get-FileHash -LiteralPath "$Directory/$model.json").Hash -ne (Get-FileHash -LiteralPath "$Source/$model.json").Hash) { throw "Model mismatch" }
}
if (!(Test-Path -LiteralPath "$Directory/protocol.json")) {Invoke-PoolStage start}
$config = Get-Content -LiteralPath "$Directory/protocol.json" -Raw | ConvertFrom-Json
Start-PoolPairs screen @("Mix-A","Mix-B")
if (!(Test-Path -LiteralPath "$Directory/breeding.json")) {Invoke-PoolStage breed}
Start-PoolPairs screen @("Mix-C")
Start-PoolPairs check $config.candidates
if (!(Test-Path -LiteralPath "$Directory/selection.json")) {Invoke-PoolStage freeze}
Start-PoolPairs holdout @("Pool-2")
if (!(Test-Path -LiteralPath "$Directory/report.json")) {Invoke-PoolStage report}
