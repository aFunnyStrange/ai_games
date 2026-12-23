# AI Games

三款可以在本地游玩的游戏。想和朋友一起玩，可以用同一台电脑、同一个 Wi-Fi 或手机热点。

## [下载游戏](https://github.com/aFunnyStrange/ai_games/releases/tag/games)

在下载页的 **Assets** 中选择对应游戏。夜幕战线的 Android 版直接安装 APK，电脑游玩优先下载单个 HTML。ZIP 需要完整解压后运行。页面长期保留，每次更新只替换对应的游戏文件。

| 游戏与玩法 | 下载文件 | 如何启动 |
| --- | --- | --- |
| [夜幕战线](nightfront/README.md) · 横屏即时战略，五档人机与双人局域网 | `nightfront_v版本号.apk` | Android 8.0 及以上，下载后直接安装签名调试 APK |
| [夜幕战线 PC 网页版](nightfront/pc/README.md) · 人机与网页间对战 | `nightfront_pc_v版本号.html` | 双击后用现代桌面浏览器打开，无需安装 Node.js |
| [夜幕战线 PC 扩展包](nightfront/pc/README.md) · IP 联机、MCP 及同一份 HTML | `nightfront_pc_v版本号.zip` | Windows x64 可双击「启动夜幕战线.cmd」。macOS、Linux 等安装 Node.js 22+ 后在解压目录运行 `node pc/server.cjs` |
| [钢铁三角洲](iron-delta/README.md) · 3v3 或 5v5 坦克攻防 | `iron-delta_v版本号.zip` | Windows x64 双击 start.bat，打开「同网加入」让手机扫码 |
| [赤霞联队](redshift-wing/README.md) · 纵向弹幕射击，支持本地 1～4 人 | `redshift-wing_v版本号.zip` | 桌面浏览器打开 index.html，可用键盘或手柄 |

**夜幕战线联机**请使用同版本并连接同一 Wi-Fi 或热点。双方进入房间后都点「准备」才会开战。

- 两台电脑都打开 HTML 时，由房主发出邀请码，访客导入后返回回执，房主再导入回执。
- 手机与 PC 扩展包使用 IP 房间。双方都能在「局域网对战」开启本方 MCP，支持真人对 Agent 和 Agent 对 Agent，两部手机也能玩。观看时可自由移动镜头，关闭 MCP 后恢复手动指挥。人机对战选好难度后，点「MCP 观战 → 开启 MCP」即可让 Agent 挑战内置机器人。该局禁用修改器，结算与复盘标记 MCP。Agent 只能通过本方 MCP 端口观察与下令。详见 [MCP 配置、提示词与对战示例](nightfront/mcp/README.md)。

PC 按 F1 改键，F2 设置人机修改器，F3 切换键盘鼠标。无限兵力可能导致设备卡死或游戏崩溃。

**钢铁三角洲**由启动游戏的电脑开服，游玩时保留窗口。两款联机游戏都只适合在可信局域网使用，无需公网服务器。

## 更新日志

[夜幕战线 1.x](nightfront/changelog/changelog_v1.md) · [钢铁三角洲 1.x](iron-delta/changelog/changelog_v1.md) · [赤霞联队 1.x](redshift-wing/changelog/changelog_v1.md)

每款游戏按主版本保存更新日志。下载页只提供最新版，不归档历史安装包。

## 从源码运行

| 目录 | 开发环境 | 快速开始 |
| --- | --- | --- |
| [nightfront](nightfront/) | 浏览器、Node.js 22+，Android 构建另需 JDK 17、Android SDK 34 | 在该目录运行 `node pc/standalone.cjs` 生成单个 HTML，`node pc/server.cjs` 启动 IP 联机，或用 `./gradlew :app:assembleDebug` 构建 APK |
| [iron-delta](iron-delta/) | Node.js 22+ | 在该目录依次运行 `npm ci --ignore-scripts --omit=dev`、`npm start` |
| [redshift-wing](redshift-wing/) | 现代浏览器 | 直接打开 index.html |

在仓库根目录用 PowerShell 7 运行测试。Android 通信与日志验证、平衡模拟见[夜幕战线开发说明](nightfront/README.md#开发与验证)。

```powershell
node --test iron-delta/match.test.js redshift-wing/tests/pickups.test.cjs
node --test (Get-ChildItem nightfront/tests/*.test.cjs).FullName
```

## 打包与更新下载页

发行环境使用 Windows x64、PowerShell 7 和 Windows x64 版 Node.js 22+。准备好上面的 Android 环境和钢铁三角洲依赖。首次构建可能需要联网下载 Gradle、构建依赖和 Node.js 的许可文件。调试签名密钥保留在构建机，更新时需使用原签名才能覆盖安装。

```powershell
pwsh -NoProfile -File scripts/package.ps1
pwsh -NoProfile -File scripts/publish.ps1
```

第一条在根目录 `dist/` 下生成一个 APK、一个单文件 HTML 和三个 ZIP。第二条仅检查内容并输出 SHA-256，包括核对单文件 HTML 与扩展包内的副本。版本分别取自 `nightfront/app/build.gradle`、`iron-delta/package.json` 和 `redshift-wing/VERSION`。更新 Android 时同步递增 versionCode，钢铁三角洲需同步锁文件。

维护者将源码推到 main 后，在进程环境中设置有效的 GH_TOKEN 或 GITHUB_TOKEN，再执行以下命令。令牌需要本仓库的 Contents 写入权限，请勿写入源码。

```powershell
pwsh -NoProfile -File scripts/publish.ps1 -Publish
```

更新时把版本号、日期和改动写入各游戏的 `changelog/changelog_v1.md`。同一主版本继续更新同一份文件，进入 2.x 时在同一目录新建 `changelog_v2.md`，保留 1.x 日志。

单独更新一款时，打包和发布都加 `-Game nightfront`、`-Game iron-delta` 或 `-Game redshift-wing`。夜幕战线的 APK、HTML 和扩展包一起更新。发布脚本从根目录 `dist/` 读取文件，复用唯一的 `games` Release，核对新文件大小及 SHA-256 后移除该游戏对应的旧版文件。固定标签保留首次发布位置，下载页指向最近一次发布的源码提交。

## 使用与二次开发

原创内容采用[非商业使用与署名许可](LICENSE)。允许非商业游玩、研究、修改及再分发。分发原版或实质部分时须附上版权声明、项目链接和许可全文。发布修改版还需标明修改者和主要改动。售卖、收费运营、广告或内购变现等商业用途需另行书面授权。

署名示例为「基于 aFunnyStrange 的 [AI Games](https://github.com/aFunnyStrange/ai_games) 修改」，并附上修改说明和 LICENSE。Node.js、Three.js 等第三方组件按原许可使用。钢铁三角洲旧版本已授予的 ISC 许可不受影响。
