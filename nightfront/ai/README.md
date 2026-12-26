# 夜幕战线 · 自定义人机预览

在经典对战进入「人机对战」，开局下第一条命令前选「自定义」。Android、PC 独立 HTML 和 PC 扩展包都可以直接选「离线 · Scout-2」。无需联网、电脑或额外运行库。也可以在这一步改回五档常规难度。其他地图暂时沿用原有规则。

## 在电脑上部署

Windows x64 完整解压 PC 包，进入含有 ai 和 pc 两个目录的 Nightfront-PC，打开 PowerShell。下面命令均从该目录运行。使用源码或其他平台时，在 nightfront 目录用 Node.js 22+ 的 `node` 替代 `.\pc\node.exe`，无需安装 npm 包。

先用自带模型测试服务。

```powershell
.\pc\node.exe ai/serve.cjs
```

保留窗口。电脑本机测试可填 `127.0.0.1`。手机连同一 Wi-Fi 或热点，填服务打印的电脑局域网 IPv4，例如 `192.168.1.10`，不用填端口。选「连接并使用」，看到 LAN 和模型名再下单开局。下一局要重新选择，地址会保留。

- 服务监听所有 IPv4 网卡的 TCP 8765，使用明文 HTTP，没有登录认证。只在可信局域网运行，防火墙限制为本地子网，勿映射到公网。用 Ctrl+C 关闭。
- 连接失败会留在选择面板。请检查电脑地址、防火墙、热点客户端隔离和浏览器的本地网络权限。独立 HTML 访问受阻时可试 PC 启动程序。手机使用原生网络接口。
- 对局中服务超时、返回异常或模型名称变化时，本局提示并由离线模型接手，不会自动重连。暂停和结算显示 LAN → Scout-2。复盘按原规则保存，修改器局除外。
- 换权重需要停止并重启服务。建议对局结束后再换。同名模型的参数变化无法通过名称识别。

## 训练自己的模型

从随机权重开始，每代打两局。默认单进程、较低优先级。建议一次一代，留意电脑的负载和散热。

```powershell
.\pc\node.exe ai/train.cjs --dir training --generations 1
.\pc\node.exe ai/serve.cjs training/model.json
```

再次运行训练命令会从同一目录的 model.json 续训，generations 指本次额外的代数。每代结束后写入权重和代数，并追加 results.jsonl。在一代中途退出会丢弃这代尚未完成的对局。不要用两个进程同时写同一目录。请单独备份自己的训练目录。

要从随包模型继续训练，可以先创建一个新目录，复制检查点。

```powershell
New-Item -ItemType Directory training-scout
Copy-Item ai/example/model.json training-scout/model.json
.\pc\node.exe ai/train.cjs --dir training-scout --generations 1
.\pc\node.exe ai/serve.cjs training-scout/model.json
```

新目录可指定 `--seed 1717`，续训沿用检查点种子。`--seconds 1500` 限制单局模拟秒数，范围 60 到 3600。60 秒仅适合测试流程，短局容易偏向前期经济。示例模型使用默认参数共训练三代，前两代挑战者胜出，第三代保留第二代。实际成绩见 example/results.jsonl。左右两局的 winner 取 0 或 1 表示胜方，null 表示未分胜负。left 由挑战者在左，right 由挑战者在右，score 均从左方计算。

## 局部训练和配对评测

若多代都无法换掉原模型，可在训练命令中加 `--local`。每代只改动一个输出对应的 13 个参数，变化幅度上限从 0.45 降为 0.18。默认仍按原方式改动全网。使用局部模式时 results.jsonl 的 head 记录输出编号，0 为经济，1 到 6 为编组，7 为出击规模，8 为技能。每次续训需显式指定是否启用局部模式。

源码仓库可在 nightfront 目录复现评测。先把两个模型分别存成同一新目录里的 before.json 与 after.json。Windows 下运行以下命令，示例目录为 training/scout-run。

```powershell
.\tests\scout-series.ps1 -Directory training/scout-run
node tests/scout-summary.cjs training/scout-run
```

脚本一次只运行一组新旧模型的对战。每组开始前检查内存和 CPU，不足 1.2 GiB 可用内存或 CPU 负载达到 40% 时暂停。可中断后重跑，已经保存的配对不重复模拟。换模型或修改战斗规则后使用新目录。每档内置人机使用四个相同种子，之前的托管压力脚本使用两个种子和两种第三档阈值。每场模拟上限 1800 游戏秒。超时单独记录，不算胜场。汇总写入 matches.csv，详细订单和技能在每个 pair 文件中。

## 模型究竟学什么

每代对当前网络权重做随机扰动，候选与原模型使用相同地图种子换边各打一局。胜负占主要分数，同时比较基地血量、已失防线、伤害、兵力和收入。两局合计占优才采用候选。短期战绩只代表对上一代的表现，不能推断对真人或噩梦的胜率。

网络结构为 16 → 12 → 9，含偏置共 321 个参数，使用 tanh。约每个游戏秒决策一次。训练和实战共用 commander.js。模型影响经济扩张、六类混编偏好、出击规模和技能倾向。规则负责具体候选兵种、反制、落点、冷却、技能目标和掠袭调度，最终通过游戏常规指令检查。没有在手机上训练，也不会把玩家复盘传给训练程序。

服务仅接收模型一侧的观测摘要。POST `/v1/policy`，请求 JSON 仅含 x 数组。按顺序为时间、己方金币、收入、能量、兵力、待命数量、己方和敌方已失防线、己方和敌方基地血量、可见敌方装甲、步兵、空军、火力建筑、近处威胁、防空数量。归一化规则见 commander.js 的 observe。不会发送敌方隐藏单位、生产队列或玩家操作记录。

响应 JSON 包含 format（nightfront-1）、name（1 到 32 位英文字母、数字、点、下划线或短横线）和 scores 数组（9 个介于 -1 与 1 之间的有限数）。服务不能直接下发指令。若自行替换推理服务，需支持 HTTP/1.1、Content-Length 和连接关闭，响应不超过 4 KiB。首次连接会用全零向量探测。
