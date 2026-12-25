# jxcga-portal · 教学成果奖 全静态门户与后台管理系统

> **零构建 · 零后端 · 纯静态**：前台门户 + 可视化后台 + 一键生成可离线运行的静态站点 ZIP。
> 数据全部保存在浏览器 IndexedDB 中；发布时把站点设置与文档内嵌进 ZIP，解压后放到任意服务器 / 任意域名 / 任意子目录，甚至直接双击 `index.html` 离线打开。

| 项目 | 说明 |
|---|---|
| 技术栈 | HTML5 + CSS3 + 原生 JavaScript（IIFE、`var`、`async/await`，无框架、无打包器、无 npm 依赖） |
| 内置第三方库（`libs/`，全部本地离线） | Bootstrap 5、Bootstrap Icons、Swiper、AOS、JSZip、docx-preview、PDF.js（含 cmaps 与 standard_fonts） |
| 数据存储 | IndexedDB，库名 `jxcga-db`，object store：`docs`（文档元数据）/ `files`（文件 Blob）/ `meta`（`settings` 单条记录） |
| 多标签同步 | `BroadcastChannel('jxcga-sync')`：后台保存后前台自动刷新；`localStorage` 不存业务数据 |
| 静态发布 | 浏览器端 JSZip 打包 → `教学成果奖-静态站点-YYYYMMDD-HHMM.zip` |
| 默认管理密码 | 即 `assets/js/store.js` 顶部的 `DEFAULT_PASSWORD` 常量（登录页也有提示）。首次登录后请到「站点设置 → 修改登录密码」修改 |
| 界面语言 | 简体中文 |

> **给 AI 协作者**：先读 [`AGENTS.md`](AGENTS.md)（硬性约束 + 文件地图 + 常见改法）；深入细节看 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)；真机点击验证记录见 [`docs/VERIFICATION.md`](docs/VERIFICATION.md) 和 [`验证截图/点击验证报告.html`](验证截图/点击验证报告.html)。

---

## 1. 快速开始

```text
方式 A（推荐，后台需要 http 才能用 IndexedDB）：双击「启动浏览.bat」
       → 自动找 8080-8099 空闲端口，用 Python 起本地静态服务器并打开 http://localhost:8080/index.html
方式 B：在项目根目录执行  python -m http.server 8080  → 浏览器访问 http://localhost:8080/
方式 C：直接用 Chrome / Edge 打开 index.html（仅能看默认演示内容；后台保存可能受 file:// 限制）
```

- 前台首页：`http://localhost:8080/index.html`
- 后台入口：右上角「后台管理」或直接访问 `http://localhost:8080/admin.html`
- 首次使用后台可点「载入示例」把 `demo/sample-report.pdf`、`demo/sample-report.docx` 导入为两篇示例报告。

> 本项目**没有** `npm install`、**没有**构建步骤：改任何 `.html/.css/.js` 后刷新浏览器即可生效（必要时 Ctrl+F5 清缓存）。

---

## 2. 页面与入口

| 文件 | 页面 | 说明 / 参数 |
|---|---|---|
| `index.html` | 首页（门户） | Hero 首屏（可选 Swiper 轮播背景 + 3 条徽标 + 2 张悬浮卡）→ 成果奖简介 → 成果报告精选（最新 6 篇）→ 通知公告 → 自定义栏目分区（卡片 / 列表 / 快捷入口三种版式）→ 成果风采（图片墙 + 灯箱）→ 底部引导 CTA → 页脚 |
| `reports.html` | 成果报告列表 | 分类 pill 筛选、关键词搜索、排序（默认 / 日期最新 / 日期最早 / 按标题）；支持 `?cat=分类` |
| `page.html` | 单页 | `page.html?p=<slug 或 id>`（不带参数显示排序最靠前的可见单页）；右侧「栏目导航」+「快捷入口」；正文支持轻量 Markdown 或直接 HTML；不存在 / 已隐藏时显示 404 文案 |
| `viewer.html` | 在线文档浏览 | `viewer.html?id=<docId>`；PDF 用 PDF.js 原版渲染，Word(.docx) 用 docx-preview 还原；目录 / 缩略图 / 缩放 / 页码跳转 / 下载 / 打印 / 全屏；`&preview=1` 可预览未发布文档（后台用） |
| `admin.html` | 后台（单页应用） | 6 个视图：`docs` 文档管理 / `pages` 单页管理 / `home` 首页分区 / `settings` 站点设置 / `publish` 静态发布 / `backup` 备份与恢复 |

---

## 3. 后台功能一览

| 视图 | 能做什么 |
|---|---|
| **文档管理** `docs` | 上传 PDF / DOCX（≤100MB，拖拽或点选）；编辑标题、分类、作者、日期、摘要、排序、发布状态；上下移；预览；删除；「载入示例」；统计卡片（总数 / 已发布 / PDF / DOCX） |
| **单页管理** `pages` | 单页列表（最多 20 个）：新增 / 删除 / 上移下移 / 显隐 / 改图标、标题、副标题、日期、来源、摘要、正文、slug；修改自动保存；前台地址 `page.html?p=slug` |
| **首页分区** `home` | ① 首页版块显隐（简介 / 报告精选 / 通知公告 / 成果风采 / 底部引导）<br>② 首页简介（英文小标、标题、正文 ≤4 段、要点 ≤6 条、配图、按钮文字与链接）<br>③ **前台文案**（11 组 81 项，见下）<br>④ 首页栏目分区（最多 12 个，每个最多 30 条；版式 cards / list / links；可增删、排序、隐藏） |
| **站点设置** `settings` | 4 套主题模板（`royal` 鎏金学府 / `azure` 科技蓝韵 / `jade` 青绿山水 / `ink` 墨韵书香）；LOGO 上传（位图自动压到 512px，SVG ≤300KB）；站点信息与首页文案（站点名、Hero 标语 / 主标题 / 副标题 / 简介 / 主次按钮文字与链接、联系我们、页脚版权、报告分类 ≤12）；首页横幅图 ≤6 张（1920px）；成果风采图 ≤12 张（1400px）；导航菜单 ≤12 项（增删改、显隐、排序）；通知公告 ≤20 条；修改登录密码 |
| **静态发布** `publish` | 一键生成全静态站点 ZIP（含 4 个前台页面 + 资源 + `data/site-data.js` + `data/files/*.js` + 只读 `admin.html` 提示页 + `启动浏览.bat` + `使用说明.txt`）；显示发布摘要与结果，可重新下载 |
| **备份与恢复** `backup` | 导出全部数据 JSON（`app: jxcga-backup`, version 2，含 settings 与文档 base64）；导入（可选覆盖 / 合并）；清空全部文档；恢复默认设置 |

### 前台文案 `settings.texts`（11 组 81 项，全部前台固定文字）

后台路径：**首页分区 → 前台文案**（可折叠分组，右上角「保存前台文案」「恢复默认」）。

| 组 | 覆盖内容 |
|---|---|
| 通用 · 全站元素 | 导航「后台管理」按钮文字、面包屑「首页」、首页标题后缀、页脚「快速导航 / 联系我们」标题、页脚技术说明 |
| 首页 · 首屏横幅 | `heroBadges`（每行 `图标 \| 文字`，≤6 条）、两张悬浮卡片（图标 / 标题 / 副文） |
| 首页 · 简介默认主视觉 | 未上传简介配图时左侧主视觉的大标题 / 英文副标 / 标签 |
| 首页 · 成果报告精选 | 英文小标、标题、强调词（金色 `<em>`）、副标题、「更多」按钮文字与链接、空态标题 / 说明 / 按钮 |
| 首页 · 通知公告 | 小标、标题、副标题、无公告占位、日期前缀、无日期文字、无日期徽标 |
| 首页 · 成果风采 | 小标、标题、副标题 |
| 首页 · 底部引导（CTA） | Kicker、主标题、副标题、按钮文字、按钮链接 |
| 首页 · 栏目分区占位文字 | 分区无条目时的提示 |
| 文档卡片兜底文字 | 未填标题 / 分类 / 摘要 / 作者时的默认值、卡片「在线浏览」按钮文字 |
| 成果报告列表页 | 面包屑、大标题、说明、搜索框 placeholder、「全部」按钮文字、4 个排序选项、4 段结果提示、空态 / 无结果文案与按钮 |
| 单页 | 侧栏标题、快捷入口 `pageQuickLinks`（每行 `图标 \| 文字 \| 链接`，≤8 条）、栏目为空占位、上一篇 / 下一篇前缀、首篇 / 末篇提示、正文为空提示、404 全部 6 段文字 |

- 默认值：`assets/js/store.js` → `defaultTexts()`；`normalizeSettings()` 会把旧数据缺的键自动补齐（向后兼容）。
- 后台表单：`assets/js/admin.js` → `TEXTS_SCHEMA`（分组 / 字段 / 宽度 / 类型 `text|area|badges|quicklinks`）→ `renderTextsForm()` / `collectTextsForm()` / `saveTextsForm()` / `resetTextsForm()`。
- 前台回填：`assets/js/site.js` → `tv(tx, key, fallback)`，三张 HTML 里保留默认文字作为无 JS 兜底。
- 静态发布：`settings.texts` 随 `settings` 一起写入 `data/site-data.js`，**改完重新打包即生效**。

---

## 4. 目录结构

```text
jxcga-portal/
├─ index.html / reports.html / page.html / viewer.html   前台 4 页（静态壳 + 由 site.js / viewer.js 渲染）
├─ admin.html                                            后台（单页应用，6 个 view 区块）
├─ 启动浏览.bat                                           Windows 一键本地预览（找空闲端口 + 打开浏览器）
├─ 使用说明.txt                                           面向使用者的中文说明
├─ README.md / AGENTS.md / docs/                         面向开发者与 AI 协作者的文档
├─ 验证截图/                                              真实点击验证的 24 张截图 + 点击验证报告.html + 点击验证记录.json
├─ assets/
│  ├─ css/common.css     变量、按钮、toast、modal、badge 等基础样式
│  ├─ css/site.css       前台：导航 / Hero / 各版块 / 单页 / 列表 / 页脚 / 4 套主题 [data-theme] / 响应式
│  ├─ css/viewer.css     在线浏览页样式
│  ├─ css/admin.css      后台样式（含 .texts-form / .tgroup / .tfield / .zone-card 等）
│  ├─ js/sha256.js       纯 JS SHA-256（登录密码校验，无依赖）
│  ├─ js/store.js        ★ 数据层：默认数据（defaultSettings / defaultTexts / defaultPages / defaultZones …）、IndexedDB、静态只读模式、备份导出导入
│  ├─ js/site.js         ★ 前台渲染：导航、首页各版块、单页、列表、筛选 / 搜索 / 排序、灯箱、AOS / Swiper
│  ├─ js/viewer.js       ★ 在线浏览：PDF.js / docx-preview、缩放、缩略图、目录、打印、下载、全屏
│  ├─ js/admin.js        ★ 后台逻辑：登录、文档、单页、首页分区、前台文案、站点设置、静态发布、备份
│  ├─ js/zip-export.js   ★ 静态发布打包器（window.StaticPublisher.build()）
│  ├─ js/shell-manifest.js  静态包文件清单 window.JXCGA_SHELL（218 项，新增前台资源必须同步）
│  └─ img/               favicon.svg、logo-default.svg
├─ demo/                 sample-report.pdf / sample-report.docx（「载入示例」用）
└─ libs/                 bootstrap / bootstrap-icons / swiper / aos / jszip / docx-preview / pdfjs（含 cmaps、standard_fonts）
```

---

## 5. 数据模型（`settings` 关键字段）

`Store.getSettings()` 返回的对象（`normalizeSettings()` 负责补默认值）：

| 字段 | 类型 | 说明 |
|---|---|---|
| `template` | `'royal'\|'azure'\|'jade'\|'ink'` | 主题，写到 `body[data-theme]` |
| `siteTitle` / `siteSubtitle` / `logo` | string | 站点名、副标、LOGO（dataURL 或空 = 默认 svg） |
| `heroKicker` / `heroTitle` / `heroSubtitle` / `heroIntro` | string | 首屏文字 |
| `heroCtaPrimary` / `heroCtaPrimaryLink` / `heroCtaSecondary` / `heroCtaSecondaryLink` | string | 首屏主次按钮 |
| `heroImages` | `[{src,caption?}]` | 首页横幅轮播（≤6） |
| `gallery` | `[{src,caption?}]` | 成果风采图（≤12） |
| `notices` | `[{id,title,date,link}]` | 通知公告（≤20） |
| `menus` | `[{id,name,link,visible}]` | 顶部导航 / 页脚快速导航（≤12） |
| `pages` | `[{id,slug,title,subtitle,icon,date,source,summary,content,visible,order}]` | 单页（≤20） |
| `zones` | `[{id,name,eyebrow,subtitle,layout:'cards'\|'list'\|'links',visible,items:[{id,title,tag,date,summary,link,icon}]}]` | 首页栏目分区（≤12 个 / ≤30 条） |
| `intro` | `{eyebrow,title,text,bullets[],image,buttonText,buttonLink}` | 首页简介版块 |
| `homeSections` | `{intro,reports,notices,gallery,cta}` | 首页版块显隐（布尔） |
| `texts` | object（81 键） | 前台文案，见上 |
| `contact` / `footer` | string | 页脚「联系我们」与版权行 |
| `categories` | string[] | 报告分类（≤12） |
| `defaultView` | `'fit-width'\|'fit-page'` | 文档默认打开方式 |
| `adminPasswordHash` / `passwordChanged` | string / bool | 登录密码的 SHA-256 哈希（`DEFAULT_PASSWORD` 的哈希；静态发布时会被剔除） |

文档（`docs` store）：`{ id, title, category, author, date, summary, fileName, fileType:'pdf'|'docx', fileSize, order, visible, createdAt, updatedAt }`，文件 Blob 存在 `files` store（同 `id`）。
静态发布数据：`window.__JXCGA_STATIC__ = { app:'jxcga-static', version:1, builtAt, settings, docs }`；文档文件按需加载：`window.__JXCGA_FILES__[docId] = dataURL`（`data/files/<id>.js`）。

---

## 6. 全静态发布原理（`zip-export.js` + `shell-manifest.js`）

1. `StaticPublisher.build(onProgress)` 读取 `window.JXCGA_SHELL` 清单（218 个文件），并发 `fetch` 取回。
2. 4 个前台 HTML 注入 `<script src="data/site-data.js"></script>`（`injectDataScript`），其余原样写入 ZIP。
3. `data/site-data.js`：`window.__JXCGA_STATIC__ = {app:'jxcga-static', version:1, builtAt, settings(去掉密码字段), docs(仅已发布)}`。
4. 每篇已发布文档生成 `data/files/<safeId>.js`：`window.__JXCGA_FILES__[id] = 'data:...;base64,...'`（由 `viewer.js` / `store.js` 按需用 `<script>` 加载）。
5. 生成只读 `admin.html` 提示页（`buildAdminNotice`）、`启动浏览.bat`（`buildLauncherBat`）、`使用说明.txt`（`buildReadme`）。
6. 全部资源使用相对路径 → 任意域名 / 子目录 / `file://` 均可运行；静态模式下 `Store.isStatic()` 为真：`adminLink`、`homeEmptyAdmin`、`emptyAdminBtn` 被隐藏，`Store.save*` 抛只读错误。

**新增前台资源（css/js/img/字体）时务必把它追加到 `assets/js/shell-manifest.js` 的 `window.JXCGA_SHELL` 数组**，否则静态包里会缺文件。

---

## 7. 常见二次开发：改哪里？

| 想做什么 | 改哪里 |
|---|---|
| 改某个前台固定文字 / 增加一个新文案项 | ① `store.js` `defaultTexts()` 加默认值 ② `admin.js` `TEXTS_SCHEMA` 加字段 ③ HTML 给元素加 `id`（如需要）④ `site.js` 用 `tv(tx,'key','默认')` 回填 |
| 改首页版块结构 / 新增版块 | `index.html` + `site.css` + `site.js`（`applyHomeSettings` / `render*`）+ `store.js` `defaultHomeSections()` + `admin.js` `#homeSectionToggles` + `zip-export.js` `injectDataScript` 如新增 HTML 页面 |
| 新增一个前台页面（如 `news.html`） | 新建 HTML（引 `common.css`、`site.css`、`store.js`、`site.js`，`<body data-page="…">`）→ `site.js` 增加 `page === '…'` 分支 → `shell-manifest.js` 追加 → `zip-export.js` 的 `injectDataScript` 判断条件里加上该文件名 |
| 新增后台视图 | `admin.html` 加 `<section class="a-view hidden" id="view-xxx">` + 侧栏按钮 `data-view="xxx"` → `admin.js` `VIEW_META`、`switchView` 的数组里加 `'xxx'`、`init/bindStaticEvents` 绑定事件 |
| 改主题色 / 加主题 | `site.css` 顶部 `[data-theme="…"]` CSS 变量；`store.js` `normalizeSettings` 的 `allowed`；`admin.js` `TEMPLATE_COLORS` 与 `Store.templates` |
| 改列表页 / 单页 / 浏览页逻辑 | 分别看 `site.js` 的 `renderReports()` / `renderSinglePage()` / `viewer.js` |
| 改静态发布清单 | `assets/js/shell-manifest.js`（`window.JXCGA_SHELL = [...]`） |
| 改默认示例数据 | `store.js`：`defaultMenus / defaultNotices / defaultIntro / defaultTexts / defaultZones / defaultPages / defaultSettings` |

更多细节（调用链、函数清单、渲染顺序、数据流）见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)。

---

## 8. 验证与截图（不是“说好了”，是点过）

- [`验证截图/点击验证报告.html`](验证截图/点击验证报告.html)：29 步真实点击（Puppeteer + 无头 Chrome，真实鼠标点击与键盘输入）的图文报告，可点开每张 1440×900 截图。
- [`验证截图/点击验证记录.json`](验证截图/点击验证记录.json)：每一步「点了什么 → 页面实时读到的结果」原始记录（29 步，0 报错）。
- [`docs/VERIFICATION.md`](docs/VERIFICATION.md)：验证范围、结果摘要与复验方法（含静态包 HTTP / `file://` 双模式、390px 移动端 overflowX=0 等）。

覆盖过的关键路径：登录 → 载入示例 → 首页分区 → 前台文案逐项输入 → 保存提示 → 新标签前台即时生效（首页 / 列表页 / 单页 / 404）→ 点卡片进 PDF.js 在线浏览 → 分类筛选 / 搜索 / 排序 → 单页侧栏与顶部导航点击 → 恢复默认 → 前台还原；以及静态包解压后 HTTP 与 file:// 双模式无报错、改过文案打包后静态站同样生效。

---

## 9. 注意事项 / 演示数据

- **演示数据**：默认单页「联系我们」与「站点设置 → 联系我们」里的邮箱 `jxcga@example.edu.cn` 是占位示例，请改成真实联系方式（后台两处都有提示）。
- 站点数据存在**当前浏览器**的 IndexedDB 里：换电脑 / 换浏览器 / 清站点数据都会丢失，重要内容请用「备份与恢复 → 导出备份」。
- 后台的保存动作与前台刷新是跨标签的（BroadcastChannel），但若前台早已打开且被系统挂起，手动刷新一次即可。
- 本项目面向内网 / 展示用途：后台登录为前端 SHA-256 校验（密码哈希在 IndexedDB / 备份里），**不是服务端鉴权**；静态发布包不含后台功能。
- 第三方库许可见各自 `libs/<name>/LICENSE*`。

---

## 10. 变更记录（近期）

- **前台文案**：`settings.texts` 81 项，后台「首页分区 → 前台文案」11 组可折叠表单，保存 / 恢复默认；前台首页、列表页、单页、404 全部接入。
- **登录健壮性**：首开 IndexedDB 较慢时点击登录会等待设置就绪再校验（修掉偶发登录无响应）。
- **静态发布**：文案随 `settings` 进入 `data/site-data.js`，重新打包生效（已实测）。
- 文档：新增 `README.md`、`AGENTS.md`、`docs/ARCHITECTURE.md`、`docs/VERIFICATION.md`、`验证截图/`。
