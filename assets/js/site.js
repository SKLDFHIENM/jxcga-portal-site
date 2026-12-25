/* 教学成果奖 · 前台门户脚本（首页 + 成果报告列表，共用） */
(function () {
  'use strict';

  var page = document.body.getAttribute('data-page') || 'reports';
  var DEFAULT_LOGO = 'assets/img/logo-default.svg';
  var state = {
    settings: null,
    docs: [],
    category: '全部',
    keyword: '',
    sort: 'default',
    swiper: null,
    isStatic: false,
    gallery: []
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
  function prefersReduced() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  function toast(msg, type) {
    var wrap = $('toastWrap');
    if (!wrap) return;
    var node = document.createElement('div');
    node.className = 'toast ' + (type || '');
    node.textContent = msg;
    wrap.appendChild(node);
    setTimeout(function () { node.classList.add('leaving'); setTimeout(function () { node.remove(); }, 220); }, 2600);
  }
  function refreshAos() {
    if (window.AOS && typeof window.AOS.refreshHard === 'function') {
      try { window.AOS.refreshHard(); } catch (e) { /* ignore */ }
    }
  }
  function setText(id, value) {
    var el = $(id);
    if (el) el.textContent = value == null ? '' : value;
  }
  function setOptText(id, value) {
    var el = $(id);
    if (!el) return;
    var v = value == null ? '' : String(value);
    el.textContent = v;
    el.classList.toggle('hidden', !v.trim());
  }
  // 读取后台可编辑的前台文案（settings.texts），缺省时使用 fallback
  function tv(tx, key, fb) {
    var v = tx ? tx[key] : undefined;
    return (v == null) ? fb : v;
  }
  function iconCls(raw, fallback) {
    var v = String(raw || '').trim();
    if (v && !/^bi-/.test(v)) v = 'bi-' + v;
    return /^bi-[a-z0-9-]+$/i.test(v) ? v : fallback;
  }
  function setEyebrow(id, text) {
    var el = $(id);
    if (!el) return;
    var ico = el.querySelector('i');
    var cls = ico ? ico.className : 'bi bi-star';
    var val = String(text == null ? '' : text).trim();
    el.innerHTML = val ? '<i class="' + esc(cls) + '"></i> ' + esc(val) : '';
    el.classList.toggle('hidden', !val);
  }
  function setSectionTitle(id, title, em) {
    var el = $(id);
    if (!el) return;
    var t = String(title == null ? '' : title).trim();
    var e = String(em == null ? '' : em).trim();
    el.innerHTML = esc(t) + (e ? ' <em>' + esc(e) + '</em>' : '');
  }

  /* ---------- 设置应用 ---------- */
  function applyTheme(s) {
    var allowed = { royal: 1, azure: 1, jade: 1, ink: 1 };
    var tpl = allowed[s.template] ? s.template : 'royal';
    document.body.setAttribute('data-theme', tpl);
  }

  function applyLogo(s) {
    var src = s.logo || DEFAULT_LOGO;
    ['brandLogo', 'footerLogo'].forEach(function (id) { if ($(id)) $(id).src = src; });
    var fav = $('favicon');
    if (fav) fav.href = s.logo || 'assets/img/favicon.svg';
  }

  function menuLinkOf(m) { return String(m && m.link || '').trim(); }
  function isExternalLink(link) { return /^(https?:)?\/\//i.test(link) || /^mailto:|^tel:/i.test(link); }
  function isMenuActive(link) {
    if (!link || isExternalLink(link)) return false;
    var cur = (location.pathname.split('/').pop() || 'index.html');
    var pieces = String(link).split('#');
    var pathPart = pieces[0] || cur;
    var hashPart = pieces[1] ? '#' + pieces[1] : '';
    var qIdx = pathPart.indexOf('?');
    var file = (qIdx >= 0 ? pathPart.slice(0, qIdx) : pathPart) || cur;
    var query = qIdx >= 0 ? pathPart.slice(qIdx + 1) : '';
    if (file !== cur) return false;
    if (hashPart && hashPart !== (location.hash || '')) return false;
    if (query) {
      try {
        var want = new URLSearchParams(query), have = new URLSearchParams(location.search), ok = true;
        want.forEach(function (v, k) { if (have.get(k) !== v) ok = false; });
        if (!ok) return false;
      } catch (e) { /* ignore */ }
    }
    return true;
  }

  function renderNav(s) {
    var menus = (s.menus || []).filter(function (m) { return m && m.visible !== false && String(m.name || '').trim(); });
    var html = menus.map(function (m) {
      var link = menuLinkOf(m);
      if (!link) link = '#';
      var cls = isMenuActive(link) ? ' class="active"' : '';
      var ext = isExternalLink(link) ? ' target="_blank" rel="noopener"' : '';
      return '<a href="' + esc(link) + '"' + cls + ext + '>' + esc(m.name) + '</a>';
    }).join('');
    if ($('siteNav')) $('siteNav').innerHTML = html;
    if ($('footerNav')) {
      $('footerNav').innerHTML = menus.map(function (m) {
        var link = menuLinkOf(m) || '#';
        var ext = isExternalLink(link) ? ' target="_blank" rel="noopener"' : '';
        return '<a href="' + esc(link) + '"' + ext + '>' + esc(m.name) + '</a>';
      }).join('');
    }
  }

  function applyCommonSettings(s) {
    var tx = s.texts || {};
    applyTheme(s);
    applyLogo(s);
    setText('siteTitle', s.siteTitle || '教学成果奖');
    setText('siteSubtitle', (s.heroKicker || 'Teaching Achievement Awards').toUpperCase());
    setText('footerTitle', s.siteTitle || '教学成果奖');
    setText('footerDesc', s.heroIntro || '');
    setText('footerContact', s.contact || '');
    setText('footerText', s.footer || '');
    setText('adminLinkText', tv(tx, 'adminLabel', '后台管理'));
    setText('crumbHome', tv(tx, 'crumbHome', '首页'));
    setText('footerNavTitle', tv(tx, 'footerNavTitle', '快速导航'));
    setText('footerContactTitle', tv(tx, 'footerContactTitle', '联系我们'));
    setText('footerTech', tv(tx, 'footerTech', 'HTML5 · PDF.js · docx-preview · 支持离线运行'));
    renderNav(s);
    if (state.isStatic) {
      ['adminLink', 'homeEmptyAdmin', 'emptyAdminBtn'].forEach(function (id) { if ($(id)) $(id).classList.add('hidden'); });
    }
  }

  /* ---------- 首页 ---------- */
  // 主标题含“· / • / | / ｜”等分隔符时，拆成不可断开的片段：窄屏只在分隔处换行，避免把“成果奖”之类的词拆开
  function renderHeroTitle(raw) {
    var el = $('heroTitle');
    if (!el) return;
    var text = String(raw == null || raw === '' ? '教学成果奖成果总结报告' : raw).replace(/\s+/g, ' ').trim();
    if (!/[·•|｜]/.test(text)) { el.textContent = text; return; }
    var tokens = text.split(/\s*([·•|｜])\s*/);
    var segs = [];
    for (var i = 0; i < tokens.length; i++) {
      if (i % 2 === 1) {
        var next = tokens[i + 1] || '';
        segs.push(tokens[i] + (next ? ' ' + next : ''));
        i += 1;
      } else {
        segs.push(tokens[i]);
      }
    }
    segs = segs.filter(function (s) { return s && s.trim(); });
    if (segs.length < 2) { el.textContent = text; return; }
    el.innerHTML = segs.map(function (s) { return '<span class="ht-seg">' + esc(s) + '</span>'; }).join(' ');
  }

  function applyHomeSettings(s) {
    applyHomeTexts(s);
    setText('heroKicker', s.heroKicker || 'Teaching Achievement Awards');
    renderHeroTitle(s.heroTitle);
    setText('heroSub', s.heroSubtitle || '');
    setText('heroIntro', s.heroIntro || '');
    var hp = $('heroPrimary');
    if (hp) {
      hp.setAttribute('href', s.heroCtaPrimaryLink || 'reports.html');
      var sp = hp.querySelector('span');
      if (sp) sp.textContent = s.heroCtaPrimary || '浏览成果报告';
    }
    var hs = $('heroSecondary');
    if (hs) {
      var link = s.heroCtaSecondaryLink || '#notices';
      hs.setAttribute('href', link);
      if (/^https?:/i.test(link)) hs.setAttribute('target', '_blank');
      var ss = hs.querySelector('span');
      if (ss) ss.textContent = s.heroCtaSecondary || '查看通知公告';
    }
    var sub = $('heroSub'); if (sub) sub.classList.toggle('hidden', !s.heroSubtitle);
    var intro = $('heroIntro'); if (intro) intro.classList.toggle('hidden', !s.heroIntro);
    setupHeroSlides(s);
    renderNotices(s);
    renderGallery(s);
    renderIntro(s);
    renderZones(s);
    applyHomeSections(s);
  }

  /* 首页固定文案：版块小标 / 标题 / 副标题 / 按钮、横幅标签与悬浮卡片（后台「前台文案」可改） */
  function applyHomeTexts(s) {
    var tx = s.texts || {};
    var badgeBox = $('heroBadges');
    if (badgeBox) {
      var badges = Array.isArray(tx.heroBadges) ? tx.heroBadges.filter(function (b) { return b && String(b.text || '').trim(); }) : [];
      badgeBox.innerHTML = badges.map(function (b) {
        return '<span><i class="bi ' + iconCls(b.icon, 'bi-stars') + '"></i>' + esc(String(b.text).trim()) + '</span>';
      }).join('');
      badgeBox.classList.toggle('hidden', !badges.length);
    }
    ['A', 'B'].forEach(function (sfx) {
      var el = $('heroFloat' + sfx);
      if (!el) return;
      var fTitle = String(tv(tx, 'heroFloat' + sfx + 'Title', '')).trim();
      var fSub = String(tv(tx, 'heroFloat' + sfx + 'Sub', '')).trim();
      if (!fTitle && !fSub) { el.classList.add('hidden'); return; }
      el.classList.remove('hidden');
      el.innerHTML = '<i class="bi ' + iconCls(tv(tx, 'heroFloat' + sfx + 'Icon', 'bi-stars'), 'bi-stars') + '"></i><div><b>' + esc(fTitle) + '</b><span>' + esc(fSub) + '</span></div>';
    });

    setEyebrow('reportsEyebrow', tv(tx, 'reportsEyebrow', 'Featured Reports'));
    setSectionTitle('reportsTitle', tv(tx, 'reportsTitle', '成果报告'), tv(tx, 'reportsTitleEm', '精选'));
    setOptText('reportsSubtitle', tv(tx, 'reportsSubtitle', ''));
    var more = $('reportsMore'), moreText = $('reportsMoreText');
    if (more && moreText) {
      var mt = String(tv(tx, 'reportsMoreText', '查看全部报告') || '').trim();
      if (mt) {
        moreText.textContent = mt;
        var ml = String(tv(tx, 'reportsMoreLink', 'reports.html') || '').trim() || 'reports.html';
        more.setAttribute('href', ml);
        if (/^https?:/i.test(ml)) more.setAttribute('target', '_blank'); else more.removeAttribute('target');
        more.classList.remove('hidden');
      } else more.classList.add('hidden');
    }
    setText('reportsEmptyTitle', tv(tx, 'reportsEmptyTitle', '暂未发布成果报告'));
    setText('homeEmptyText', tv(tx, 'reportsEmptyText', ''));
    setText('homeEmptyAdmin', tv(tx, 'reportsEmptyBtn', '进入后台管理'));

    setEyebrow('noticesEyebrow', tv(tx, 'noticesEyebrow', 'Notices'));
    setText('noticesTitle', tv(tx, 'noticesTitle', '通知公告'));
    setOptText('noticesSubtitle', tv(tx, 'noticesSubtitle', ''));

    setEyebrow('galleryEyebrow', tv(tx, 'galleryEyebrow', 'Gallery'));
    setText('galleryTitle', tv(tx, 'galleryTitle', '成果风采'));
    setOptText('gallerySubtitle', tv(tx, 'gallerySubtitle', ''));

    setOptText('ctaKicker', tv(tx, 'ctaKicker', 'Reports Library'));
    setText('ctaTitle', tv(tx, 'ctaTitle', '查阅完整成果报告库'));
    setOptText('ctaSubtitle', tv(tx, 'ctaSubtitle', ''));
    var cta = $('ctaButton'), ctaText = $('ctaButtonText');
    if (cta && ctaText) {
      ctaText.textContent = tv(tx, 'ctaButton', '进入报告库') || '进入报告库';
      var cl = String(tv(tx, 'ctaLink', 'reports.html') || '').trim() || 'reports.html';
      cta.setAttribute('href', cl);
      if (/^https?:/i.test(cl)) cta.setAttribute('target', '_blank'); else cta.removeAttribute('target');
    }
  }

  function setupHeroSlides(s) {
    var hero = $('hero');
    var sw = $('heroSwiper');
    var wrap = $('heroSlides');
    if (!hero || !sw || !wrap) return;
    var imgs = (s.heroImages || []).filter(function (x) { return x && x.src; });
    if (state.swiper) { try { state.swiper.destroy(true, true); } catch (e) { /* ignore */ } state.swiper = null; }
    if (!imgs.length) {
      sw.classList.add('hidden');
      hero.classList.remove('has-slides');
      wrap.innerHTML = '';
      return;
    }
    sw.classList.remove('hidden');
    hero.classList.add('has-slides');
    wrap.innerHTML = imgs.map(function (img) {
      var alt = esc(img.caption || img.name || '首页横幅');
      return '<div class="swiper-slide"><img src="' + esc(img.src) + '" alt="' + alt + '"></div>';
    }).join('');
    if (window.Swiper) {
      try {
        state.swiper = new window.Swiper(sw, {
          loop: imgs.length > 1,
          effect: 'fade',
          fadeEffect: { crossFade: true },
          speed: prefersReduced() ? 0 : 950,
          autoplay: imgs.length > 1 ? { delay: 5600, disableOnInteraction: false } : false,
          pagination: { el: $('heroDots'), clickable: true },
          allowTouchMove: imgs.length > 1,
          grabCursor: imgs.length > 1
        });
      } catch (e) { console.warn('轮播初始化失败', e); }
    }
  }

  function parseDate(str) {
    var m = /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/.exec(String(str || '').trim());
    if (!m) return null;
    return { y: m[1], m: ('0' + m[2]).slice(-2), d: ('0' + m[3]).slice(-2) };
  }
  function renderNotices(s) {
    var box = $('noticeList');
    if (!box) return;
    var tx = (s && s.texts) || {};
    var list = Array.isArray(s.notices) ? s.notices.filter(function (n) { return n && String(n.title || '').trim(); }) : [];
    if (!list.length) {
      box.innerHTML = '<div class="notice-empty">' + esc(tv(tx, 'noticesEmpty', '暂无通知公告')) + '</div>';
      return;
    }
    var datePrefix = String(tv(tx, 'noticeDatePrefix', '发布日期：') == null ? '' : tv(tx, 'noticeDatePrefix', '发布日期：'));
    var noDateText = String(tv(tx, 'noticeNoDateText', '通知公告') == null ? '' : tv(tx, 'noticeNoDateText', '通知公告'));
    box.innerHTML = list.map(function (n) {
      var dt = parseDate(n.date);
      var badge = '<div class="notice-date"><b>' + esc(dt ? dt.d : '·') + '</b><span>' + esc(dt ? dt.y + '.' + dt.m : tv(tx, 'noticeBadgeDefault', '公告')) + '</span></div>';
      var title = '<div class="notice-body"><div class="notice-title">' + esc(n.title) + '</div><div class="notice-sub">' + (n.date ? esc(datePrefix) + esc(n.date) : esc(noDateText)) + '</div></div>';
      var link = String(n.link || '').trim();
      if (link) {
        var ext = isExternalLink(link) ? ' target="_blank" rel="noopener"' : '';
        return '<a class="notice-item" href="' + esc(link) + '"' + ext + '>' + badge + title + '<i class="bi bi-arrow-up-right notice-arrow"></i></a>';
      }
      return '<div class="notice-item">' + badge + title + '<i class="bi bi-megaphone notice-arrow"></i></div>';
    }).join('');
  }

  function renderGallery(s) {
    var sec = $('gallery'), grid = $('galleryGrid');
    if (!sec || !grid) return;
    var off = !!(s.homeSections && s.homeSections.gallery === false);
    state.gallery = (s.gallery || []).filter(function (g) { return g && g.src; });
    if (!state.gallery.length || off) { sec.classList.add('hidden'); grid.innerHTML = ''; return; }
    sec.classList.remove('hidden');
    grid.innerHTML = state.gallery.map(function (g, i) {
      var cap = g.caption || g.name || '成果风采';
      return '<button type="button" class="gallery-item" data-gallery-index="' + i + '" data-aos="zoom-in" data-aos-delay="' + ((i % 3) * 70) + '" aria-label="查看图片：' + esc(cap) + '">' +
        '<img src="' + esc(g.src) + '" alt="' + esc(cap) + '" loading="lazy">' +
        '<span class="gallery-caption">' + esc(cap) + '</span></button>';
    }).join('');
  }

  function openLightbox(index) {
    var g = state.gallery[index];
    if (!g || !$('lightbox')) return;
    $('lightboxImg').src = g.src;
    $('lightboxImg').alt = g.caption || g.name || '成果风采';
    $('lightboxCaption').textContent = g.caption || g.name || '';
    $('lightbox').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }
  function closeLightbox() {
    if (!$('lightbox')) return;
    $('lightbox').classList.add('hidden');
    $('lightboxImg').src = '';
    document.body.style.overflow = '';
  }

  /* ---------- 首页：成果奖简介分区 ---------- */
  function introDefaultVisual(tx) {
    var vTitle = String(tv(tx, 'introVisualTitle', '教学成果奖') || '').trim();
    var vEn = String(tv(tx, 'introVisualEn', 'TEACHING ACHIEVEMENT AWARDS') || '').trim();
    var vTags = String(tv(tx, 'introVisualTags', '四年一评|最高荣誉') || '').split(/[|｜]/).map(function (x) { return x.trim(); }).filter(Boolean);
    return '<span class="iv-ring"></span><span class="iv-glow"></span>' +
      '<div class="iv-badge"><i class="bi bi-award-fill"></i></div>' +
      (vTitle ? '<strong class="iv-title">' + esc(vTitle) + '</strong>' : '') +
      (vEn ? '<span class="iv-en">' + esc(vEn) + '</span>' : '') +
      (vTags.length ? '<div class="iv-tags">' + vTags.map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('') + '</div>' : '');
  }
  function renderIntro(s) {
    var sec = $('intro');
    if (!sec) return;
    var it = (s && s.intro) || {};
    var on = !(s && s.homeSections && s.homeSections.intro === false);
    var hasContent = String(it.title || '').trim() || String(it.text || '').trim();
    if (!on || !hasContent) { sec.classList.add('hidden'); return; }
    sec.classList.remove('hidden');
    var visual = $('introVisual');
    if (visual) {
      if (it.image) visual.innerHTML = '<img class="iv-img" src="' + esc(it.image) + '" alt="' + esc(it.title || '成果奖简介') + '">';
      else visual.innerHTML = introDefaultVisual(s.texts || {});
    }
    var eb = $('introEyebrow');
    if (eb) eb.innerHTML = '<i class="bi bi-bank"></i> ' + esc(String(it.eyebrow || '').trim() || 'About the Award');
    setText('introTitle', it.title || '国家教学成果奖简介');
    var textBox = $('introText');
    if (textBox) {
      var paras = String(it.text || '').split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
      textBox.innerHTML = paras.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('');
      textBox.classList.toggle('hidden', !paras.length);
    }
    var pointsBox = $('introPoints');
    if (pointsBox) {
      var bullets = Array.isArray(it.bullets) ? it.bullets.filter(function (b) { return String(b || '').trim(); }) : [];
      pointsBox.innerHTML = bullets.map(function (b) { return '<li><i class="bi bi-patch-check-fill"></i><span>' + esc(b) + '</span></li>'; }).join('');
      pointsBox.classList.toggle('hidden', !bullets.length);
    }
    var btn = $('introBtn'), actions = $('introActions');
    if (btn && actions) {
      var bText = String(it.buttonText || '').trim(), bLink = String(it.buttonLink || '').trim();
      if (bText && bLink) {
        actions.classList.remove('hidden');
        btn.setAttribute('href', bLink);
        if (/^https?:/i.test(bLink)) btn.setAttribute('target', '_blank'); else btn.removeAttribute('target');
        var sp = btn.querySelector('span'); if (sp) sp.textContent = bText;
      } else actions.classList.add('hidden');
    }
  }

  /* ---------- 首页：自定义栏目分区（列表 / 卡片 / 快捷入口） ---------- */
  function zoneHrefAttrs(link) { return isExternalLink(link) ? ' target="_blank" rel="noopener"' : ''; }
  function renderZoneItems(z, tx) {
    var layout = (z.layout === 'cards' || z.layout === 'links') ? z.layout : 'list';
    var items = (z.items || []).filter(function (it) { return it && String(it.title || '').trim(); });
    if (!items.length) return '<div class="zone-empty"><i class="bi bi-inbox"></i><span>' + esc(tv(tx, 'zoneEmptyText', '该栏目暂无内容，可在后台「首页分区」中添加')) + '</span></div>';
    if (layout === 'cards') {
      return '<div class="zone-cards-grid">' + items.map(function (it, i) {
        var link = String(it.link || '').trim();
        var titleHtml = link ? '<a href="' + esc(link) + '"' + zoneHrefAttrs(link) + '>' + esc(it.title) + '</a>' : esc(it.title);
        return '<article class="zcard" data-aos="fade-up" data-aos-delay="' + (Math.min(i, 5) * 60) + '">' +
          '<span class="zcard-idx" aria-hidden="true">' + ('0' + (i + 1)).slice(-2) + '</span>' +
          '<div class="zcard-top">' + (it.tag ? '<span class="zcard-tag">' + esc(it.tag) + '</span>' : '<span class="zcard-tag ghost">' + esc(z.name || '栏目') + '</span>') +
            (it.date ? '<span class="zcard-date"><i class="bi bi-calendar3"></i> ' + esc(it.date) + '</span>' : '') + '</div>' +
          '<h3 class="zcard-title">' + titleHtml + '</h3>' +
          (it.summary ? '<p class="zcard-summary">' + esc(it.summary) + '</p>' : '') +
          (link ? '<a class="zcard-more" href="' + esc(link) + '"' + zoneHrefAttrs(link) + '>查看详情 <i class="bi bi-arrow-right"></i></a>' : '') +
        '</article>';
      }).join('') + '</div>';
    }
    if (layout === 'links') {
      return '<div class="zone-links-grid">' + items.map(function (it, i) {
        var link = String(it.link || '').trim();
        var rawIcon = String(it.icon || '').trim();
        var icon = /^bi-[a-z0-9-]+$/i.test(rawIcon) ? rawIcon : 'bi-link-45deg';
        var inner = '<span class="zlink-ico"><i class="bi ' + icon + '"></i></span>' +
          '<span class="zlink-text"><b>' + esc(it.title) + '</b>' + (it.summary ? '<small>' + esc(it.summary) + '</small>' : '') + '</span>' +
          '<i class="bi bi-arrow-up-right zlink-arrow"></i>';
        var attrs = ' data-aos="fade-up" data-aos-delay="' + (Math.min(i, 5) * 50) + '"';
        return link ? '<a class="zlink-tile" href="' + esc(link) + '"' + zoneHrefAttrs(link) + attrs + '>' + inner + '</a>'
          : '<div class="zlink-tile"' + attrs + '>' + inner + '</div>';
      }).join('') + '</div>';
    }
    return '<div class="zone-list">' + items.map(function (it) {
      var link = String(it.link || '').trim();
      var dt = parseDate(it.date);
      var dateHtml = dt ? '<span class="zlist-date"><b>' + esc(dt.d) + '</b><span>' + esc(dt.y + '.' + dt.m) + '</span></span>' : '<span class="zlist-dot"></span>';
      var tag = it.tag ? '<span class="zlist-tag">' + esc(it.tag) + '</span>' : '';
      var inner = dateHtml + tag + '<span class="zlist-title">' + esc(it.title) + '</span><i class="bi bi-chevron-right zlist-arrow"></i>';
      return link ? '<a class="zlist-item" href="' + esc(link) + '"' + zoneHrefAttrs(link) + '>' + inner + '</a>' : '<div class="zlist-item">' + inner + '</div>';
    }).join('') + '</div>';
  }
  function renderZones(s) {
    var host = $('homeZones');
    if (!host) return;
    var tx = (s && s.texts) || {};
    var zones = (s && Array.isArray(s.zones)) ? s.zones.filter(function (z) { return z && z.visible !== false && String(z.name || '').trim(); }) : [];
    if (!zones.length) { host.innerHTML = ''; return; }
    host.innerHTML = zones.map(function (z, zi) {
      var layout = (z.layout === 'cards' || z.layout === 'links') ? z.layout : 'list';
      var icon = layout === 'cards' ? 'bi-grid-3x3-gap' : (layout === 'links' ? 'bi-lightning-charge' : 'bi-folder2-open');
      return '<section class="section zone-section zlayout-' + layout + (zi % 2 ? ' alt' : '') + '" id="' + esc(z.id || ('zone-' + zi)) + '">' +
        '<div class="wrap">' +
          '<div class="section-head" data-aos="fade-up"><div class="section-title">' +
            (z.eyebrow ? '<span class="sec-eyebrow"><i class="bi ' + icon + '"></i> ' + esc(z.eyebrow) + '</span>' : '') +
            '<h2>' + esc(z.name) + '</h2>' +
            (z.subtitle ? '<p>' + esc(z.subtitle) + '</p>' : '') +
          '</div></div>' + renderZoneItems(z, tx) +
        '</div></section>';
    }).join('');
    refreshAos();
  }
  function applyHomeSections(s) {
    var hs = Object.assign({ intro: true, reports: true, notices: true, gallery: true, cta: true }, (s && s.homeSections) || {});
    [['reports', 'reports'], ['notices', 'notices'], ['cta', 'homeCta']].forEach(function (pair) {
      var el = $(pair[1]);
      if (el) el.classList.toggle('hidden', hs[pair[0]] === false);
    });
    var g = $('gallery');
    if (g && hs.gallery === false) g.classList.add('hidden');
  }

  function renderHomeDocs() {
    var grid = $('homeDocs'), empty = $('homeDocsEmpty');
    if (!grid || !empty) return;
    var tx = (state.settings && state.settings.texts) || {};
    var list = state.docs.slice(0, 6);
    if (!list.length) {
      grid.innerHTML = '';
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');
    grid.innerHTML = list.map(function (d, i) {
      var isPdf = d.fileType === 'pdf';
      var href = 'viewer.html?id=' + encodeURIComponent(d.id);
      var icon = isPdf ? 'bi-file-earmark-pdf-fill' : 'bi-file-earmark-word-fill';
      return '<article class="hdoc-card" data-aos="fade-up" data-aos-delay="' + (i * 70) + '">' +
        '<div class="hdoc-top">' +
          '<span class="hdoc-cat"><i class="bi bi-folder2-open"></i>' + esc(d.category || tv(tx, 'docUncategorized', '未分类')) + '</span>' +
          '<span class="hdoc-type ' + (isPdf ? 'pdf' : 'docx') + '"><i class="bi ' + icon + '"></i>' + (isPdf ? 'PDF' : 'DOCX') + '</span>' +
        '</div>' +
        '<h3 class="hdoc-title"><a href="' + href + '">' + esc(d.title || tv(tx, 'docUntitled', '未命名文档')) + '</a></h3>' +
        '<p class="hdoc-summary">' + esc(d.summary || tv(tx, 'docSummaryEmpty', '点击在线查看原版文档内容。')) + '</p>' +
        '<div class="hdoc-foot">' +
          '<div class="hdoc-meta"><span><i class="bi bi-calendar3"></i> ' + esc(d.date || '—') + '</span>' +
          '<span>' + esc(d.author || tv(tx, 'docAuthorDefault', '教学成果奖评审办公室')) + ' · ' + Store.formatSize(d.fileSize) + '</span></div>' +
          '<a class="hdoc-go" href="' + href + '" aria-label="在线阅读：' + esc(d.title || '') + '"><i class="bi bi-arrow-right"></i></a>' +
        '</div>' +
      '</article>';
    }).join('');
    refreshAos();
  }

  /* ---------- 单页（简介 / 组织机构 / 评审办法 / 申报指南 / 常见问题 …） ---------- */
  function inlineMd(text) {
    var out = esc(text);
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
    out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (m, label, url) {
      var safe = /^(https?:\/\/|mailto:|tel:|\/|#|[\w.-]+\.html|assets\/)/i.test(url) ? url : '#';
      var ext = /^https?:\/\//i.test(safe) ? ' target="_blank" rel="noopener"' : '';
      return '<a href="' + safe + '"' + ext + '>' + label + '</a>';
    });
    return out;
  }
  // 轻量排版：支持“## 标题 / ### 小标题 / - 列表 / 1. 列表 / > 引用 / --- 分隔线 / **加粗** / `代码` / [文字](链接)”；
  // 若内容本身已是 HTML（含 <p>、<h2>、<div>、<table> 等块级标签）则原样输出。仅后台管理员可编辑内容。
  function renderRichText(raw) {
    var src = String(raw == null ? '' : raw).replace(/\r\n?/g, '\n').trim();
    if (!src) return '<p class="rich-empty">' + esc(tv((state.settings && state.settings.texts) || {}, 'pageEmptyContent', '暂无内容')) + '</p>';
    if (/<(p|div|h[1-6]|ul|ol|li|table|img|section|article|blockquote|figure|hr|br)\b[^>]*>/i.test(src)) return src;
    var lines = src.split('\n'), html = [], i = 0;
    function isBlockStart(t) { return /^#{1,3}\s+/.test(t) || /^>\s?/.test(t) || /^[-*]\s+/.test(t) || /^(\d+[.、)）]\s+|\d+、)/.test(t) || /^-{3,}$/.test(t); }
    while (i < lines.length) {
      var line = lines[i].trim();
      if (!line) { i++; continue; }
      if (/^-{3,}$/.test(line)) { html.push('<hr>'); i++; continue; }
      var hm = /^(#{1,3})\s+(.+)$/.exec(line);
      if (hm) {
        var level = Math.min(3, Math.max(2, hm[1].length));
        html.push('<h' + level + '>' + inlineMd(hm[2].trim()) + '</h' + level + '>');
        i++; continue;
      }
      if (/^>\s?/.test(line)) {
        var quote = [];
        while (i < lines.length && /^>\s?/.test(lines[i].trim())) { quote.push(lines[i].trim().replace(/^>\s?/, '')); i++; }
        html.push('<blockquote><p>' + inlineMd(quote.join('')) + '</p></blockquote>');
        continue;
      }
      if (/^[-*]\s+/.test(line)) {
        var ul = [];
        while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) { ul.push('<li>' + inlineMd(lines[i].trim().replace(/^[-*]\s+/, '')) + '</li>'); i++; }
        html.push('<ul>' + ul.join('') + '</ul>');
        continue;
      }
      if (/^(\d+[.、)）]\s+|\d+、)/.test(line)) {
        var ol = [];
        while (i < lines.length && /^(\d+[.、)）]\s+|\d+、)/.test(lines[i].trim())) { ol.push('<li>' + inlineMd(lines[i].trim().replace(/^(\d+[.、)）]\s+|\d+、)/, '')) + '</li>'); i++; }
        html.push('<ol>' + ol.join('') + '</ol>');
        continue;
      }
      var para = [];
      while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i].trim())) { para.push(lines[i].trim()); i++; }
      html.push('<p>' + inlineMd(para.join('')) + '</p>');
    }
    return html.join('\n');
  }
  function getPagesList(s) {
    var pages = (s && Array.isArray(s.pages)) ? s.pages.filter(function (p) { return p && String(p.title || '').trim(); }) : [];
    return pages.slice().sort(function (a, b) { return (Number(a.order) || 0) - (Number(b.order) || 0); });
  }
  function pageHref(p) { return 'page.html?p=' + encodeURIComponent(p.slug || p.id); }
  function renderSinglePage() {
    var s = state.settings || {};
    var tx = (s && s.texts) || {};
    var all = getPagesList(s);
    var visible = all.filter(function (p) { return p.visible !== false; });
    var slug = '';
    try { slug = new URLSearchParams(location.search).get('p') || ''; } catch (e) { slug = ''; }
    var pg = null;
    if (slug) {
      all.forEach(function (p) { if (p.slug === slug || p.id === slug) pg = p; });
    } else if (visible.length) pg = visible[0];
    var titleEl = $('pageTitle'), crumbEl = $('crumbCurrent'), introEl = $('pageIntro'), metaEl = $('pageMeta'), contentEl = $('pageContent'), footEl = $('pageFoot'), sideEl = $('sidePages');
    var siteTitle = s.siteTitle || '教学成果奖';
    // 单页侧栏：栏目标题、快捷入口（后台「前台文案」可改）
    setText('pageSideTitle', tv(tx, 'pageSideTitle', '栏目导航'));
    setText('pageQuickTitle', tv(tx, 'pageQuickTitle', '快捷入口'));
    var qBox = $('pageQuickLinks'), qCard = $('pageQuickCard');
    if (qBox) {
      var ql = Array.isArray(tx.pageQuickLinks) ? tx.pageQuickLinks.filter(function (q) { return q && String(q.text || '').trim(); }) : [];
      qBox.innerHTML = ql.map(function (q) {
        var qLink = String(q.link || '').trim() || '#';
        var qExt = isExternalLink(qLink) ? ' target="_blank" rel="noopener"' : '';
        return '<a href="' + esc(qLink) + '"' + qExt + '><i class="bi ' + iconCls(q.icon, 'bi-link-45deg') + '"></i><span>' + esc(String(q.text).trim()) + '</span></a>';
      }).join('');
      if (qCard) qCard.classList.toggle('hidden', !ql.length);
    }
    if (sideEl) {
      if (!visible.length) sideEl.innerHTML = '<div class="side-empty">' + esc(tv(tx, 'pageSideEmpty', '暂无可展示的栏目')) + '</div>';
      else sideEl.innerHTML = visible.map(function (p) {
        var active = pg && p.id === pg.id;
        var rawIcon = String(p.icon || '').trim();
        var icon = /^bi-[a-z0-9-]+$/i.test(rawIcon) ? rawIcon : 'bi-file-text';
        return '<a class="side-page' + (active ? ' active' : '') + '" href="' + pageHref(p) + '"' + (active ? ' aria-current="page"' : '') + '><i class="bi ' + icon + '"></i><span>' + esc(p.title) + '</span><i class="bi bi-chevron-right side-arrow"></i></a>';
      }).join('');
    }
    if (!pg) {
      var c404 = tv(tx, 'page404Crumb', '页面不存在');
      document.title = c404 + ' · ' + siteTitle;
      if (crumbEl) crumbEl.textContent = c404;
      if (titleEl) titleEl.textContent = tv(tx, 'page404Title', '页面不存在或已隐藏');
      if (introEl) {
        var t404 = String(tv(tx, 'page404Text', '您访问的页面可能已被移除，请从右侧（下方）栏目导航中重新选择。') || '');
        introEl.textContent = t404;
        introEl.classList.toggle('hidden', !t404.trim());
      }
      if (metaEl) metaEl.innerHTML = '';
      if (contentEl) contentEl.innerHTML = '<div class="rich-notfound"><i class="bi bi-compass"></i><h3>' + esc(tv(tx, 'page404Heading', '没有找到这个页面')) + '</h3><p>' + esc(tv(tx, 'page404Desc', '链接可能已失效，或该单页已在后台被隐藏、删除。')) + '</p><p><a class="btn-intro" href="index.html"><span>' + esc(tv(tx, 'page404Btn', '返回首页')) + '</span><i class="bi bi-arrow-right"></i></a></p></div>';
      if (footEl) footEl.innerHTML = '';
      return;
    }
    document.title = pg.title + ' · ' + siteTitle;
    if (crumbEl) crumbEl.textContent = pg.title;
    if (titleEl) titleEl.textContent = pg.title;
    if (introEl) {
      if (pg.subtitle) { introEl.textContent = pg.subtitle; introEl.classList.remove('hidden'); }
      else introEl.classList.add('hidden');
    }
    if (metaEl) {
      var parts = [];
      if (pg.date) parts.push('<span><i class="bi bi-calendar3"></i>' + esc(pg.date) + '</span>');
      if (pg.source) parts.push('<span><i class="bi bi-building"></i>' + esc(pg.source) + '</span>');
      metaEl.innerHTML = parts.join('');
      metaEl.classList.toggle('hidden', !parts.length);
    }
    if (contentEl) contentEl.innerHTML = renderRichText(pg.content);
    if (footEl) {
      var idx = -1;
      visible.forEach(function (p, i) { if (p.id === pg.id) idx = i; });
      var prev = idx > 0 ? visible[idx - 1] : null;
      var next = idx >= 0 && idx < visible.length - 1 ? visible[idx + 1] : null;
      var html = '';
      html += prev ? '<a class="single-nav-btn prev" href="' + pageHref(prev) + '"><i class="bi bi-arrow-left"></i><span>' + esc(tv(tx, 'pagePrevPrefix', '上一篇：')) + esc(prev.title) + '</span></a>' : '<span class="single-nav-btn prev disabled"><i class="bi bi-arrow-left"></i><span>' + esc(tv(tx, 'pageFirstText', '已是第一篇')) + '</span></span>';
      html += next ? '<a class="single-nav-btn next" href="' + pageHref(next) + '"><span>' + esc(tv(tx, 'pageNextPrefix', '下一篇：')) + esc(next.title) + '</span><i class="bi bi-arrow-right"></i></a>' : '<span class="single-nav-btn next disabled"><span>' + esc(tv(tx, 'pageLastText', '已是最后一篇')) + '</span><i class="bi bi-arrow-right"></i></span>';
      footEl.innerHTML = html;
    }
  }

  /* ---------- 报告列表页 ---------- */
  function getCategories() {
    var seen = {}, list = [];
    ((state.settings && state.settings.categories) || []).forEach(function (c) {
      if (c && !seen[c]) { seen[c] = true; list.push(c); }
    });
    state.docs.forEach(function (d) {
      var c = d.category || '未分类';
      if (!seen[c]) { seen[c] = true; list.push(c); }
    });
    return list;
  }
  function renderCategories() {
    var box = $('catBar');
    if (!box) return;
    var tx = (state.settings && state.settings.texts) || {};
    var cats = getCategories();
    if (state.category !== '全部' && cats.indexOf(state.category) === -1) state.category = '全部';
    var html = '<button class="cat-pill' + (state.category === '全部' ? ' active' : '') + '" data-cat="全部" role="tab" aria-selected="' + (state.category === '全部') + '"><i class="bi bi-grid-2"></i>' + esc(tv(tx, 'listAllLabel', '全部')) + '</button>';
    cats.forEach(function (c) {
      var active = state.category === c;
      html += '<button class="cat-pill' + (active ? ' active' : '') + '" data-cat="' + esc(c) + '" role="tab" aria-selected="' + active + '"><i class="bi bi-folder2-open"></i>' + esc(c) + '</button>';
    });
    box.innerHTML = html;
  }
  function filteredDocs() {
    var kw = state.keyword.trim().toLowerCase();
    var list = state.docs.filter(function (d) {
      if (state.category !== '全部' && (d.category || '未分类') !== state.category) return false;
      if (!kw) return true;
      return [d.title, d.summary, d.author, d.fileName, d.category].join(' ').toLowerCase().indexOf(kw) !== -1;
    });
    if (state.sort === 'date-desc') list = list.slice().sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
    else if (state.sort === 'date-asc') list = list.slice().sort(function (a, b) { return String(a.date || '').localeCompare(String(b.date || '')); });
    else if (state.sort === 'title') list = list.slice().sort(function (a, b) { return String(a.title || '').localeCompare(String(b.title || ''), 'zh-CN'); });
    return list;
  }
  function docCard(d, i) {
    var tx = (state.settings && state.settings.texts) || {};
    var isPdf = d.fileType === 'pdf';
    var label = isPdf ? 'PDF' : 'DOCX';
    var href = 'viewer.html?id=' + encodeURIComponent(d.id);
    var icon = isPdf ? 'bi-file-earmark-pdf-fill' : 'bi-file-earmark-word-fill';
    var meta = '';
    if (d.author) meta += '<span><i class="bi bi-person"></i>' + esc(d.author) + '</span>';
    meta += '<span><i class="bi bi-hdd"></i>' + Store.formatSize(d.fileSize) + '</span>';
    meta += '<span><i class="bi bi-tag"></i>' + label + ' 文档</span>';
    return '<article class="doc-card" data-aos="fade-up" data-aos-delay="' + (Math.min(i, 5) * 45) + '">' +
      '<div class="doc-index">' + ('0' + (i + 1)).slice(-2) + '</div>' +
      '<div class="doc-icon ' + (isPdf ? 'pdf' : 'docx') + '" aria-hidden="true"><i class="bi ' + icon + '"></i><span>' + label + '</span></div>' +
      '<div class="doc-main">' +
        '<div class="doc-title-row"><span class="doc-cat">' + esc(d.category || tv(tx, 'docUncategorized', '未分类')) + '</span>' +
          (d.date ? '<span class="doc-date"><i class="bi bi-calendar3"></i>' + esc(d.date) + '</span>' : '') + '</div>' +
        '<h3 class="doc-title"><a href="' + href + '">' + esc(d.title || tv(tx, 'docUntitled', '未命名文档')) + '</a></h3>' +
        (d.summary ? '<p class="doc-summary">' + esc(d.summary) + '</p>' : '') +
        '<div class="doc-meta">' + meta + '</div>' +
      '</div>' +
      '<div class="doc-actions"><span class="doc-type-tag">' + label + ' 文档</span>' +
        '<a class="doc-open" href="' + href + '"><i class="bi bi-book-half"></i><span>' + esc(tv(tx, 'docReadBtn', '在线浏览')) + '</span><i class="bi bi-arrow-right"></i></a></div>' +
    '</article>';
  }
  function renderReports() {
    var tx = (state.settings && state.settings.texts) || {};
    renderCategories();
    var list = filteredDocs();
    var listEl = $('docList'), empty = $('emptyState'), rl = $('resultLine');
    if (rl) {
      var bits = [];
      bits.push(state.category !== '全部' ? esc(tv(tx, 'listResultCatPrefix', '分类：')) + esc(state.category) : esc(tv(tx, 'listResultAll', '全部分类')));
      if (state.keyword) bits.push(esc(tv(tx, 'listResultKwPrefix', '关键词：')) + esc(state.keyword));
      rl.innerHTML = '<span>' + bits.join(' · ') + '</span><span>' + (state.sort !== 'default' ? esc(tv(tx, 'listSortedHint', '已按所选方式排序')) : '') + '</span>';
    }
    if (!state.docs.length) {
      listEl.innerHTML = '';
      empty.classList.remove('hidden');
      $('emptyTitle').textContent = tv(tx, 'listEmptyTitle', '暂无可查阅的成果报告');
      $('emptyText').textContent = state.isStatic ? tv(tx, 'listEmptyTextStatic', '本静态站点尚未发布成果报告。') : tv(tx, 'listEmptyText', '管理员可进入后台管理上传 PDF / Word 文档，文档发布后会显示在这里。');
      return;
    }
    if (!list.length) {
      listEl.innerHTML = '';
      empty.classList.remove('hidden');
      $('emptyTitle').textContent = tv(tx, 'listNoMatchTitle', '没有找到匹配的报告');
      $('emptyText').textContent = state.keyword ? tv(tx, 'listNoMatchTextKw', '请尝试更换关键词，或切换其他分类查看。') : tv(tx, 'listNoMatchTextCat', '该分类下暂无已发布的文档。');
      return;
    }
    empty.classList.add('hidden');
    listEl.innerHTML = list.map(docCard).join('');
    refreshAos();
  }

  /* ---------- 通用事件 ---------- */
  function bindCommon() {
    var navToggle = $('navToggle'), nav = $('siteNav');
    if (navToggle && nav) {
      navToggle.addEventListener('click', function () {
        var open = nav.classList.toggle('open');
        navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        navToggle.innerHTML = open ? '<i class="bi bi-x-lg"></i>' : '<i class="bi bi-list"></i>';
      });
      nav.addEventListener('click', function (e) {
        if (e.target.closest('a')) { nav.classList.remove('open'); navToggle.setAttribute('aria-expanded', 'false'); navToggle.innerHTML = '<i class="bi bi-list"></i>'; }
      });
    }
    var navbar = $('siteNavbar'), backTop = $('backTop');
    var ticking = false;
    function onScroll() {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        ticking = false;
        var y = window.pageYOffset || document.documentElement.scrollTop || 0;
        if (navbar) navbar.classList.toggle('scrolled', y > 24);
        if (backTop) backTop.classList.toggle('show', y > 480);
      });
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    if (backTop) backTop.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: prefersReduced() ? 'auto' : 'smooth' }); });

    var lb = $('lightbox');
    if (lb) {
      var closeBtn = $('lightboxClose');
      if (closeBtn) closeBtn.addEventListener('click', closeLightbox);
      lb.addEventListener('click', function (e) { if (e.target === lb) closeLightbox(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeLightbox(); });
    }
    window.addEventListener('hashchange', function () { if (state.settings) renderNav(state.settings); });
  }

  /* ---------- 首页事件 ---------- */
  function bindHome() {
    var grid = $('galleryGrid');
    if (grid) {
      grid.addEventListener('click', function (e) {
        var btn = e.target.closest('.gallery-item');
        if (!btn) return;
        openLightbox(parseInt(btn.getAttribute('data-gallery-index'), 10));
      });
    }
  }

  /* ---------- 报告列表事件 ---------- */
  function syncCategoryToURL() {
    try {
      var url = new URL(location.href);
      if (state.category && state.category !== '全部') url.searchParams.set('cat', state.category);
      else url.searchParams.delete('cat');
      history.replaceState(null, '', url.toString());
    } catch (e) { /* ignore */ }
  }
  function bindReports() {
    var catBar = $('catBar');
    if (catBar) {
      catBar.addEventListener('click', function (e) {
        var btn = e.target.closest('.cat-pill');
        if (!btn) return;
        state.category = btn.getAttribute('data-cat') || '全部';
        syncCategoryToURL();
        renderReports();
      });
    }
    var search = $('searchInput');
    if (search) search.addEventListener('input', debounce(function (e) { state.keyword = e.target.value || ''; renderReports(); }, 140));
    var sortSel = $('sortSelect');
    if (sortSel) sortSel.addEventListener('change', function (e) { state.sort = e.target.value; renderReports(); });
    // 读取 URL 分类参数
    try {
      var cat = new URLSearchParams(location.search).get('cat');
      if (cat) state.category = cat;
    } catch (e) { /* ignore */ }
  }

  /* ---------- 数据加载 ---------- */
  async function loadDocs() {
    state.docs = await Store.listDocs();
  }
  async function refreshAll() {
    try {
      state.settings = await Store.getSettings();
      applyCommonSettings(state.settings);
      await loadDocs();
      if (page === 'home') { applyHomeSettings(state.settings); renderHomeDocs(); }
      else if (page === 'page') { renderSinglePage(); }
      else { applyReportsSettings(); renderReports(); }
    } catch (e) { /* ignore */ }
  }
  function applyReportsSettings() {
    var s = state.settings || {};
    var tx = s.texts || {};
    var crumb = String(tv(tx, 'listCrumb', '成果报告') || '').trim() || '成果报告';
    var title = String(tv(tx, 'listTitle', '成果报告') || '').trim() || '成果报告';
    document.title = title + ' · ' + (s.siteTitle || '教学成果奖');
    setText('crumbCurrent', crumb);
    setText('pageTitle', title);
    var intro = String(tv(tx, 'listSubtitle', '') || '').trim() || s.heroIntro || '集中展示教学成果奖申报材料，支持 PDF 与 Word 文档在线原版浏览';
    setText('pageIntro', intro);
    var search = $('searchInput');
    if (search) search.setAttribute('placeholder', String(tv(tx, 'listSearchPlaceholder', '搜索报告标题、作者或摘要…')));
    setOptText('sortOptDefault', tv(tx, 'listSortDefault', '默认排序'));
    setOptText('sortOptDateDesc', tv(tx, 'listSortDateDesc', '日期最新'));
    setOptText('sortOptDateAsc', tv(tx, 'listSortDateAsc', '日期最早'));
    setOptText('sortOptTitle', tv(tx, 'listSortTitle', '按标题排序'));
    setText('emptyAdminBtn', tv(tx, 'listEmptyBtn', '进入后台管理'));
  }

  var refreshSoon = debounce(function () { refreshAll(); }, 180);

  async function init() {
    bindCommon();
    if (page === 'home') bindHome();
    else if (page === 'reports') bindReports();
    try {
      await Store.ready();
      state.isStatic = Store.isStatic();
      state.settings = await Store.getSettings();
      applyCommonSettings(state.settings);
      await loadDocs();
      if (page === 'home') {
        document.title = (state.settings.siteTitle || '教学成果奖') + ' · ' + (tv(state.settings.texts, 'homeTitleSuffix', '首页') || '首页');
        applyHomeSettings(state.settings);
        renderHomeDocs();
      } else if (page === 'page') {
        renderSinglePage();
      } else {
        applyReportsSettings();
        renderReports();
      }
      if (window.AOS) {
        window.AOS.init({ duration: 720, easing: 'ease-out-cubic', once: true, offset: 60, disable: prefersReduced() });
      }
      Store.onChange(function (msg) {
        if (msg && (msg.type === 'docs' || msg.type === 'settings')) refreshSoon();
      });
    } catch (e) {
      console.error(e);
      if (page === 'page') {
        if ($('pageContent')) $('pageContent').innerHTML = '<div class="rich-notfound"><i class="bi bi-exclamation-triangle"></i><h3>内容读取失败</h3><p>' + esc((e && e.message) ? e.message : '请使用 Chrome / Edge 浏览器，并确认已通过本地服务器打开本页面。') + '</p></div>';
      } else if (page === 'reports') {
        if ($('emptyState')) {
          $('emptyState').classList.remove('hidden');
          $('emptyTitle').textContent = '数据读取失败';
          $('emptyText').textContent = (e && e.message) ? e.message : '请使用 Chrome / Edge 浏览器，并确认已通过本地服务器打开本页面。';
        }
      } else if ($('homeDocsEmpty')) {
        $('homeDocsEmpty').classList.remove('hidden');
        $('homeEmptyText').textContent = (e && e.message) ? e.message : '数据读取失败，请通过本地服务器打开页面。';
      }
      toast('数据读取失败：' + (e && e.message ? e.message : '未知错误'), 'error');
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
