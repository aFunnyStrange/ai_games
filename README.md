# AI Games

三款可以在本地游玩的游戏。想和朋友一起玩，可以用同一台电脑、同一个 Wi-Fi 或手机热点。

## [下载游戏](https://github.com/aFunnyStrange/ai_games/releases/tag/games)

在下载页的 **Assets** 中选择对应的 ZIP，完整解压后再启动。页面长期保留，每次更新只替换对应的游戏包。

| 游戏与玩法 | 下载文件 | 如何启动 |
| --- | --- | --- |
| [夜幕战线](nightfront/README.md) · 横屏即时战略，五档人机与双人局域网 | `nightfront_v版本号.zip` | Android 8.0 及以上，安装包内的签名调试 APK |
| [夜幕战线 PC](nightfront/pc/README.md) · 可与手机对战 | `nightfront_pc_v版本号.zip` | Windows x64 双击「启动夜幕战线.cmd」。单机也可直接打开 Nightfront-PC.html |
| [钢铁三角洲](iron-delta/README.md) · 3v3 或 5v5 坦克攻防 | `iron-delta_v版本号.zip` | Windows x64 双击 start.bat，打开「同网加入」让手机扫码 |
| [赤霞联队](redshift-wing/README.md) · 纵向弹幕射击，支持本地 1～4 人 | `redshift-wing_v版本号.zip` | 桌面浏览器打开 index.html，可用键盘或手柄 |

**夜幕战线**的 PC 和手机须使用同版本。手机可以直接建房。PC 按 F1 改键，F2 设置人机修改器，F3 切换键盘鼠标。无限兵力可能导致设备卡死或游戏崩溃。

**钢铁三角洲**由启动游戏的电脑开服，游玩时保留窗口。两款联机游戏都只适合在可信局域网使用，无需公网服务器。

## 从源码运行

| 目录 | 开发环境 | 快速开始 |
| --- | --- | --- |
| [nightfront](nightfront/) | 浏览器、Node.js 22+，Android 构建另需 JDK 17、Android SDK 34 | 在该目录运行 `node pc/server.cjs`，或用 `./gradlew :app:assembleDebug` 构建 APK |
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

第一条生成根目录 `dist/` 下的四个 ZIP，第二条仅检查内容并输出 SHA-256。版本分别取自 `nightfront/app/build.gradle`、`iron-delta/package.json` 和 `redshift-wing/VERSION`。更新 Android 时同步递增 versionCode，钢铁三角洲需同步锁文件。

维护者将源码推到 main 后，在进程环境中设置有效的 GH_TOKEN 或 GITHUB_TOKEN，再执行以下命令。令牌需要本仓库的 Contents 写入权限，请勿写入源码。

```powershell
pwsh -NoProfile -File scripts/publish.ps1 -Publish
```

单独更新一款时，打包和发布都加 `-Game nightfront`、`-Game iron-delta` 或 `-Game redshift-wing`。夜幕战线的两端一起更新。发布脚本复用唯一的 `games` Release，核对新包后移除该游戏的旧版 ZIP。固定标签保留首次发布位置，下载页指向最近一次发布的源码提交。

## 使用与二次开发

原创内容采用[非商业使用与署名许可](LICENSE)。允许非商业游玩、研究、修改及再分发。分发原版或实质部分时须附上版权声明、项目链接和许可全文。发布修改版还需标明修改者和主要改动。售卖、收费运营、广告或内购变现等商业用途需另行书面授权。

署名示例为「基于 aFunnyStrange 的 [AI Games](https://github.com/aFunnyStrange/ai_games) 修改」，并附上修改说明和 LICENSE。Node.js、Three.js 等第三方组件按原许可使用。钢铁三角洲旧版本已授予的 ISC 许可不受影响。
