# AGENTS.md — 给 AI 编码助手的操作手册

本文件面向在本仓库里继续开发的人 / AI（WorkBuddy、Codex、Claude Code、Cursor 等）。
**先读这一页，再读 [`README.md`](README.md)，需要细节时读 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)。**

---

## 1. 30 秒认识这个项目

- 名称：**jxcga-portal**（教学成果奖 · 全静态门户与后台管理系统）。
- 形态：**纯静态站点**。没有后端、没有数据库服务器、没有 npm、没有打包器、没有 TypeScript、没有测试框架。
- 入口：`index.html`（首页）、`reports.html`（报告列表）、`page.html`（单页）、`viewer.html`（在线文档浏览）、`admin.html`（后台单页应用）。
- 数据：浏览器 **IndexedDB `jxcga-db`**（`docs` 文档元数据 / `files` 文件 Blob / `meta.settings` 站点设置）。`assets/js/store.js` 是唯一数据访问层（`window.Store`）。
- 发布：后台「静态发布」→ `window.StaticPublisher.build()`（`assets/js/zip-export.js`）→ 浏览器里用 JSZip 打出 `教学成果奖-静态站点-YYYYMMDD-HHMM.zip`，纯静态、相对路径、可离线（`file://`）打开。
- 界面与注释全部是**简体中文**；改动时保持中文文案风格。

## 2. 怎么跑 / 怎么验证

```powershell
# 本地预览（后台需要 http 才能用 IndexedDB）
python -m http.server 8080          # 然后 http://localhost:8080/index.html  ·  http://localhost:8080/admin.html
# 或者双击 启动浏览.bat（自动找 8080-8099 端口）
```

- 后台默认密码是 `assets/js/store.js` 顶部的 `DEFAULT_PASSWORD`（登录页有提示）。
- **没有构建**：改完文件刷新浏览器即可。改 JS 后先 `node --check assets/js/<file>.js`。
- 手工冒烟（每次改完至少走一遍）：
  1. `index.html` 首页：无控制台报错；Hero、简介、报告精选、通知公告、栏目分区、CTA、页脚都出现；宽度 1440 与 390 下 `document.documentElement.scrollWidth - innerWidth === 0`。
  2. `reports.html`：分类 pill 点击、搜索框输入、排序切换。
  3. `page.html?p=intro` 与 `page.html?p=zzz`（404 文案）。
  4. `admin.html`：登录 → 各视图切换无报错 → 改一项 → 保存 → 新标签前台可见。
  5. 静态发布：生成 ZIP → 解压 → `python -m http.server` 起静态服务 + 直接 `file://` 打开，两边都要无报错、无 4xx。
- 仓库里**没有**自动化测试代码（验证脚本是外部 Puppeteer 脚本，见 `docs/VERIFICATION.md` 的步骤清单可自行复现）。

## 3. 硬性约束（不要破坏）

1. **纯静态、零构建**：不要引入 `package.json` / bundler / TypeScript / 框架；不要加 CDN 外链（必须离线可用，第三方库只能放 `libs/` 并本地引用）。
2. **JS 风格**：沿用现有写法——IIFE `(function(){ 'use strict'; … })()`、`var` + `function`、`async/await`；不用 ES module `import/export`、不用 class、不用箭头函数（保持一致，也兼容老浏览器）。字符串拼接用 `+`。
3. **不要改 HTML 里被 `site.js` / `viewer.js` / `admin.js` 依赖的 `id`**（如 `heroTitle`、`reportsTitle`、`pageQuickLinks`、`tx_*` 由 JS 生成、`zonesList` 等）。新增 id 后确认 `document.getElementById` 能找到。
4. **`settings` 必须向后兼容**：新增字段时在 `store.js` 的 `defaultSettings()` / `defaultTexts()` 给默认值，并让 `normalizeSettings()` 能补齐旧数据（`texts` 已是 `Object.assign(defaultTexts(), merged.texts)`；数组字段有专门的 `Array.isArray` 兜底）。
5. **`settings.texts` 是"前台全部固定文字"的唯一来源**：新加前台文案时，`defaultTexts()`、`admin.js` 的 `TEXTS_SCHEMA`、HTML 的默认文字（无 JS 兜底）、`site.js` 的 `tv(tx,key,fallback)` 四处要一致。
6. **列表页哨兵值 `'全部'` 不可改**：`state.category` 用 `'全部'` 表示"全部分类"，只在显示时用 `tv(tx,'listAllLabel',…)`。`filteredDocs()` / `renderCategories()` / `syncCategoryToURL()` 都依赖它。
7. **静态发布文件清单**：`assets/js/shell-manifest.js` 的 `window.JXCGA_SHELL` 必须与实际前台资源同步（新增 css/js/img/字体要追加；删文件要移除）。`zip-export.js` 的 `injectDataScript` 只对 `index.html / reports.html / viewer.html / page.html` 注入数据脚本，新增前台 HTML 页面时要把它加进判断并加进 manifest。
8. **静态模式只读**：`Store.isStatic()` 为真时不能调用 `saveSettings/saveDoc/deleteDoc/…`（会抛只读错误）；`applyCommonSettings` 会在静态模式隐藏 `adminLink`、`homeEmptyAdmin`、`emptyAdminBtn`。
9. **安全边界**：这是纯前端演示级鉴权（SHA-256 哈希存 IndexedDB / 备份），不要声称它是服务端安全；不要往仓库提交真实 token / 密钥。
10. **换行与编码**：UTF-8（无 BOM）；`.gitattributes` 已约定源码 LF、`.bat`/`.txt` CRLF。
11. **`libs/` 是第三方库原件**，除非升级版本否则不要改；每个库自带 LICENSE。
12. 中文文案里的全角标点、`·`、`—` 等是设计的一部分，不要"顺手规范"。

## 4. 文件地图（改东西先看这里）

| 文件 | 职责 | 关键符号 |
|---|---|---|
| `assets/js/store.js` | 默认数据 + IndexedDB + 静态只读模式 + 备份 | `defaultSettings()` `defaultTexts()` `defaultPages()` `defaultZones()` `defaultIntro()` `defaultMenus()` `defaultNotices()` `normalizeSettings()` `window.Store`（`getSettings/saveSettings/listDocs/getDoc/saveDoc/getFileBlob/deleteDoc/stats/exportBackup/importBackup/clearDocs/resetSettings/isStatic/onChange/formatSize/defaultTexts`） |
| `assets/js/site.js` | 前台全部渲染（首页 / 列表 / 单页） | `applyCommonSettings` `applyHomeSettings` `applyHomeTexts` `renderNotices` `renderGallery` `renderIntro` `renderZones` `renderZoneItems` `renderHomeDocs` `renderSinglePage` `renderRichText` `renderReports` `renderCategories` `filteredDocs` `docCard` `applyReportsSettings` `tv` `esc` `setText` `setOptText` `setEyebrow` `setSectionTitle` `iconCls` `refreshAos` |
| `assets/js/viewer.js` | 在线浏览 | PDF.js / docx-preview 渲染、缩放、缩略图、目录、打印、下载、全屏 |
| `assets/js/admin.js` | 后台逻辑（约 1800 行，单个 IIFE） | `switchView` `VIEW_META` `loadHomeForm` `renderTextsForm` `collectTextsForm` `saveTextsForm` `resetTextsForm` `TEXTS_SCHEMA` `renderZonesList` `addZone` `zoneAction` `zoneItemAction` `updateZoneField` `updateZoneItemField` `renderPagesList` `savePageCard` `addPage` `pageListAction` `savePatch` `enqueuePatch` `loadSettingsForm` `saveSiteSettings` `buildStaticSite` `exportBackup` `importBackupFlow` `changePassword` |
| `assets/js/zip-export.js` | 静态打包 | `window.StaticPublisher.build(onProgress)`、`buildReadme` `buildAdminNotice` `buildLauncherBat` `injectDataScript` |
| `assets/js/shell-manifest.js` | 静态包清单 | `window.JXCGA_SHELL`（218 项） |
| `assets/js/sha256.js` | 登录哈希 | `window.sha256Hex` |
| `assets/css/site.css` | 前台样式（含 4 套主题变量、响应式） | `body[data-theme]`（royal / azure / jade / ink）、`.hero` `.home-*` `.zone-*` `.zcard` `.zlist-*` `.zlink-*` `.single-*` `.rich-content` `.site-footer` `.hidden` |
| `assets/css/admin.css` | 后台样式 | `.a-view` `.panel` `.tgroup` `.tfield-w2/3/6` `.zone-card` `.zrow` `.hs-toggle` `.template-grid` |
| `admin.html` | 后台 DOM：`#loginView` / `#appView`（6 个 `.a-view`：`#view-docs` `#view-pages` `#view-home` `#view-settings` `#view-publish` `#view-backup`） | `#textsForm` `#zonesList` `#pagesList` `#btnSaveTexts` `#btnResetTexts` … |
| `index.html` / `reports.html` / `page.html` | 前台 HTML 壳（默认文字做兜底） | ``<body data-page="…">`（home / reports / page）`；`index` 另引 swiper |

## 5. 常见任务的"正确打开方式"

- **改/加前台文案**：`store.js` `defaultTexts()` → `admin.js` `TEXTS_SCHEMA` → HTML 元素 id → `site.js` `tv()`。数组型文案（`heroBadges`、`pageQuickLinks`）在后台是"每行一条"文本域，解析函数 `parseBadgeLines` / `parseQuickLinkLines`。
- **改首页版块**：`index.html` 结构 + `site.css` + `site.js` 的 `applyHomeSettings()` 调用链；显隐开关在 `homeSections`（`applyHomeSections`）并同步 `admin.html` 的 `#homeSectionToggles`。
- **加后台视图**：`admin.html` 加 `<section class="a-view hidden" id="view-x">` 与侧栏 `<button class="a-nav-item" data-view="x">` → `admin.js`：`VIEW_META.x`、`switchView` 的 `['docs','pages','home','settings','publish','backup']` 数组、`bindStaticEvents()` 里绑定。
- **改默认内容**：`store.js` 的 `default*()`；注意已存在的 IndexedDB 数据不会被默认值覆盖，验证时用全新浏览器 profile 或「恢复默认设置」。
- **改主题**：`site.css` 的 `[data-theme]` 变量 + `store.js` `normalizeSettings` 白名单 + `admin.js` `TEMPLATE_COLORS` + `Store.templates`。
- **改静态发布**：`zip-export.js`（`build()` 流程见 `docs/ARCHITECTURE.md` 第 6 节）。

## 6. 已知的坑（踩过）

- **IndexedDB 按 origin 隔离**：`http://localhost:8080` 与 `http://127.0.0.1:8080` 是两份数据；`file://` 下后台可能不可用。测试脚本要固定用同一 origin。
- **跨标签同步**：`Store.onChange` 走 BroadcastChannel；后台 `savePatch()` 期间 `state.selfSaving=true`，用于避免自己触发自己重渲染。`admin.js` 里 `loadHomeForm()` 会同时重绘 `renderTextsForm()`。
- **AOS**：`AOS.init({ once:true })`；动态插入 `[data-aos]` 元素后要调 `refreshAos()`，否则新元素可能一直透明（截图/无滚动场景尤其注意）。
- **Swiper**：只有 `heroImages` 非空才初始化；重建前先 `destroy(true,true)`。
- **`hidden` 类**：全站约定 `.hidden{display:none!important}`（`common.css` / `site.css`），显隐都用 `classList.toggle('hidden', …)`。
- **`tv(tx,key,fb)` 的语义**：`null/undefined` 才用 fallback；空字符串是"用户故意留空"（该处变空或隐藏）。
- **`esc()` 先行**：所有拼 HTML 字符串的地方先 `esc()`；富文本正文（单页 `content`）是特例，直接注入（仅管理员可编辑）。
- **登录竞态**：`handleLogin` 里若 `state.settings` 还没就绪会先 `await Store.ready()` 再校验（已修）。
- **静态包验证**：解压后 `data/site-data.js` 里 `settings.texts` 应在；`admin.html` 是生成的只读提示页（不是源 `admin.html`）。
- **编码**：全仓库文件均为 UTF-8 **无 BOM**。用 Windows PowerShell 5.1 的 `Set-Content -Encoding UTF8` 写中文会带 BOM，建议用 node `fs.writeFileSync(path, text, 'utf8')` 或 .NET `UTF8Encoding($false)`。

## 7. 文档索引

| 文档 | 内容 |
|---|---|
| `README.md` | 功能总览、目录结构、数据模型、二次开发速查、演示数据说明 |
| `docs/ARCHITECTURE.md` | 渲染调用链、数据流、静态导出流程、后台结构、扩展步骤 |
| `docs/VERIFICATION.md` | 真机点击验证的范围、结果与复验步骤 |
| `验证截图/点击验证报告.html` | 29 步点击验证图文报告（浏览器打开） |
| `使用说明.txt` | 面向最终用户的中文说明（随静态包分发） |
