/* 教学成果奖 · 文档在线浏览（PDF.js + docx-preview） */
(function () {
  'use strict';

  var BASE_PDF_SCALE = 96 / 72; // 1.3333：PDF 点 → CSS 像素
  var ZOOM_STEPS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
  var MAX_THUMBS = 80;

  var state = {
    doc: null,
    settings: null,
    blob: null,
    kind: null,
    totalPages: 0,
    currentPage: 1,
    scaleMode: 'fit-width', // fit-width | fit-page | custom
    pdf: null,
    pages: [],
    pdfScale: 1,
    pdfCustomScale: BASE_PDF_SCALE,
    docxPages: [],
    docxZoom: 1,
    docxCustomZoom: 1,
    sidebarOpen: false,
    thumbsBuilt: false,
    scrollTick: 0,
    objectUrl: null
  };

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
    }, 2600);
  }
  function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }

  /* ---------- 浮层状态 ---------- */
  function showLoading(text) {
    $('overlay').classList.remove('hidden');
    $('loadingCard').classList.remove('hidden');
    $('errorCard').classList.add('hidden');
    if (text) $('loadingText').textContent = text;
  }
  function hideOverlay() { $('overlay').classList.add('hidden'); }
  function showError(title, text, detail) {
    $('overlay').classList.remove('hidden');
    $('loadingCard').classList.add('hidden');
    $('errorCard').classList.remove('hidden');
    $('errorTitle').textContent = title || '文档加载失败';
    $('errorText').textContent = text || '';
    var d = $('errorDetail');
    if (detail) { d.textContent = detail; d.classList.remove('hidden'); }
    else d.classList.add('hidden');
  }

  function detectKind(doc, blob) {
    var name = String(doc.fileName || doc.title || '').toLowerCase();
    var type = String(doc.fileType || blob.type || '').toLowerCase();
    if (type.indexOf('pdf') !== -1 || /\.pdf$/.test(name)) return 'pdf';
    if (type.indexOf('word') !== -1 || type.indexOf('docx') !== -1 || /\.docx$/.test(name)) return 'docx';
    if (/.doc$/.test(name)) return 'doc';
    return null;
  }

  /* ---------- 侧栏 ---------- */
  function setSidebar(open) {
    state.sidebarOpen = !!open;
    $('sidebar').classList.toggle('collapsed', !open);
    $('btnSidebar').classList.toggle('active', !!open);
    $('backdrop').classList.toggle('show', !!open && window.innerWidth <= 860);
  }
  function switchSidebarTab(tab) {
    if (tab === 'thumbs' && state.kind !== 'pdf') tab = 'outline';
    $('tabOutline').classList.toggle('active', tab === 'outline');
    $('tabThumbs').classList.toggle('active', tab === 'thumbs');
    $('paneOutline').classList.toggle('hidden', tab !== 'outline');
    $('paneThumbs').classList.toggle('hidden', tab !== 'thumbs');
    if (tab === 'thumbs') buildThumbs();
  }

  /* ---------- 页码与缩放显示 ---------- */
  function setPageCount(n) {
    state.totalPages = n || 0;
    $('pageCount').textContent = state.totalPages || '–';
    $('pageInput').max = Math.max(1, state.totalPages);
    updatePager();
  }
  function updatePager() {
    var cur = clamp(state.currentPage || 1, 1, Math.max(1, state.totalPages));
    $('pageInput').value = cur;
    $('btnPrev').disabled = cur <= 1;
    $('btnNext').disabled = cur >= state.totalPages;
  }
  function currentZoom() {
    if (state.kind === 'pdf') {
      var s = state.scaleMode === 'custom' ? state.pdfCustomScale : state.pdfScale;
      return s / BASE_PDF_SCALE;
    }
    return state.docxZoom;
  }
  function updateZoomLabel() {
    var z = currentZoom();
    $('zoomLabel').textContent = Math.round(z * 100) + '%';
    $('btnFitWidth').classList.toggle('active', state.scaleMode === 'fit-width');
  }

  /* ---------- 定位锚点（缩放 / 窗口变化时保持阅读位置） ---------- */
  function pageElements() {
    return state.kind === 'pdf'
      ? state.pages.map(function (p) { return p.el; })
      : state.docxPages;
  }
  function getAnchor() {
    var area = $('scrollArea');
    var ar = area.getBoundingClientRect();
    var els = pageElements();
    if (!els.length) return null;
    for (var i = 0; i < els.length; i++) {
      var r = els[i].getBoundingClientRect();
      if (r.bottom > ar.top + 24) {
        var ratio = (ar.top - r.top) / Math.max(1, r.height);
        if (ratio < 0) ratio = 0;
        if (ratio > 1) ratio = 1;
        return { index: i, ratio: ratio };
      }
    }
    return { index: els.length - 1, ratio: 0 };
  }
  function restoreAnchor(a) {
    if (!a) return;
    var area = $('scrollArea');
    var ar = area.getBoundingClientRect();
    var els = pageElements();
    var el = els[a.index];
    if (!el) return;
    var r = el.getBoundingClientRect();
    area.scrollTop += (r.top - ar.top) + a.ratio * r.height;
  }

  /* ---------- 页码跳转 ---------- */
  function goToPage(n, silent) {
    var total = state.totalPages;
    if (!total) return;
    n = clamp(parseInt(n, 10) || 1, 1, total);
    var els = pageElements();
    var el = els[n - 1];
    if (!el) return;
    var area = $('scrollArea');
    var ar = area.getBoundingClientRect();
    var r = el.getBoundingClientRect();
    var target = area.scrollTop + (r.top - ar.top) - 14;
    area.scrollTop = Math.max(0, target);
    state.currentPage = n;
    updatePager();
    updateActiveThumb();
    if (state.kind === 'pdf' && !silent) refreshPdfVisibility();
  }
  function zoomBy(dir) {
    var cur = currentZoom();
    var i;
    if (dir > 0) {
      for (i = 0; i < ZOOM_STEPS.length; i++) { if (ZOOM_STEPS[i] > cur + 0.02) { setZoom(ZOOM_STEPS[i]); return; } }
      setZoom(ZOOM_STEPS[ZOOM_STEPS.length - 1]);
    } else {
      for (i = ZOOM_STEPS.length - 1; i >= 0; i--) { if (ZOOM_STEPS[i] < cur - 0.02) { setZoom(ZOOM_STEPS[i]); return; } }
      setZoom(ZOOM_STEPS[0]);
    }
  }
  function setZoom(z) {
    z = clamp(z, 0.4, 3);
    state.scaleMode = 'custom';
    if (state.kind === 'pdf') {
      state.pdfCustomScale = z * BASE_PDF_SCALE;
      applyPdfLayout({ preserve: true });
    } else if (state.kind === 'docx') {
      state.docxCustomZoom = z;
      applyDocxLayout(true);
    }
  }
  function setFitWidth() {
    state.scaleMode = 'fit-width';
    if (state.kind === 'pdf') applyPdfLayout({ preserve: true });
    else if (state.kind === 'docx') applyDocxLayout(true);
  }

  /* ---------- PDF 初始化与渲染 ---------- */
  async function openPdfDocument(buf, password) {
    if (!window.pdfjsLib) throw new Error('PDF.js 库未加载成功，请检查 libs/pdfjs 目录是否完整。');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'libs/pdfjs/pdf.worker.min.js';
    var params = {
      data: buf.slice(0),
      cMapUrl: 'libs/pdfjs/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: 'libs/pdfjs/standard_fonts/'
    };
    if (password) params.password = password;
    try {
      return await window.pdfjsLib.getDocument(params).promise;
    } catch (e) {
      if (e && e.name === 'PasswordException') {
        var pwd = window.prompt('该 PDF 已加密，请输入打开密码：');
        if (pwd == null) throw new Error('文档已加密，未输入密码，无法打开。');
        return openPdfDocument(buf, pwd);
      }
      throw e;
    }
  }

  async function initPdf() {
    $('pdfContainer').classList.remove('hidden');
    $('docxContainer').classList.add('hidden');
    $('tabThumbs').classList.remove('hidden');
    var buf = await state.blob.arrayBuffer();
    var pdf = await openPdfDocument(buf, null);
    state.pdf = pdf;
    setPageCount(pdf.numPages);

    var container = $('pdfContainer');
    container.innerHTML = '';
    state.pages = [];
    for (var i = 1; i <= pdf.numPages; i++) {
      var el = document.createElement('div');
      el.className = 'pdf-page';
      el.setAttribute('data-page', i);
      el.innerHTML = '<div class="page-placeholder">第 ' + i + ' 页</div><span class="page-badge">' + i + ' / ' + pdf.numPages + '</span>';
      container.appendChild(el);
      state.pages.push({
        num: i, el: el, page: null, vpWidth: 0, vpHeight: 0,
        scale: 0, renderedScale: 0, canvas: null, token: 0,
        rendering: false, renderingScale: 0, renderTask: null, pending: null
      });
    }
    for (var p = 1; p <= pdf.numPages; p++) {
      var page = await pdf.getPage(p);
      var vp = page.getViewport({ scale: 1 });
      state.pages[p - 1].page = page;
      state.pages[p - 1].vpWidth = vp.width;
      state.pages[p - 1].vpHeight = vp.height;
    }

    applyPdfLayout({ toPage: 1 });
    loadPdfOutline();
    await queueRender(state.pages[0]);
  }

  async function loadPdfOutline() {
    var outline = null;
    try { outline = await state.pdf.getOutline(); } catch (e) { outline = null; }
    renderPdfOutline(outline || []);
  }
  function renderPdfOutline(items) {
    var pane = $('paneOutline');
    pane.innerHTML = '';
    if (!items.length) {
      pane.innerHTML = '<div class="v-pane-hint">该 PDF 未包含目录书签，可在「缩略图」中快速翻页。</div>';
      return;
    }
    var root = document.createElement('ul');
    root.className = 'outline-list';
    appendOutlineNodes(root, items, 0);
    pane.appendChild(root);
  }
  function appendOutlineNodes(parent, items, depth) {
    items.forEach(function (it, idx) {
      var li = document.createElement('li');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'outline-row' + (it.dest ? '' : ' no-dest');
      btn.innerHTML = '<span class="o-idx">' + (idx + 1) + '</span><span>' + esc(String(it.title || '未命名').trim()) + '</span>';
      if (it.dest) {
        btn.addEventListener('click', function () {
          gotoPdfDest(it.dest);
          if (window.innerWidth <= 860) setSidebar(false);
        });
      }
      li.appendChild(btn);
      if (it.items && it.items.length) {
        var sub = document.createElement('ul');
        sub.className = 'outline-children';
        appendOutlineNodes(sub, it.items, depth + 1);
        li.appendChild(sub);
      }
      parent.appendChild(li);
    });
  }
  async function gotoPdfDest(dest) {
    try {
      var arr = typeof dest === 'string' ? await state.pdf.getDestination(dest) : dest;
      if (!arr || !arr[0]) return;
      var index = await state.pdf.getPageIndex(arr[0]);
      goToPage(index + 1);
    } catch (e) {
      console.warn('目录跳转失败', e);
    }
  }

  function computePdfFitScale() {
    var area = $('scrollArea');
    var availW = Math.max(220, area.clientWidth - (window.innerWidth <= 860 ? 16 : 32) - 2);
    var maxW = 0, maxH = 0;
    state.pages.forEach(function (p) {
      if (p.vpWidth > maxW) maxW = p.vpWidth;
      if (p.vpHeight > maxH) maxH = p.vpHeight;
    });
    if (!maxW) return BASE_PDF_SCALE;
    if (state.scaleMode === 'fit-page') {
      var availH = Math.max(240, area.clientHeight - 52);
      return Math.min(availW / maxW, availH / maxH);
    }
    return availW / maxW;
  }

  function applyPdfLayout(opts) {
    opts = opts || {};
    if (!state.pages.length) return;
    var anchor = opts.preserve ? getAnchor() : null;
    var scale = state.scaleMode === 'custom' ? state.pdfCustomScale : computePdfFitScale();
    scale = clamp(scale, 0.2, 12);
    state.pdfScale = scale;

    state.pages.forEach(function (rec) {
      var w = Math.max(1, Math.round(rec.vpWidth * scale));
      var h = Math.max(1, Math.round(rec.vpHeight * scale));
      rec.el.style.width = w + 'px';
      rec.el.style.height = h + 'px';
      if (Math.abs(rec.scale - scale) > 0.001) {
        rec.scale = scale;
        rec.token += 1;
        if (rec.renderTask) { try { rec.renderTask.cancel(); } catch (e) { /* ignore */ } rec.renderTask = null; }
        rec.rendering = false;
        rec.pending = null;
        resetPageCanvas(rec);
      }
    });

    if (opts.toPage) {
      state.currentPage = 1;
      updatePager();
      var area = $('scrollArea');
      if (area) area.scrollTop = 0;
    }
    updateZoomLabel();
    if (anchor) restoreAnchor(anchor);
    refreshPdfVisibility();
    updateCurrentFromScroll();
  }

  function resetPageCanvas(rec) {
    if (rec.canvas && rec.canvas.parentNode) rec.canvas.parentNode.removeChild(rec.canvas);
    rec.canvas = null;
    rec.renderedScale = 0;
    if (!rec.el.querySelector('.page-placeholder')) {
      var ph = document.createElement('div');
      ph.className = 'page-placeholder';
      ph.textContent = '第 ' + rec.num + ' 页';
      rec.el.insertBefore(ph, rec.el.firstChild);
    }
  }

  function queueRender(rec) {
    if (!rec || !rec.page) return Promise.resolve();
    if (rec.canvas && Math.abs(rec.renderedScale - rec.scale) < 0.001) return Promise.resolve();
    if (rec.rendering && Math.abs(rec.renderingScale - rec.scale) < 0.001) return rec.pending || Promise.resolve();

    rec.rendering = true;
    rec.renderingScale = rec.scale;
    var token = ++rec.token;
    var scale = rec.scale;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var viewport = rec.page.getViewport({ scale: scale });
    var canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width * dpr));
    canvas.height = Math.max(1, Math.round(viewport.height * dpr));
    canvas.style.width = Math.round(viewport.width) + 'px';
    canvas.style.height = Math.round(viewport.height) + 'px';
    var ctx = canvas.getContext('2d', { alpha: false });
    if (ctx) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
    var renderTask = rec.page.render({
      canvasContext: ctx,
      viewport: viewport,
      transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null
    });
    rec.renderTask = renderTask;
    rec.pending = renderTask.promise.then(function () {
      if (token !== rec.token || Math.abs(rec.scale - scale) > 0.001) return;
      rec.rendering = false;
      rec.renderedScale = scale;
      var ph = rec.el.querySelector('.page-placeholder');
      if (ph) ph.remove();
      if (rec.canvas && rec.canvas.parentNode) rec.canvas.parentNode.removeChild(rec.canvas);
      rec.canvas = canvas;
      rec.el.insertBefore(canvas, rec.el.firstChild);
    }).catch(function (err) {
      if (token === rec.token) rec.rendering = false;
      if (err && err.name === 'RenderingCancelledException') return;
      console.warn('PDF 第 ' + rec.num + ' 页渲染失败：', err);
    }).then(function () {
      if (token === rec.token) rec.pending = null;
    });
    return rec.pending;
  }

  function refreshPdfVisibility() {
    if (state.kind !== 'pdf' || !state.pages.length) return;
    var area = $('scrollArea');
    var ar = area.getBoundingClientRect();
    var top = ar.top, bottom = ar.top + area.clientHeight;
    state.pages.forEach(function (rec) {
      var r = rec.el.getBoundingClientRect();
      var near = r.bottom >= top - 500 && r.top <= bottom + 500;
      if (near) {
        queueRender(rec);
      } else if (rec.canvas && (r.bottom < top - 2200 || r.top > bottom + 2200)) {
        // 远离视口时释放画布，避免长文档占用过多内存
        resetPageCanvas(rec);
      }
    });
  }

  /* ---------- 缩略图 ---------- */
  async function buildThumbs() {
    if (state.kind !== 'pdf' || state.thumbsBuilt || !state.pdf) return;
    state.thumbsBuilt = true;
    var list = $('thumbList');
    list.innerHTML = '';
    var total = Math.min(state.totalPages, MAX_THUMBS);
    for (var i = 1; i <= total; i++) {
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'thumb-item' + (i === state.currentPage ? ' active' : '');
      item.setAttribute('data-thumb-page', i);
      item.innerHTML = '<div class="thumb-canvas-wrap"><div class="thumb-placeholder">第 ' + i + ' 页</div></div><span class="thumb-num">' + i + '</span>';
      item.addEventListener('click', (function (n) {
        return function () {
          goToPage(n);
          if (window.innerWidth <= 860) setSidebar(false);
        };
      })(i));
      list.appendChild(item);
    }
    if (state.totalPages > MAX_THUMBS) {
      var hint = document.createElement('div');
      hint.className = 'v-pane-hint';
      hint.textContent = '仅显示前 ' + MAX_THUMBS + ' 页缩略图，可通过页码跳转其余页面。';
      list.appendChild(hint);
    }
    for (var p = 1; p <= total; p++) {
      if (state.kind !== 'pdf' || !state.pdf) break;
      try {
        var rec = state.pages[p - 1];
        var page = rec && rec.page ? rec.page : await state.pdf.getPage(p);
        var wrap = list.querySelector('[data-thumb-page="' + p + '"] .thumb-canvas-wrap');
        if (!wrap) continue;
        var base = page.getViewport({ scale: 1 });
        var cssScale = 132 / base.width;
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        var vp = page.getViewport({ scale: cssScale * dpr });
        var canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(vp.width));
        canvas.height = Math.max(1, Math.floor(vp.height));
        canvas.style.width = '100%';
        var ctx = canvas.getContext('2d', { alpha: false });
        if (ctx) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        wrap.innerHTML = '';
        wrap.appendChild(canvas);
      } catch (e) { /* 单页缩略图失败不影响浏览 */ }
    }
    updateActiveThumb();
  }
  function updateActiveThumb() {
    var list = $('thumbList');
    if (!list || !list.children.length) return;
    var prev = list.querySelector('.thumb-item.active');
    if (prev) prev.classList.remove('active');
    var cur = list.querySelector('[data-thumb-page="' + state.currentPage + '"]');
    if (cur) cur.classList.add('active');
  }

  /* ---------- Word（docx-preview） ---------- */
  async function initDocx() {
    $('docxContainer').classList.remove('hidden');
    $('pdfContainer').classList.add('hidden');
    if (!window.docx || !window.docx.renderAsync) throw new Error('Word 渲染库 docx-preview 未加载成功，请检查 libs/docx-preview 目录是否完整。');
    var host = $('docxContainer');
    host.innerHTML = '<div class="docx-loading">正在解析 Word 文档…</div>';
    var buf = await state.blob.arrayBuffer();
    var sig = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
    if (buf.byteLength < 4 || sig[0] !== 0x50 || sig[1] !== 0x4B) {
      throw new Error('该文件不是有效的 Word（.docx）文档。旧版 .doc 格式无法在浏览器中直接解析，请先用 Word / WPS 另存为 .docx 后重新上传。');
    }
    await window.docx.renderAsync(buf, host, null, {
      className: 'docx',
      inWrapper: true,
      ignoreWidth: false,
      ignoreHeight: true,
      ignoreFonts: false,
      breakPages: true,
      ignoreLastRenderedPageBreak: true,
      experimental: true,
      renderHeaders: true,
      renderFooters: true,
      renderFootnotes: true,
      renderEndnotes: true,
      useBase64URL: true
    });
    var sections = Array.prototype.slice.call(host.querySelectorAll('.docx-wrapper > section.docx'));
    if (!sections.length) throw new Error('未能解析出文档页面，文件可能已损坏或不是标准 .docx 文档。');
    state.docxPages = sections;
    setPageCount(sections.length);
    $('tabThumbs').classList.add('hidden');
    $('paneThumbs').classList.add('hidden');
    $('tabOutline').classList.add('active');
    $('paneOutline').classList.remove('hidden');
    buildDocxOutline(sections);
    applyDocxLayout(false);
    state.currentPage = 1;
    updatePager();
  }

  function measureDocxNaturalWidth() {
    var host = $('docxContainer');
    host.style.setProperty('--docx-zoom', '1');
    var w = 0, h = 0;
    state.docxPages.forEach(function (sec) {
      if (sec.offsetWidth > w) w = sec.offsetWidth;
      if (sec.offsetHeight > h) h = sec.offsetHeight;
    });
    return { w: w || 794, h: h || 1123 };
  }

  function applyDocxLayout(preserve) {
    if (!state.docxPages.length) return;
    var anchor = preserve ? getAnchor() : null;
    var host = $('docxContainer');
    var area = $('scrollArea');
    var zoom;
    if (state.scaleMode === 'custom') {
      zoom = state.docxCustomZoom;
    } else {
      var nat = measureDocxNaturalWidth();
      var availW = Math.max(220, area.clientWidth - (window.innerWidth <= 860 ? 16 : 32) - 2);
      if (state.scaleMode === 'fit-page') {
        var availH = Math.max(240, area.clientHeight - 52);
        zoom = Math.min(availW / nat.w, availH / nat.h);
      } else {
        zoom = availW / nat.w;
      }
      zoom = clamp(zoom, 0.35, 2.6);
    }
    state.docxZoom = zoom;
    host.style.setProperty('--docx-zoom', String(zoom));
    updateZoomLabel();
    if (anchor) restoreAnchor(anchor);
    updateCurrentFromScroll();
  }

  function buildDocxOutline(sections) {
    var pane = $('paneOutline');
    pane.innerHTML = '';
    var headings = [];
    var patterns = [];
    function styleOf(el) {
      var c = window.getComputedStyle(el);
      return { fs: parseFloat(c.fontSize) || 0, fw: parseInt(c.fontWeight, 10) || 400 };
    }
    // docx-preview 会把字号/加粗写在段落内部的 span 上，这里取段落内“文字最多”的节点的有效样式
    function dominantStyle(p) {
      var own = '';
      for (var n = p.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3) own += n.nodeValue || '';
      }
      var best = null, bestLen = own.replace(/\s+/g, '').length;
      var kids = p.querySelectorAll('span, strong, b, em, i, u, a, font');
      for (var k = 0; k < kids.length; k++) {
        var len = String(kids[k].textContent || '').replace(/\s+/g, '').length;
        if (len > bestLen) { best = kids[k]; bestLen = len; }
      }
      return styleOf(best || p);
    }
    var numbered = /^(第[一二三四五六七八九十百]+[章节篇部分]|[一二三四五六七八九十]+[、.．]|（[一二三四五六七八九十]+）|\d+[、.．])/;

    sections.forEach(function (sec, si) {
      var ps = sec.querySelectorAll('p');
      for (var i = 0; i < ps.length; i++) {
        var p = ps[i];
        if (p.closest('table')) continue;
        var text = String(p.textContent || '').replace(/\s+/g, ' ').trim();
        if (text.length < 2 || text.length > 70) continue;
        var st = dominantStyle(p);
        var fs = st.fs || 16;
        var fw = st.fw;
        var looksLikeMeta = /^[^，。；;]{1,10}[：:]/.test(text);
        var isDocTitle = si === 0 && i === 0 && !numbered.test(text);
        var isHeading = fw >= 600 && fs >= 17 && !looksLikeMeta && !isDocTitle && !/[。；;，,、：:]$/.test(text);
        if (isHeading) {
          headings.push({ el: p, text: text, size: fs, page: si + 1 });
        } else if (numbered.test(text) && fs >= 14.5 && text.length <= 40 && !/[。；;，,]$/.test(text)) {
          patterns.push({ el: p, text: text, size: fs, page: si + 1 });
        }
      }
    });

    var list = headings.length >= 2 ? headings : patterns;
    if (!list.length) {
      pane.innerHTML = '<div class="v-pane-hint">该 Word 文档未识别到标题目录，可通过页码跳转或滚动浏览。</div>';
      return;
    }
    var seen = {};
    var items = [];
    list.forEach(function (it) {
      var key = it.text + '@' + it.page;
      if (seen[key]) return;
      seen[key] = true;
      items.push(it);
    });
    items = items.slice(0, 80);
    var maxSize = 0;
    items.forEach(function (it) { if (it.size > maxSize) maxSize = it.size; });

    var ul = document.createElement('ul');
    ul.className = 'outline-list';
    items.forEach(function (it, i) {
      var li = document.createElement('li');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'outline-row';
      if (maxSize > 0 && it.size < maxSize * 0.85) li.style.paddingLeft = '16px';
      btn.innerHTML = '<span class="o-idx">' + (i + 1) + '</span><span>' + esc(it.text) + '</span>';
      btn.addEventListener('click', function () {
        scrollToElement(it.el);
        if (window.innerWidth <= 860) setSidebar(false);
      });
      li.appendChild(btn);
      ul.appendChild(li);
    });
    pane.appendChild(ul);
  }

  function scrollToElement(el) {
    var area = $('scrollArea');
    var ar = area.getBoundingClientRect();
    var r = el.getBoundingClientRect();
    area.scrollTop += (r.top - ar.top) - 40;
  }

  /* ---------- 滚动联动 ---------- */
  function updateCurrentFromScroll() {
    if (!state.totalPages) return;
    var area = $('scrollArea');
    var ar = area.getBoundingClientRect();
    if (!ar.height) return;
    var probe = ar.top + Math.min(160, area.clientHeight * 0.3);
    var els = pageElements();
    var page = 1;
    for (var i = 0; i < els.length; i++) {
      if (els[i].getBoundingClientRect().top <= probe) page = i + 1;
      else break;
    }
    if (page !== state.currentPage) {
      state.currentPage = page;
      updatePager();
      updateActiveThumb();
    }
  }
  function onScroll() {
    if (state.scrollTick) return;
    state.scrollTick = requestAnimationFrame(function () {
      state.scrollTick = 0;
      updateCurrentFromScroll();
      if (state.kind === 'pdf') refreshPdfVisibility();
    });
  }

  /* ---------- 下载 / 打印 / 全屏 ---------- */
  function downloadOriginal() {
    if (!state.blob) return;
    if (!state.objectUrl) state.objectUrl = URL.createObjectURL(state.blob);
    var name = state.doc.fileName || ((state.doc.title || '文档') + (state.kind === 'pdf' ? '.pdf' : '.docx'));
    var a = document.createElement('a');
    a.href = state.objectUrl;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); }, 100);
  }
  function printDocument() {
    if (state.kind === 'pdf') {
      if (!state.objectUrl) state.objectUrl = URL.createObjectURL(state.blob);
      var w = window.open(state.objectUrl, '_blank', 'noopener');
      if (!w) toast('浏览器拦截了新窗口，请允许弹出窗口后重试', 'warn');
      else toast('已在新窗口打开 PDF，可使用浏览器打印功能', 'success');
    } else {
      window.print();
    }
  }
  function toggleFullscreen() {
    var el = document.documentElement;
    if (!document.fullscreenElement) {
      if (el.requestFullscreen) el.requestFullscreen().catch(function () { toast('当前浏览器不支持全屏', 'warn'); });
    } else if (document.exitFullscreen) {
      document.exitFullscreen().catch(function () {});
    }
  }

  /* ---------- 键盘 ---------- */
  function onKeydown(e) {
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) {
      if (t === $('pageInput') && e.key === 'Enter') {
        e.preventDefault();
        goToPage(t.value);
        t.blur();
      }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    switch (e.key) {
      case 'ArrowLeft':
      case 'PageUp':
        e.preventDefault(); goToPage(state.currentPage - 1); break;
      case 'ArrowRight':
      case 'PageDown':
        e.preventDefault(); goToPage(state.currentPage + 1); break;
      case '+':
      case '=':
        e.preventDefault(); zoomBy(1); break;
      case '-':
      case '_':
        e.preventDefault(); zoomBy(-1); break;
      case '0':
        setFitWidth(); break;
      case 'Home':
        e.preventDefault(); goToPage(1); break;
      case 'End':
        e.preventDefault(); goToPage(state.totalPages); break;
      case 'f':
      case 'F':
        if (!e.ctrlKey && !e.metaKey) toggleFullscreen(); break;
      default: break;
    }
  }

  function bindUI() {
    $('btnSidebar').addEventListener('click', function () { setSidebar(!state.sidebarOpen); });
    $('backdrop').addEventListener('click', function () { setSidebar(false); });
    $('tabOutline').addEventListener('click', function () { switchSidebarTab('outline'); });
    $('tabThumbs').addEventListener('click', function () { switchSidebarTab('thumbs'); });
    $('btnPrev').addEventListener('click', function () { goToPage(state.currentPage - 1); });
    $('btnNext').addEventListener('click', function () { goToPage(state.currentPage + 1); });
    $('pageInput').addEventListener('change', function (e) { goToPage(e.target.value); e.target.blur(); });
    $('pageInput').addEventListener('focus', function (e) { e.target.select(); });
    $('btnZoomIn').addEventListener('click', function () { zoomBy(1); });
    $('btnZoomOut').addEventListener('click', function () { zoomBy(-1); });
    $('btnFitWidth').addEventListener('click', setFitWidth);
    $('btnDownload').addEventListener('click', downloadOriginal);
    $('btnPrint').addEventListener('click', printDocument);
    $('btnFullscreen').addEventListener('click', toggleFullscreen);
    $('btnRetry').addEventListener('click', function () { location.reload(); });
    $('scrollArea').addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('keydown', onKeydown);
    window.addEventListener('resize', debounce(function () {
      if (!state.totalPages) return;
      if (state.kind === 'pdf') {
        if (state.scaleMode !== 'custom') applyPdfLayout({ preserve: true });
      } else if (state.kind === 'docx') {
        if (state.scaleMode !== 'custom') applyDocxLayout(true);
      }
      if (window.innerWidth > 860) $('backdrop').classList.remove('show');
    }, 160));
    window.addEventListener('beforeunload', function () {
      if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
    });
    document.addEventListener('fullscreenchange', function () {
      // 全屏切换后重新计算适应宽度
      if (!state.totalPages) return;
      setTimeout(function () {
        if (state.kind === 'pdf' && state.scaleMode !== 'custom') applyPdfLayout({ preserve: true });
        else if (state.kind === 'docx' && state.scaleMode !== 'custom') applyDocxLayout(true);
      }, 60);
    });
  }

  /* ---------- 启动 ---------- */
  async function boot() {
    bindUI();
    setSidebar(window.innerWidth >= 1100);
    showLoading();
    var params = new URLSearchParams(location.search);
    var id = params.get('id');
    if (!id) {
      showError('缺少文档参数', '请从报告列表页点击「在线浏览」进入本文档。');
      return;
    }
    try {
      await Store.ready();
      state.settings = await Store.getSettings();
      var doc = await Store.getDoc(id);
      if (!doc) {
        showError('文档不存在', '该文档可能已被删除，或链接已失效，请返回列表重新选择。');
        return;
      }
      if (doc.visible === false && params.get('preview') !== '1') {
        showError('文档暂未发布', '该文档尚未在前台公开展示，请返回列表查看其他报告。');
        return;
      }
      state.doc = doc;
      document.title = (doc.title || '文档浏览') + ' · ' + (state.settings.siteTitle || '教学成果奖');
      var kindLabel = doc.fileType === 'pdf' ? 'PDF 文档' : 'Word 文档';
      $('docTitle').innerHTML = esc(doc.title || '未命名文档') + '<small>' + esc(kindLabel) + '</small>';
      $('btnDownload').title = '下载原文件（' + (doc.fileName || '') + '）';

      var blob = await Store.getFileBlob(id);
      if (!blob) {
        showError('文件缺失', '未找到该文档的文件内容，可能本地数据已损坏，请进入后台重新上传。');
        return;
      }
      state.blob = blob;
      state.kind = detectKind(doc, blob);
      if (state.kind === 'doc') {
        showError('暂不支持旧版 .doc 格式', '请使用 Word / WPS 将文档另存为 .docx 后，在后台重新上传。', '.doc → .docx 转换后即可在线浏览');
        return;
      }
      if (state.kind !== 'pdf' && state.kind !== 'docx') {
        showError('暂不支持该文档格式', '当前仅支持在线浏览 PDF 与 Word（.docx）文档。', '文件：' + (doc.fileName || '未知'));
        return;
      }

      state.scaleMode = (state.settings && state.settings.defaultView) || 'fit-width';
      state.sidebarOpen = window.innerWidth >= 1100;
      setSidebar(state.sidebarOpen);

      if (state.kind === 'pdf') {
        showLoading('正在解析 PDF 文档…');
        await initPdf();
      } else {
        showLoading('正在解析 Word 文档…');
        await initDocx();
      }
      // 等待首屏渲染后再隐藏加载层
      await new Promise(function (resolve) { requestAnimationFrame(function () { requestAnimationFrame(resolve); }); });
      hideOverlay();
      updateZoomLabel();
      updateCurrentFromScroll();
    } catch (e) {
      console.error(e);
      showError('文档加载失败', humanError(e), (e && e.message) ? e.message : '');
    }
  }

  function humanError(e) {
    var msg = (e && e.message) ? String(e.message) : '';
    if (/Invalid PDF|InvalidPDF/i.test(msg)) return 'PDF 文件无效或已损坏，无法解析，请重新上传正确文件。';
    if (/Password/i.test(msg)) return msg;
    if (/docx|Word|zip|central directory/i.test(msg)) return 'Word 文档解析失败，请确认文件为有效的 .docx 格式（可尝试用 Word 重新另存为 .docx）。';
    if (/fetch|Failed to load|worker/i.test(msg)) return '文档解析组件加载失败，请刷新重试，或通过本地服务器（启动浏览.bat）访问。';
    return msg || '未知错误，请刷新重试。';
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
