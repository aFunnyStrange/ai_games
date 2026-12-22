# 夜幕战线 · PC 版

## 开始游戏

1. 在 Windows 上完整解压 nightfront_pc_v版本号.zip。保留 pc 文件夹和其他资源文件的相对位置。
2. 双击「启动夜幕战线.cmd」。启动窗口会显示本机网址，默认使用 http://127.0.0.1:38260/ 并自动打开浏览器。若未自动打开，请把窗口显示的实际网址复制到新版 Edge 或 Chrome。
3. 游戏时保留启动窗口。结束后关闭网页和启动窗口即可。若只玩单机，也可直接打开 index.html。

建议一直用同一浏览器和同一启动方式。键位和复盘记录按浏览器与网址分别保存在本机。直接双击 HTML 与通过启动窗口打开的记录互相独立。

按 F1 查看或修改快捷键。左键拖框选择部队，Ctrl 点选增减编队，右键点地面移动或点敌人集火。滚轮或按住右键拖动可平移视角。按 G 再按数字选择战术技能。

按 F3 开关键盘鼠标。方向键移动光标，Shift 加速，Ctrl 微调。Enter 代替左键，反斜杠键代替右键，按住再移动光标即可拖动。按 [ 或 ] 平移镜头，Page Up 和 Page Down 滚动光标所在列表。按 F1 进入「键盘鼠标」可以改键，移动真实鼠标退出此模式。关闭后左右方向键直接平移镜头。

在主界面或人机对战中按 F2，可分别开启无限金币、生产无冷却、瞬间生产、无限技能和无限兵力。兵力过多可能导致卡死或崩溃。设置保存在本机。开启过任一项的对局会在结算页列出用过的选项，不保存复盘。全程关闭并获胜会显示「无修改通关」徽章。联机不受影响。

按 F 派出主力，按 K 单独派出待命的战斗机和轰炸机。按 C 发起自爆冲锋，按 D 全军撤退并召回掠袭机。新手教程中可用左右方向键翻页，点「混编战术」查看编队示范。

## 局域网对战

- 两台电脑或电脑和 Android 手机安装同版本，连接同一 Wi-Fi 或热点。电脑用「启动夜幕战线.cmd」启动。支持电脑建房，也支持电脑加入手机房间。
- 一方选择「局域网对战」并创建房间。另一方输入游戏房间里显示的局域网 IPv4 地址。启动窗口里的 127.0.0.1 仅供本机浏览器访问。
- 若显示多个地址，优先选双方 Wi-Fi 或热点网段对应的地址。电脑建房时，Windows 防火墙如有提示，请只允许受信任的专用网络。无需开放公网端口。
- 房主负责计算战局。双方需保持游戏在前台，不要最小化、切换到后台标签页或刷新网页。断线后可回到主界面重新建房。
- 连不上时检查版本、地址、端口 TCP 38261 和热点是否允许设备互访。同一台电脑同时只能创建一个房间。

## 运行环境

Windows 便携包内含 Node.js 运行时，无需另装依赖。相关许可随包放在 pc/LICENSE-node.txt。
从源码运行时可用 node pc/server.cjs，附加 --no-open 可关闭自动打开浏览器。Windows 源码打包命令为 pwsh -NoProfile -File pc/package.ps1。

## Nightfront for Windows

Extract the whole ZIP before playing. Double-click Start Nightfront.cmd for solo or LAN play. Keep its window open while playing. If the browser does not open, copy the local address shown in the window into Chrome or Edge. For solo play you can also open index.html directly. Use the same browser and launch method to keep your settings and battle history.

Press F1 to view or change controls. Left-drag to select, Ctrl-click to add or remove a squad, and right-click the ground to move or an enemy to focus fire. Scroll or right-drag to pan. Press G, then a number, to pick a skill.

Press F3 to control the pointer with the arrow keys. Hold Shift for speed or Ctrl for precision. Enter acts as the left mouse button and backslash as the right. Hold either while moving to drag. Use the bracket keys to pan and Page Up or Page Down to scroll a list. Moving a physical mouse exits keyboard cursor mode.

F2 opens solo modifiers. Unlimited armies may freeze the device or crash the game. Using any modifier disables the debrief for that match. See LICENSE for attribution and noncommercial use terms.

Press F to advance with the main force and K to send ready fighters and bombers. C launches the demolition teams. D orders a retreat and recalls all jets. Use the arrow keys to turn tutorial pages and open Formations to see six mixed squads in action.

For LAN play, both devices need the same game version and the same local network or hotspot. A PC or Android phone can host. Use the host address on the in-game room screen. The launcher address 127.0.0.1 only works on this PC. Allow TCP 38261 on trusted private networks if prompted. Keep both games in the foreground. The Windows package includes Node.js and its license in pc/LICENSE-node.txt.
