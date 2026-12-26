# dsh-web-AIchat

DeepSeek Harness 插件：左侧栏一个「AI Chat」入口，主区域顶部切换不同 AI 的官网聊天页面。

**当前代码版本为 0.2.4。** 使用各网站自己的账号与网页，不需要配置模型 API Key，不会把问题同时发送给多个模型。

## 功能

- 内置 DeepSeek、ChatGPT、Claude、Gemini、Grok、Kimi、豆包和通义千问。
- 通过 npm 包名安装后，由 DSH 自带的插件详情页自动检查更新；版本列表、兼容性检查、更新确认与安装进度均由宿主管理，界面随宿主皮肤变化。
- 顶部标签切换；首次点击时才加载该网站。
- 顶部 AI 标签支持左右拖拽排序，内置网站与自定义网站均可混排；释放时自动保存，下次打开保留顺序。拖动到目标标签左半边放在它前面，右半边放在它后面；靠近标签栏边缘可滚动。也可聚焦标签后按 `Alt + ← / →` 调整位置。
- 切换网站、离开面板再返回时，复用已打开的页面。
- 后退、前进、刷新、返回首页、复制网址、重新打开当前页面。
- 「管理网站」可添加 HTTPS 网站、删除内置或自定义网站；删除结果、排序和当前选择自动保存。已删除的内置网站可单独恢复，删除入口不会清除官网登录数据。
- 每个网站使用独立的原生网页容器和存储分区。
- Windows 版 DSH 升级后，第一次启动就可以打开右侧聊天。各网站分别保留有效的登录。
- 网页请求打开新窗口时显示链接，由用户选择是否在当前页打开。
- 插件面板和官网内部的中性背景、常见内容区及输入框可跟随宿主皮肤。透明合成效果取决于网页容器。
- 网页文字、边框、标签选中态和按钮使用 DSH 皮肤变量，跟随宿主主题即时变化；动态添加的网页内容也会自动适配。
- 工具栏的「跟随皮肤／官网原色」开关可随时恢复官网原始配色，选择会保存。
- 自动关闭 DeepSeek 官网可关闭的「使用环境异常」提醒：识别该提醒的标题及正文后，点击官网自己的关闭按钮，包含页面延迟弹出的情况；关闭动作独立于主题开关。

## 环境与限制

内嵌网页需要官方 DSH Desktop 提供 Browser guest 接口（协议 1）。接口不可用时，AI Chat 仍可选择网站并在浏览器里打开。

Windows x64 需要 Microsoft Edge WebView2 Runtime。DSH 提供持久分区时，插件沿用原来的网页容器。DSH 只分配内存分区时，插件在右侧面板嵌入 WebView2，首次切换时各网站可能需要重新登录一次。每个网站的 WebView2 资料保存在 DSH 主目录的 `dsh-web-aichat/webview2/` 下，独立于 DSH 安装目录。插件通过浏览器原生机制保留会话，网站的有效期及验证要求仍然适用。

网页内部的配色使用通用样式适配，保留品牌色、图片、代码区、验证码区域和第三方 iframe。登录跳转及其他域名不应用配色。Electron 和 WebView2 的透明背景合成方式可能不同。少数使用 Shadow DOM、复杂渐变或特殊布局的区域可能保留官网配色，可切换「官网原色」。

自动关闭提醒只作用于 `https://chat.deepseek.com` 的这一条已确认可关闭提示，使用官网关闭动作，不改 User-Agent 或官网检测代码，也不操作登录、验证码、权限确认或其他弹窗。若官网更改标题、正文或关闭按钮结构，插件会保留无法识别的弹窗。

网站的可访问性、验证码、地区限制、OAuth 登录及反嵌入规则由各官网决定。依赖独立弹窗及 `window.opener` 的登录流程可能无法在当前页完成；可复制官网地址到外部浏览器使用。外部浏览器的登录不会自动同步到插件。宿主原有的下载、麦克风、摄像头等限制继续生效。

本版本已通过构建与自动化测试；**尚未在实际 DSH 内逐站验证登录与聊天**。这里列出的入口不代表各网站的所有功能均已验证可用。

0.1.2 已在独立 Electron 44.7.0 测试容器中验证透明合成：截图像素确认宿主深浅背景可穿透网页及输入区，文字跟随配色变化；新增内容、官网原色恢复及未发送草稿保留也通过。

0.1.3 已使用修复后的真实 DesktopBrowserGuests 实现，分别启动两个 Electron 44.7.0 进程，验证持久化 HttpOnly Cookie、localStorage、IndexedDB 跨重启保留和不同网站分区隔离。测试未延长官网会话有效期，未使用实际账号凭据。

0.1.5 已在独立的 Windows Electron 44.7.0 安装副本中验证完整流程：未修复安装的检测、安装包内工具准备、等待退出、备份和修复、自动重开，以及再次完整重启后的 HttpOnly Cookie、localStorage、IndexedDB 保留。该验证使用官方原始 DesktopBrowserGuests 代码和测试数据，不代表已验证其他电脑上的实际 DeepSeek 账号会话。

0.1.6 已在新的未修复 Windows 安装副本中验证：插件加载后自动准备，全程未调用准备接口或点击修复；完整退出后自动完成设置并重新打开，再次完整启动后 HttpOnly Cookie、localStorage 和 IndexedDB 均保留。测试另外覆盖长时间使用、插件停用、加载过程中卸载和失败后停止自动重试。

## 桌面兼容性

0.2.4 改进「跟随皮肤」。元宝的 AI 创作页和聊天输入框不再显示白色渐变条。豆包的弹窗、遮罩和 Kimi 菜单保留官网底色，避免透出下层文字。Kimi 输入框工具栏、Gemini 背景和千问输入提示也做了针对性调整。切换到「官网原色」可停用这些样式。

0.2.3 适配 [DSH 0.4.0-alpha.1 开发版](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.4.0-alpha.1)。Windows 桌面端优先复用宿主提供的持久网页分区。如果网页接口调用失败、只提供临时分区或返回不完整的分区信息，插件会通过本机鉴权接口在右侧打开 WebView2。原有 WebView2 站点数据目录保持不变。

Windows 上打开 DSH「关于」或更新确认框时，内嵌网页会暂时隐藏，关闭弹窗后恢复原页面。在弹窗期间离开 AI Chat，网页会保持隐藏。构建后可用 Windows 版 Electron 运行 `electron test/desktop-overlay.cjs` 验证窗口遮挡和恢复行为。

元宝开启「跟随皮肤」时，聊天区仍跟随 DSH，登录弹窗和引导浮层保留网站自己的背景和文字颜色。

开发版 SDK 测试覆盖插件加载、接口鉴权、停用和重新启用，以及侧栏和主面板注册。先运行 `pnpm test` 构建插件，再执行以下命令。测试依赖单独安装，不会随插件分发。

```sh
pnpm --dir test/dsh-sdk install --ignore-workspace --ignore-scripts --frozen-lockfile
pnpm run test:dsh
```

0.2.2 修复 Windows 上地址已跳转、聊天区却只显示皮肤背景的问题。WebView2 现在显示在 DSH 右侧的独立子窗口内，切换标签时同步处理显示范围和输入焦点。元宝在「跟随皮肤」开启时隐藏会遮挡文字的动态背景，关闭后恢复官网样式。

0.2.1 修复 DSH 0.3 桌面端移除旧鉴权接口后，AI Chat 在启动 WebView2 前就提示「无法创建官网窗口」的问题。插件使用 DSH 已验证的所有者身份，继续限制为本机访问。接口请求失败时会单独显示 HTTP 状态或权限提示。

0.2.0 已用 DSH 0.3.0-rc.2 和 rc.3 的网页分区代码及 Windows WebView2 做隔离测试。更换宿主进程后，第一次打开便读回了测试 Cookie、localStorage 和 IndexedDB，同时验证了两个网站的资料隔离。实际 DSH 的完整升级流程及各官网账号仍需实机验证。

## 安装和原生更新

首次安装前，请确认 [npm 包页面](https://www.npmjs.com/package/dsh-web-aichat) 已有目标版本。仓库代码和本地安装包不代表 npm 已发布；发布状态以包仓库为准。

发布完成后，在 DSH Desktop 的 **插件 → 添加插件** 中输入包名：

```text
dsh-web-aichat
```

按宿主提示安装、启用或重启。之后进入 **插件 → 已安装 → dsh-web-aichat → 详情**，DSH 会自动检查可更新版本，支持重新检查、展开新版列表、确认更新和查看安装进度。自动检查不会自动安装。同一管理页面中的检查结果可能由宿主缓存。普通安装使用者不需要 npm 账号。

### 从旧的 GitHub 安装包迁移

0.1.11 和 0.1.12 使用插件自带的 GitHub 更新区；0.1.13 移除此实现，完全交由宿主原生插件管理器处理。

迁移时先备份 DSH profile，再通过宿主插件管理器将来源替换为 npm 包名 `dsh-web-aichat`。最终 profile 依赖必须是该包名对应的版本范围或确切版本，而不是 GitHub URL、本地路径或 `.tgz` 来源；仅安装新版 tgz 不能获得原生更新。

如果宿主把添加同名包提示为已安装、没有更换来源，可使用 DSH 自带 CLI 原地替换依赖来源，保留插件启用选择；下面的 `dsh` 指向本机已安装 DSH 的 CLI：

```sh
dsh plugin --profile desktop add dsh-web-aichat@0.1.13 --save-exact --registry=https://registry.npmjs.org/
```

完成后正常退出并重新打开 DSH，再核对插件来源、运行版本和原生更新区。不要手动清除浏览器分区或网站存储。

0.1.13 已通过 49 项功能测试、CI、npm 实际发布及下载完整性校验。Windows DSH 0.2.2-rc.1 已从 0.1.11 tgz 原地迁移至 npm 0.1.13，并在正常重启后验证：插件运行中、来源为 `dsh-web-aichat@0.1.13`，进入详情页自动查询后显示「已是最新版本」；网站列表、自定义站点及顺序保留，DeepSeek 未要求重新登录。其他依赖和 Cordis 配置保持不变；pnpm 仅为本包版本加入发布时长例外。其他官网的账号状态未逐站验证。

### 本地构建

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm pack
```

生成的 `dsh-web-aichat-0.2.0.tgz` 可供离线安装和开发验证。通过 tgz 或项目目录安装时，DSH 不提供包仓库原生版本更新区，日后需手动更新或迁移到包名安装。

维护者首次发布步骤见 [npm 发布说明](docs/npm-publishing.md)。

### 从旧版升级

安装后按 DSH 提示加载新版。0.2.0 已停用旧版退出时自动修改 `app.asar` 的任务。升级 DSH 时，安装程序可以正常替换应用文件。进入 AI Chat 即可使用右侧网页。

旧版曾修改过的安装仍可在完整退出后使用原有的备份回滚工具。回滚前请先确认备份属于当前安装版本。

```sh
node scripts/desktop-persistence.mjs --restore "E:/DeepSeek Harness" "工具输出的完整备份路径"
```

仓库名使用 `dsh-web-AIchat`；npm 包名使用小写 `dsh-web-aichat`。仓库公开可访问，npm 实际可安装版本以包页面为准。

## 开发

使用 Windows x64、Node.js 22+、pnpm 11.25.0 和 .NET Framework 4.8 构建发布版。构建脚本从 NuGet 下载固定版本的 WebView2 SDK，核对 SHA-256 后编译随插件分发的窗口组件。运行时 React 由 DSH 提供；仓库中的 React、jsdom 仅用于测试，esbuild 用于打包。`lib/` 是构建产物，不提交到 Git。

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
pnpm pack
```

| 文件 | 用途 |
| --- | --- |
| `src/client.js` | 侧栏注册、主面板、顶部标签、网站管理 |
| `src/guest-manager.js` | 原生网页租约、页面保留与释放 |
| `src/providers.js` | 内置网站、配置与 URL 校验 |
| `src/styles.css` | 面板样式 |
| `src/index.js`、`src/webview-service.js` | 仅接受 DSH 本机鉴权请求，控制内嵌网页 |
| `src/ChatView.cs`、`src/webview-client.js` | Windows WebView2 窗口、标签与页面定位 |
| `scripts/build-webview.mjs` | SDK 完整性校验和 Windows 组件编译 |
| `scripts/desktop-persistence.mjs` | 版本校验、限定分区修改和回滚 |
| `cordis.patch.yml` | 插件包注册 |
| `test/` | 生命周期、URL 校验、构建后 UI 集成测试 |

自动化测试覆盖多个标签的独立分区、页面复用、迟到租约回收、加载失败重试、卸载清理、弹窗 URL 校验、侧栏与主区域注册，以及无 Desktop bridge 时的提示；还覆盖 WebView2 启用、独立资料、进程恢复和接口鉴权。测试使用模拟 bridge，不替代真实 Desktop 验收。

手动验收：在空闲的 DSH Desktop 中安装，逐个打开官网并手动登录；输入未发送的草稿后切换标签及其他 DSH 面板，确认页面保留；拖动内置和自定义标签，确认排序不切换或重载当前聊天，重新打开后顺序保留；检查窄窗口布局、错误提示和插件禁用后的清理。请勿将实际聊天内容、登录信息或浏览器配置提交到仓库。

## 参考

- 本机 `dsh-deepseek-web-preview` 0.2.0：侧栏入口、主区域面板、页面保留的使用方式。
- [官方 Desktop guest 管理](https://github.com/deepseek-ai/deepseek-harness/blob/master/apps/desktop/src/browser-guests.ts)
- [官方 Desktop browser bridge](https://github.com/deepseek-ai/deepseek-harness/blob/master/apps/desktop/src/preload-browser.ts)

第三方参考的许可说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。本项目新代码暂未授予开源许可。
