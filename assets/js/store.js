/* 教学成果奖 · 数据层
 * 模式一（默认）：IndexedDB 本地数据库（后台可增删改）
 * 模式二（全静态发布）：页面预先加载 data/site-data.js（window.__JXCGA_STATIC__），只读浏览，离线可用
 *
 * docs  : 文档元数据 { id, title, category, author, date, summary, fileName, fileType, fileSize, order, visible, createdAt, updatedAt }
 * files : 文件内容   { id, blob }
 * meta  : 站点设置   { key: 'settings', value: {...} }
 */
(function (global) {
  'use strict';

  var DB_NAME = 'jxcga-db';
  var DB_VERSION = 1;
  var DEFAULT_CATEGORIES = ['成果总结报告', '成果支撑材料', '其他材料'];
  var DEFAULT_PASSWORD = 'admin123';

  var dbPromise = null;
  var listeners = new Set();
  var channel = null;
  try { channel = ('BroadcastChannel' in global) ? new BroadcastChannel('jxcga-sync') : null; } catch (e) { channel = null; }
  if (channel) channel.onmessage = function (ev) { emit(ev.data); };

  function emit(msg) {
    listeners.forEach(function (fn) { try { fn(msg); } catch (e) { /* ignore */ } });
  }
  function notify(type) {
    var msg = { type: type, at: Date.now() };
    emit(msg);
    if (channel) { try { channel.postMessage(msg); } catch (e) { /* ignore */ } }
  }

  /* ---------- IndexedDB 基础 ---------- */
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!('indexedDB' in global)) {
        reject(new Error('当前浏览器不支持 IndexedDB，无法保存文档。请使用 Chrome / Edge 浏览器，并通过本地服务器访问。'));
        return;
      }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains('docs')) db.createObjectStore('docs', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('打开本地数据库失败')); };
      req.onblocked = function () { reject(new Error('数据库被其他页面占用，请关闭其他标签页后重试。')); };
    });
    dbPromise.catch(function () { dbPromise = null; });
    return dbPromise;
  }
  function txDone(tx) {
    return new Promise(function (resolve, reject) {
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error || new Error('数据库事务失败')); };
      tx.onabort = function () { reject(tx.error || new Error('数据库事务被中止')); };
    });
  }
  function reqResult(request) {
    return new Promise(function (resolve, reject) {
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error); };
    });
  }
  async function getRecord(store, key) {
    var db = await openDB();
    return reqResult(db.transaction(store, 'readonly').objectStore(store).get(key));
  }
  async function getAllRecords(store) {
    var db = await openDB();
    return reqResult(db.transaction(store, 'readonly').objectStore(store).getAll());
  }
  async function putRecord(store, value) {
    var db = await openDB();
    var tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    await txDone(tx);
    return value;
  }
  async function deleteRecord(store, key) {
    var db = await openDB();
    var tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
    await txDone(tx);
  }

  /* ---------- 工具 ---------- */
  function uid(prefix) {
    return (prefix || 'doc') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }
  function staticFileId(id) {
    return String(id == null ? '' : id).replace(/[^A-Za-z0-9_-]/g, '_');
  }
  function blobToDataURL(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(reader.error || new Error('读取文件失败')); };
      reader.readAsDataURL(blob);
    });
  }
  function dataURLToBlob(dataURL) {
    var parts = String(dataURL).split(',');
    var head = parts[0] || '';
    var body = parts[1] || '';
    var mimeMatch = /data:([^;]+)/.exec(head);
    var mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    var isBase64 = /;base64/i.test(head);
    var binary = isBase64 ? atob(body) : decodeURIComponent(body);
    var len = binary.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }
  function sortDocs(docs) {
    return docs.slice().sort(function (a, b) {
      var ao = Number(a.order) || 0;
      var bo = Number(b.order) || 0;
      if (ao !== bo) return ao - bo;
      var d = String(b.date || '').localeCompare(String(a.date || ''));
      if (d !== 0) return d;
      return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
    });
  }

  /* ---------- 默认站点设置（v4：首页分区 / 单页 / 简介） ---------- */
  function defaultMenus() {
    return [
      { id: 'menu-home', name: '首页', link: 'index.html', visible: true },
      { id: 'menu-intro', name: '成果奖简介', link: 'page.html?p=intro', visible: true },
      { id: 'menu-reports', name: '成果报告', link: 'reports.html', visible: true },
      { id: 'menu-guide', name: '申报指南', link: 'page.html?p=guide', visible: true },
      { id: 'menu-contact', name: '联系我们', link: 'page.html?p=contact', visible: true }
    ];
  }
  function defaultNotices() {
    return [
      { id: 'notice-1', title: '关于开展 2026 年教学成果奖评选工作的通知', date: '2026-06-18', link: '' },
      { id: 'notice-2', title: '2026 年教学成果奖申报材料填报说明', date: '2026-06-25', link: '' },
      { id: 'notice-3', title: '教学成果奖成果总结报告公开展示公告', date: '2026-07-01', link: '' }
    ];
  }
  function defaultHomeSections() {
    return { intro: true, reports: true, notices: true, gallery: true, cta: true };
  }
  function defaultIntro() {
    return {
      eyebrow: 'About the Award',
      title: '国家教学成果奖简介',
      text: '国家教学成果奖是国家设立的教育教学研究和实践领域最高奖，由教育部主办，每四年评审一次，旨在奖励在教育教学研究和实践领域取得显著成果的集体和个人，激励广大教育工作者积极开展教育教学改革，不断提高教育教学质量。\n教学成果是指反映教育教学规律，具有独创性、新颖性、实用性，对提高教学水平和教育质量、实现培养目标产生明显效果的教育教学方案。',
      bullets: [
        '国家教育教学研究和实践领域的最高奖',
        '每四年评审一次，设特等奖、一等奖、二等奖',
        '2026 年设基础教育、职业教育、高等教育（本科）、高等教育（研究生）四个大类'
      ],
      image: '',
      buttonText: '查看完整简介',
      buttonLink: 'page.html?p=intro'
    };
  }
  // 前台全部固定文案（后台「前台文案」中可逐项修改）
  function defaultTexts() {
    return {
      /* 通用元素（所有页面） */
      adminLabel: '后台管理',
      crumbHome: '首页',
      homeTitleSuffix: '首页',
      footerNavTitle: '快速导航',
      footerContactTitle: '联系我们',
      footerTech: 'HTML5 · PDF.js · docx-preview · 支持离线运行',

      /* 首页 · 顶部横幅 */
      heroBadges: [
        { icon: 'bi-file-earmark-pdf', text: 'PDF 原版渲染' },
        { icon: 'bi-file-earmark-word', text: 'Word 在线还原' },
        { icon: 'bi-phone', text: '手机 / 平板自适应' }
      ],
      heroFloatAIcon: 'bi-patch-check-fill', heroFloatATitle: '在线原版浏览', heroFloatASub: 'PDF · Word 即点即看',
      heroFloatBIcon: 'bi-phone-fill', heroFloatBTitle: '全端自适应', heroFloatBSub: '手机 · 平板 · 大屏',

      /* 首页 · 简介默认主视觉（未上传简介配图时显示） */
      introVisualTitle: '教学成果奖',
      introVisualEn: 'TEACHING ACHIEVEMENT AWARDS',
      introVisualTags: '四年一评|最高荣誉',

      /* 首页 · 成果报告精选 */
      reportsEyebrow: 'Featured Reports',
      reportsTitle: '成果报告',
      reportsTitleEm: '精选',
      reportsSubtitle: '汇聚教学改革与育人实践成果，点击即可在线原版阅读',
      reportsMoreText: '查看全部报告',
      reportsMoreLink: 'reports.html',
      reportsEmptyTitle: '暂未发布成果报告',
      reportsEmptyText: '管理员可进入后台管理上传 PDF / Word 文档，发布后将在此展示。',
      reportsEmptyBtn: '进入后台管理',

      /* 首页 · 通知公告 */
      noticesEyebrow: 'Notices',
      noticesTitle: '通知公告',
      noticesSubtitle: '教学成果奖评选、申报与展示工作的最新动态',
      noticesEmpty: '暂无通知公告',
      noticeDatePrefix: '发布日期：',
      noticeNoDateText: '通知公告',
      noticeBadgeDefault: '公告',

      /* 首页 · 成果风采 */
      galleryEyebrow: 'Gallery',
      galleryTitle: '成果风采',
      gallerySubtitle: '记录教学改革与成果建设的精彩瞬间',

      /* 首页 · 底部引导（CTA） */
      ctaKicker: 'Reports Library',
      ctaTitle: '查阅完整成果报告库',
      ctaSubtitle: '支持分类筛选、关键词检索，PDF 与 Word 文档在线原版浏览',
      ctaButton: '进入报告库',
      ctaLink: 'reports.html',

      /* 首页 · 自定义栏目分区 */
      zoneEmptyText: '该栏目暂无内容，可在后台「首页分区」中添加',

      /* 文档卡片兜底文字（文档未填写对应字段时显示） */
      docUntitled: '未命名文档',
      docUncategorized: '未分类',
      docSummaryEmpty: '点击在线查看原版文档内容。',
      docAuthorDefault: '教学成果奖评审办公室',
      docReadBtn: '在线浏览',

      /* 成果报告列表页 */
      listCrumb: '成果报告',
      listTitle: '成果报告',
      listSubtitle: '',
      listSearchPlaceholder: '搜索报告标题、作者或摘要…',
      listAllLabel: '全部',
      listSortDefault: '默认排序',
      listSortDateDesc: '日期最新',
      listSortDateAsc: '日期最早',
      listSortTitle: '按标题排序',
      listResultAll: '全部分类',
      listResultCatPrefix: '分类：',
      listResultKwPrefix: '关键词：',
      listSortedHint: '已按所选方式排序',
      listEmptyTitle: '暂无可查阅的成果报告',
      listEmptyText: '管理员可进入后台管理上传 PDF / Word 文档，文档发布后会显示在这里。',
      listEmptyTextStatic: '本静态站点尚未发布成果报告。',
      listEmptyBtn: '进入后台管理',
      listNoMatchTitle: '没有找到匹配的报告',
      listNoMatchTextKw: '请尝试更换关键词，或切换其他分类查看。',
      listNoMatchTextCat: '该分类下暂无已发布的文档。',

      /* 单页（page.html） */
      pageSideTitle: '栏目导航',
      pageQuickTitle: '快捷入口',
      pageQuickLinks: [
        { icon: 'bi-journal-bookmark', text: '成果报告', link: 'reports.html' },
        { icon: 'bi-megaphone', text: '通知公告', link: 'index.html#notices' },
        { icon: 'bi-stars', text: '报告精选', link: 'index.html#reports' },
        { icon: 'bi-house-door', text: '返回首页', link: 'index.html' }
      ],
      pageSideEmpty: '暂无可展示的栏目',
      pagePrevPrefix: '上一篇：',
      pageNextPrefix: '下一篇：',
      pageFirstText: '已是第一篇',
      pageLastText: '已是最后一篇',
      pageEmptyContent: '暂无内容',
      page404Crumb: '页面不存在',
      page404Title: '页面不存在或已隐藏',
      page404Text: '您访问的页面可能已被移除，请从右侧（下方）栏目导航中重新选择。',
      page404Heading: '没有找到这个页面',
      page404Desc: '链接可能已失效，或该单页已在后台被隐藏、删除。',
      page404Btn: '返回首页'
    };
  }
  function defaultZones() {
    return [
      {
        id: 'zone-categories', name: '奖励类别', eyebrow: 'Award Categories',
        subtitle: '2026 年国家教学成果奖设基础教育、职业教育、高等教育（本科）、高等教育（研究生）四个大类',
        layout: 'cards', visible: true,
        items: [
          { id: 'zc-1', title: '基础教育', tag: '四大类别', date: '', summary: '面向幼儿园、普通中小学、特殊教育学校等基础教育阶段的教育教学成果。', link: 'page.html?p=intro', icon: '' },
          { id: 'zc-2', title: '职业教育', tag: '四大类别', date: '', summary: '面向中等职业学校、高等职业院校及职业本科等职业教育领域的教育教学成果。', link: 'page.html?p=intro', icon: '' },
          { id: 'zc-3', title: '高等教育（本科）', tag: '四大类别', date: '', summary: '面向普通本科高校在人才培养、课程建设、实践教学、创新创业教育等方面的成果。', link: 'page.html?p=intro', icon: '' },
          { id: 'zc-4', title: '高等教育（研究生）', tag: '四大类别', date: '', summary: '面向研究生教育教学改革、导师队伍建设与高层次人才培养的实践成果。', link: 'page.html?p=intro', icon: '' }
        ]
      },
      {
        id: 'zone-policies', name: '政策文件', eyebrow: 'Policies & Regulations',
        subtitle: '教学成果奖励相关法规、通知与评审工作文件',
        layout: 'list', visible: true,
        items: [
          { id: 'zp-1', title: '教学成果奖励条例', date: '1994-03-14', tag: '法规', summary: '', link: '', icon: '' },
          { id: 'zp-2', title: '教育部关于开展 2026 年国家教学成果奖评审工作的通知', date: '2026-05-28', tag: '通知', summary: '', link: 'page.html?p=rules', icon: '' },
          { id: 'zp-3', title: '2026 年国家教学成果奖评审工作实施细则', date: '2026-06-12', tag: '细则', summary: '', link: 'page.html?p=rules', icon: '' },
          { id: 'zp-4', title: '2026 年国家教学成果奖申报材料填报说明', date: '2026-06-20', tag: '指南', summary: '', link: 'page.html?p=guide', icon: '' }
        ]
      },
      {
        id: 'zone-dynamics', name: '评审动态', eyebrow: 'News & Updates',
        subtitle: '评审工作进展、公示公告与重要活动',
        layout: 'cards', visible: true,
        items: [
          { id: 'zd-1', title: '2026 年国家教学成果奖评审工作全面启动', tag: '工作动态', date: '2026-06-01', summary: '教育部部署 2026 年国家教学成果奖评审工作，明确四大类别奖项设置、申报推荐与评审程序。', link: '', icon: '' },
          { id: 'zd-2', title: '四类评审委员会组织开展网络评审与会议评审', tag: '评审进展', date: '2026-08-18', summary: '各评审委员会依据评审标准对通过资格审查的成果进行评议，并开展考察复核工作。', link: '', icon: '' },
          { id: 'zd-3', title: '2026 年国家教学成果奖拟获奖成果公示', tag: '公示公告', date: '2026-10-20', summary: '拟获奖成果名单向社会公示，接受社会各界监督，公示期内按程序受理异议。', link: '', icon: '' }
        ]
      },
      {
        id: 'zone-guide', name: '申报指南', eyebrow: 'Application Guide',
        subtitle: '申报条件、材料要求、评审办法与常见问题，一文速查',
        layout: 'links', visible: true,
        items: [
          { id: 'zg-1', title: '申报条件', tag: '', date: '', summary: '申报范围与基本要求', link: 'page.html?p=guide', icon: 'bi-ui-checks-grid' },
          { id: 'zg-2', title: '材料要求', tag: '', date: '', summary: '申报书、总结报告与支撑材料', link: 'page.html?p=guide', icon: 'bi-folder2-open' },
          { id: 'zg-3', title: '评审办法', tag: '', date: '', summary: '评审原则、程序与异议处理', link: 'page.html?p=rules', icon: 'bi-clipboard2-check' },
          { id: 'zg-4', title: '常见问题', tag: '', date: '', summary: '申报评审高频问题解答', link: 'page.html?p=faq', icon: 'bi-patch-question' },
          { id: 'zg-5', title: '在线查阅成果', tag: '', date: '', summary: 'PDF / Word 报告在线原版阅读', link: 'reports.html', icon: 'bi-journal-bookmark' },
          { id: 'zg-6', title: '联系我们', tag: '', date: '', summary: '联系方式与办公时间', link: 'page.html?p=contact', icon: 'bi-headset' }
        ]
      }
    ];
  }
  function defaultPages() {
    return [
      {
        id: 'page-intro', slug: 'intro', title: '成果奖简介',
        subtitle: '国家设立的教育教学研究和实践领域最高奖',
        icon: 'bi-award', date: '2026-07-01', source: '教学成果奖评审办公室', visible: true, order: 10,
        summary: '国家教学成果奖每四年评审一次，是教育教学研究和实践领域的最高荣誉。',
        content: [
          '## 奖项概况',
          '国家教学成果奖是国家设立的教育教学研究和实践领域最高奖，由教育部主办，每四年评审一次，旨在奖励在教育教学研究和实践领域取得显著成果的集体和个人，激励广大教育工作者积极开展教育教学改革，不断提高教育教学质量。',
          '',
          '## 奖项沿革',
          '1994 年，国务院颁布《教学成果奖励条例》，标志着教学成果奖励工作进入制度化、规范化轨道。经过多年发展，国家教学成果奖的覆盖面、权威性和社会影响力不断提升，已成为检验教育教学改革成效、展示育人成果的重要平台。',
          '',
          '## 奖励范围',
          '教学成果是指反映教育教学规律，具有独创性、新颖性、实用性，对提高教学水平和教育质量、实现培养目标产生明显效果的教育教学方案。基础教育、职业教育、高等教育（本科）、高等教育（研究生）等各级各类教育教学成果均可按规定申报。',
          '',
          '## 奖项设置',
          '2026 年国家教学成果奖设特等奖、一等奖、二等奖，共 2000 项，涵盖基础教育、职业教育、高等教育（本科）、高等教育（研究生）四个大类。获奖成果由教育部颁发证书、奖章和奖金。',
          '',
          '## 评审原则',
          '评审工作坚持立德树人、突出实绩，坚持公开、公平、公正，坚持质量导向、宁缺毋滥，主动接受社会监督。评审按照申报推荐、资格审查、网络评审、会议评审、考察复核、公示公布等程序组织实施。',
          '',
          '## 重要意义',
          '开展国家教学成果奖评审，是深化教育教学改革、推动教育高质量发展的重要举措。通过总结、凝练、推广优秀教学成果，充分发挥其示范引领和辐射带动作用，为加快建设教育强国、办好人民满意的教育提供有力支撑。'
        ].join('\n')
      },
      {
        id: 'page-org', slug: 'org', title: '组织机构',
        subtitle: '领导小组、评审委员会与日常办事机构',
        icon: 'bi-diagram-3', date: '2026-07-01', source: '教学成果奖评审办公室', visible: true, order: 20,
        summary: '了解国家教学成果奖评审的组织领导体系与各评审委员会的职责分工。',
        content: [
          '## 奖励工作领导小组',
          '教育部成立国家教学成果奖励工作领导小组，负责评审工作的组织领导、统筹协调和重大事项决策。领导小组办公室设在教育部教师工作司，承担评审的日常工作。',
          '',
          '## 评审委员会',
          '按照基础教育、职业教育、高等教育（本科）、高等教育（研究生）四个大类，分别设立评审委员会。各评审委员会秘书处设在相关司局，负责组织本类别的网络评审、会议评审、考察复核等工作。',
          '',
          '## 评审专家',
          '评审专家从专家库中遴选产生，实行回避制度和保密制度。评审专家依据评审标准，独立、客观、公正地开展评审工作，并对评审意见负责。',
          '',
          '## 监督与异议处理',
          '评审工作接受纪检监察部门和社会各界的监督。评审结果公示期内，任何单位和个人如对公示成果有异议，可按程序向相应评审委员会秘书处提出，评审委员会应及时核查并作出处理。',
          '',
          '## 日常办事机构',
          '评审工作办公室负责申报咨询、材料受理、评审组织协调、结果公布及宣传展示等具体事务。'
        ].join('\n')
      },
      {
        id: 'page-rules', slug: 'rules', title: '评审办法',
        subtitle: '评审原则、申报条件、评审程序与异议处理',
        icon: 'bi-clipboard2-check', date: '2026-07-01', source: '教学成果奖评审办公室', visible: true, order: 30,
        summary: '评审坚持质量导向、宁缺毋滥，按照申报推荐、资格审查、网络评审、会议评审、考察复核、公示公布等程序组织实施。',
        content: [
          '## 评审原则',
          '坚持立德树人、突出教育教学实绩，坚持公开、公平、公正，坚持质量导向、宁缺毋滥，确保评审结果经得起检验。',
          '',
          '## 申报条件',
          '申报的教学成果须符合教育教学规律，具有独创性、新颖性、实用性，对提高教学水平和教育质量、实现培养目标产生明显效果；一般应经过不少于 2 年的教育教学实践检验，申报特等奖、一等奖的成果检验时间要求更长，具体以当年评审通知为准。',
          '',
          '## 评审程序',
          '1. 申报推荐：申报单位（个人）按要求填报申报材料，经推荐单位审核、公示后择优推荐。',
          '2. 资格审查：评审委员会秘书处对申报材料进行资格审查，审查结果按程序公布。',
          '3. 网络评审：组织专家通过网络对通过资格审查的成果进行评审。',
          '4. 会议评审：评审委员会结合网络评审意见进行会议评议，形成评审意见。',
          '5. 考察复核：对拟获奖成果开展实地考察或复核，重点核实成果的真实性、实践效果和推广价值。',
          '6. 公示公布：拟获奖成果名单向社会公示，公示无异议后按程序报批公布。',
          '',
          '## 评审标准',
          '重点考察成果的育人导向、问题针对性、创新性、实践成效和示范推广价值，注重教育教学改革的实际贡献和人才培养质量的提升。',
          '',
          '## 异议处理',
          '任何单位和个人对公示成果持有异议，可在公示期内以书面形式向相应评审委员会秘书处提出，并提供必要的证明材料。提出异议者须署真实姓名和联系方式，匿名异议不予受理。',
          '',
          '## 纪律要求',
          '申报单位、推荐单位和评审专家须严格遵守评审工作纪律。对弄虚作假、徇私舞弊等行为，一经查实取消参评资格并按规定处理。'
        ].join('\n')
      },
      {
        id: 'page-guide', slug: 'guide', title: '申报指南',
        subtitle: '申报方式、申报材料、材料要求与时间安排',
        icon: 'bi-signpost-2', date: '2026-07-01', source: '教学成果奖评审办公室', visible: true, order: 40,
        summary: '2026 年国家教学成果奖通过全国教师管理信息系统进行网上申报，申报时间为 2026 年 5 月 29 日至 7 月 10 日。',
        content: [
          '## 申报方式',
          '2026 年国家教学成果奖通过全国教师管理信息系统进行网上申报，申报入口位于“专项业务—教学成果奖”模块，申报时间为 2026 年 5 月 29 日至 7 月 10 日。',
          '',
          '## 申报材料',
          '- 教学成果奖申报书',
          '- 教学成果总结报告',
          '- 教学成果应用及效果证明材料',
          '- 教学成果支撑材料（获奖情况、媒体报道、推广应用成效等）',
          '',
          '## 材料要求',
          '申报材料应真实、准确、完整，能够客观反映成果的主要内容、创新点和实践效果。主要申报材料须同时提供纸质版和电子文档，具体份数、装订与格式要求以当年评审通知为准。',
          '',
          '## 推荐与审核',
          '申报成果须经所在单位审核并公示，由推荐单位择优推荐。推荐单位对申报材料的真实性、准确性负责。',
          '',
          '## 时间安排',
          '- 网上申报：2026 年 5 月 29 日至 7 月 10 日',
          '- 资格审查：申报结束后按程序进行，审查结果通过官方渠道公布',
          '- 成果评选：资格审查通过后组织开展网络评审、会议评审、考察与复审',
          '- 公示公布：拟获奖成果公示无异议后按程序公布',
          '',
          '## 温馨提示',
          '请申报人提前准备好成果总结报告及支撑材料电子版，如实填写成果完成人、完成单位等信息；网上申报系统关闭后不再补报。'
        ].join('\n')
      },
      {
        id: 'page-faq', slug: 'faq', title: '常见问题',
        subtitle: '申报与评审高频问题解答',
        icon: 'bi-patch-question', date: '2026-07-01', source: '教学成果奖评审办公室', visible: true, order: 50,
        summary: '什么是教学成果？多久评审一次？如何网上申报？常见问题一文读懂。',
        content: [
          '## 什么是教学成果？',
          '教学成果是指反映教育教学规律，具有独创性、新颖性、实用性，对提高教学水平和教育质量、实现培养目标产生明显效果的教育教学方案。',
          '',
          '## 国家教学成果奖多久评审一次？',
          '国家教学成果奖每四年评审一次，是国家设立的教育教学研究和实践领域最高奖。',
          '',
          '## 2026 年设有哪些奖项和名额？',
          '2026 年国家教学成果奖共设奖 2000 项。其中，基础教育、职业教育、高等教育（本科）各设特等奖 2 项、一等奖 70 项、二等奖 500 项；高等教育（研究生）设特等奖 1 项、一等奖 35 项、二等奖 248 项。',
          '',
          '## 申报成果需要经过多长时间的实践检验？',
          '申报成果一般应经过不少于 2 年的教育教学实践检验；申报特等奖、一等奖的，实践检验时间要求更长，具体以当年评审通知为准。',
          '',
          '## 在哪里进行网上申报？',
          '2026 年国家教学成果奖通过全国教师管理信息系统进行网上申报，申报时间为 2026 年 5 月 29 日至 7 月 10 日。',
          '',
          '## 评审结果如何公示？',
          '评审结果通过官方渠道向社会公示，公示期内接受社会各界监督。对公示成果有异议的单位和个人，可按程序向相应评审委员会秘书处提出。'
        ].join('\n')
      },
      {
        id: 'page-contact', slug: 'contact', title: '联系我们',
        subtitle: '评审工作办公室联系方式与办公时间',
        icon: 'bi-headset', date: '2026-07-01', source: '教学成果奖评审办公室', visible: true, order: 60,
        summary: '评审工作办公室联系方式、办公时间及各评审类别咨询说明。',
        content: [
          '## 评审工作办公室',
          '- 联系地址：教学成果奖评审办公室',
          '- 电子邮箱：jxcga@example.edu.cn',
          '- 办公时间：工作日 9:00—17:00',
          '',
          '## 各评审类别咨询',
          '- 基础教育：负责基础教育阶段成果申报咨询',
          '- 职业教育：负责职业教育阶段成果申报咨询',
          '- 高等教育（本科）：负责普通本科高校成果申报咨询',
          '- 高等教育（研究生）：负责研究生教育成果申报咨询',
          '',
          '## 来信来访',
          '如对评审工作有意见或建议，可通过电子邮箱或书面信函方式反映。反映情况须客观真实，署真实姓名并提供联系方式。'
        ].join('\n')
      }
    ];
  }
  function defaultSettings() {
    return {
      template: 'royal',
      siteTitle: '2026年教学成果奖',
      siteSubtitle: '成果总结报告 · 在线查阅',
      logo: '',
      heroKicker: 'Teaching Achievement Awards',
      heroTitle: '教学成果奖成果总结报告',
      heroSubtitle: '成果总结报告 · 在线查阅',
      heroIntro: '集中展示教学成果奖申报材料，支持 PDF 与 Word 文档在线原版浏览，欢迎查阅。',
      heroImages: [],
      gallery: [],
      notices: defaultNotices(),
      menus: defaultMenus(),
      pages: defaultPages(),
      zones: defaultZones(),
      intro: defaultIntro(),
      homeSections: defaultHomeSections(),
      texts: defaultTexts(),
      heroCtaPrimary: '浏览成果报告',
      heroCtaPrimaryLink: 'reports.html',
      heroCtaSecondary: '查看通知公告',
      heroCtaSecondaryLink: '#notices',
      contact: '地址：教学成果奖评审办公室　|　邮箱：jxcga@example.edu.cn',
      footer: '© 2026 教学成果奖评审办公室',
      categories: DEFAULT_CATEGORIES.slice(),
      defaultView: 'fit-width',
      adminPasswordHash: global.sha256Hex ? global.sha256Hex(DEFAULT_PASSWORD) : '',
      passwordChanged: false
    };
  }
  function normalizeSettings(merged) {
    if (!Array.isArray(merged.categories) || !merged.categories.length) merged.categories = DEFAULT_CATEGORIES.slice();
    if (!Array.isArray(merged.menus)) merged.menus = defaultMenus();
    if (!Array.isArray(merged.notices)) merged.notices = defaultNotices();
    if (!Array.isArray(merged.heroImages)) merged.heroImages = [];
    if (!Array.isArray(merged.gallery)) merged.gallery = [];
    if (!Array.isArray(merged.pages)) merged.pages = defaultPages();
    if (!Array.isArray(merged.zones)) merged.zones = defaultZones();
    merged.homeSections = Object.assign(defaultHomeSections(), (merged.homeSections && typeof merged.homeSections === 'object') ? merged.homeSections : {});
    merged.intro = Object.assign(defaultIntro(), (merged.intro && typeof merged.intro === 'object') ? merged.intro : {});
    merged.texts = Object.assign(defaultTexts(), (merged.texts && typeof merged.texts === 'object' && !Array.isArray(merged.texts)) ? merged.texts : {});
    if (!Array.isArray(merged.texts.heroBadges)) merged.texts.heroBadges = defaultTexts().heroBadges;
    if (!Array.isArray(merged.texts.pageQuickLinks)) merged.texts.pageQuickLinks = defaultTexts().pageQuickLinks;
    if (!merged.template) merged.template = 'royal';
    return merged;
  }

  /* ---------- 全静态发布模式 ---------- */
  var STATIC = null;
  try { STATIC = global.__JXCGA_STATIC__ || null; } catch (e) { STATIC = null; }

  function loadScriptOnce(src) {
    return new Promise(function (resolve, reject) {
      var existing = document.querySelector('script[data-static-src="' + src + '"]');
      if (existing) {
        if (existing.getAttribute('data-loaded') === '1') { resolve(); return; }
        existing.addEventListener('load', function () { resolve(); });
        existing.addEventListener('error', function () { reject(new Error('加载静态文档数据失败：' + src)); });
        return;
      }
      var s = document.createElement('script');
      s.src = src;
      s.setAttribute('data-static-src', src);
      s.onload = function () { s.setAttribute('data-loaded', '1'); resolve(); };
      s.onerror = function () { reject(new Error('加载静态文档数据失败：' + src)); };
      document.head.appendChild(s);
    });
  }
  async function staticGetFileBlob(id) {
    var files = global.__JXCGA_FILES__ || (global.__JXCGA_FILES__ = {});
    var dataUrl = files[id];
    if (!dataUrl) {
      await loadScriptOnce('data/files/' + staticFileId(id) + '.js');
      dataUrl = (global.__JXCGA_FILES__ || {})[id];
    }
    if (!dataUrl) throw new Error('未找到静态文档文件：' + id);
    return dataURLToBlob(dataUrl);
  }
  function staticSettings() {
    var merged = Object.assign(defaultSettings(), (STATIC && STATIC.settings) || {});
    merged = normalizeSettings(merged);
    merged.adminPasswordHash = '';
    merged.passwordChanged = false;
    return merged;
  }
  function readonlyError() { return new Error('当前为全静态发布版本（只读），如需修改请使用源站点的后台管理。'); }

  var staticApi = {
    isStatic: function () { return true; },
    ready: async function () { return api; },
    getSettings: async function () { return staticSettings(); },
    saveSettings: async function () { throw readonlyError(); },
    listDocs: async function (opts) {
      opts = opts || {};
      var docs = (STATIC && Array.isArray(STATIC.docs)) ? STATIC.docs.slice() : [];
      if (!opts.includeHidden) docs = docs.filter(function (d) { return d.visible !== false; });
      return sortDocs(docs);
    },
    getDoc: async function (id) {
      var docs = (STATIC && Array.isArray(STATIC.docs)) ? STATIC.docs : [];
      for (var i = 0; i < docs.length; i++) { if (docs[i].id === id) return docs[i]; }
      return null;
    },
    saveDoc: async function () { throw readonlyError(); },
    getFileBlob: staticGetFileBlob,
    deleteDoc: async function () { throw readonlyError(); },
    nextOrder: async function () { return 0; },
    stats: async function () {
      var docs = await staticApi.listDocs({ includeHidden: true });
      var out = { total: docs.length, visible: 0, pdf: 0, docx: 0, size: 0 };
      docs.forEach(function (d) {
        if (d.visible !== false) out.visible += 1;
        if (d.fileType === 'pdf') out.pdf += 1;
        if (d.fileType === 'docx') out.docx += 1;
        out.size += Number(d.fileSize) || 0;
      });
      return out;
    },
    exportBackup: async function () { throw readonlyError(); },
    importBackup: async function () { throw readonlyError(); },
    clearDocs: async function () { throw readonlyError(); },
    resetSettings: async function () { throw readonlyError(); },
    onChange: function () { return function () {}; }
  };

  /* ---------- 对外 API ---------- */
  var api = {
    isStatic: function () { return !!STATIC; },
    staticFileId: staticFileId,

    ready: async function () {
      if (STATIC) return api;
      await openDB();
      var rec = await getRecord('meta', 'settings');
      if (!rec) await putRecord('meta', { key: 'settings', value: defaultSettings() });
      return api;
    },

    getSettings: async function () {
      if (STATIC) return staticSettings();
      var rec = await getRecord('meta', 'settings');
      var merged = normalizeSettings(Object.assign(defaultSettings(), (rec && rec.value) || {}));
      if (!merged.adminPasswordHash) merged.adminPasswordHash = defaultSettings().adminPasswordHash;
      return merged;
    },

    saveSettings: async function (patch) {
      if (STATIC) throw readonlyError();
      var cur = await api.getSettings();
      var next = normalizeSettings(Object.assign({}, cur, patch || {}));
      await putRecord('meta', { key: 'settings', value: next });
      notify('settings');
      return next;
    },

    listDocs: async function (opts) {
      if (STATIC) return staticApi.listDocs(opts);
      opts = opts || {};
      var docs = await getAllRecords('docs');
      if (!opts.includeHidden) docs = docs.filter(function (d) { return d.visible !== false; });
      return sortDocs(docs);
    },

    getDoc: async function (id) {
      if (STATIC) return staticApi.getDoc(id);
      return getRecord('docs', id);
    },

    saveDoc: async function (doc, blob) {
      if (STATIC) throw readonlyError();
      if (!doc || !doc.id) doc = Object.assign({}, doc, { id: uid('doc') });
      var now = Date.now();
      doc.createdAt = doc.createdAt || now;
      doc.updatedAt = now;
      if (typeof doc.order !== 'number' || isNaN(doc.order)) doc.order = 0;
      if (typeof doc.visible === 'undefined') doc.visible = true;
      var db = await openDB();
      if (blob) {
        var tx = db.transaction(['docs', 'files'], 'readwrite');
        tx.objectStore('files').put({ id: doc.id, blob: blob });
        tx.objectStore('docs').put(doc);
        await txDone(tx);
      } else {
        var existing = await getRecord('files', doc.id);
        if (!existing) {
          var current = await getRecord('docs', doc.id);
          if (!current) throw new Error('未找到要保存的文档文件，请重新选择文件。');
        }
        await putRecord('docs', doc);
      }
      notify('docs');
      return doc;
    },

    getFileBlob: async function (id) {
      if (STATIC) return staticGetFileBlob(id);
      var rec = await getRecord('files', id);
      return rec ? rec.blob : null;
    },

    deleteDoc: async function (id) {
      if (STATIC) throw readonlyError();
      var db = await openDB();
      var tx = db.transaction(['docs', 'files'], 'readwrite');
      tx.objectStore('docs').delete(id);
      tx.objectStore('files').delete(id);
      await txDone(tx);
      notify('docs');
    },

    nextOrder: async function () {
      if (STATIC) return 0;
      var docs = await getAllRecords('docs');
      var max = 0;
      docs.forEach(function (d) { var o = Number(d.order) || 0; if (o > max) max = o; });
      return max + 10;
    },

    stats: async function () {
      if (STATIC) return staticApi.stats();
      var docs = await getAllRecords('docs');
      var out = { total: docs.length, visible: 0, pdf: 0, docx: 0, size: 0 };
      docs.forEach(function (d) {
        if (d.visible !== false) out.visible += 1;
        if (d.fileType === 'pdf') out.pdf += 1;
        if (d.fileType === 'docx') out.docx += 1;
        out.size += Number(d.fileSize) || 0;
      });
      return out;
    },

    exportBackup: async function () {
      if (STATIC) throw readonlyError();
      var settings = await api.getSettings();
      var docs = await getAllRecords('docs');
      var result = { app: 'jxcga-backup', version: 2, exportedAt: new Date().toISOString(), settings: settings, docs: [] };
      for (var i = 0; i < docs.length; i++) {
        var doc = docs[i];
        var item = Object.assign({}, doc);
        var blob = await api.getFileBlob(doc.id);
        item.fileData = blob ? await blobToDataURL(blob) : null;
        result.docs.push(item);
      }
      return result;
    },

    importBackup: async function (payload, opts) {
      if (STATIC) throw readonlyError();
      opts = opts || {};
      if (!payload || payload.app !== 'jxcga-backup') throw new Error('备份文件格式不正确（缺少 jxcga-backup 标识）。');
      var docs = Array.isArray(payload.docs) ? payload.docs : [];
      var db = await openDB();
      if (opts.replace) {
        var clearTx = db.transaction(['docs', 'files'], 'readwrite');
        clearTx.objectStore('docs').clear();
        clearTx.objectStore('files').clear();
        await txDone(clearTx);
      }
      var imported = 0;
      for (var i = 0; i < docs.length; i++) {
        var raw = docs[i];
        if (!raw || !raw.id) continue;
        var doc = Object.assign({}, raw);
        var fileData = doc.fileData;
        delete doc.fileData;
        if (fileData) {
          var blob = dataURLToBlob(fileData);
          if (!doc.fileSize) doc.fileSize = blob.size;
          await putRecord('files', { id: doc.id, blob: blob });
        }
        await putRecord('docs', doc);
        imported += 1;
      }
      if (payload.settings && typeof payload.settings === 'object') {
        var current = await api.getSettings();
        var next = normalizeSettings(Object.assign({}, current, payload.settings));
        await putRecord('meta', { key: 'settings', value: next });
      }
      notify('docs');
      return { imported: imported };
    },

    clearDocs: async function () {
      if (STATIC) throw readonlyError();
      var db = await openDB();
      var tx = db.transaction(['docs', 'files'], 'readwrite');
      tx.objectStore('docs').clear();
      tx.objectStore('files').clear();
      await txDone(tx);
      notify('docs');
    },

    resetSettings: async function () {
      if (STATIC) throw readonlyError();
      var next = defaultSettings();
      await putRecord('meta', { key: 'settings', value: next });
      notify('settings');
      return next;
    },

    uid: uid,
    onChange: function (fn) {
      if (STATIC) return function () {};
      listeners.add(fn);
      return function () { listeners.delete(fn); };
    },
    formatSize: function (bytes) {
      var n = Number(bytes) || 0;
      if (n < 1024) return n + ' B';
      if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
      return (n / 1024 / 1024).toFixed(2) + ' MB';
    },
    defaultCategories: DEFAULT_CATEGORIES,
    defaultMenus: defaultMenus,
    defaultNotices: defaultNotices,
    defaultTexts: defaultTexts,
    templates: [
      { id: 'royal', name: '鎏金学府', desc: '中国红 · 鎏金 · 庄重大气' },
      { id: 'azure', name: '科技蓝韵', desc: '深邃蓝 · 流光 · 现代科技' },
      { id: 'jade', name: '青绿山水', desc: '青绿 · 米白 · 东方雅韵' },
      { id: 'ink', name: '墨韵书香', desc: '墨黑 · 宣纸 · 极简书卷' }
    ],
    DEFAULT_PASSWORD: DEFAULT_PASSWORD
  };

  global.Store = api;
})(typeof window !== 'undefined' ? window : globalThis);
