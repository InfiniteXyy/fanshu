<p align="center">
  <img src="app/ui/logo.png" width="108" alt="戴番茄帽的小仓鼠">
</p>
<h1 align="center">番薯 · Fanshu</h1>
<p align="center"><strong>今晚看什么？</strong> 选一季，点一天，从海报找到想看的那一集。</p>
<p align="center">
  <a href="https://github.com/InfiniteXyy/fanshu/releases/latest"><strong>下载 Windows x64 免安装版</strong></a> ·
  <a href="README.md">English</a> ·
  <a href="#从源码构建">从源码构建</a>
</p>
<p align="center">
  <a href="https://github.com/InfiniteXyy/fanshu/actions/workflows/release.yml"><img alt="Windows 构建" src="https://github.com/InfiniteXyy/fanshu/actions/workflows/release.yml/badge.svg"></a>
  <a href="https://github.com/InfiniteXyy/fanshu/releases/latest"><img alt="最新版本" src="https://img.shields.io/github/v/release/InfiniteXyy/fanshu?color=6857e9"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-27946c"></a>
</p>

![秋季新番表，海报上有连载标签，下方显示播出时间或首播年份](docs/media/zh-grid.png)

## 第一次用番薯

1. 到 [发布页](https://github.com/InfiniteXyy/fanshu/releases/latest) 下载文件名以 **win-x64-portable.zip** 结尾的压缩包。完整解压，双击 **番薯.exe**，保留同目录下的其他文件。
2. 选季度和星期，或者按 **Ctrl + K** 搜索全部季度。点海报上的爱心，把这部番加入「我的追番」。
3. 进入详情，选线路、点集数。左边的番表会一直留着。按 **F11** 切换全屏，按 **Esc** 退出全屏。

在「设置 → 语言」里可以随时切换中文和英文。设置里还能同步新番目录、切换北京时间与日本时间，或者让深浅色跟随 Windows。

## 从一整季看到周日下午

海报右上角有 **连载中** 的番，如果有固定周播排期，卡片下方会显示星期和时间。已完结的番显示首播年份，未开播的番显示首播日期。切到时间线，可以按星期看更新、按年份翻旧番，刚选的筛选条件也会保留。排期变化后可在「设置 → 同步」更新目录。

![从冬季新番切换到周日，再按播出时间查看](docs/media/zh-schedule.gif)

## 在同一张番表上换线路

点开番剧后，番表收进左侧栏。可以翻周、选日期，也可以在右边切换线路。观看历史会记住上次选的线路和集数。

![从哔哩哔哩切到巴哈姆特动画疯，再切换深色外观](docs/media/zh-sources.gif)

**一次添加整个 B 站合集。** 点击「线路」旁的 **＋**，粘贴 BV 播放页链接。番薯会读取视频的全部分 P，或它所在的公开合集。链接带有 `?p=7` 时默认选中第 7 集。之前保存的 BV 链接也能读取，点「选集」旁的刷新按钮就能检查更新。

**播放时**可以切换倍速、刷新原网页，在支持的播放器中开关弹幕、调节不透明度。可选的 Anime4K 超分通过本机 WebGPU 处理画面，遇到受保护的视频或不支持的设备会保留原画。

![深色模式下，左侧是本周番表，右侧是四条线路和十二集选集](docs/media/zh-night.png)

## 数据和账号

- 番薯本身不需要注册。程序免安装，追番、历史、自添线路、缓存和站点登录状态保存在当前 Windows 用户目录。升级前请先退出旧版。检测到旧版「番刻」资料时会尽量沿用。
- 封面和详情按需从 Bangumi 获取。界面支持简体中文和英文。没有译名时显示原名，简介和站点网页保留来源语言。
- 播放时打开网站原页，各平台使用隔离的会话，远程页面无法直接调用 Node.js。巴哈姆特的 Google 登录和后续播放均使用默认浏览器，番薯不会导入浏览器 Cookie。
- 客户端不另加广告。网站自己的广告、地区和账号限制仍然适用。番薯不托管视频，请使用有权访问的资源。

## 从源码构建

准备 Windows x64、Node.js 24、npm 和 PowerShell 7。在仓库根目录运行以下命令。

```powershell
npm ci
npm run typecheck
npm test
node node_modules/electron/install.js
npm start
```

`npm run smoke` 使用独立资料测试桌面界面。`npm run portable` 在 `dist/v<版本号>/` 生成免安装包，并逐项校验压缩文件。下载后可以运行 `Get-FileHash .\Fanshu-*-win-x64-portable.zip`，与发布页同名 `.sha256` 文件比对。

| 想改的功能 | 从这里开始 |
| --- | --- |
| 番表、筛选、多语言 | [src/schedule.ts](src/schedule.ts) · [src/i18n.ts](src/i18n.ts) |
| 桌面通信和导航限制 | [src/contracts.ts](src/contracts.ts) · [desktop/security.cts](desktop/security.cts) |
| 线路和合集 | [desktop/library.cts](desktop/library.cts) · [desktop/collections.cts](desktop/collections.cts) |
| 播放和超分 | [src/player](src/player) · [desktop/players.cts](desktop/players.cts) |

[Windows 构建工作流](.github/workflows/release.yml) 在拉取请求和主分支更新时执行构建。推送与两个 package.json 版本一致的 `vX.Y.Z` 标签后，GitHub Actions 会把校验过的 ZIP 和校验文件发布到 Releases。

## 致谢

项目原创代码采用 [MIT 许可](LICENSE)。客户端使用 [Electron](https://www.electronjs.org/)、React、TypeScript、[shadcn/ui](https://ui.shadcn.com/)、Tailwind CSS v4 和 Anime4K。星期选择器使用 [Liquid Glass](https://liquidglass.onemorethink.dev/)。季度目录来自 [bangumi-data](https://github.com/bangumi-data/bangumi-data)，采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。评分和封面来自 [Bangumi 番组计划](https://bgm.tv/)。第三方权利声明见 [NOTICE](app/NOTICE.txt)。
