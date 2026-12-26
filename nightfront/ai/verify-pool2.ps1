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

function Invoke-PoolProbe {
    Wait-PoolResources
    node --max-old-space-size=144 --v8-pool-size=1 @args
    if ($LASTEXITCODE) { throw "Probe failed: $args" }
    Start-Sleep -Seconds 3
}
Invoke-PoolProbe ai/pool2-audit.cjs $Directory
foreach($seed in 9351181,11947337,24234133,31044719){
    foreach($mode in "normal","reverse","swap"){
        if (!(Test-Path -LiteralPath "$Directory/mirror_${mode}_$seed.json")){
            Invoke-PoolProbe ai/mirror-pool.cjs $Directory $seed $mode
        }
    }
}
foreach($mode in "normal","step","grid","grid-inf","grid-inf-skill","skill","inf","swap","grid-swap"){
    if (!(Test-Path -LiteralPath "$Directory/probe_${mode}_9351181.json")){
        Invoke-PoolProbe ai/side-probe.cjs $Directory $mode
    }
}
foreach($seed in 20295221,57215843){
    foreach($plan in "shell","rockets"){
        $dest="$Directory/baseline_${plan}_$seed.json"
        if (!(Test-Path -LiteralPath $dest)){ Copy-Item -LiteralPath "$Source/holdout_Pool-1_${plan}_$seed.json" -Destination $dest }
    }
}
foreach($seed in 91337091,105732211){
    foreach($plan in "shell","rockets","fallback","random"){
        Invoke-PoolProbe ai/compare-pool2.cjs $Directory run $plan $seed
    }
}
Invoke-PoolProbe ai/compare-pool2.cjs $Directory audit
