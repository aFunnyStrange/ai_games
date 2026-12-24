# 夜幕战线 · Android

在 Android 8.0 及以上设备下载 nightfront_v版本号.apk，直接打开安装。这是签名调试包，同签名的旧版可以直接覆盖。安装前请确认来源，下载页列有 APK 文件的 SHA-256。

启动后会用设备的 WebView 用户代理查询 GitHub 公开下载页，失败时尝试同一 Release 的公开 API。检查不使用登录 Cookie，失败只写诊断日志，不影响离线游戏。点「立即更新」在外部浏览器下载 APK，下载完成后自行确认安装。右上角 GitHub 图标可手动打开下载页。

打开「新手教程」可学习镜头移动、拖放建筑和混编。局域网对战时让两台设备连接同一个 Wi-Fi 或热点，使用同版本。一方建房，另一方输入房间显示的 IPv4 地址。双方都点「准备」后才会开战。在等待对方时可以取消准备或离开房间。

手机可直接当房主，也可加入另一部手机或 PC 扩展包创建的 IP 房间。独立 HTML 的邀请码用于浏览器之间对战。

人机对战选好难度后，点「MCP 观战 → 开启 MCP」即可让 Agent 挑战内置机器人。该局禁用修改器，结算与复盘标记 MCP。Agent 只能通过本方 MCP 端口观察与下令。真人和 Agent 能自由组合。要让 Agent 指挥本机，在「局域网对战」点「开启 MCP」，将显示的本机地址交给自己的 MCP 客户端。房主和来宾都可以开启，两台手机也能让两个 Agent 对战。Agent 使用己方侦察视野。开启后可滑动画面观看，手动指令无效。到对局菜单关闭 MCP 即可重新接管。保持游戏在前台，Agent 运行环境由玩家准备。
接入说明 https://github.com/aFunnyStrange/ai_games/blob/main/nightfront/mcp/README.md

主界面齿轮和人机暂停菜单提供五个可选修改器，仅对人机玩家生效。无限兵力可能导致设备卡死或崩溃，请谨慎开启。本局只要开启过任一项，结算时就会列出使用记录并跳过战后复盘。

遇到异常，重新进入主界面选择「导出日志」，弹窗会给出下载目录中的实际文件路径。

游戏与反馈 https://github.com/aFunnyStrange/ai_games
非商业使用与署名条款见 APK 内的 assets/LICENSE 或 https://github.com/aFunnyStrange/ai_games/blob/main/LICENSE 。
