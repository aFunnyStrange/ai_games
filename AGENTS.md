# 仓库测试约定

适用于本仓库所有游戏和测试脚本。测试时优先保持电脑安静，允许用更长的运行时间换取更低的持续负载。

## 测试前先看内存

每轮测试开始前，先检查整机内存占用、可用内存和 CPU 负载。Windows 下可用 PowerShell 只读查询。

```powershell
$os = Get-CimInstance -ClassName Win32_OperatingSystem
[pscustomobject]@{
    MemoryUsedPercent = [math]::Round(100 * (1 - $os.FreePhysicalMemory / $os.TotalVisibleMemorySize), 1)
    AvailableGiB = [math]::Round($os.FreePhysicalMemory / 1MB, 1)
    CpuLoadPercent = (Get-CimInstance -ClassName Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average
}
```

如果内存紧张、系统频繁换页或 CPU 已持续高负载，先做轻量检查，等负载回落后再启动大批量模拟。不要关闭用户的程序来腾资源。

## 优先保持风扇安静

- 保留电脑当前的安静模式，不主动切到高性能模式，不修改风扇曲线、电源计划或散热设置。
- 先跑与改动直接相关的测试。全量回归、平衡模拟和打包依次执行，同一时间只跑一项重负载任务。
- 默认使用单个工作线程。Node.js 测试用 `node --test --test-concurrency=1 tests/*.test.cjs`，支持 `--jobs` 的模拟脚本显式传 `--jobs 1`，Gradle 构建用 `--max-workers=1`。启动前检查脚本内部是否还会并行创建多个工作线程。
- 长任务分批运行，批次间复查内存和 CPU 负载。若负载持续偏高或用户反馈风扇明显变响，缩小批次并留出降温间隔。无法读取风扇状态时，不声称已确认风扇静音。
- 要求全量测试时保留全部用例、种子和对局数。只有用户明确要求并发压测或峰值性能测试时，才按测试目标提高并发，结束后恢复低负载执行方式。
