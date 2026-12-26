# 夜幕战线 · PC 版

## 自定义人机

经典人机开局前选择「自定义」使用内置模型。训练自己的对手和搭建局域网服务见 ai/README.md。

## 开始游戏

启动后会在后台查询 GitHub 公开 Release API，无需登录。独立 HTML 检查新版 HTML，运行本地服务器时检查扩展 ZIP。独立 HTML 下载后打开新文件。扩展包点击「立即更新」后可查看进度、取消和重试，校验通过后新版解压至原目录下的 nightfront-v版本号 文件夹。关闭原服务窗口后再次使用原启动程序，将加载已就绪的最高版本。请保留原启动目录，确保可写且系统提供 tar.exe（Windows）或 unzip（其他系统）。检查失败只记浏览器控制台日志。

直接下载 `nightfront_pc_v版本号.html`，双击用现代浏览器打开。所有资源已内嵌。人机对战可以离线游玩，两台电脑也可通过同一个 Wi-Fi 或热点直连。

主界面「战术靶场」可自由配置两侧编队，预览、自动交战和原阵再试。「切换战场 → 中继站争夺」可用于人机和局域网对战。兵种卡放不下时可横向拖动或用鼠标滚轮翻卡。

## 两台浏览器对战

1. 双方都用浏览器打开同版本 HTML，点「局域网对战」。扩展 ZIP 中的 Nightfront-PC.html 也能用。
2. 房主点「创建房间」，复制完整邀请码发给来宾。来宾点「加入房间」，粘贴后点「生成回执」，将回执复制发回。
3. 房主粘贴回执再点「确认连接」。双方看到对战准备页，各自点「准备」后开战。等待中可以取消准备或退出。

邀请码和回执仅用于当前连接，请只发给对手。浏览器须允许 WebRTC 数据通道。热点设备隔离或禁用局域网发现可能导致连接失败，可尝试下面的 IP 连接方式。

## 操作

建议一直用同一浏览器和同一启动方式。键位和复盘记录按浏览器与网址分别保存在本机。直接双击 HTML 与通过启动窗口打开的记录互相独立。

攻守换边赛和断后护送可选人机或联机，同题挑战 01 只在人机开放。选中部队按逗号键延后 2 秒进攻，选中载员运兵车按句号键下车。按 F1 查看或修改快捷键。左键拖框选择部队，Ctrl 点选增减编队，右键点地面移动或点敌人集火。滚轮或按住右键拖动可平移视角。按 G 再按数字选择战术技能。

按 F3 开关键盘鼠标。方向键移动光标，Shift 加速，Ctrl 微调。Enter 代替左键，反斜杠键代替右键，按住再移动光标即可拖动。按 [ 或 ] 平移镜头，Page Up 和 Page Down 滚动光标所在列表。按 F1 进入「键盘鼠标」可以改键，移动真实鼠标退出此模式。关闭后左右方向键直接平移镜头。

在主界面或人机对战中按 F2，可分别开启无限金币、生产无冷却、瞬间生产、无限技能和无限兵力。兵力过多可能导致卡死或崩溃。设置保存在本机。开启过任一项的对局会在结算页列出用过的选项，不保存复盘。全程手动且关闭修改器并获胜会显示「无修改通关」徽章。联机不受影响。

按 F 派出主力，按 K 单独派出待命的战斗机和轰炸机。按 C 发起自爆冲锋，按 D 全军撤退并召回掠袭机。新手教程中可用左右方向键翻页，点「混编战术」查看编队示范。

## PC 扩展包 · 与 Android 或 MCP 互联

完整解压 `nightfront_pc_v版本号.zip`。macOS、Linux 或装有 Node.js 22+ 的电脑可在解压后的 Nightfront-PC 目录运行 `node pc/server.cjs`。Windows x64 也可以双击「启动夜幕战线.cmd」。如浏览器未自动打开，请复制启动窗口显示的本机网址。游戏时保留启动窗口。

- 两台电脑或电脑和 Android 手机使用同版本，连接同一 Wi-Fi 或热点。支持电脑建房，也支持电脑加入手机房间。两端都用 IP 联机，双方都准备后开战。
- 真人和 Agent 均可当房主或来宾。在「局域网对战」点「开启 MCP」，给本方 Agent 配置界面上的本机 URL。想看两个 Agent 对战，可打开两个游戏窗口，各启用一个端口。滑动画面不影响 Agent 的观察，手动指令会被拦截。需要接管时，在对局菜单关闭 MCP。人机对战选好难度后，点「MCP 观战 → 开启 MCP」即可让 Agent 挑战内置机器人。该局禁用修改器，结算与复盘标记 MCP。Agent 只能通过本方 MCP 端口观察与下令。配置和实战提示词见 mcp/README.md。
- 一方选择「局域网对战」并创建房间。另一方输入游戏房间里显示的局域网 IPv4 地址。启动窗口里的 127.0.0.1 仅供本机浏览器访问。
- 若显示多个地址，优先选双方 Wi-Fi 或热点网段对应的地址。电脑建房时，Windows 防火墙如有提示，请只允许受信任的专用网络。无需开放公网端口。
- 房主负责计算战局。双方需保持游戏在前台，不要最小化、切换到后台标签页或刷新网页。断线后可回到主界面重新建房。
- 连不上时检查版本、地址、端口 TCP 38261 和热点是否允许设备互访。同一台电脑同时只能创建一个房间。

## 运行环境

Windows 便携包内含 Node.js 运行时，无需另装依赖。相关许可随包放在 pc/LICENSE-node.txt。
从源码运行时可用 node pc/server.cjs，附加 --no-open 可关闭自动打开浏览器。Windows 源码打包命令为 pwsh -NoProfile -File pc/package.ps1。

## Nightfront for desktop browsers

Open nightfront_pc_vVERSION.html directly in a modern browser for offline solo play or LAN battles. For browser-to-browser play on the same Wi-Fi or hotspot, the host sends the invitation, the guest pastes it and sends back the reply, and the host pastes that reply to connect. Both players must press Ready. Use a browser that supports WebRTC and share codes only with your opponent.

Press F1 to view or change controls. Left-drag to select, Ctrl-click to add or remove a squad, and right-click the ground to move or an enemy to focus fire. Scroll or right-drag to pan. Press G, then a number, to pick a skill.

Press F3 to control the pointer with the arrow keys. Hold Shift for speed or Ctrl for precision. Enter acts as the left mouse button and backslash as the right. Hold either while moving to drag. Use the bracket keys to pan and Page Up or Page Down to scroll a list. Moving a physical mouse exits keyboard cursor mode.

F2 opens solo modifiers. Unlimited armies may freeze the device or crash the game. Using any modifier disables the debrief for that match. See LICENSE for attribution and noncommercial use terms.

Press F to advance with the main force and K to send ready fighters and bombers. C launches the demolition teams. D orders a retreat and recalls all jets. Use the arrow keys to turn tutorial pages and open Formations to see six mixed squads in action.

For Android or MCP cross-play, extract the entire extension ZIP and run `node pc/server.cjs` from Nightfront-PC with Node.js 22+ on Windows, macOS or Linux. Windows x64 users can also double-click Start Nightfront.cmd to use the bundled Node.js runtime (pc/LICENSE-node.txt). Keep the terminal open and use the address it prints if the browser does not open automatically.

Both devices need the same game version and local network. A PC or Android phone can host. Use the IP address on the room screen. The browser address 127.0.0.1 only works on this PC. Allow TCP 38261 on trusted private networks if prompted. Keep both games in the foreground.

In solo play choose a difficulty, select MCP spectator and enable MCP. The agent plays against the built-in AI without modifiers. Results and saved reports identify MCP use. Use only your assigned MCP endpoint for observations and orders.

Select Enable MCP in the LAN menu on either or both devices. Connect each agent to the local URL in its own game window. You can move the camera freely while watching. Manual orders are disabled until you turn off MCP in the match menu. See mcp/README.md for setup and examples.
