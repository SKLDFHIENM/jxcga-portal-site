# 验证记录（docs/VERIFICATION.md）

本仓库没有内建自动化测试；验证是用 **Puppeteer 驱动本机 Chrome（无头）** 对 `http://127.0.0.1:8765/` 做**真实鼠标点击 + 键盘输入**完成的，截图与逐步骤结果都存档在 [`验证截图/`](../验证截图/) 里。

- 图文报告（浏览器打开）：[`验证截图/点击验证报告.html`](../验证截图/点击验证报告.html)
- 原始记录：[`验证截图/点击验证记录.json`](../验证截图/点击验证记录.json)（29 步，`errs: []`）
- 截图：24 张 1440×900 PNG（`验证截图/*.png`）

---

## 1. 真实点击验证（29 步，0 报错）

环境：Windows · Google Chrome（`C:\Program Files\Google\Chrome\Application\chrome.exe`）· puppeteer-core 23 · 本地静态服务器 `python -m http.server 8765`（项目根目录）。后台与前台在**同一个浏览器进程**里（共享同一份 IndexedDB `jxcga-db`），模拟"后台改完 → 前台刷新即见"。

| 步 | 操作（真实 click / 键入） | 页面实际结果（实时读取） | 截图 |
|---|---|---|---|
| 01 | 打开 `admin.html` | 显示登录页 | `01_后台登录页.png` |
| 02 | 点击密码框 → 键入密码 → 点击「登 录」 | 进入后台「文档管理」空态 | `02_点击登录_进入文档管理.png` |
| 03 | 点击空态按钮「载入示例」 | `#statTotal` = 2（PDF + DOCX） | `03_点击载入示例_文档列表2篇.png` |
| 04 | 点击左侧「首页分区」 | 视图切换；`#textsForm` 11 组 / 81 项 | `04_点击首页分区_前台文案面板.png` |
| 05 | 点 `#tx_noticesTitle` → Ctrl+A → 键入「通知与公告」 | 输入框值 = 通知与公告 | `05_点击输入_通知公告标题改通知与公告.png` |
| 06 | 键入 `reportsTitleEm=合集`、`ctaTitle=查阅全部成果报告` | 值回读一致 | — |
| 07 | 点 `#tx_heroBadges` 文本域 → 键入两行 `bi-file-earmark-pdf \| PDF 原版` / `bi-phone \| 手机自适应` | 文本域两行 | `06_输入横幅徽标_文本域两行.png` |
| 08 | 键入 `pageQuickTitle=常用入口`，`#tx_pageQuickLinks` 文本域两行 | 文本域两行 | `07_输入单页快捷入口_文本域两行.png` |
| 09 | 依次键入 7 个字段：`listTitle=成果报告库`、`listAllLabel=全部报告`、`listSearchPlaceholder=输入关键词搜索…`、`listEmptyTitle=还没有发布报告`、`page404Title=页面走丢了`、`page404Btn=回到首页`、`footerTech=离线可用 · 全静态` | 全部回读一致 | — |
| 10 | 点击「保存前台文案」 | 绿色 toast「前台文案已保存，刷新前台即可查看」；`settings.texts` 写入（徽标 2 条、快捷入口 2 条、…） | `08_点击保存前台文案_绿色提示.png` |
| 11 | 新标签打开 `index.html` | 横幅徽标只剩「PDF 原版」「手机自适应」 | `09_前台首页_保存后顶部.png` |
| 12 | 滚到「成果报告精选」 | 标题「成果报告 合集」，2 张卡片 | `10_首页成果报告精选_改后.png` |
| 13 | 滚到「通知公告」 | 标题「通知与公告」，3 条公告 | `11_首页通知公告_改后.png` |
| 14 | 滚到底部引导 | 主标题「查阅全部成果报告」 | `12_首页底部引导_改后.png` |
| 15 | 滚到页脚 | 技术说明「离线可用 · 全静态」（与 12 同屏） | `13_首页页脚_改后.png` |
| 16 | 点击首页 PDF 报告卡片标题 | 跳 `viewer.html?id=doc-…`；PDF.js 渲染 canvas=1；标题「教学成果奖成果总结报告（PDF 示例）」；目录 8 章 / 1-3 页 / 144% | `14_点击报告卡片_在线浏览PDF.png` |
| 17 | 打开 `reports.html` | 大标题「成果报告库」、`document.title`「成果报告库 · 2026年教学成果奖」、分类 `["全部报告","成果总结报告","成果支撑材料","其他材料"]`、搜索提示「输入关键词搜索…」、卡片 2 | `15_列表页_改后顶部.png` |
| 18 | 点击分类「成果总结报告」 | 高亮=成果总结报告；卡片 2；结果提示「分类：成果总结报告」 | `16_点击分类纯_筛选结果.png` |
| 19 | 点击「全部报告」→ 点击搜索框键入「示例」 | 关键词=示例；卡片 2；结果提示「全部分类 · 关键词：示例」 | `17_点击搜索框输入示例_实时筛选.png` |
| 20 | 搜索框键入「不存在的关键词xyz」 | 空态显示；标题「没有找到匹配的报告」；说明「请尝试更换关键词，或切换其他分类查看。」 | `18_列表页_搜索无结果空态.png` |
| 21 | 清空搜索 → 排序选「日期最新」 | 结果提示「全部分类已按所选方式排序」 | — |
| 22 | 打开 `page.html?p=intro` | 侧栏标题「常用入口」；快捷入口 `成果报告→reports.html`、`回到首页→index.html` | `19_单页_改后_常用入口.png` |
| 23 | 点击单页侧栏「组织机构」 | 跳 `page.html?p=org`；大标题「组织机构」；侧栏高亮跟随 | `20_点击侧栏栏目_组织机构.png` |
| 24 | 打开 `page.html?p=zzz` | 面包屑「页面不存在」；大标题「页面走丢了」；正文「没有找到这个页面」；按钮「回到首页」 | `21_404页面_改后.png` |
| 25 | 点击顶部导航「成果奖简介」 | 跳 `page.html?p=intro`；大标题「成果奖简介」 | `22_点击顶部导航_成果奖简介.png` |
| 26 | 回首页点击 Hero 主按钮「浏览成果报告」 | 跳 `/reports.html` | — |
| 27 | 点击「恢复默认」 | 弹出确认框「恢复默认前台文案」 | `23_点击恢复默认_确认弹窗.png` |
| 28 | 点击确认框「确定」 | toast「已恢复默认前台文案，刷新前台即可查看」；`texts.noticesTitle=通知公告`；表单回填「通知公告」；徽标 3 条 | `24_点击确定_已恢复默认提示.png` |
| 29 | 刷新前台 `index.html` | 标题回「通知公告」；徽标 3 个；报告版块「成果报告 精选」 | `25_前台恢复默认_通知公告.png` |

结论：`console.error` / `pageerror` 全程 0 条；所有点击均命中预期元素并产生预期状态变化。

---

## 2. 静态发布包验证

用后台「静态发布 → 一键生成」实际下载 ZIP（文件名 `教学成果奖-静态站点-YYYYMMDD-HHMM.zip`，约 2.65 MB / 2 篇示例文档），解压后分别用 **HTTP（`python -m http.server 8766`）** 与 **`file://`** 两种方式打开验证。

### 2.1 默认数据（`static5`，默认文案）

| 页面 | HTTP 模式结果 | `file://` 模式 |
|---|---|---|
| `index.html` | `window.__JXCGA_STATIC__` 存在；简介显示；4 个分区（`zone-categories/zone-policies/zone-dynamics/zone-guide`）；卡片 7 / 列表 4 / 快捷入口 6；文档卡 2；公告 3；**无「篇数统计」**；`adminLink` 隐藏；`overflowX=0` | 同左，无报错 |
| `page.html?p=intro` | 标题、正文、侧栏 6 项、上一篇/下一篇、导航高亮正常；`overflowX=0` | 同左 |
| `page.html?p=zzz` | `.rich-notfound` 出现，侧栏 6 项 | 同左 |
| `reports.html` | 卡片 2；分类 pill 4 个；`resultLine`=「全部分类」；无统计元素；`overflowX=0` | 同左 |
| `viewer.html?id=<PDF>` | PDF.js 渲染 canvas=1；无错误卡 | 同左 |
| `admin.html` | 是生成的只读提示页（无登录表单） | 同左 |
| 390×844 移动端 | 首页 4 分区、`overflowX=0`；单页 6 项、`overflowX=0` | — |

两模式 `console.error`、`pageerror`、`requestfailed`、HTTP ≥400 均为 0。

### 2.2 改过前台文案后打包（`static6`）

在后台把 `noticesTitle=通知与公告·静态`、`reportsTitleEm=合集`、`ctaTitle=查阅全部成果报告`、`pageQuickTitle=常用入口`、`pageQuickLinks` 改两行、`heroBadges` 改两行、`listTitle=成果报告库·静态` 后保存 → 重新打包 → 解压 HTTP 验证：

- 首页：通知版块标题「通知与公告·静态」、报告标题「成果报告 合集」、CTA「查阅全部成果报告」、徽标 2 个；`adminLink` 与 `homeEmptyAdmin` 隐藏；
- 列表页：`document.title`「成果报告库·静态 · 2026年教学成果奖」、H1「成果报告库·静态」、卡片 2、`emptyAdminBtn` 隐藏；
- 单页：侧栏「常用入口」2 项；底部「上一篇：成果奖简介 / 下一篇：评审办法」；
- 404：标题「页面不存在或已隐藏」、按钮「返回首页」；
- `data/site-data.js` 里 `settings.texts` 共 81 键，`settings.zones` 4 个；console 报错 0。

→ 结论：`settings.texts` 会随 `settings` 进入静态包，**改文案 → 重新打包 → 静态站生效**。

### 2.3 其它已覆盖的回归点（同一轮）

- `node --check` 通过：`store.js`、`site.js`、`admin.js`、`zip-export.js`、`viewer.js`。
- `site.js` 引用的 90 个 DOM id 在三张 HTML 中均存在；`admin.html` 无重复 id。
- 默认态下首页 / 列表 / 单页 / 404 的文案与改版前一致（`smoke7` 快照）。
- 后台登录连点 4 次均 < 400ms 进入（`handleLogin` 等待 `Store.ready()` 的竞态修复后）。

---

## 3. 如何复验（手工 / 新脚本）

1. 在项目根目录起服务：`python -m http.server 8765 --bind 127.0.0.1`。
2. 用任意浏览器自动化（Puppeteer / Playwright）打开 `http://127.0.0.1:8765/admin.html`：
   - 输入密码（`store.js` 的 `DEFAULT_PASSWORD`）→ 点 `#loginSubmit` → 等 `#appView` 可见；
   - 点 `#btnEmptyDemo` 载入示例；点 `.a-nav-item[data-view="home"]`；
   - 对 `#textsForm [data-text-key="<key>"]` 的元素 `click()` → Ctrl+A → 输入新值 → 点 `#btnSaveTexts` → 断言 `#toastWrap .toast` 文本包含「前台文案已保存」；
   - 同浏览器新开 `index.html` / `reports.html` / `page.html?p=intro` / `page.html?p=zzz` 断言对应元素文本已变；
   - 回后台点 `#btnResetTexts` → `#confirmOk` → 断言恢复默认。
3. 静态包：后台点 `.a-nav-item[data-view="publish"]` → `#btnBuildStatic` → 等 `#publishResult` 可见 → 在下载目录取最新 ZIP → 解压 → `python -m http.server 8766`（cwd=解压目录）→ 浏览器打开 `http://127.0.0.1:8766/index.html` 与 `file:///…/index.html` 检查 console 无错误、`overflowX===0`。
4. 注意：每次 `puppeteer.launch` 都是全新 profile → IndexedDB 为空（默认数据 + 0 篇文档），正好用来验证默认态。
