# 架构说明（docs/ARCHITECTURE.md）

面向要在本仓库继续开发的工程师 / AI。读完后你应能回答：页面怎么渲染、数据在哪、后台怎么存、静态包怎么打、新功能改哪。

---

## 1. 总览

```text
                 ┌────────────────────────── 浏览器（同源） ──────────────────────────┐
                 │                                                                    │
  index.html ─┐  │  site.js  ──► Store.getSettings() / listDocs() ──► IndexedDB        │
  reports.html ─┼─► site.js  ──► 渲染（DOM 字符串拼接 + AOS / Swiper）  jxcga-db         │
  page.html ──┘  │                                                        ▲             │
  viewer.html ───► viewer.js ─► Store.getDoc(id) + getFileBlob(id) ───────┘             │
                 │                     │ PDF.js / docx-preview                           │
  admin.html ────► admin.js ──► Store.saveSettings / saveDoc / … ──► IndexedDB          │
                 │      │            │ BroadcastChannel('jxcga-sync') ──► 前台自动刷新     │
                 │      └─► zip-export.js（JSZip）──► 静态 ZIP（data/site-data.js + files）│
                 └────────────────────────────────────────────────────────────────────┘
 静态发布包： index/reports/page/viewer.html + assets + libs + data/*.js + 只读 admin.html
             └─ 页面先加载 data/site-data.js → window.__JXCGA_STATIC__ → store.js 进入只读静态模式
```

- 所有 JS 都是挂在 `window` 上的全局对象：`window.Store`、`window.StaticPublisher`、`window.JXCGA_SHELL`、`window.sha256Hex`；`site.js`、`viewer.js`、`admin.js` 是各自页面私有 IIFE，不暴露 API。
- 没有模板引擎：`site.js` 用字符串拼 HTML，再 `innerHTML` 写进容器；所有动态文本经 `esc()` 转义。

---

## 2. 数据层 `assets/js/store.js`

### 2.1 两种模式

| 模式 | 判定 | 行为 |
|---|---|---|
| 在线（默认） | 没有 `window.__JXCGA_STATIC__` | 打开 IndexedDB `jxcga-db`（v1）：`docs`(keyPath `id`)、`files`(keyPath `id`)、`meta`(keyPath `key`)；`meta.settings` 只有一条 `{key:'settings', value:{…}}` |
| 静态（发布包） | 页面先加载了 `data/site-data.js` | `STATIC = window.__JXCGA_STATIC__`；`getSettings()` 返回 `normalizeSettings(defaultSettings()+STATIC.settings)`；`listDocs()` 读 `STATIC.docs`（只含已发布）；`getFileBlob(id)` 通过 `staticFileId(id)` 动态插入 `<script src="data/files/<fid>.js">` 加载 `window.__JXCGA_FILES__[id]` 再 `dataURLToBlob`；所有写操作 `throw readonlyError()`；`onChange` 是空函数 |

### 2.2 `window.Store` API

| 方法 | 说明 |
|---|---|
| `isStatic()` / `staticFileId(id)` | 是否静态模式 / 文档 id → 安全文件名 |
| `ready()` | 在线：`openDB()` 并在首次写入默认 settings |
| `getSettings()` / `saveSettings(patch)` | 读（含 normalize）/ 浅合并 patch → normalize → 写 → `notify('settings')` → 返回最新 settings |
| `listDocs({includeHidden})` | 排序规则：`order` 升序 → `date` 降序 → `createdAt` 降序；默认过滤 `visible===false` |
| `getDoc(id)` / `saveDoc(doc, blob?)` / `deleteDoc(id)` / `getFileBlob(id)` | 文档 CRUD；`saveDoc` 带 blob 时在同一事务写 `files`+`docs`；不带 blob 时只更新元数据（要求文件已存在） |
| `nextOrder()` / `stats()` | 下一个排序号（max+10）/ `{total,visible,pdf,docx,size}` |
| `exportBackup()` / `importBackup(payload,{replace})` | `{app:'jxcga-backup', version:2, exportedAt, settings, docs:[{…doc, fileData:dataURL}]}`；导入可 `replace` 清空后写入；`settings` 与当前 `Object.assign` 后 normalize |
| `clearDocs()` / `resetSettings()` | 清空 docs+files / settings 恢复 `defaultSettings()` |
| `onChange(fn)` | 订阅 `{type:'docs' 或 'settings', at}`；同标签 + BroadcastChannel 跨标签都会触发 |
| `formatSize(bytes)` | "130.0 KB" 这类展示 |
| `defaultTexts()` / `defaultMenus` / `defaultNotices` / `defaultCategories` / `templates` / `DEFAULT_PASSWORD` | 默认数据与常量 |

### 2.3 `settings` 完整字段（`defaultSettings()`）

```
template            'royal' | 'azure' | 'jade' | 'ink'
siteTitle, siteSubtitle, logo
heroKicker, heroTitle, heroSubtitle, heroIntro
heroImages[]        [{ src, caption? }]            ≤6
gallery[]           [{ src, caption? }]            ≤12
notices[]           [{ id, title, date, link }]    ≤20
menus[]             [{ id, name, link, visible }]  ≤12
pages[]             [{ id, slug, title, subtitle, icon, date, source, summary, content, visible, order }]  ≤20
zones[]             [{ id, name, eyebrow, subtitle, layout:'cards'|'list'|'links', visible, items:[{id,title,tag,date,summary,link,icon}] }]  ≤12 / ≤30
intro               { eyebrow, title, text, bullets[], image, buttonText, buttonLink }
homeSections        { intro, reports, notices, gallery, cta }   // 布尔，false = 首页隐藏
texts               81 个键（见 §2.4）
heroCtaPrimary, heroCtaPrimaryLink, heroCtaSecondary, heroCtaSecondaryLink
contact, footer
categories[]        ≤12
defaultView         'fit-width' | 'fit-page'
adminPasswordHash   sha256Hex(DEFAULT_PASSWORD)（首次进入后台会改密）
passwordChanged     bool
```

`normalizeSettings(merged)` 负责：数组字段缺失时回落默认；`homeSections` 与 `defaultHomeSections()` 合并；`texts` 与 `defaultTexts()` 合并且 `heroBadges`、`pageQuickLinks` 必须为数组；`categories` 非空数组。

### 2.4 `settings.texts` 81 键（默认值在 `defaultTexts()`）

按组（与后台 `TEXTS_SCHEMA` 的 11 组一致）：

| 组 id | 键 |
|---|---|
| `common` | `adminLabel` `crumbHome` `homeTitleSuffix` `footerNavTitle` `footerContactTitle` `footerTech` |
| `hero` | `heroBadges[]` `heroFloatAIcon` `heroFloatATitle` `heroFloatASub` `heroFloatBIcon` `heroFloatBTitle` `heroFloatBSub` |
| `intro` | `introVisualTitle` `introVisualEn` `introVisualTags`（多个标签用竖线分隔） |
| `reports` | `reportsEyebrow` `reportsTitle` `reportsTitleEm` `reportsSubtitle` `reportsMoreText` `reportsMoreLink` `reportsEmptyTitle` `reportsEmptyText` `reportsEmptyBtn` |
| `notices` | `noticesEyebrow` `noticesTitle` `noticesSubtitle` `noticesEmpty` `noticeDatePrefix` `noticeNoDateText` `noticeBadgeDefault` |
| `gallery` | `galleryEyebrow` `galleryTitle` `gallerySubtitle` |
| `cta` | `ctaKicker` `ctaTitle` `ctaSubtitle` `ctaButton` `ctaLink` |
| `zones` | `zoneEmptyText` |
| `docs` | `docUntitled` `docUncategorized` `docSummaryEmpty` `docAuthorDefault` `docReadBtn` |
| `list` | `listCrumb` `listTitle` `listSubtitle` `listSearchPlaceholder` `listAllLabel` `listSortDefault` `listSortDateDesc` `listSortDateAsc` `listSortTitle` `listResultAll` `listResultCatPrefix` `listResultKwPrefix` `listSortedHint` `listEmptyTitle` `listEmptyText` `listEmptyTextStatic` `listEmptyBtn` `listNoMatchTitle` `listNoMatchTextKw` `listNoMatchTextCat` |
| `page` | `pageSideTitle` `pageQuickTitle` `pageQuickLinks[]` `pageSideEmpty` `pagePrevPrefix` `pageNextPrefix` `pageFirstText` `pageLastText` `pageEmptyContent` `page404Crumb` `page404Title` `page404Text` `page404Heading` `page404Desc` `page404Btn` |

数组元素结构：`heroBadges: [{icon:'bi-…', text}]`、`pageQuickLinks: [{icon:'bi-…', text, link}]`。
后台"每行一条"的文本域 ↔ 数组的转换在 `admin.js`：`textLinesBadges/textLinesQuick`（数组→文本）、`parseBadgeLines/parseQuickLinkLines`（文本→数组，`icon` 自动补 `bi-` 前缀并校验 `/^bi-[a-z0-9-]+$/i`）。

---

## 3. 前台 `assets/js/site.js`

`page = document.body.dataset.page` → `'home' | 'reports' | 'page'`（三张 HTML 各自的 `<body data-page>`）。

### 3.1 初始化（`init()`）

```
bindCommon()                     // 汉堡菜单、滚动阴影/回顶、灯箱关闭、hashchange 重算导航高亮
if home: bindHome()              // 画廊点击 → openLightbox
if reports: bindReports()        // 分类 pill、搜索 debounce 140ms、排序 select、读 ?cat=
await Store.ready(); state.isStatic = Store.isStatic();
state.settings = await Store.getSettings();
applyCommonSettings(settings)    // 主题 data-theme、LOGO/favicon、站点名、页脚、导航 renderNav、通用 texts
await loadDocs()
home:    document.title = siteTitle + ' · ' + texts.homeTitleSuffix
         applyHomeSettings(settings) → renderHomeDocs()
page:    renderSinglePage()
reports: applyReportsSettings() → renderReports()
AOS.init({duration:720, once:true, offset:60, disable: prefersReduced()})
Store.onChange(msg => docs|settings → refreshAll() 防抖 180ms)
```

异常时：`page` 显示「内容读取失败」；`reports` 用 `#emptyTitle/#emptyText` 显示错误；`home` 用 `#homeDocsEmpty`；并 `toast(...)`。

### 3.2 首页渲染顺序（`applyHomeSettings`）

1. `applyHomeTexts(s)`：横幅徽标 `#heroBadges`、悬浮卡 `#heroFloatA/B`、reports/notices/gallery/cta 各文字（`setEyebrow` 保留 `<i>` 图标类名重建、`setSectionTitle` 生成 `标题 <em>强调词</em>`、`setOptText` 空则加 `.hidden`）。
2. Hero：`#heroKicker`、`renderHeroTitle()`（按 `· • | ｜` 拆成 `.ht-seg` 不可断行片段）、`#heroSub`、`#heroIntro`、主按钮 `#heroPrimary`（`href` + `span` 文字）、次按钮 `#heroSecondary`、空值隐藏。
3. `setupHeroSlides(s)`：`heroImages` → Swiper fade 轮播（≤1 张不 autoplay）。
4. `renderNotices(s)`：无数据 → `.notice-empty` 用 `texts.noticesEmpty`；每条渲染日期徽标（`parseDate`）+ 标题 + `noticeDatePrefix + date` 或 `noticeNoDateText`；有 `link` 输出 `<a target=_blank>`（外链）。
5. `renderGallery(s)`：`homeSections.gallery === false` 或无图 → 隐藏；否则渲染 `button.gallery-item[data-gallery-index]`。
6. `renderIntro(s)`：`homeSections.intro === false` 或 title+text 都空 → 隐藏；有 `intro.image` 显示图片，否则 `introDefaultVisual(texts)`（`introVisualTitle/En/Tags`）；`introPoints` 要点；按钮 `buttonText+buttonLink` 同时非空才显示。
7. `renderZones(s)`：`zones` 过滤 `visible!==false && name` → 每个输出 `section.zone-section.zlayout-{cards|list|links}`（奇偶交替 `.alt`）+ `renderZoneItems(z, tx)`；无条目的分区显示 `zoneEmptyText`；完成后 `refreshAos()`。
8. `applyHomeSections(s)`：`reports→#reports`、`notices→#notices`、`cta→#homeCta`、`gallery→#gallery` 加/去 `.hidden`。
9. `renderHomeDocs()`：`state.docs.slice(0,6)` → `.hdoc-card`；空 → `#homeDocsEmpty`（`reportsEmptyTitle/reportsEmptyText/reportsEmptyBtn`）。卡片兜底文字用 `docUntitled/docUncategorized/docSummaryEmpty/docAuthorDefault`。

### 3.3 列表页 `reports.html`

- `state = {category:'全部', keyword:'', sort:'default'}`；`'全部'` 是哨兵值（显示文字来自 `texts.listAllLabel`）。
- `getCategories()`：`settings.categories` ∪ 文档里出现过的 `d.category || '未分类'`，去重。
- `renderCategories()`：`#catBar` → `button.cat-pill[data-cat]`；当前分类不在列表则回 `'全部'`。
- `filteredDocs()`：分类过滤 → 关键词（title/summary/author/fileName/category 小写包含）→ 排序（`date-desc|date-asc|title`，默认按 `listDocs` 的 order）。
- `renderReports()`：`#resultLine`（`分类：X`/`全部分类` · `关键词：Y` + `已按所选方式排序`）→ 空数据（`listEmptyTitle` + `listEmptyText` 或静态模式 `listEmptyTextStatic`）→ 无匹配（`listNoMatchTitle` + `listNoMatchTextKw`/`listNoMatchTextCat`）→ `docCard(d,i)` 列表 → `refreshAos()`。
- `docCard(d,i)`：序号 `01`、PDF/DOCX 图标、分类、日期、标题链接 `viewer.html?id=`、摘要、meta（作者 / 大小 / 类型）、右侧「在线浏览」(`docReadBtn`)。
- `bindReports()`：pill 点击 → `state.category` → `syncCategoryToURL()`（`history.replaceState` 写 `?cat=`）→ `renderReports()`；搜索 `input` 防抖 140ms；排序 `change`。
- `applyReportsSettings()`：`document.title = listTitle + ' · ' + siteTitle`；`#crumbCurrent`、`#pageTitle`、`#pageIntro`（`listSubtitle` → 否则 `heroIntro` → 否则默认句）、`#searchInput[placeholder]`、4 个 `<option>` 文案、`#emptyAdminBtn` 文案。

### 3.4 单页 `page.html`

- `getPagesList(s)`：`settings.pages` 过滤有 title → 按 `order` 升序（含隐藏页，供 404 判断）。
- `renderSinglePage()`：
  - `?p=` 匹配 `slug` 或 `id`；无参数 → 第一个可见页。
  - 侧栏：`#pageSideTitle/#pageQuickTitle` 来自 texts；`#pageQuickLinks` 用 `texts.pageQuickLinks` 重建（空数组 → `#pageQuickCard` 加 `.hidden`）；`#sidePages` 列出可见页（`p.icon` 合法 `bi-*` 否则 `bi-file-text`）。
  - 找不到页 → 404 视图：`document.title = page404Crumb + ' · ' + siteTitle`，`#crumbCurrent/#pageTitle/#pageIntro`、`.rich-notfound`（`page404Heading/Desc/Btn`），侧栏照常显示。
  - 正常：`document.title = pg.title + ' · ' + siteTitle`；`#pageMeta`（date/source）；`#pageContent = renderRichText(pg.content)`；`#pageFoot` 上一篇/下一篇（`pagePrevPrefix/pageNextPrefix`，首尾用 `pageFirstText/pageLastText` 且 `.disabled`）。
- `renderRichText(raw)` 轻量排版语法：`## 标题` / `### 小标题`、`- 列表`、`1. 列表`、`> 引用`、`---` 分隔线、`**加粗**`、`` `代码` ``、`[文字](链接)`；若含块级 HTML 标签（`<p> <div> <h1-6> <ul> <ol> <li> <table> <img> <section> <article> <blockquote> <figure> <hr> <br>`）则**原样输出**（管理员可写 HTML）。

### 3.5 通用

- `renderNav(s)`：`menus` 过滤 `visible!==false && name` → `#siteNav` 与 `#footerNav`；`isMenuActive(link)` 比较 `location.pathname` 的文件名 + hash + query。
- `isExternalLink(link)`：`http(s)://`、`//`、`mailto:`、`tel:` → 新窗口打开。
- `applyCommonSettings(s)`：`applyTheme`（白名单 royal/azure/jade/ink → `body[data-theme]`）、`applyLogo`（`#brandLogo/#footerLogo/#favicon`）、`siteTitle/siteSubtitle/footerTitle/footerDesc/footerContact/footerText`、texts 的 `adminLabel/crumbHome/footerNavTitle/footerContactTitle/footerTech`、`renderNav`；静态模式隐藏 `adminLink/homeEmptyAdmin/emptyAdminBtn`。

---

## 4. 在线浏览 `viewer.html` + `assets/js/viewer.js`

- 参数：`?id=<docId>`；`&preview=1` 允许打开 `visible===false` 的文档（仅后台预览链接使用）。
- 取数：`Store.getDoc(id)` + `Store.getFileBlob(id)`；`detectKind(doc, blob)` 判定 pdf/docx。
- **PDF**：`pdfjsLib.getDocument({data, cMapUrl:'libs/pdfjs/cmaps/', cMapPacked:true, standardFontDataUrl:'libs/pdfjs/standard_fonts/'})`；worker 为 `libs/pdfjs/pdf.worker.min.js`；虚拟化渲染（`refreshPdfVisibility` 按可视区域 `queueRender`）；`loadPdfOutline` → 目录；`buildThumbs` 缩略图（≤80 页）。
- **DOCX**：`docx.renderAsync(blob, container, …)`（docx-preview），`buildDocxOutline` 由标题生成目录，`updateCurrentFromScroll` 滚动同步当前章节。
- 工具栏：侧栏（目录/缩略图）、上一页/下一页/页码输入、缩放（`ZOOM_STEPS` 50%–300%，`setFitWidth/setFitPage`）、旋转/全屏、下载原文件、打印；`settings.defaultView` 决定初始 fit-width / fit-page；键盘 `← → + - Esc` 等（`onKeydown`）。
- 错误：`showError(title,text,detail)` + `humanError(e)` 把常见 PDF.js 错误翻译成中文。

---

## 5. 后台 `admin.html` + `assets/js/admin.js`

### 5.1 登录与状态

- `SESSION_KEY='jxcga_admin_auth'` 存 `sessionStorage`（关标签即失效）。
- `handleLogin`：`sha256Hex(input.value) === state.settings.adminPasswordHash`；若 `state.settings` 尚未就绪先 `await Store.ready(); state.settings = await Store.getSettings(); applyBranding()`（防首开 IndexedDB 慢时的登录竞态）。
- `changePassword`：校验旧密码 → 新密码（≥6 位）→ `savePatch({adminPasswordHash: sha256Hex(new), passwordChanged:true})`。
- `state = { settings, docs, stats, view, keyword, editing, importFile, uiBound, buildResult, building, selfSaving }`。

### 5.2 保存机制

- `savePatch(patch, okMsg, silent)`：`state.selfSaving = true` → `Store.saveSettings(patch)` → `applyBranding()` → toast；失败 toast 错误。
- `enqueuePatch(fn)`：Promise 串行队列，专供"读取-修改-写回"的操作（单页、分区、条目）避免快速连续编辑互相覆盖。
- `Store.onChange`：其他标签改了数据 → `refreshSettings()` → 当前视图若为 settings/pages/home 则重载表单（`selfSave` 为真时跳过，避免打断自己）。

### 5.3 视图与关键函数

| 视图 | DOM | 关键函数 |
|---|---|---|
| docs | `#view-docs`（`#docTable`、`#docEmpty`、`#docModal`、`#btnUpload/#btnLoadDemo/#btnEmptyDemo`） | `reloadDocs` `renderStats` `renderDocTable` `openDocModal` `saveDocForm` `acceptFile` `deleteDocFlow` `moveDoc` `toggleVisible` `loadDemo` |
| pages | `#view-pages`（`#pagesList`、`#btnAddPage`） | `renderPagesList` `savePageCard` `addPage` `pageListAction`（上移/下移/删除/显隐） |
| home | `#view-home`（`#homeSectionToggles`、`#btnSaveIntro`、`#introImageInput`、`#textsForm`、`#btnSaveTexts`、`#btnResetTexts`、`#zonesList`、`#btnAddZone`） | `loadHomeForm` `saveIntroSettings` `handleIntroImageFile` `clearIntroImage` `renderTextsForm` `collectTextsForm` `saveTextsForm` `resetTextsForm` `renderZonesList` `addZone` `zoneAction` `zoneItemAction` `updateZoneField` `updateZoneItemField` |
| settings | `#view-settings`（`#templateCards`、`#logoInput`、`#sTitle…#sFooter`、`#heroImagesList`、`#galleryList`、`#menusList`、`#noticesList`、`#btnSaveSettings`、`#btnChangePwd`） | `renderTemplateCards` `chooseTemplate` `handleLogoFile` `resetLogo` `loadSettingsForm` `saveSiteSettings` `renderImageList` `addImages` `imageListAction` `updateImageCaption` `renderMenusList` `addMenu` `menuListAction` `updateMenuField` `renderNoticesList` `addNotice` `noticeListAction` `updateNoticeField` `changePassword` |
| publish | `#view-publish`（`#btnBuildStatic`、`#publishResult`、`#btnRedownload`） | `updatePublishSummary` `buildStaticSite` `downloadBuildResult` |
| backup | `#view-backup`（`#btnExport`、`#importFile`、`#btnImport`、`#btnClearDocs`、`#btnResetSettings`） | `exportBackup` `pickImportFile` `importBackupFlow` `clearAllDocs` `resetSettingsFlow` |

`switchView(view)`：设置 `#pageTitle/#pageSubtitle`（`VIEW_META`）、侧栏 `.active`、`#view-<v>` 显隐、按视图调用加载函数（pages→`renderPagesList`，home→`loadHomeForm`，settings→`loadSettingsForm`，publish→`updatePublishSummary`+`renderPublishResult`）。

`bindStaticEvents()` 在启动时一次性绑定全部事件（委托用 `closest('[data-…]')`）。`confirmDialog({title,text,okText,danger})` 返回 Promise<boolean>（`#confirmModal`）。`toast(msg,type)` 在 `#toastWrap` 顶部居中。

### 5.4 前台文案表单（`TEXTS_SCHEMA`）

```js
{ key:'noticesTitle', label:'版块标题', w:2 }                 // 单行 input
{ key:'reportsSubtitle', type:'area', rows:2, label:'…', w:6 } // textarea
{ key:'heroBadges', type:'badges', rows:3, w:6, hint:'…' }     // 每行 图标 | 文字
{ key:'pageQuickLinks', type:'quicklinks', rows:4, w:6 }       // 每行 图标 | 文字 | 链接
```

- `w` ∈ `2|3|6` 是 6 列栅格的跨列数（`.tgroup-body{grid-template-columns:repeat(6,1fr)}`、`.tfield-w2/3/6`）。
- `renderTextsForm()`：`currentTexts()` = `Object.assign({}, Store.defaultTexts(), state.settings.texts)`；每个字段 id=`tx_<key>`，带 `data-text-key`（数组型另带 `data-text-type`）。
- `collectTextsForm()`：遍历 `#textsForm [data-text-key]`，文本 `.trim()`，数组走 `parseBadgeLines/parseQuickLinkLines`（上限 6 / 8 条）。
- `saveTextsForm()` → `savePatch({texts: tx}, '前台文案已保存，刷新前台即可查看')` → 成功再 `renderTextsForm()`。
- `resetTextsForm()` → `confirmDialog` → `savePatch({texts: Store.defaultTexts()}, …)`。
- 跨标签/自己保存后的重绘：`loadHomeForm()` 末尾调用 `renderTextsForm()`。

---

## 6. 静态发布 `assets/js/zip-export.js`

```js
StaticPublisher.build(onProgress)   // 返回 {blob, filename:'教学成果奖-静态站点-YYYYMMDD-HHMM.zip', docCount, fileCount, size}
```

1. 校验 `window.JSZip`、`window.Store`、`window.JXCGA_SHELL`。
2. `Store.getSettings()` + `Store.listDocs()`（仅已发布）。
3. 并发（≤8）`fetch(path,{cache:'no-store'})` 取 manifest 中 218 个文件：
   - `index.html/reports.html/viewer.html/page.html` → `injectDataScript(html)` 在 `</body>` 前插入 `<script src="data/site-data.js"></script>`；
   - 其它按 `arrayBuffer` 原样写入 ZIP。
4. `data/site-data.js`：`window.__JXCGA_STATIC__ = {app:'jxcga-static', version:1, builtAt, settings(删除 adminPasswordHash/passwordChanged), docs}`。
5. 每篇文档：`Store.getFileBlob(id)` → dataURL → `data/files/<staticFileId(id)>.js`：`window.__JXCGA_FILES__[docId] = dataURL`。
6. `使用说明.txt`（`buildReadme`）、只读 `admin.html`（`buildAdminNotice`，内联 CSS 的提示页）、`启动浏览.bat`（`buildLauncherBat`，找 8080-8099 空闲端口）。
7. `zip.generateAsync({type:'blob', compression:'DEFLATE', level:1})` → 返回 blob；`admin.js` 的 `buildStaticSite()` 负责下载（`<a download>`）并保存 `state.buildResult` 供「重新下载」。

静态包内 `store.js` 的 `STATIC` 分支：`staticSettings()` / `staticApi.listDocs()` / `staticGetFileBlob()`。`data/files/*.js` 是**按需**通过动态 `<script>` 加载（`window.__JXCGA_FILES__` 累加）。

---

## 7. 主题与样式

- `common.css`：CSS 变量（`--brand` `--brand-dark` `--gold` `--line` `--muted` `--text-soft` `--success` `--shadow-lg` …）、`.hidden`、`.toast-wrap`、`.modal`、`.badge*`、按钮基类。
- `site.css`：`body[data-theme="royal|azure|jade|ink"]` 覆盖主题变量（`--t-primary` 等）；`.site-navbar(.scrolled)`、`.hero*`、`.home-*`、`.zone-section`、`.zcard/.zlist-*/.zlink-*`、`.single-*`、`.rich-content`、`.site-footer`、`.back-top`、`.lightbox`；响应式断点 1100 / 860 / 600 附近。
- `admin.css`：后台布局 `.admin-shell/.a-sidebar/.a-main`、`.a-view`、`.panel*`、`.template-grid`、`.hs-toggle`、`.zone-card/.zrow`、`.texts-form/.tgroup/.tfield*`、`.page-card*` 等；媒体查询 1080 / 860 / 720 / 600。
- 颜色/圆角/阴影尽量复用变量，不要在 JS 里写死颜色（主题卡片色除外：`admin.js` `TEMPLATE_COLORS`）。

---

## 8. 扩展步骤（checklist）

### 8.1 给前台加一条可编辑文案

1. `store.js` `defaultTexts()` 加 `key: '默认文字'`（放对应组）。
2. `admin.js` `TEXTS_SCHEMA` 对应组的 `fields` 加 `{ key:'key', label:'中文标签', w:2 }`（长文本 `type:'area'`）。
3. 前台 HTML 元素加 `id`（若原来没有），保留原文字做无 JS 兜底。
4. `site.js` 对应渲染处 `setText('id', tv(tx,'key','默认文字'))` 或模板字符串里 `esc(tv(tx,'key','默认文字'))`。
5. 刷新 → 后台「前台文案」应出现新字段并能保存；前台显示默认值；改值后刷新生效。
6. （如需）`docs/ARCHITECTURE.md` §2.4 表里补上键名。

### 8.2 新增一个首页版块（可开关）

`index.html` 加 `<section class="section" id="xxx">…</section>` → `site.css` 写样式 → `store.js` `defaultHomeSections()` 加 `xxx:true` → `site.js` `applyHomeSections()` 的映射数组加 `['xxx','xxx']` 并在 `applyHomeSettings` 调渲染函数 → `admin.html` `#homeSectionToggles` 加一个 `.hs-toggle[data-hs="xxx"]` → `docs`。

### 8.3 新增前台页面

新 HTML（参考 `reports.html` 的 head/脚本顺序：bootstrap → aos → sha256 → store → site）→ `site.js` `init()` 增加 `else if (page==='xxx')` 分支与 `refreshAll()` 同步分支 → `shell-manifest.js` 追加 → `zip-export.js` 的 `injectDataScript` 判断里加文件名 → `docs`。

### 8.4 新增后台视图

见 `AGENTS.md` §5。

---

## 9. 已知限制

- 后台密码校验纯前端（`sha256Hex` 对比 IndexedDB 里的哈希），只防误入不防攻击者；不要把后台暴露在无保护的公网。
- IndexedDB 存文档 Blob：单文件建议 ≤100MB（浏览器配额与 IndexedDB 事务性能限制）。
- `docx-preview` 对复杂 Word 排版（分栏、文本框、公式）还原有限；PDF.js 对加密 PDF 会提示密码。
- 静态包内文档以 dataURL 内嵌（base64 约 +33%），文档多时 ZIP 会变大；无分页加载。
- `AOS` `once:true`：同一元素只动画一次。
