/* 教学成果奖 · 后台管理（文档 / 设置 / 图片 / 菜单 / 公告 / 静态发布 / 备份） */
(function () {
  'use strict';

  var SESSION_KEY = 'jxcga_admin_auth';
  var DEFAULT_LOGO = 'assets/img/logo-default.svg';
  var state = {
    settings: null,
    docs: [],
    stats: { total: 0, visible: 0, pdf: 0, docx: 0, size: 0 },
    view: 'docs',
    keyword: '',
    editing: { existingDoc: null, file: null, fileKind: null, autoTitle: false },
    importFile: null,
    uiBound: false,
    buildResult: null,
    building: false,
    selfSaving: false
  };
  var confirmResolve = null;

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function debounce(fn, wait) {
    var timer = null;
    return function () {
      var args = arguments, self = this;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(self, args); }, wait);
    };
  }
  function toast(msg, type) {
    var wrap = $('toastWrap');
    if (!wrap) return;
    var node = document.createElement('div');
    node.className = 'toast ' + (type || '');
    node.textContent = msg;
    wrap.appendChild(node);
    setTimeout(function () {
      node.classList.add('leaving');
      setTimeout(function () { node.remove(); }, 220);
    }, 2800);
  }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function dateStamp() {
    var d = new Date();
    return '' + d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2);
  }
  function uid(prefix) { return Store.uid(prefix || 'id'); }

  /* ---------- 登录 / 退出 ---------- */
  function applyBranding() {
    var s = state.settings || {};
    var logo = s.logo || DEFAULT_LOGO;
    if ($('loginLogo')) $('loginLogo').src = logo;
    if ($('adminLogo')) $('adminLogo').src = logo;
    if ($('loginSiteTitle')) $('loginSiteTitle').textContent = s.siteTitle || '教学成果奖';
    if ($('adminBrandSub')) $('adminBrandSub').textContent = s.siteTitle || '教学成果奖';
    var fav = document.querySelector('link[rel="icon"]');
    if (fav) fav.href = s.logo || 'assets/img/favicon.svg';
  }
  async function refreshSettings() {
    state.settings = await Store.getSettings();
    applyBranding();
  }
  function showLogin() {
    $('appView').classList.add('hidden');
    $('loginView').classList.remove('hidden');
  }
  function showLoginError(msg) {
    var el = $('loginError');
    el.textContent = msg;
    el.classList.remove('hidden');
  }
  async function enterApp() {
    $('loginView').classList.add('hidden');
    $('appView').classList.remove('hidden');
    await refreshSettings();
    switchView('docs');
    await reloadDocs();
  }
  async function handleLogin(e) {
    e.preventDefault();
    var input = $('loginPassword');
    var pwd = input.value;
    $('loginError').classList.add('hidden');
    if (!pwd) { showLoginError('请输入管理密码'); return; }
    // 首次打开时 IndexedDB 初始化可能稍慢：点击登录早于初始化完成时，在此等待设置就绪再校验密码
    if (!state.settings) {
      try {
        await Store.ready();
        state.settings = await Store.getSettings();
        applyBranding();
      } catch (err) { showLoginError('无法读取本地数据：' + (err.message || err)); return; }
    }
    if (window.sha256Hex(pwd) !== state.settings.adminPasswordHash) {
      showLoginError('密码不正确，请重新输入（默认密码：admin123））');
      input.select();
      return;
    }
    sessionStorage.setItem(SESSION_KEY, '1');
    input.value = '';
    try { await enterApp(); } catch (err) { toast('加载数据失败：' + (err.message || err), 'error'); }
  }
  function logout() {
    sessionStorage.removeItem(SESSION_KEY);
    location.reload();
  }

  /* ---------- 视图切换 ---------- */
  var VIEW_META = {
    docs: ['文档管理', '上传、发布并管理成果报告文档'],
    pages: ['单页管理', '管理成果奖简介、组织机构、评审办法、申报指南、常见问题、联系我们等单页'],
    home: ['首页分区', '首页版块显隐、简介文案与配图、前台文案（首页 / 列表页 / 单页全部固定文字）、栏目分区（奖励类别 / 政策文件 / 评审动态 / 申报指南 …）'],
    settings: ['站点设置', '模板主题、LOGO、首页文案、图片、导航菜单与通知公告'],
    publish: ['静态发布', '一键生成可离线运行、任意服务器可部署的全静态网站（ZIP）'],
    backup: ['备份与恢复', '导出或导入全部站点数据']
  };
  function switchView(view) {
    state.view = view;
    var meta = VIEW_META[view] || VIEW_META.docs;
    $('pageTitle').textContent = meta[0];
    $('pageSubtitle').textContent = meta[1];
    document.querySelectorAll('.a-nav-item').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-view') === view);
    });
    ['docs', 'pages', 'home', 'settings', 'publish', 'backup'].forEach(function (v) {
      var el = $('view-' + v);
      if (el) el.classList.toggle('hidden', v !== view);
    });
    if (view === 'pages') renderPagesList();
    if (view === 'home') loadHomeForm();
    if (view === 'settings') loadSettingsForm();
    if (view === 'publish') { updatePublishSummary(); renderPublishResult(); }
  }

  /* ---------- 文档列表 ---------- */
  async function reloadDocs() {
    state.docs = await Store.listDocs({ includeHidden: true });
    state.stats = await Store.stats();
    renderStats();
    renderDocTable();
    if (state.view === 'publish') updatePublishSummary();
  }
  function renderStats() {
    var s = state.stats;
    $('statTotal').textContent = s.total;
    $('statVisible').textContent = s.visible;
    $('statPdf').textContent = s.pdf;
    $('statDocx').textContent = s.docx;
    $('docCountBadge').textContent = s.total + ' 篇';
  }
  function filteredAdminDocs() {
    var kw = state.keyword.trim().toLowerCase();
    if (!kw) return state.docs;
    return state.docs.filter(function (d) {
      return [d.title, d.fileName, d.author, d.category].join(' ').toLowerCase().indexOf(kw) !== -1;
    });
  }
  function renderDocTable() {
    var list = filteredAdminDocs();
    var tbody = $('docTableBody');
    var wrap = $('docTable').parentNode;
    var empty = $('docEmpty');
    if (!list.length) {
      tbody.innerHTML = '';
      wrap.classList.add('hidden');
      empty.classList.remove('hidden');
      if (!state.docs.length) {
        empty.querySelector('h3').textContent = '还没有上传任何文档';
        empty.querySelector('p').textContent = '点击右上角「上传文档」添加 PDF 或 Word（.docx）文件；也可以先「载入示例」体验在线浏览效果。';
      } else {
        empty.querySelector('h3').textContent = '没有找到匹配的文档';
        empty.querySelector('p').textContent = '请尝试更换搜索关键词。';
      }
      return;
    }
    empty.classList.add('hidden');
    wrap.classList.remove('hidden');
    var total = state.docs.length;
    tbody.innerHTML = list.map(function (d) {
      var idx = state.docs.indexOf(d);
      var isPdf = d.fileType === 'pdf';
      var label = isPdf ? 'PDF' : 'DOCX';
      var visible = d.visible !== false;
      var previewHref = 'viewer.html?id=' + encodeURIComponent(d.id) + (visible ? '' : '&preview=1');
      return '' +
        '<tr data-id="' + esc(d.id) + '">' +
          '<td><div class="order-cell"><span class="order-num">' + (Number(d.order) || 0) + '</span>' +
            '<button class="order-btn" data-act="up" title="上移"' + (idx === 0 ? ' disabled' : '') + '>▲</button>' +
            '<button class="order-btn" data-act="down" title="下移"' + (idx === total - 1 ? ' disabled' : '') + '>▼</button></div></td>' +
          '<td><div class="doc-cell"><span class="doc-file-icon ' + (isPdf ? 'pdf' : 'docx') + '">' + label + '</span>' +
            '<div class="doc-cell-text"><span class="doc-cell-title">' + esc(d.title || '未命名文档') + '</span>' +
            '<span class="doc-cell-sub">' + esc(d.fileName || '') + '</span></div></div></td>' +
          '<td><span class="badge ' + (isPdf ? 'badge-pdf' : 'badge-docx') + '">' + label + '</span></td>' +
          '<td>' + esc(d.category || '未分类') + '</td>' +
          '<td class="date-cell">' + esc(d.date || '—') + '</td>' +
          '<td class="size-cell">' + Store.formatSize(d.fileSize) + '</td>' +
          '<td><label class="mini-switch" title="' + (visible ? '已发布，点击隐藏' : '已隐藏，点击发布') + '">' +
            '<input type="checkbox" data-act="toggle"' + (visible ? ' checked' : '') + '><span></span></label></td>' +
          '<td><div class="row-actions">' +
            '<a class="btn btn-xs" href="' + previewHref + '" target="_blank" rel="noopener">预览</a>' +
            '<button class="btn btn-xs" data-act="edit">编辑</button>' +
            '<button class="btn btn-xs btn-danger-text" data-act="delete">删除</button>' +
          '</div></td>' +
        '</tr>';
    }).join('');
  }
  async function moveDoc(id, dir) {
    var docs = state.docs.slice();
    var i = -1;
    for (var k = 0; k < docs.length; k++) { if (docs[k].id === id) { i = k; break; } }
    if (i < 0) return;
    var j = dir === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= docs.length) return;
    var tmp = docs[i]; docs[i] = docs[j]; docs[j] = tmp;
    try {
      for (var n = 0; n < docs.length; n++) {
        var newOrder = (n + 1) * 10;
        if ((Number(docs[n].order) || 0) !== newOrder) await Store.saveDoc(Object.assign({}, docs[n], { order: newOrder }));
      }
    } catch (e) { toast('排序保存失败：' + (e.message || e), 'error'); }
    await reloadDocs();
  }
  async function toggleVisible(id, checked) {
    var doc = null;
    state.docs.forEach(function (d) { if (d.id === id) doc = d; });
    if (!doc) return;
    try {
      await Store.saveDoc(Object.assign({}, doc, { visible: !!checked }));
      toast(checked ? '已发布到前台' : '已从前台隐藏（不会进入静态发布包）', 'success');
    } catch (e) { toast('操作失败：' + (e.message || e), 'error'); }
    await reloadDocs();
  }
  async function deleteDocFlow(id) {
    var doc = null;
    state.docs.forEach(function (d) { if (d.id === id) doc = d; });
    if (!doc) return;
    var ok = await confirmDialog({
      title: '删除文档',
      text: '确定删除《' + (doc.title || '未命名文档') + '》吗？文档文件会一并删除，且无法恢复。',
      okText: '确认删除', danger: true
    });
    if (!ok) return;
    try { await Store.deleteDoc(id); toast('文档已删除', 'success'); }
    catch (e) { toast('删除失败：' + (e.message || e), 'error'); }
    await reloadDocs();
  }

  /* ---------- 确认弹窗 ---------- */
  function confirmDialog(opts) {
    return new Promise(function (resolve) {
      confirmResolve = resolve;
      $('confirmTitle').textContent = opts.title || '请确认';
      $('confirmText').textContent = opts.text || '';
      $('confirmOk').textContent = opts.okText || '确定';
      $('confirmOk').className = 'btn ' + (opts.danger ? 'btn-primary danger' : 'btn-primary');
      $('confirmModal').classList.remove('hidden');
    });
  }
  function closeConfirm(result) {
    $('confirmModal').classList.add('hidden');
    var r = confirmResolve;
    confirmResolve = null;
    if (r) r(!!result);
  }

  /* ---------- 上传 / 编辑文档弹窗 ---------- */
  function fillCategoryOptions(selected) {
    var cats = (state.settings && state.settings.categories ? state.settings.categories : []).slice();
    if (selected && cats.indexOf(selected) === -1) cats.push(selected);
    if (!cats.length) cats = ['未分类'];
    $('fCategory').innerHTML = cats.map(function (c) {
      return '<option value="' + esc(c) + '"' + (c === selected ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
  }
  function setDropUI(info) {
    var zone = $('dropZone'), fileEl = $('dropFile');
    if (!info) {
      zone.classList.remove('has-file');
      fileEl.classList.add('hidden');
      $('dropTitle').style.display = '';
      $('dropHint').textContent = '支持 PDF、Word（.docx）格式，单个文件建议不超过 100 MB';
      return;
    }
    zone.classList.add('has-file');
    fileEl.classList.remove('hidden');
    $('dropTitle').style.display = 'none';
    $('dropHint').textContent = '点击此区域可重新选择文件' + (state.editing.existingDoc && !state.editing.file ? '（不选择则保留原文件）' : '');
    var isPdf = info.fileType === 'pdf';
    $('dropFileBadge').textContent = isPdf ? 'PDF' : 'DOCX';
    $('dropFileBadge').className = 'badge ' + (isPdf ? 'badge-pdf' : 'badge-docx');
    $('dropFileName').textContent = info.fileName || '';
    $('dropFileSize').textContent = Store.formatSize(info.fileSize);
  }
  function openDocModal(doc, nextOrder) {
    var editing = state.editing;
    editing.existingDoc = doc || null;
    editing.file = null;
    editing.fileKind = null;
    editing.autoTitle = !doc;
    $('docId').value = doc ? doc.id : '';
    $('docModalTitle').textContent = doc ? '编辑文档' : '上传文档';
    $('btnSaveDoc').textContent = doc ? '保存修改' : '保存并发布';
    $('fTitle').value = doc ? (doc.title || '') : '';
    $('fAuthor').value = doc ? (doc.author || '') : '';
    $('fDate').value = doc ? (doc.date || '') : todayISO();
    $('fSummary').value = doc ? (doc.summary || '') : '';
    $('fVisible').checked = doc ? doc.visible !== false : true;
    $('fOrder').value = doc ? (Number(doc.order) || 0) : (nextOrder || 0);
    fillCategoryOptions(doc ? (doc.category || '') : (state.settings && state.settings.categories ? state.settings.categories[0] : ''));
    $('fileInput').value = '';
    if (doc) setDropUI({ fileName: doc.fileName || '', fileSize: doc.fileSize || 0, fileType: doc.fileType || 'pdf' });
    else setDropUI(null);
    $('docModal').classList.remove('hidden');
    setTimeout(function () { $('fTitle').focus(); }, 30);
  }
  function closeDocModal() {
    $('docModal').classList.add('hidden');
    state.editing.existingDoc = null;
    state.editing.file = null;
  }
  function acceptFile(file) {
    if (!file) return;
    var name = String(file.name || '').toLowerCase();
    if (/\.doc$/.test(name)) { toast('不支持旧版 .doc 格式，请先用 Word / WPS 另存为 .docx 后上传', 'error'); return; }
    var isPdf = /\.pdf$/.test(name) || file.type === 'application/pdf';
    var isDocx = /\.docx$/.test(name) || /wordprocessingml/i.test(file.type || '');
    if (!isPdf && !isDocx) { toast('仅支持 PDF 与 Word（.docx）文档', 'error'); return; }
    if (file.size > 200 * 1024 * 1024) { toast('文件超过 200 MB，浏览器本地存储可能无法保存，请压缩后再上传', 'error'); return; }
    state.editing.file = file;
    state.editing.fileKind = isPdf ? 'pdf' : 'docx';
    setDropUI({ fileName: file.name, fileSize: file.size, fileType: state.editing.fileKind });
    var titleInput = $('fTitle');
    if (state.editing.autoTitle || !titleInput.value.trim()) {
      titleInput.value = file.name.replace(/\.(pdf|docx)$/i, '');
      state.editing.autoTitle = true;
    }
  }
  async function saveDocForm() {
    var editing = state.editing;
    var existing = editing.existingDoc;
    var title = $('fTitle').value.trim();
    if (!title) { toast('请填写文档标题', 'error'); $('fTitle').focus(); return; }
    if (!editing.file && !existing) { toast('请选择要上传的 PDF 或 .docx 文件', 'error'); return; }
    var kind = editing.file ? editing.fileKind : existing.fileType;
    var doc = {
      id: existing ? existing.id : Store.uid('doc'),
      title: title,
      category: $('fCategory').value || '未分类',
      author: $('fAuthor').value.trim(),
      date: $('fDate').value || '',
      summary: $('fSummary').value.trim(),
      order: parseInt($('fOrder').value, 10) || 0,
      visible: $('fVisible').checked,
      fileName: editing.file ? editing.file.name : existing.fileName,
      fileType: kind,
      fileSize: editing.file ? editing.file.size : existing.fileSize,
      mime: editing.file ? (editing.file.type || (kind === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')) : existing.mime,
      createdAt: existing ? existing.createdAt : Date.now()
    };
    var btn = $('btnSaveDoc');
    btn.disabled = true;
    var oldText = btn.textContent;
    btn.textContent = '保存中…';
    try {
      await Store.saveDoc(doc, editing.file || null);
      closeDocModal();
      toast(existing ? '文档已更新' : '文档已保存并发布', 'success');
      await reloadDocs();
    } catch (e) {
      console.error(e);
      toast('保存失败：' + (e.message || e), 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = oldText;
    }
  }

  /* ---------- 图片处理工具 ---------- */
  function fileToDataURL(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('读取图片失败')); };
      reader.readAsDataURL(file);
    });
  }
  function loadImageElement(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('图片解析失败，请更换图片后重试')); };
      img.src = src;
    });
  }
  async function processLogoFile(file) {
    var name = String(file.name || '').toLowerCase();
    var isSvg = file.type === 'image/svg+xml' || /\.svg$/.test(name);
    if (!isSvg && !/^image\/(png|jpeg|webp|gif|bmp)/i.test(file.type || '') && !/\.(png|jpe?g|webp|gif|bmp)$/.test(name)) throw new Error('请选择 PNG / JPG / WebP / SVG 图片');
    if (file.size > 4 * 1024 * 1024) throw new Error('LOGO 图片不能超过 4MB');
    if (isSvg) {
      if (file.size > 300 * 1024) throw new Error('SVG 文件请控制在 300KB 以内');
      var raw = await fileToDataURL(file);
      if (!/^data:image\/svg\+xml/.test(raw)) raw = 'data:image/svg+xml;base64,' + String(raw).split(',')[1];
      return raw;
    }
    var url = URL.createObjectURL(file);
    try {
      var img = await loadImageElement(url);
      var maxSide = 512;
      var ratio = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      var w = Math.max(1, Math.round((img.naturalWidth || 1) * ratio));
      var h = Math.max(1, Math.round((img.naturalHeight || 1) * ratio));
      var canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      return canvas.toDataURL('image/png');
    } finally { URL.revokeObjectURL(url); }
  }
  async function processRasterImage(file, maxW, quality) {
    if (!/^image\/(png|jpeg|webp)/i.test(file.type || '') && !/\.(png|jpe?g|webp)$/i.test(String(file.name || ''))) throw new Error('仅支持 JPG / PNG / WebP 图片');
    if (file.size > 20 * 1024 * 1024) throw new Error('单张图片不能超过 20MB');
    var url = URL.createObjectURL(file);
    try {
      var img = await loadImageElement(url);
      var ratio = Math.min(1, maxW / (img.naturalWidth || 1));
      var w = Math.max(1, Math.round((img.naturalWidth || 1) * ratio));
      var h = Math.max(1, Math.round((img.naturalHeight || 1) * ratio));
      var canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#0b1630';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      return canvas.toDataURL('image/jpeg', quality || 0.84);
    } finally { URL.revokeObjectURL(url); }
  }
  function stripExt(name) { return String(name || '').replace(/\.[^.]+$/, ''); }
  function uidShort() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  async function savePatch(patch, okMsg, silent) {
    try {
      state.selfSaving = true;
      state.settings = await Store.saveSettings(patch);
      applyBranding();
      if (!silent && okMsg) toast(okMsg, 'success');
      return true;
    } catch (e) {
      toast('保存失败：' + (e.message || e), 'error');
      return false;
    } finally {
      state.selfSaving = false;
    }
  }

  // 串行队列：单页 / 首页分区的“读取-修改-写回”依次执行，避免快速连续编辑时后一次保存覆盖前一次
  var patchQueue = Promise.resolve();
  function enqueuePatch(fn) {
    var run = patchQueue.then(fn, fn);
    patchQueue = run.then(function () { return null; }, function () { return null; });
    return run;
  }

  /* ---------- 站点设置：模板 / LOGO / 图片 / 菜单 / 公告 ---------- */
  var TEMPLATE_COLORS = {
    royal: ['#7a1017', '#c9302c', '#e9b357', '#f8f4ed'],
    azure: ['#0d3b94', '#1668d9', '#f2bb5c', '#f1f6fd'],
    jade: ['#0b5448', '#127461', '#d7a84e', '#f2f7f2'],
    ink: ['#23242a', '#42444c', '#c9a35e', '#f5f4ef']
  };
  function renderTemplateCards() {
    var box = $('templateCards');
    if (!box) return;
    var cur = (state.settings && state.settings.template) || 'royal';
    var list = Store.templates || [];
    box.innerHTML = list.map(function (t) {
      var colors = TEMPLATE_COLORS[t.id] || TEMPLATE_COLORS.royal;
      var active = t.id === cur;
      return '<button type="button" class="template-card' + (active ? ' active' : '') + '" data-template="' + esc(t.id) + '" aria-pressed="' + active + '">' +
        '<span class="template-swatch" style="background:linear-gradient(135deg,' + colors[0] + ',' + colors[1] + ' 62%,' + colors[2] + ')">' +
          '<i style="background:' + colors[3] + '"></i><i style="background:' + colors[3] + ';opacity:.75"></i><i style="background:' + colors[2] + '"></i>' +
        '</span>' +
        '<span class="template-info"><strong>' + esc(t.name) + '</strong><small>' + esc(t.desc) + '</small></span>' +
        '<span class="template-check">✓</span>' +
      '</button>';
    }).join('');
  }
  async function chooseTemplate(id) {
    if (!id || state.settings.template === id) return;
    var ok = await savePatch({ template: id }, '模板已切换为「' + (Store.templates.filter(function (t) { return t.id === id; })[0] || {}).name + '」');
    if (ok) renderTemplateCards();
  }
  function renderLogoPreview() {
    var logo = (state.settings && state.settings.logo) || DEFAULT_LOGO;
    if ($('logoPreview')) $('logoPreview').src = logo;
  }
  async function handleLogoFile(file) {
    if (!file) return;
    try {
      var dataUrl = await processLogoFile(file);
      var ok = await savePatch({ logo: dataUrl }, 'LOGO 已更新');
      if (ok) renderLogoPreview();
    } catch (e) { toast(e.message || 'LOGO 处理失败', 'error'); }
  }
  async function resetLogo() {
    var ok = await savePatch({ logo: '' }, '已恢复默认 LOGO');
    if (ok) renderLogoPreview();
  }

  function renderImageList(kind) {
    var isHero = kind === 'hero';
    var list = (state.settings && state.settings[isHero ? 'heroImages' : 'gallery']) || [];
    var box = $(isHero ? 'heroImagesList' : 'galleryList');
    if (!box) return;
    if (isHero) $('heroCountBadge').textContent = list.length + ' / 6';
    else $('galleryCountBadge').textContent = list.length + ' 张';
    if (!list.length) {
      box.innerHTML = '<div class="img-empty"><span>' + (isHero ? '暂未上传横幅图，首页将使用模板自带的动态光效背景' : '暂未上传风采图片，首页将隐藏「成果风采」栏目') + '</span></div>';
      return;
    }
    box.innerHTML = list.map(function (img, i) {
      return '<div class="img-item" data-idx="' + i + '">' +
        '<div class="img-thumb"><img src="' + esc(img.src) + '" alt="' + esc(img.caption || img.name || '') + '"></div>' +
        '<div class="img-meta">' +
          '<input class="input input-xs" type="text" data-img-caption maxlength="40" value="' + esc(img.caption || img.name || '') + '" placeholder="图片说明文字">' +
          '<div class="img-actions">' +
            '<button type="button" class="icon-btn" data-img-act="up" title="前移"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
            '<button type="button" class="icon-btn" data-img-act="down" title="后移"' + (i === list.length - 1 ? ' disabled' : '') + '>↓</button>' +
            '<button type="button" class="icon-btn danger" data-img-act="del" title="删除">删除</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  }
  async function addImages(kind, files) {
    var key = kind === 'hero' ? 'heroImages' : 'gallery';
    var max = kind === 'hero' ? 6 : 12;
    var list = ((state.settings && state.settings[key]) || []).slice();
    var filesArr = Array.prototype.slice.call(files || []);
    if (!filesArr.length) return;
    var added = 0, skipped = 0;
    for (var i = 0; i < filesArr.length; i++) {
      if (list.length >= max) { skipped += 1; continue; }
      try {
        var src = await processRasterImage(filesArr[i], kind === 'hero' ? 1920 : 1400, kind === 'hero' ? 0.84 : 0.82);
        list.push({ id: uidShort(), name: filesArr[i].name, caption: stripExt(filesArr[i].name), src: src });
        added += 1;
      } catch (e) { skipped += 1; console.warn('图片处理失败：', filesArr[i].name, e); }
    }
    if (!added) { toast('没有添加任何图片（' + (skipped ? '格式不支持或数量已达上限 ' + max + ' 张' : '未知原因') + '）', 'warn'); return; }
    var imgPatch = {};
    imgPatch[kind === 'hero' ? 'heroImages' : 'gallery'] = list;
    var ok = await savePatch(imgPatch, '已添加 ' + added + ' 张图片' + (skipped ? '，' + skipped + ' 张未添加' : ''));
    if (ok) renderImageList(kind);
  }
  async function imageListAction(kind, idx, act) {
    var key = kind === 'hero' ? 'heroImages' : 'gallery';
    var list = ((state.settings && state.settings[key]) || []).slice();
    if (idx < 0 || idx >= list.length) return;
    if (act === 'del') list.splice(idx, 1);
    else if (act === 'up' && idx > 0) { var t = list[idx - 1]; list[idx - 1] = list[idx]; list[idx] = t; }
    else if (act === 'down' && idx < list.length - 1) { var t2 = list[idx + 1]; list[idx + 1] = list[idx]; list[idx] = t2; }
    else return;
    var patch = {}; patch[key] = list;
    var ok = await savePatch(patch, act === 'del' ? '图片已删除' : '', act !== 'del');
    if (ok) renderImageList(kind);
  }
  async function updateImageCaption(kind, idx, value) {
    var key = kind === 'hero' ? 'heroImages' : 'gallery';
    var list = ((state.settings && state.settings[key]) || []).slice();
    if (!list[idx]) return;
    if ((list[idx].caption || '') === value) return;
    list[idx] = Object.assign({}, list[idx], { caption: value });
    var patch = {}; patch[key] = list;
    await savePatch(patch, '图片说明已保存', true);
  }

  function renderMenusList() {
    var box = $('menusList');
    if (!box) return;
    var list = (state.settings && state.settings.menus) || [];
    $('menuCountBadge').textContent = list.length + ' 项';
    if (!list.length) { box.innerHTML = '<div class="img-empty"><span>暂无菜单项，点击右上角「添加菜单项」创建</span></div>'; return; }
    box.innerHTML = list.map(function (m, i) {
      return '<div class="menu-row" data-idx="' + i + '">' +
        '<input class="input" type="text" data-menu-field="name" maxlength="16" value="' + esc(m.name || '') + '" placeholder="菜单名称">' +
        '<input class="input" type="text" data-menu-field="link" maxlength="200" value="' + esc(m.link || '') + '" placeholder="index.html / reports.html?cat=分类名 / https://...">' +
        '<label class="mini-switch" title="是否显示"><input type="checkbox" data-menu-field="visible"' + (m.visible !== false ? ' checked' : '') + '><span></span></label>' +
        '<div class="menu-row-actions">' +
          '<button type="button" class="icon-btn" data-menu-act="up"' + (i === 0 ? ' disabled' : '') + ' title="上移">↑</button>' +
          '<button type="button" class="icon-btn" data-menu-act="down"' + (i === list.length - 1 ? ' disabled' : '') + ' title="下移">↓</button>' +
          '<button type="button" class="icon-btn danger" data-menu-act="del" title="删除">×</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }
  async function addMenu() {
    var list = ((state.settings && state.settings.menus) || []).slice();
    if (list.length >= 12) { toast('导航菜单最多 12 项', 'warn'); return; }
    list.push({ id: uidShort(), name: '新菜单', link: 'index.html', visible: true });
    if (await savePatch({ menus: list }, '已添加菜单项，请修改名称与链接')) renderMenusList();
  }
  async function menuListAction(idx, act) {
    var list = ((state.settings && state.settings.menus) || []).slice();
    if (idx < 0 || idx >= list.length) return;
    if (act === 'del') {
      if (list.length <= 1) { toast('至少保留一个菜单项', 'warn'); return; }
      var target = list[idx];
      var ok = await confirmDialog({ title: '删除菜单项', text: '确定删除导航菜单「' + (target.name || '未命名') + '」吗？', okText: '删除', danger: true });
      if (!ok) return;
      list.splice(idx, 1);
      if (await savePatch({ menus: list }, '菜单项已删除')) renderMenusList();
    } else if (act === 'up' && idx > 0) {
      var t = list[idx - 1]; list[idx - 1] = list[idx]; list[idx] = t;
      if (await savePatch({ menus: list }, '', true)) renderMenusList();
    } else if (act === 'down' && idx < list.length - 1) {
      var t2 = list[idx + 1]; list[idx + 1] = list[idx]; list[idx] = t2;
      if (await savePatch({ menus: list }, '', true)) renderMenusList();
    }
  }
  async function updateMenuField(idx, field, value) {
    var list = ((state.settings && state.settings.menus) || []).slice();
    if (!list[idx]) return;
    list[idx] = Object.assign({}, list[idx], field === 'visible' ? { visible: !!value } : (field === 'name' ? { name: value } : { link: value }));
    if (await savePatch({ menus: list }, '菜单已更新', true)) {
      if (field === 'visible') toast('菜单显示状态已更新', 'success');
    }
  }

  function renderNoticesList() {
    var box = $('noticesList');
    if (!box) return;
    var list = (state.settings && state.settings.notices) || [];
    $('noticeCountBadge').textContent = list.length + ' 条';
    if (!list.length) { box.innerHTML = '<div class="img-empty"><span>暂无通知公告，点击右上角「添加公告」创建</span></div>'; return; }
    box.innerHTML = list.map(function (n, i) {
      return '<div class="notice-row" data-idx="' + i + '">' +
        '<input class="input notice-date-input" type="date" data-notice-field="date" value="' + esc(n.date || '') + '" title="发布日期">' +
        '<input class="input" type="text" data-notice-field="title" maxlength="100" value="' + esc(n.title || '') + '" placeholder="公告标题">' +
        '<input class="input" type="text" data-notice-field="link" maxlength="200" value="' + esc(n.link || '') + '" placeholder="链接（选填，如 reports.html 或 https://...）">' +
        '<div class="menu-row-actions">' +
          '<button type="button" class="icon-btn" data-notice-act="up"' + (i === 0 ? ' disabled' : '') + ' title="上移">↑</button>' +
          '<button type="button" class="icon-btn" data-notice-act="down"' + (i === list.length - 1 ? ' disabled' : '') + ' title="下移">↓</button>' +
          '<button type="button" class="icon-btn danger" data-notice-act="del" title="删除">×</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }
  async function addNotice() {
    var list = ((state.settings && state.settings.notices) || []).slice();
    if (list.length >= 20) { toast('通知公告最多 20 条', 'warn'); return; }
    list.unshift({ id: uidShort(), title: '新通知公告', date: todayISO(), link: '' });
    if (await savePatch({ notices: list }, '已添加公告，请修改标题与日期')) renderNoticesList();
  }
  async function noticeListAction(idx, act) {
    var list = ((state.settings && state.settings.notices) || []).slice();
    if (idx < 0 || idx >= list.length) return;
    if (act === 'del') {
      var target = list[idx];
      var ok = await confirmDialog({ title: '删除公告', text: '确定删除公告「' + (target.title || '未命名') + '」吗？', okText: '删除', danger: true });
      if (!ok) return;
      list.splice(idx, 1);
      if (await savePatch({ notices: list }, '公告已删除')) renderNoticesList();
    } else if (act === 'up' && idx > 0) {
      var t = list[idx - 1]; list[idx - 1] = list[idx]; list[idx] = t;
      if (await savePatch({ notices: list }, '', true)) renderNoticesList();
    } else if (act === 'down' && idx < list.length - 1) {
      var t2 = list[idx + 1]; list[idx + 1] = list[idx]; list[idx] = t2;
      if (await savePatch({ notices: list }, '', true)) renderNoticesList();
    }
  }
  async function updateNoticeField(idx, field, value) {
    var list = ((state.settings && state.settings.notices) || []).slice();
    if (!list[idx]) return;
    var patchObj = {};
    patchObj[field] = value;
    list[idx] = Object.assign({}, list[idx], patchObj);
    await savePatch({ notices: list }, '公告已保存', true);
  }

  /* ---------- 单页管理（成果奖简介 / 组织机构 / 评审办法 / 申报指南 …） ---------- */
  function getPagesSorted() {
    var list = ((state.settings && state.settings.pages) || []).slice();
    list.sort(function (a, b) { return (Number(a.order) || 0) - (Number(b.order) || 0); });
    return list;
  }
  function findPageIdx(list, id) {
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) return i; }
    return -1;
  }
  function pageLink(p) { return 'page.html?p=' + encodeURIComponent(p.slug || p.id); }
  function normalizeSlug(raw, fallback) {
    var slug = String(raw == null ? '' : raw).trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9_\-\u4e00-\u9fa5]/g, '');
    return slug || fallback;
  }
  function pageIconClass(icon) { return /^bi-[a-z0-9-]+$/i.test(String(icon || '').trim()) ? String(icon).trim() : 'bi-file-text'; }
  function renderPagesList() {
    var box = $('pagesList');
    if (!box) return;
    var list = getPagesSorted();
    if ($('pageCountBadge')) $('pageCountBadge').textContent = list.length + ' 页';
    if (!list.length) {
      box.innerHTML = '<div class="img-empty"><span>暂无单页，点击右上角「新增单页」创建</span></div>';
      return;
    }
    box.innerHTML = list.map(function (p, i) {
      return '<div class="page-card' + (p.visible === false ? ' is-off' : '') + '" data-page-id="' + esc(p.id) + '">' +
        '<div class="page-card-head">' +
          '<span class="page-card-ico"><i class="bi ' + pageIconClass(p.icon) + '"></i></span>' +
          '<input class="input page-title-input" type="text" data-page-field="title" maxlength="40" value="' + esc(p.title || '') + '" placeholder="单页标题" aria-label="单页标题">' +
          '<a class="page-card-link" data-page-view href="' + esc(pageLink(p)) + '" target="_blank" rel="noopener" title="在前台查看该单页"><i class="bi bi-box-arrow-up-right"></i> <span data-page-slug>' + esc('page.html?p=' + (p.slug || p.id)) + '</span></a>' +
          '<div class="menu-row-actions">' +
            '<button type="button" class="icon-btn" data-page-act="up"' + (i === 0 ? ' disabled' : '') + ' title="上移">↑</button>' +
            '<button type="button" class="icon-btn" data-page-act="down"' + (i === list.length - 1 ? ' disabled' : '') + ' title="下移">↓</button>' +
            '<button type="button" class="icon-btn danger" data-page-act="del" title="删除单页">×</button>' +
          '</div>' +
        '</div>' +
        '<div class="page-fields">' +
          '<label class="afield"><span>副标题（显示在页面顶部）</span><input class="input input-sm-full" type="text" data-page-field="subtitle" maxlength="80" value="' + esc(p.subtitle || '') + '"></label>' +
          '<label class="afield"><span>图标（Bootstrap Icons 类名，如 bi-award）</span><input class="input input-sm-full" type="text" data-page-field="icon" maxlength="40" value="' + esc(p.icon || '') + '" placeholder="bi-file-text"></label>' +
          '<label class="afield"><span>发布日期</span><input class="input input-sm-full" type="date" data-page-field="date" value="' + esc(p.date || '') + '"></label>' +
          '<label class="afield"><span>来源 / 发布单位</span><input class="input input-sm-full" type="text" data-page-field="source" maxlength="40" value="' + esc(p.source || '') + '"></label>' +
          '<label class="afield"><span>链接标识 slug（page.html?p=…）</span><input class="input input-sm-full" type="text" data-page-field="slug" maxlength="30" value="' + esc(p.slug || '') + '" placeholder="intro"></label>' +
          '<label class="afield"><span>排序（数字越小越靠前）</span><input class="input input-sm-full" type="number" data-page-field="order" step="1" value="' + esc(Number(p.order) || 0) + '"></label>' +
          '<label class="afield span-2"><span>摘要（显示在浏览器标题 / 搜索描述中）</span><input class="input input-sm-full" type="text" data-page-field="summary" maxlength="120" value="' + esc(p.summary || '') + '"></label>' +
          '<label class="afield span-2"><span>正文内容（支持 ## 标题 / ### 小标题 / - 列表 / 1. 列表 / &gt; 引用 / --- 分隔线 / **加粗** / [文字](链接)，也可直接粘贴 HTML）</span>' +
            '<textarea class="textarea page-content-input" data-page-field="content" rows="12" spellcheck="false">' + esc(p.content || '') + '</textarea></label>' +
        '</div>' +
        '<div class="page-card-foot">' +
          '<label class="afield-inline"><span>前台显示</span><label class="mini-switch" title="是否在前台显示"><input type="checkbox" data-page-field="visible"' + (p.visible !== false ? ' checked' : '') + '><span></span></label></label>' +
          '<span class="page-card-tip">修改字段后自动保存；正文较长时，编辑完成后可点击「保存本页」。</span>' +
          '<button type="button" class="btn btn-primary btn-sm" data-page-act="save">保存本页</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }
  function syncPageCardDom(card, pg) {
    if (!card || !pg) return;
    var ico = card.querySelector('.page-card-ico i');
    if (ico) ico.className = 'bi ' + pageIconClass(pg.icon);
    var view = card.querySelector('[data-page-view]');
    if (view) view.setAttribute('href', pageLink(pg));
    var slugEl = card.querySelector('[data-page-slug]');
    if (slugEl) slugEl.textContent = 'page.html?p=' + (pg.slug || pg.id);
    card.classList.toggle('is-off', pg.visible === false);
  }
  function findPageCard(id) {
    var cards = document.querySelectorAll('#pagesList .page-card');
    for (var i = 0; i < cards.length; i++) { if (cards[i].getAttribute('data-page-id') === id) return cards[i]; }
    return null;
  }
  function savePageCard(id, silent) {
    return enqueuePatch(function () { return savePageCardNow(id, silent); });
  }
  async function savePageCardNow(id, silent) {
    var card = findPageCard(id);
    if (!card) return false;
    var list = getPagesSorted();
    var idx = findPageIdx(list, id);
    if (idx < 0) return false;
    var old = list[idx];
    var pg = Object.assign({}, old);
    var fields = card.querySelectorAll('[data-page-field]');
    Array.prototype.forEach.call(fields, function (el) {
      var f = el.getAttribute('data-page-field');
      if (f === 'visible') pg.visible = el.checked;
      else if (f === 'order') pg.order = Number(el.value) || 0;
      else if (f === 'slug') pg.slug = normalizeSlug(el.value, old.slug || old.id);
      else pg[f] = String(el.value == null ? '' : el.value).trim();
    });
    if (pg.slug === (old.slug || old.id)) pg.slug = old.slug || old.id;
    if (!pg.title) {
      toast('单页标题不能为空', 'error');
      var tEl = card.querySelector('[data-page-field="title"]'); if (tEl) tEl.value = old.title || '';
      return false;
    }
    var dup = list.some(function (p) { return p.id !== id && ((p.slug || p.id) === pg.slug || p.id === pg.slug); });
    if (dup) {
      toast('链接标识「' + pg.slug + '」已被其他单页使用，请更换', 'error');
      var sEl = card.querySelector('[data-page-field="slug"]'); if (sEl) sEl.value = old.slug || '';
      return false;
    }
    list[idx] = pg;
    var ok = await savePatch({ pages: list }, '单页「' + pg.title + '」已保存，刷新前台即可查看', !!silent);
    if (!ok) return false;
    syncPageCardDom(card, pg);
    if (!silent) renderPagesList();
    return true;
  }
  function addPage() { return enqueuePatch(addPageNow); }
  async function addPageNow() {
    var list = getPagesSorted();
    if (list.length >= 20) { toast('单页最多 20 个', 'warn'); return; }
    var maxOrder = 0, has = {};
    list.forEach(function (p) { var o = Number(p.order) || 0; if (o > maxOrder) maxOrder = o; has[p.slug || p.id] = true; });
    var n = 1;
    while (has['page-' + n]) n += 1;
    list.push({
      id: uid('page'), slug: 'page-' + n, title: '新单页', subtitle: '', icon: 'bi-file-text', date: todayISO(), source: '',
      visible: true, order: maxOrder + 10, summary: '',
      content: '## 小标题\n在这里填写正文内容。\n\n- 要点一\n- 要点二\n\n## 第二个小标题\n继续填写内容，支持 **加粗**、[链接](index.html) 等排版。'
    });
    if (await savePatch({ pages: list }, '已新增单页，请修改标题与正文')) {
      renderPagesList();
      var box = $('pagesList'), last = box && box.lastElementChild;
      if (last && last.scrollIntoView) last.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }
  function renumberPages(list) { list.forEach(function (p, i) { p.order = (i + 1) * 10; }); }
  function pageListAction(id, act) {
    return enqueuePatch(function () { return pageListActionNow(id, act); });
  }
  async function pageListActionNow(id, act) {
    if (act === 'save') { await savePageCardNow(id); return; }
    var list = getPagesSorted();
    var idx = findPageIdx(list, id);
    if (idx < 0) return;
    if (act === 'del') {
      if (list.length <= 1) { toast('至少保留一个单页', 'warn'); return; }
      var target = list[idx];
      var ok = await confirmDialog({ title: '删除单页', text: '确定删除单页「' + (target.title || '未命名') + '」吗？删除后前台 page.html?p=' + (target.slug || target.id) + ' 将不再显示该页面。', okText: '删除', danger: true });
      if (!ok) return;
      list.splice(idx, 1);
      if (await savePatch({ pages: list }, '单页已删除')) renderPagesList();
    } else if (act === 'up' && idx > 0) {
      var t = list[idx - 1]; list[idx - 1] = list[idx]; list[idx] = t;
      renumberPages(list);
      if (await savePatch({ pages: list }, '', true)) renderPagesList();
    } else if (act === 'down' && idx < list.length - 1) {
      var t2 = list[idx + 1]; list[idx + 1] = list[idx]; list[idx] = t2;
      renumberPages(list);
      if (await savePatch({ pages: list }, '', true)) renderPagesList();
    }
  }

  /* ---------- 首页分区：版块显隐 / 简介 / 栏目分区 ---------- */
  function collectHomeSections() {
    var hs = {};
    document.querySelectorAll('#homeSectionToggles [data-hs]').forEach(function (cb) { hs[cb.getAttribute('data-hs')] = !!cb.checked; });
    return hs;
  }
  function renderIntroImage() {
    var box = $('introImagePreview');
    if (!box) return;
    var img = (state.settings && state.settings.intro && state.settings.intro.image) || '';
    if (img) box.innerHTML = '<img src="' + esc(img) + '" alt="简介配图预览">';
    else box.innerHTML = '<i class="bi bi-image"></i><span>未上传配图 · 使用默认主视觉</span>';
  }
  function loadHomeForm() {
    var s = state.settings || {};
    var it = s.intro || {};
    if (!$('introTitle')) return;
    $('introEyebrow').value = it.eyebrow || '';
    $('introTitle').value = it.title || '';
    $('introText').value = it.text || '';
    $('introBullets').value = (Array.isArray(it.bullets) ? it.bullets : []).join('\n');
    $('introButtonText').value = it.buttonText || '';
    $('introButtonLink').value = it.buttonLink || '';
    renderIntroImage();
    var hs = Object.assign({ intro: true, reports: true, notices: true, gallery: true, cta: true }, s.homeSections || {});
    document.querySelectorAll('#homeSectionToggles [data-hs]').forEach(function (cb) { cb.checked = hs[cb.getAttribute('data-hs')] !== false; });
    renderZonesList();
    renderTextsForm();
  }
  async function saveIntroSettings() {
    var cur = (state.settings && state.settings.intro) || {};
    var paras = $('introText').value.split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
    if (paras.length > 4) { toast('简介正文最多 4 段，已保留前 4 段', 'warn'); paras = paras.slice(0, 4); }
    var bullets = $('introBullets').value.split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
    if (bullets.length > 6) { toast('要点列表最多 6 条，已保留前 6 条', 'warn'); bullets = bullets.slice(0, 6); }
    var intro = {
      eyebrow: $('introEyebrow').value.trim(),
      title: $('introTitle').value.trim(),
      text: paras.join('\n'),
      bullets: bullets,
      image: cur.image || '',
      buttonText: $('introButtonText').value.trim(),
      buttonLink: $('introButtonLink').value.trim()
    };
    if (!intro.title && !intro.text) { toast('简介标题与正文不能同时为空（如需隐藏简介，请取消勾选「成果奖简介」版块）', 'error'); return; }
    var ok = await savePatch({ intro: intro, homeSections: collectHomeSections() }, '首页简介与版块设置已保存，刷新前台首页即可查看');
    if (ok) { $('introText').value = intro.text; $('introBullets').value = intro.bullets.join('\n'); }
  }
  async function handleIntroImageFile(file) {
    if (!file) return;
    try {
      var src = await processRasterImage(file, 1200, 0.85);
      var intro = Object.assign({}, state.settings.intro || {}, { image: src });
      var ok = await savePatch({ intro: intro }, '简介配图已更新，刷新前台首页即可查看');
      if (ok) renderIntroImage();
    } catch (e) { toast(e.message || '图片处理失败，请选择 JPG / PNG / WebP 图片', 'error'); }
  }
  async function clearIntroImage() {
    var cur = (state.settings && state.settings.intro) || {};
    if (!cur.image) { toast('当前未上传配图，已使用默认主视觉', 'warn'); return; }
    var intro = Object.assign({}, cur, { image: '' });
    if (await savePatch({ intro: intro }, '已恢复默认主视觉')) renderIntroImage();
  }
  function getZones() { return ((state.settings && state.settings.zones) || []).slice(); }
  function findZoneIdx(list, id) {
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) return i; }
    return -1;
  }
  function renderZonesList() {
    var box = $('zonesList');
    if (!box) return;
    var zones = getZones();
    if ($('zoneCountBadge')) $('zoneCountBadge').textContent = zones.length + ' 个分区';
    if (!zones.length) { box.innerHTML = '<div class="img-empty"><span>暂无栏目分区，点击右上角「新增分区」创建（如：奖励类别、政策文件、评审动态、申报指南）</span></div>'; return; }
    box.innerHTML = zones.map(function (z, zi) {
      var layout = (z.layout === 'cards' || z.layout === 'links') ? z.layout : 'list';
      var items = Array.isArray(z.items) ? z.items : [];
      var rows = items.length ? items.map(function (it, ii) {
        return '<div class="zrow" data-item-id="' + esc(it.id) + '">' +
          '<input class="input input-xs zrow-title" type="text" data-item-field="title" maxlength="80" placeholder="条目标题" value="' + esc(it.title || '') + '" title="条目标题">' +
          '<input class="input input-xs" type="text" data-item-field="tag" maxlength="16" placeholder="标签" value="' + esc(it.tag || '') + '" title="标签（卡片 / 列表版式显示）">' +
          '<input class="input input-xs" type="text" data-item-field="date" maxlength="20" placeholder="yyyy-mm-dd" value="' + esc(it.date || '') + '" title="日期（列表版式显示）">' +
          '<input class="input input-xs" type="text" data-item-field="link" maxlength="200" placeholder="链接：page.html?p=guide 或 https://…" value="' + esc(it.link || '') + '" title="点击跳转链接（可留空）">' +
          '<input class="input input-xs" type="text" data-item-field="icon" maxlength="40" placeholder="图标 bi-…" value="' + esc(it.icon || '') + '" title="图标（仅快捷入口版式使用，Bootstrap Icons 类名）">' +
          '<div class="menu-row-actions">' +
            '<button type="button" class="icon-btn" data-item-act="up"' + (ii === 0 ? ' disabled' : '') + ' title="条目前移">↑</button>' +
            '<button type="button" class="icon-btn" data-item-act="down"' + (ii === items.length - 1 ? ' disabled' : '') + ' title="条目后移">↓</button>' +
            '<button type="button" class="icon-btn danger" data-item-act="del" title="删除条目">×</button>' +
          '</div>' +
          '<textarea class="textarea zrow-summary" rows="1" data-item-field="summary" maxlength="200" placeholder="摘要 / 说明（卡片版式与快捷入口显示，可留空）">' + esc(it.summary || '') + '</textarea>' +
        '</div>';
      }).join('') : '<div class="zrow-empty">该分区还没有条目，点击下方「＋ 添加条目」创建</div>';
      return '<div class="zone-card' + (z.visible === false ? ' is-off' : '') + '" data-zone-id="' + esc(z.id) + '">' +
        '<div class="zone-card-head">' +
          '<span class="zone-num">' + ('0' + (zi + 1)).slice(-2) + '</span>' +
          '<input class="input zone-name-input" type="text" data-zone-field="name" maxlength="20" value="' + esc(z.name || '') + '" placeholder="分区名称，如：奖励类别" aria-label="分区名称">' +
          '<select class="select zone-layout-select" data-zone-field="layout" title="版式" aria-label="分区版式">' +
            '<option value="cards"' + (layout === 'cards' ? ' selected' : '') + '>卡片版式</option>' +
            '<option value="list"' + (layout === 'list' ? ' selected' : '') + '>列表版式</option>' +
            '<option value="links"' + (layout === 'links' ? ' selected' : '') + '>快捷入口</option>' +
          '</select>' +
          '<label class="mini-switch" title="是否在首页显示"><input type="checkbox" data-zone-field="visible"' + (z.visible !== false ? ' checked' : '') + '><span></span></label>' +
          '<div class="menu-row-actions">' +
            '<button type="button" class="icon-btn" data-zone-act="up"' + (zi === 0 ? ' disabled' : '') + ' title="分区上移">↑</button>' +
            '<button type="button" class="icon-btn" data-zone-act="down"' + (zi === zones.length - 1 ? ' disabled' : '') + ' title="分区下移">↓</button>' +
            '<button type="button" class="icon-btn danger" data-zone-act="del" title="删除分区">×</button>' +
          '</div>' +
        '</div>' +
        '<div class="zone-card-sub">' +
          '<label class="afield"><span>英文小标（选填）</span><input class="input input-sm-full" type="text" data-zone-field="eyebrow" maxlength="40" value="' + esc(z.eyebrow || '') + '" placeholder="Award Categories"></label>' +
          '<label class="afield"><span>分区副标题（选填）</span><input class="input input-sm-full" type="text" data-zone-field="subtitle" maxlength="100" value="' + esc(z.subtitle || '') + '" placeholder="显示在分区标题下方的一句话说明"></label>' +
        '</div>' +
        '<div class="zone-items">' + rows + '</div>' +
        '<div class="zone-card-foot">' +
          '<button type="button" class="btn btn-sm" data-zone-act="additem">＋ 添加条目</button>' +
          '<span class="field-hint">条目字段：标题 · 标签 · 日期 · 链接 · 图标 · 摘要（不同版式按需使用，留空即可）</span>' +
        '</div>' +
      '</div>';
    }).join('');
  }
  function addZone() { return enqueuePatch(addZoneNow); }
  async function addZoneNow() {
    var zones = getZones();
    if (zones.length >= 12) { toast('首页分区最多 12 个', 'warn'); return; }
    zones.push({
      id: 'zone-' + uidShort(), name: '新栏目分区', eyebrow: '', subtitle: '', layout: 'cards', visible: true,
      items: [{ id: uidShort(), title: '新条目', tag: '', date: '', summary: '', link: '', icon: '' }]
    });
    if (await savePatch({ zones: zones }, '已新增分区，请修改名称与条目')) {
      renderZonesList();
      var box = $('zonesList'), last = box && box.lastElementChild;
      if (last && last.scrollIntoView) last.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }
  function zoneAction(zoneId, act) {
    return enqueuePatch(function () { return zoneActionNow(zoneId, act); });
  }
  async function zoneActionNow(zoneId, act) {
    var zones = getZones();
    var zi = findZoneIdx(zones, zoneId);
    if (zi < 0) return;
    var z = Object.assign({}, zones[zi]);
    z.items = (Array.isArray(z.items) ? z.items : []).slice();
    if (act === 'up' && zi > 0) { var t = zones[zi - 1]; zones[zi - 1] = zones[zi]; zones[zi] = t; if (await savePatch({ zones: zones }, '', true)) renderZonesList(); return; }
    if (act === 'down' && zi < zones.length - 1) { var t2 = zones[zi + 1]; zones[zi + 1] = zones[zi]; zones[zi] = t2; if (await savePatch({ zones: zones }, '', true)) renderZonesList(); return; }
    if (act === 'del') {
      var ok = await confirmDialog({ title: '删除首页分区', text: '确定删除栏目分区「' + (z.name || '未命名') + '」及其下 ' + z.items.length + ' 个条目吗？删除后前台首页将不再显示该分区。', okText: '删除', danger: true });
      if (!ok) return;
      zones.splice(zi, 1);
      if (await savePatch({ zones: zones }, '分区已删除')) renderZonesList();
      return;
    }
    if (act === 'additem') {
      if (z.items.length >= 30) { toast('单个分区最多 30 个条目', 'warn'); return; }
      z.items.push({ id: uidShort(), title: '新条目', tag: '', date: '', summary: '', link: '', icon: z.layout === 'links' ? 'bi-link-45deg' : '' });
      zones[zi] = z;
      if (await savePatch({ zones: zones }, '', true)) renderZonesList();
    }
  }
  function zoneItemAction(zoneId, itemId, act) {
    return enqueuePatch(function () { return zoneItemActionNow(zoneId, itemId, act); });
  }
  async function zoneItemActionNow(zoneId, itemId, act) {
    var zones = getZones();
    var zi = findZoneIdx(zones, zoneId);
    if (zi < 0) return;
    var z = Object.assign({}, zones[zi]);
    var items = (Array.isArray(z.items) ? z.items : []).slice();
    var ii = -1;
    for (var i = 0; i < items.length; i++) { if (items[i].id === itemId) { ii = i; break; } }
    if (ii < 0) return;
    if (act === 'del') { items.splice(ii, 1); }
    else if (act === 'up' && ii > 0) { var t = items[ii - 1]; items[ii - 1] = items[ii]; items[ii] = t; }
    else if (act === 'down' && ii < items.length - 1) { var t2 = items[ii + 1]; items[ii + 1] = items[ii]; items[ii] = t2; }
    else return;
    z.items = items; zones[zi] = z;
    if (await savePatch({ zones: zones }, '', true)) renderZonesList();
  }
  function updateZoneField(zoneId, field, value) {
    return enqueuePatch(function () { return updateZoneFieldNow(zoneId, field, value); });
  }
  async function updateZoneFieldNow(zoneId, field, value) {
    var zones = getZones();
    var zi = findZoneIdx(zones, zoneId);
    if (zi < 0) return false;
    var z = Object.assign({}, zones[zi]);
    if (field === 'visible') z.visible = !!value;
    else z[field] = String(value == null ? '' : value).trim();
    zones[zi] = z;
    var ok = await savePatch({ zones: zones }, '', true);
    if (ok && field === 'visible') { var card = document.querySelector('#zonesList .zone-card[data-zone-id="' + zoneId + '"]'); if (card) card.classList.toggle('is-off', z.visible === false); }
    if (ok && field === 'name' && !z.name) toast('分区名称为空，该分区在前台首页将不会显示', 'warn');
    return ok;
  }
  function updateZoneItemField(zoneId, itemId, field, value) {
    return enqueuePatch(function () { return updateZoneItemFieldNow(zoneId, itemId, field, value); });
  }
  async function updateZoneItemFieldNow(zoneId, itemId, field, value) {
    var zones = getZones();
    var zi = findZoneIdx(zones, zoneId);
    if (zi < 0) return false;
    var z = Object.assign({}, zones[zi]);
    var items = (Array.isArray(z.items) ? z.items : []).slice();
    var ii = -1;
    for (var i = 0; i < items.length; i++) { if (items[i].id === itemId) { ii = i; break; } }
    if (ii < 0) return false;
    var it = Object.assign({}, items[ii]);
    if (field === 'icon') {
      var v = String(value || '').trim();
      if (v && !/^bi-/.test(v)) v = 'bi-' + v;
      if (v && !/^bi-[a-z0-9-]+$/i.test(v)) { toast('图标类名格式应为 bi-xxx，例如 bi-link-45deg', 'warn'); return false; }
      it.icon = v;
    } else it[field] = String(value == null ? '' : value).trim();
    items[ii] = it; z.items = items; zones[zi] = z;
    return await savePatch({ zones: zones }, '', true);
  }

  /* ---------- 前台文案（settings.texts）：前台所有固定文字，后台逐项可改 ---------- */
  var TEXTS_SCHEMA = [
    {
      id: 'common', icon: 'bi-window', name: '通用 · 全站元素', desc: '顶部导航、面包屑与页脚栏目标题（首页 / 列表页 / 单页共用）',
      fields: [
        { key: 'adminLabel', label: '导航「后台管理」按钮文字', w: 2, hint: '生成静态站点后该按钮会自动隐藏' },
        { key: 'crumbHome', label: '面包屑「首页」文字', w: 2 },
        { key: 'homeTitleSuffix', label: '首页浏览器标题后缀', w: 2, hint: '显示为「站点名称 · 后缀」' },
        { key: 'footerNavTitle', label: '页脚栏目标题 · 快速导航', w: 2 },
        { key: 'footerContactTitle', label: '页脚栏目标题 · 联系我们', w: 2 },
        { key: 'footerTech', label: '页脚底部技术说明', w: 2 }
      ]
    },
    {
      id: 'hero', icon: 'bi-stars', name: '首页 · 首屏横幅', desc: '横幅徽标与右侧两张悬浮卡片（主标题、副标题、按钮在「站点设置」中）',
      fields: [
        { key: 'heroBadges', type: 'badges', label: '横幅徽标（每行一条：图标 | 文字）', w: 6, rows: 3, placeholder: 'bi-file-earmark-pdf | PDF 原版渲染', hint: '图标填 Bootstrap Icons 类名（如 bi-file-earmark-pdf，可省略 bi- 前缀）；最多 6 条，全部删除后徽标区隐藏' },
        { key: 'heroFloatAIcon', label: '悬浮卡片 A · 图标', w: 2, hint: '如 bi-patch-check-fill' },
        { key: 'heroFloatATitle', label: '悬浮卡片 A · 标题', w: 2 },
        { key: 'heroFloatASub', label: '悬浮卡片 A · 副文字', w: 2 },
        { key: 'heroFloatBIcon', label: '悬浮卡片 B · 图标', w: 2, hint: '如 bi-phone-fill' },
        { key: 'heroFloatBTitle', label: '悬浮卡片 B · 标题', w: 2 },
        { key: 'heroFloatBSub', label: '悬浮卡片 B · 副文字', w: 2 }
      ]
    },
    {
      id: 'intro', icon: 'bi-award', name: '首页 · 简介默认主视觉', desc: '「成果奖简介」版块未上传配图时，左侧主视觉中显示的文字（上传配图后由图片替代）',
      fields: [
        { key: 'introVisualTitle', label: '主视觉大标题', w: 2 },
        { key: 'introVisualEn', label: '英文副标', w: 2 },
        { key: 'introVisualTags', label: '标签（多个用 | 分隔）', w: 2, hint: '大标题下方的两枚小标签，留空则隐藏' }
      ]
    },
    {
      id: 'reports', icon: 'bi-bookmark-star', name: '首页 · 成果报告精选', desc: '「成果报告 精选」版块的英文小标、标题、强调词、副标题、更多按钮与空态提示',
      fields: [
        { key: 'reportsEyebrow', label: '英文小标 / Eyebrow', w: 2 },
        { key: 'reportsTitle', label: '版块标题', w: 2 },
        { key: 'reportsTitleEm', label: '标题强调词（金色斜体部分）', w: 2, hint: '留空则标题不带强调词' },
        { key: 'reportsSubtitle', type: 'area', rows: 2, label: '版块副标题', w: 6 },
        { key: 'reportsMoreText', label: '「更多」按钮文字', w: 3, hint: '留空则隐藏该按钮' },
        { key: 'reportsMoreLink', label: '「更多」按钮链接', w: 3, placeholder: 'reports.html' },
        { key: 'reportsEmptyTitle', label: '空态标题（尚未发布文档时）', w: 3 },
        { key: 'reportsEmptyBtn', label: '空态按钮文字', w: 3 },
        { key: 'reportsEmptyText', type: 'area', rows: 2, label: '空态说明文字', w: 6 }
      ]
    },
    {
      id: 'notices', icon: 'bi-megaphone', name: '首页 · 通知公告', desc: '通知公告版块的小标、标题、副标题与列表文字（公告内容在「站点设置」中维护）',
      fields: [
        { key: 'noticesEyebrow', label: '英文小标 / Eyebrow', w: 2 },
        { key: 'noticesTitle', label: '版块标题', w: 2 },
        { key: 'noticesEmpty', label: '无公告时的占位文字', w: 2 },
        { key: 'noticesSubtitle', type: 'area', rows: 2, label: '版块副标题', w: 6 },
        { key: 'noticeDatePrefix', label: '日期前缀文字', w: 2, hint: '显示为「前缀 + 日期」，如：发布日期：2026-05-20' },
        { key: 'noticeNoDateText', label: '公告未填日期时的文字', w: 2 },
        { key: 'noticeBadgeDefault', label: '公告未填日期时左侧徽标文字', w: 2 }
      ]
    },
    {
      id: 'gallery', icon: 'bi-images', name: '首页 · 成果风采', desc: '成果风采图片墙版块的小标、标题与副标题（图片在「站点设置」中上传）',
      fields: [
        { key: 'galleryEyebrow', label: '英文小标 / Eyebrow', w: 3 },
        { key: 'galleryTitle', label: '版块标题', w: 3 },
        { key: 'gallerySubtitle', type: 'area', rows: 2, label: '版块副标题', w: 6 }
      ]
    },
    {
      id: 'cta', icon: 'bi-megaphone-fill', name: '首页 · 底部引导（CTA）', desc: '首页底部「查阅完整成果报告库」横幅的全部文字与按钮链接',
      fields: [
        { key: 'ctaKicker', label: '英文小标 / Kicker', w: 3 },
        { key: 'ctaTitle', label: '横幅主标题', w: 3 },
        { key: 'ctaSubtitle', type: 'area', rows: 2, label: '横幅副标题', w: 6 },
        { key: 'ctaButton', label: '按钮文字', w: 3, hint: '留空时按默认「进入报告库」显示' },
        { key: 'ctaLink', label: '按钮链接', w: 3, placeholder: 'reports.html' }
      ]
    },
    {
      id: 'zones', icon: 'bi-grid-3x3-gap', name: '首页 · 栏目分区占位文字', desc: '自定义栏目分区内没有任何条目时显示的提示文字',
      fields: [
        { key: 'zoneEmptyText', label: '分区无条目时的占位提示', w: 6 }
      ]
    },
    {
      id: 'docs', icon: 'bi-file-earmark-text', name: '文档卡片兜底文字', desc: '首页「成果报告精选」与列表页文档卡片上的默认标签（文档未填写标题 / 分类 / 摘要 / 作者时显示）',
      fields: [
        { key: 'docUntitled', label: '文档未填标题时', w: 2 },
        { key: 'docUncategorized', label: '文档未填分类时', w: 2 },
        { key: 'docReadBtn', label: '卡片「在线浏览」按钮文字', w: 2 },
        { key: 'docSummaryEmpty', label: '文档未填摘要时的占位文字', w: 3 },
        { key: 'docAuthorDefault', label: '文档未填作者时显示的署名', w: 3 }
      ]
    },
    {
      id: 'list', icon: 'bi-card-list', name: '成果报告列表页（reports.html）', desc: '列表页顶部标题区、分类筛选、排序选项、搜索结果提示与空态文案',
      fields: [
        { key: 'listCrumb', label: '面包屑当前页文字', w: 2 },
        { key: 'listTitle', label: '页面大标题', w: 2 },
        { key: 'listAllLabel', label: '分类筛选「全部」按钮文字', w: 2 },
        { key: 'listSubtitle', type: 'area', rows: 2, label: '标题下方说明文字', w: 6, hint: '留空时沿用「站点设置 → 首页简介 / 列表页说明」中的文字；两者都为空时显示默认说明' },
        { key: 'listSearchPlaceholder', label: '搜索框占位提示文字', w: 3 },
        { key: 'listEmptyBtn', label: '空态按钮文字', w: 3, hint: '静态站点中该按钮会自动隐藏' },
        { key: 'listSortDefault', label: '排序选项 · 默认', w: 2 },
        { key: 'listSortDateDesc', label: '排序选项 · 日期最新', w: 2 },
        { key: 'listSortDateAsc', label: '排序选项 · 日期最早', w: 2 },
        { key: 'listSortTitle', label: '排序选项 · 按标题', w: 2 },
        { key: 'listResultAll', label: '结果提示 · 全部分类', w: 2 },
        { key: 'listResultCatPrefix', label: '结果提示 · 分类前缀', w: 2 },
        { key: 'listResultKwPrefix', label: '结果提示 · 关键词前缀', w: 2 },
        { key: 'listSortedHint', label: '结果提示 · 已排序文字', w: 2 },
        { key: 'listEmptyTitle', label: '空态标题（暂无报告）', w: 3 },
        { key: 'listNoMatchTitle', label: '无结果标题（筛选 / 搜索无匹配）', w: 3 },
        { key: 'listEmptyText', type: 'area', rows: 2, label: '空态说明 · 在线站点', w: 3 },
        { key: 'listEmptyTextStatic', type: 'area', rows: 2, label: '空态说明 · 静态发布包', w: 3 },
        { key: 'listNoMatchTextKw', type: 'area', rows: 2, label: '无结果说明 · 关键词搜索时', w: 3 },
        { key: 'listNoMatchTextCat', type: 'area', rows: 2, label: '无结果说明 · 分类筛选时', w: 3 }
      ]
    },
    {
      id: 'page', icon: 'bi-file-richtext', name: '单页（page.html）', desc: '单页右侧栏目标题、快捷入口、上一篇 / 下一篇文字，以及访问不存在或已隐藏单页时的 404 提示文字',
      fields: [
        { key: 'pageSideTitle', label: '侧栏「栏目导航」标题', w: 3 },
        { key: 'pageQuickTitle', label: '侧栏「快捷入口」标题', w: 3 },
        { key: 'pageQuickLinks', type: 'quicklinks', rows: 4, w: 6, label: '快捷入口（每行一条：图标 | 文字 | 链接）', placeholder: 'bi-journal-bookmark | 成果报告 | reports.html', hint: '图标可省略（如写「成果报告 | reports.html」使用默认图标）；链接可填 reports.html、index.html#notices、page.html?p=intro 或 https://…；最多 8 条，全部删除后快捷入口卡片隐藏' },
        { key: 'page404Crumb', label: '404 · 面包屑文字', w: 2 },
        { key: 'page404Title', label: '404 · 页面大标题', w: 2 },
        { key: 'page404Heading', label: '404 · 正文区小标题', w: 2 },
        { key: 'page404Text', type: 'area', rows: 2, label: '404 · 标题下方说明文字', w: 3 },
        { key: 'page404Desc', type: 'area', rows: 2, label: '404 · 正文区说明', w: 3 },
        { key: 'page404Btn', label: '404 · 返回按钮文字', w: 2 },
        { key: 'pageSideEmpty', label: '栏目导航为空时的占位文字', w: 2 },
        { key: 'pagePrevPrefix', label: '「上一篇」前缀文字', w: 2 },
        { key: 'pageNextPrefix', label: '「下一篇」前缀文字', w: 2 },
        { key: 'pageFirstText', label: '已是第一篇文章时的提示', w: 2 },
        { key: 'pageLastText', label: '已是最后一篇文章时的提示', w: 2 },
        { key: 'pageEmptyContent', label: '单页正文为空时的提示文字', w: 6 }
      ]
    }
  ];
  function normIconCls(v) {
    v = String(v == null ? '' : v).trim();
    if (!v) return '';
    if (!/^bi-/.test(v)) v = 'bi-' + v;
    return /^bi-[a-z0-9-]+$/i.test(v) ? v : '';
  }
  function textsDefault() {
    try { return (Store && typeof Store.defaultTexts === 'function') ? Store.defaultTexts() : {}; } catch (e) { return {}; }
  }
  function currentTexts() {
    return Object.assign({}, textsDefault(), (state.settings && state.settings.texts) || {});
  }
  function textLinesBadges(list) {
    return (Array.isArray(list) ? list : []).map(function (b) {
      if (!b) return '';
      var icon = String(b.icon || '').trim(), text = String(b.text || '').trim();
      return text ? ((icon ? icon + ' | ' : '') + text) : '';
    }).filter(Boolean).join('\n');
  }
  function textLinesQuick(list) {
    return (Array.isArray(list) ? list : []).map(function (q) {
      if (!q) return '';
      var icon = String(q.icon || '').trim(), text = String(q.text || '').trim(), link = String(q.link || '').trim();
      if (!text) return '';
      return (icon ? icon + ' | ' : '') + text + ' | ' + link;
    }).filter(Boolean).join('\n');
  }
  function textFieldHtml(f, value) {
    var id = 'tx_' + f.key, w = f.w || 2;
    var label = '<label class="tfield-label" for="' + id + '">' + esc(f.label) + '</label>';
    var hint = f.hint ? '<small class="tfield-hint">' + esc(f.hint) + '</small>' : '';
    var control;
    if (f.type === 'badges' || f.type === 'quicklinks') {
      var lines = f.type === 'badges' ? textLinesBadges(value) : textLinesQuick(value);
      control = '<textarea class="textarea tfield-area" id="' + id + '" data-text-key="' + esc(f.key) + '" data-text-type="' + f.type + '" rows="' + (f.rows || 3) + '" spellcheck="false" placeholder="' + esc(f.placeholder || '') + '">' + esc(lines) + '</textarea>';
    } else if (f.type === 'area') {
      control = '<textarea class="textarea tfield-area" id="' + id + '" data-text-key="' + esc(f.key) + '" rows="' + (f.rows || 2) + '">' + esc(value == null ? '' : String(value)) + '</textarea>';
    } else {
      control = '<input class="input" id="' + id + '" type="text" data-text-key="' + esc(f.key) + '" maxlength="' + (f.max || 160) + '" value="' + esc(value == null ? '' : String(value)) + '" autocomplete="off">';
    }
    return '<div class="tfield tfield-w' + w + '">' + label + control + hint + '</div>';
  }
  function renderTextsForm() {
    var box = $('textsForm');
    if (!box) return;
    var tx = currentTexts();
    box.innerHTML = TEXTS_SCHEMA.map(function (g) {
      return '<details class="tgroup" data-tgroup="' + esc(g.id) + '" open>' +
        '<summary><i class="bi ' + esc(g.icon) + '"></i><span class="tgroup-name">' + esc(g.name) + '</span><small class="tgroup-desc">' + esc(g.desc || '') + '</small></summary>' +
        '<div class="tgroup-body">' + g.fields.map(function (f) { return textFieldHtml(f, tx[f.key]); }).join('') + '</div>' +
      '</details>';
    }).join('');
  }
  function parseBadgeLines(raw) {
    var out = [];
    String(raw == null ? '' : raw).split(/\r?\n/).forEach(function (line) {
      var t = line.trim();
      if (!t) return;
      var parts = t.split(/\s*[|｜]\s*/);
      var icon = 'bi-stars', text = '';
      if (parts.length >= 2) { icon = normIconCls(parts[0]) || 'bi-stars'; text = parts.slice(1).join(' | ').trim(); }
      else text = parts[0].trim();
      if (text) out.push({ icon: icon, text: text });
    });
    return out.slice(0, 6);
  }
  function parseQuickLinkLines(raw) {
    var out = [];
    String(raw == null ? '' : raw).split(/\r?\n/).forEach(function (line) {
      var t = line.trim();
      if (!t) return;
      var parts = t.split(/\s*[|｜]\s*/);
      var icon = 'bi-link-45deg', text = '', link = '';
      if (parts.length >= 3) { icon = normIconCls(parts[0]) || 'bi-link-45deg'; text = parts[1]; link = parts.slice(2).join(' | ').trim(); }
      else if (parts.length === 2) { text = parts[0]; link = parts[1]; }
      else { text = parts[0]; }
      if (!text || !text.trim()) return;
      out.push({ icon: icon, text: text.trim(), link: link || '#' });
    });
    return out.slice(0, 8);
  }
  function collectTextsForm() {
    var tx = currentTexts();
    document.querySelectorAll('#textsForm [data-text-key]').forEach(function (el) {
      var key = el.getAttribute('data-text-key');
      var type = el.getAttribute('data-text-type') || '';
      if (type === 'badges') tx[key] = parseBadgeLines(el.value);
      else if (type === 'quicklinks') tx[key] = parseQuickLinkLines(el.value);
      else tx[key] = String(el.value == null ? '' : el.value).replace(/\r\n?/g, '\n').trim();
    });
    return tx;
  }
  async function saveTextsForm() {
    var tx = collectTextsForm();
    var ok = await savePatch({ texts: tx }, '前台文案已保存，刷新前台即可查看');
    if (ok) renderTextsForm();
    return ok;
  }
  async function resetTextsForm() {
    var ok = await confirmDialog({ title: '恢复默认前台文案', text: '将把首页、成果报告列表页与单页中的全部固定文字恢复为系统默认文案；不会影响站点名称、导航菜单、简介、栏目分区、单页内容与文档。确定继续吗？', okText: '恢复默认', danger: true });
    if (!ok) return;
    if (await savePatch({ texts: textsDefault() }, '已恢复默认前台文案，刷新前台即可查看')) renderTextsForm();
  }
  /* ---------- 站点设置表单 ---------- */
  function loadSettingsForm() {
    var s = state.settings || {};
    $('sTitle').value = s.siteTitle || '';
    $('sHeroKicker').value = s.heroKicker || '';
    $('sHeroTitle').value = s.heroTitle || '';
    $('sHeroSubtitle').value = s.heroSubtitle || '';
    $('sHeroIntro').value = s.heroIntro || '';
    $('sHeroCtaPrimary').value = s.heroCtaPrimary || '';
    $('sHeroCtaPrimaryLink').value = s.heroCtaPrimaryLink || '';
    $('sHeroCtaSecondary').value = s.heroCtaSecondary || '';
    $('sHeroCtaSecondaryLink').value = s.heroCtaSecondaryLink || '';
    $('sContact').value = s.contact || '';
    $('sFooter').value = s.footer || '';
    $('sDefaultView').value = s.defaultView === 'fit-page' ? 'fit-page' : 'fit-width';
    $('sCategories').value = (s.categories || []).join('\n');
    $('pwdCurrent').value = '';
    $('pwdNew').value = '';
    $('pwdConfirm').value = '';
    renderTemplateCards();
    renderLogoPreview();
    renderImageList('hero');
    renderImageList('gallery');
    renderMenusList();
    renderNoticesList();
  }
  async function saveSiteSettings() {
    var cats = $('sCategories').value.split(/[\n,，、]+/).map(function (x) { return x.trim(); }).filter(Boolean);
    var seen = {}, unique = [];
    cats.forEach(function (c) { if (!seen[c]) { seen[c] = true; unique.push(c); } });
    if (!unique.length) { toast('请至少保留一个报告分类', 'error'); $('sCategories').focus(); return; }
    if (unique.length > 12) { toast('报告分类最多 12 个', 'error'); return; }
    var patch = {
      siteTitle: $('sTitle').value.trim() || '教学成果奖',
      heroKicker: $('sHeroKicker').value.trim() || 'Teaching Achievement Awards',
      heroTitle: $('sHeroTitle').value.trim() || '教学成果奖成果总结报告',
      heroSubtitle: $('sHeroSubtitle').value.trim(),
      heroIntro: $('sHeroIntro').value.trim(),
      heroCtaPrimary: $('sHeroCtaPrimary').value.trim() || '浏览成果报告',
      heroCtaPrimaryLink: $('sHeroCtaPrimaryLink').value.trim() || 'reports.html',
      heroCtaSecondary: $('sHeroCtaSecondary').value.trim() || '查看通知公告',
      heroCtaSecondaryLink: $('sHeroCtaSecondaryLink').value.trim() || '#notices',
      contact: $('sContact').value.trim(),
      footer: $('sFooter').value.trim(),
      defaultView: $('sDefaultView').value === 'fit-page' ? 'fit-page' : 'fit-width',
      categories: unique,
      siteSubtitle: $('sHeroSubtitle').value.trim() || $('sHeroKicker').value.trim()
    };
    var ok = await savePatch(patch, '站点设置已保存，刷新前台即可查看效果');
    if (ok) loadSettingsForm();
  }
  async function changePassword() {
    var cur = $('pwdCurrent').value;
    var next = $('pwdNew').value;
    var confirmPwd = $('pwdConfirm').value;
    if (window.sha256Hex(cur) !== state.settings.adminPasswordHash) { toast('当前密码不正确', 'error'); $('pwdCurrent').focus(); return; }
    if (next.length < 6) { toast('新密码至少 6 位', 'error'); $('pwdNew').focus(); return; }
    if (next !== confirmPwd) { toast('两次输入的新密码不一致', 'error'); $('pwdConfirm').focus(); return; }
    try {
      state.settings = await Store.saveSettings({ adminPasswordHash: window.sha256Hex(next), passwordChanged: true });
      toast('登录密码已修改，下次登录请使用新密码', 'success');
      $('pwdCurrent').value = '';
      $('pwdNew').value = '';
      $('pwdConfirm').value = '';
    } catch (e) { toast('修改失败：' + (e.message || e), 'error'); }
  }

  /* ---------- 静态发布 ---------- */
  function updatePublishSummary() {
    var box = $('publishSummary');
    if (!box) return;
    var docs = state.docs.filter(function (d) { return d.visible !== false; });
    var size = 0, pdf = 0, word = 0;
    docs.forEach(function (d) { size += Number(d.fileSize) || 0; if (d.fileType === 'pdf') pdf += 1; else if (d.fileType === 'docx') word += 1; });
    var s = state.settings || {};
    var tpl = (Store.templates || []).filter(function (t) { return t.id === s.template; })[0] || { name: '鎏金学府' };
    var items = [
      ['将发布文档', docs.length + ' 篇'],
      ['PDF / Word', pdf + ' / ' + word],
      ['文档总大小', Store.formatSize(size)],
      ['模板风格', tpl.name],
      ['横幅图 / 风采图', (s.heroImages || []).length + ' / ' + (s.gallery || []).length + ' 张'],
      ['导航菜单 / 公告', (s.menus || []).length + ' / ' + (s.notices || []).length + ' 项']
    ];
    box.innerHTML = items.map(function (it) {
      return '<div class="summary-chip"><span>' + esc(it[0]) + '</span><strong>' + esc(it[1]) + '</strong></div>';
    }).join('');
  }
  function renderPublishResult() {
    var box = $('publishResult');
    if (!box) return;
    if (!state.buildResult) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    $('publishResultText').textContent = '打包完成：' + state.buildResult.filename + '（' + state.buildResult.docCount + ' 篇文档，共 ' + Store.formatSize(state.buildResult.size) + '）。如浏览器未自动下载，请点击右侧按钮。';
  }
  function downloadBuildResult() {
    if (!state.buildResult || !state.buildResult.blob) return;
    var url = URL.createObjectURL(state.buildResult.blob);
    var a = document.createElement('a');
    a.href = url; a.download = state.buildResult.filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 8000);
  }
  async function buildStaticSite() {
    if (state.building) return;
    if (!window.StaticPublisher) { toast('静态发布模块未加载成功（缺少 zip-export.js）', 'error'); return; }
    var docs = state.docs.filter(function (d) { return d.visible !== false; });
    if (!docs.length) {
      var go = await confirmDialog({ title: '暂无已发布文档', text: '当前没有已发布的文档，生成的静态站点首页和报告列表将显示为空。是否继续生成？', okText: '继续生成' });
      if (!go) return;
    }
    state.building = true;
    var btn = $('btnBuildStatic');
    btn.disabled = true;
    var oldText = btn.textContent;
    btn.textContent = '正在生成…';
    var progress = $('publishProgress');
    progress.classList.remove('hidden');
    $('publishResult').classList.add('hidden');
    $('publishBarFill').style.width = '2%';
    $('publishStatus').textContent = '准备打包…';
    try {
      var res = await window.StaticPublisher.build(function (ratio, text) {
        var pct = Math.max(2, Math.min(100, Math.round(ratio * 100)));
        $('publishBarFill').style.width = pct + '%';
        $('publishStatus').textContent = text || ('正在打包 ' + pct + '%');
      });
      state.buildResult = res;
      $('publishBarFill').style.width = '100%';
      $('publishStatus').textContent = '打包完成，共 ' + Store.formatSize(res.size);
      renderPublishResult();
      downloadBuildResult();
      toast('静态站点已生成并开始下载', 'success');
    } catch (e) {
      console.error(e);
      $('publishStatus').textContent = '生成失败：' + (e && e.message ? e.message : e);
      toast('静态站点生成失败：' + (e && e.message ? e.message : e), 'error');
    } finally {
      state.building = false;
      btn.disabled = false;
      btn.textContent = oldText;
    }
  }

  /* ---------- 备份 / 恢复 ---------- */
  async function exportBackup() {
    var btn = $('btnExport');
    btn.disabled = true;
    var old = btn.textContent;
    btn.textContent = '正在打包…';
    try {
      var payload = await Store.exportBackup();
      var blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = '教学成果奖-备份-' + dateStamp() + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      toast('已导出备份（' + payload.docs.length + ' 篇文档）', 'success');
    } catch (e) { toast('导出失败：' + (e.message || e), 'error'); }
    finally { btn.disabled = false; btn.textContent = old; }
  }
  function pickImportFile() { $('importFile').click(); }
  async function importBackupFlow() {
    if (!state.importFile) { toast('请先选择备份文件', 'error'); return; }
    var text;
    try { text = await state.importFile.text(); } catch (e) { toast('读取备份文件失败', 'error'); return; }
    var payload;
    try { payload = JSON.parse(text); } catch (e) { toast('备份文件不是有效的 JSON', 'error'); return; }
    if (!payload || payload.app !== 'jxcga-backup') { toast('备份文件格式不正确，请选择本系统导出的备份 JSON', 'error'); return; }
    var modeEl = document.querySelector('input[name="importMode"]:checked');
    var replace = modeEl && modeEl.value === 'replace';
    var count = Array.isArray(payload.docs) ? payload.docs.length : 0;
    var ok = await confirmDialog({
      title: '导入备份',
      text: (replace ? '覆盖导入会先清空当前全部文档，再导入备份中的 ' : '将把备份中的 ') + count + ' 篇文档' + (replace ? '。' : '合并到现有文档中。') + '确定继续吗？',
      okText: '开始导入', danger: replace
    });
    if (!ok) return;
    var btn = $('btnImport');
    btn.disabled = true;
    var old = btn.textContent;
    btn.textContent = '正在导入…';
    try {
      var res = await Store.importBackup(payload, { replace: replace });
      await refreshSettings();
      await reloadDocs();
      if (state.view === 'settings') loadSettingsForm();
      toast('导入完成，共 ' + res.imported + ' 篇文档', 'success');
      resetImportUI();
    } catch (e) { console.error(e); toast('导入失败：' + (e.message || e), 'error'); }
    finally { btn.textContent = old; if (state.importFile) btn.disabled = false; }
  }
  function resetImportUI() {
    state.importFile = null;
    $('importFile').value = '';
    $('importFileName').textContent = '未选择文件';
    $('btnImport').disabled = true;
  }
  async function clearAllDocs() {
    var ok = await confirmDialog({ title: '清空全部文档', text: '此操作会删除全部文档及其文件，且无法恢复。建议先导出备份。确定清空吗？', okText: '确认清空', danger: true });
    if (!ok) return;
    try { await Store.clearDocs(); await reloadDocs(); toast('已清空全部文档', 'success'); }
    catch (e) { toast('清空失败：' + (e.message || e), 'error'); }
  }
  async function resetSettingsFlow() {
    var ok = await confirmDialog({ title: '恢复默认设置', text: '站点名称、模板、首页文案、LOGO、图片、菜单、公告、分类与登录密码都将恢复为默认值。确定继续吗？', okText: '恢复默认', danger: true });
    if (!ok) return;
    try {
      state.settings = await Store.resetSettings();
      applyBranding();
      loadSettingsForm();
      toast('已恢复默认设置', 'success');
    } catch (e) { toast('操作失败：' + (e.message || e), 'error'); }
  }

  /* ---------- 载入示例文档 ---------- */
  async function loadDemo() {
    var btn = $('btnLoadDemo');
    btn.disabled = true;
    var old = btn.textContent;
    btn.textContent = '载入中…';
    try {
      var samples = [
        { fileName: 'sample-report.pdf', fileType: 'pdf', mime: 'application/pdf',
          title: '教学成果奖成果总结报告（PDF 示例）', category: '成果总结报告', author: '示例大学 教务处',
          date: '2025-12-20', summary: '示例 PDF 文档：演示 PDF.js 原版渲染、页码跳转、缩放、目录书签与缩略图功能。' },
        { fileName: 'sample-report.docx', fileType: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          title: '教学成果奖成果总结报告（Word 示例）', category: '成果总结报告', author: '示例大学 教务处',
          date: '2025-12-18', summary: '示例 Word 文档：演示 docx-preview 原版式还原、自动分页、目录与缩放浏览。' }
      ];
      var all = await Store.listDocs({ includeHidden: true });
      var existingFiles = {};
      all.forEach(function (d) { existingFiles[d.fileName] = true; });
      var order = await Store.nextOrder();
      var added = 0;
      for (var i = 0; i < samples.length; i++) {
        var s = samples[i];
        if (existingFiles[s.fileName]) continue;
        var resp;
        try { resp = await fetch('demo/' + s.fileName, { cache: 'no-store' }); }
        catch (e) { throw new Error('无法读取 demo 目录的示例文件，请通过本地服务器打开（运行 启动浏览.bat）'); }
        if (!resp.ok) throw new Error('示例文件缺失：demo/' + s.fileName);
        var blob = await resp.blob();
        var doc = {
          id: Store.uid('doc'), title: s.title, category: s.category, author: s.author, date: s.date, summary: s.summary,
          order: order, visible: true, fileName: s.fileName, fileType: s.fileType, fileSize: blob.size, mime: s.mime,
          createdAt: Date.now(), updatedAt: Date.now()
        };
        await Store.saveDoc(doc, blob);
        order += 10;
        added += 1;
      }
      await reloadDocs();
      if (added) toast('已载入 ' + added + ' 篇示例文档，可点击「预览」或返回首页查看效果', 'success');
      else toast('示例文档已存在，无需重复载入', 'warn');
    } catch (e) { console.error(e); toast((e && e.message) ? e.message : '载入示例失败', 'error'); }
    finally { btn.disabled = false; btn.textContent = old; }
  }

  /* ---------- 事件绑定 ---------- */
  function bindStaticEvents() {
    if (state.uiBound) return;
    state.uiBound = true;

    $('loginForm').addEventListener('submit', handleLogin);
    $('btnLogout').addEventListener('click', logout);
    document.querySelectorAll('.a-nav-item').forEach(function (b) {
      b.addEventListener('click', function () { switchView(b.getAttribute('data-view')); });
    });

    /* 文档管理 */
    $('btnUpload').addEventListener('click', async function () { openDocModal(null, await Store.nextOrder()); });
    $('btnEmptyUpload').addEventListener('click', async function () { openDocModal(null, await Store.nextOrder()); });
    $('btnLoadDemo').addEventListener('click', loadDemo);
    $('btnEmptyDemo').addEventListener('click', loadDemo);
    $('adminSearch').addEventListener('input', debounce(function (e) {
      state.keyword = e.target.value || '';
      renderDocTable();
    }, 120));
    $('docTableBody').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var tr = btn.closest('tr');
      if (!tr) return;
      var id = tr.getAttribute('data-id');
      var act = btn.getAttribute('data-act');
      if (act === 'edit') {
        var doc = null;
        state.docs.forEach(function (d) { if (d.id === id) doc = d; });
        if (doc) openDocModal(doc, 0);
      } else if (act === 'delete') deleteDocFlow(id);
      else if (act === 'up' || act === 'down') moveDoc(id, act);
    });
    $('docTableBody').addEventListener('change', function (e) {
      if (!e.target.matches('[data-act="toggle"]')) return;
      var tr = e.target.closest('tr');
      if (tr) toggleVisible(tr.getAttribute('data-id'), e.target.checked);
    });
    $('docModalClose').addEventListener('click', closeDocModal);
    $('btnCancelDoc').addEventListener('click', closeDocModal);
    $('btnSaveDoc').addEventListener('click', saveDocForm);
    $('docModal').addEventListener('click', function (e) { if (e.target === $('docModal')) closeDocModal(); });
    var zone = $('dropZone');
    zone.addEventListener('click', function () { $('fileInput').click(); });
    zone.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('fileInput').click(); } });
    ['dragenter', 'dragover'].forEach(function (ev) { zone.addEventListener(ev, function (e) { e.preventDefault(); e.stopPropagation(); zone.classList.add('dragover'); }); });
    ['dragleave', 'dragend'].forEach(function (ev) { zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.remove('dragover'); }); });
    zone.addEventListener('drop', function (e) {
      e.preventDefault(); e.stopPropagation(); zone.classList.remove('dragover');
      var files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length) acceptFile(files[0]);
    });
    $('fileInput').addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) acceptFile(e.target.files[0]);
      e.target.value = '';
    });
    $('fTitle').addEventListener('input', function () { state.editing.autoTitle = false; });

    /* 确认弹窗 */
    $('confirmOk').addEventListener('click', function () { closeConfirm(true); });
    $('confirmCancel').addEventListener('click', function () { closeConfirm(false); });
    $('confirmClose').addEventListener('click', function () { closeConfirm(false); });
    $('confirmModal').addEventListener('click', function (e) { if (e.target === $('confirmModal')) closeConfirm(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (!$('confirmModal').classList.contains('hidden')) { closeConfirm(false); return; }
      if (!$('docModal').classList.contains('hidden')) closeDocModal();
    });

    /* 模板 */
    $('templateCards').addEventListener('click', function (e) {
      var card = e.target.closest('[data-template]');
      if (card) chooseTemplate(card.getAttribute('data-template'));
    });

    /* LOGO */
    $('logoInput').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (f) handleLogoFile(f);
      e.target.value = '';
    });
    $('btnResetLogo').addEventListener('click', resetLogo);

    /* 图片管理 */
    $('heroImageInput').addEventListener('change', function (e) {
      addImages('hero', e.target.files);
      e.target.value = '';
    });
    $('galleryInput').addEventListener('change', function (e) {
      addImages('gallery', e.target.files);
      e.target.value = '';
    });
    function bindImageList(boxId, kind) {
      var box = $(boxId);
      if (!box) return;
      box.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-img-act]');
        if (!btn) return;
        var item = btn.closest('.img-item');
        if (!item) return;
        imageListAction(kind, parseInt(item.getAttribute('data-idx'), 10), btn.getAttribute('data-img-act'));
      });
      box.addEventListener('change', function (e) {
        if (!e.target.matches('[data-img-caption]')) return;
        var item = e.target.closest('.img-item');
        if (!item) return;
        updateImageCaption(kind, parseInt(item.getAttribute('data-idx'), 10), e.target.value.trim());
      });
    }
    bindImageList('heroImagesList', 'hero');
    bindImageList('galleryList', 'gallery');

    /* 导航菜单 */
    $('btnAddMenu').addEventListener('click', addMenu);
    $('menusList').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-menu-act]');
      if (!btn) return;
      var row = btn.closest('.menu-row');
      if (!row) return;
      menuListAction(parseInt(row.getAttribute('data-idx'), 10), btn.getAttribute('data-menu-act'));
    });
    $('menusList').addEventListener('change', function (e) {
      var field = e.target.getAttribute('data-menu-field');
      if (!field) return;
      var row = e.target.closest('.menu-row');
      if (!row) return;
      var val = field === 'visible' ? e.target.checked : e.target.value.trim();
      updateMenuField(parseInt(row.getAttribute('data-idx'), 10), field, val);
    });

    /* 通知公告 */
    $('btnAddNotice').addEventListener('click', addNotice);
    $('noticesList').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-notice-act]');
      if (!btn) return;
      var row = btn.closest('.notice-row');
      if (!row) return;
      noticeListAction(parseInt(row.getAttribute('data-idx'), 10), btn.getAttribute('data-notice-act'));
    });
    $('noticesList').addEventListener('change', function (e) {
      var field = e.target.getAttribute('data-notice-field');
      if (!field) return;
      var row = e.target.closest('.notice-row');
      if (!row) return;
      updateNoticeField(parseInt(row.getAttribute('data-idx'), 10), field, e.target.value.trim());
    });

    /* 单页管理 */
    $('btnAddPage').addEventListener('click', addPage);
    $('pagesList').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-page-act]');
      if (!btn) return;
      var card = btn.closest('.page-card');
      if (card) pageListAction(card.getAttribute('data-page-id'), btn.getAttribute('data-page-act'));
    });
    $('pagesList').addEventListener('change', function (e) {
      var field = e.target.getAttribute('data-page-field');
      if (!field) return;
      var card = e.target.closest('.page-card');
      if (card) savePageCard(card.getAttribute('data-page-id'), true);
    });

    /* 首页分区：版块显隐 / 简介 / 栏目分区 */
    $('homeSectionToggles').addEventListener('change', function (e) {
      if (!e.target.matches('[data-hs]')) return;
      savePatch({ homeSections: collectHomeSections() }, '首页版块显示已更新，刷新前台首页即可查看');
    });
    $('btnSaveIntro').addEventListener('click', saveIntroSettings);
    $('introImageInput').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (f) handleIntroImageFile(f);
      e.target.value = '';
    });
    $('btnClearIntroImage').addEventListener('click', clearIntroImage);
    $('btnAddZone').addEventListener('click', addZone);
    $('btnSaveTexts').addEventListener('click', saveTextsForm);
    $('btnResetTexts').addEventListener('click', resetTextsForm);
    document.querySelectorAll('[data-save-texts]').forEach(function (b) { b.addEventListener('click', saveTextsForm); });
    $('zonesList').addEventListener('click', function (e) {
      var itemBtn = e.target.closest('[data-item-act]');
      if (itemBtn) {
        var row = itemBtn.closest('.zrow');
        var zc = itemBtn.closest('.zone-card');
        if (row && zc) zoneItemAction(zc.getAttribute('data-zone-id'), row.getAttribute('data-item-id'), itemBtn.getAttribute('data-item-act'));
        return;
      }
      var btn = e.target.closest('[data-zone-act]');
      if (!btn) return;
      var card = btn.closest('.zone-card');
      if (card) zoneAction(card.getAttribute('data-zone-id'), btn.getAttribute('data-zone-act'));
    });
    $('zonesList').addEventListener('change', function (e) {
      var card = e.target.closest('.zone-card');
      if (!card) return;
      var zoneId = card.getAttribute('data-zone-id');
      var zf = e.target.getAttribute('data-zone-field');
      if (zf) {
        updateZoneField(zoneId, zf, zf === 'visible' ? e.target.checked : e.target.value);
        return;
      }
      var row = e.target.closest('.zrow');
      var field = e.target.getAttribute('data-item-field');
      if (row && field) updateZoneItemField(zoneId, row.getAttribute('data-item-id'), field, e.target.value);
    });

    /* 设置保存 & 密码 */
    $('btnSaveSettings').addEventListener('click', saveSiteSettings);
    $('btnChangePwd').addEventListener('click', changePassword);

    /* 静态发布 */
    $('btnBuildStatic').addEventListener('click', buildStaticSite);
    $('btnRedownload').addEventListener('click', downloadBuildResult);

    /* 备份 */
    $('btnExport').addEventListener('click', exportBackup);
    $('btnPickImport').addEventListener('click', pickImportFile);
    $('importFile').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      state.importFile = f || null;
      $('importFileName').textContent = f ? f.name : '未选择文件';
      $('btnImport').disabled = !f;
    });
    $('btnImport').addEventListener('click', importBackupFlow);
    $('btnClearDocs').addEventListener('click', clearAllDocs);
    $('btnResetSettings').addEventListener('click', resetSettingsFlow);

    /* 跨标签页同步 */
    Store.onChange(function (msg) {
      if (!msg) return;
      if (msg.type === 'docs' && !$('appView').classList.contains('hidden')) reloadDocs().catch(function () {});
      else if (msg.type === 'settings') {
        var selfSave = !!state.selfSaving;
        refreshSettings().then(function () {
          if (state.view === 'settings') loadSettingsForm();
          if (state.view === 'pages' && !selfSave) renderPagesList();
          if (state.view === 'home' && !selfSave) loadHomeForm();
          if (state.view === 'publish') updatePublishSummary();
        }).catch(function () {});
      }
    });
  }

  /* ---------- 启动 ---------- */
  async function init() {
    bindStaticEvents();
    try {
      await Store.ready();
      state.settings = await Store.getSettings();
      applyBranding();
    } catch (e) {
      showLogin();
      showLoginError('无法打开本地数据库：' + (e.message || e));
      return;
    }
    if (sessionStorage.getItem(SESSION_KEY) === '1') {
      try { await enterApp(); }
      catch (e) { showLogin(); showLoginError(e.message || String(e)); }
    } else {
      showLogin();
      setTimeout(function () { $('loginPassword').focus(); }, 60);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
