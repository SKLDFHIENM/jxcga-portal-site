/* 教学成果奖 · 全静态站点打包器（浏览器端 ZIP 生成，依赖 JSZip 与 shell-manifest.js） */
(function (global) {
  'use strict';

  function escapeForScript(jsonText) {
    return jsonText.replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  }
  function dateStamp() {
    var d = new Date();
    return '' + d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2) + '-' + ('0' + d.getHours()).slice(-2) + ('0' + d.getMinutes()).slice(-2);
  }
  function blobToDataURL(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(reader.error || new Error('读取文档文件失败')); };
      reader.readAsDataURL(blob);
    });
  }
  function injectDataScript(html) {
    var tag = '<script src="data/site-data.js"></script>';
    var anchor = '<script src="assets/js/sha256.js"></script>';
    if (html.indexOf(tag) !== -1) return html;
    if (html.indexOf(anchor) !== -1) return html.replace(anchor, tag + '\n  ' + anchor);
    return html.replace('</body>', tag + '\n</body>');
  }
  function buildReadme(settings, docs) {
    var lines = [];
    lines.push('教学成果奖 · 全静态发布包使用说明');
    lines.push('========================================');
    lines.push('');
    lines.push('站点名称：' + (settings.siteTitle || '教学成果奖'));
    lines.push('生成时间：' + new Date().toLocaleString());
    lines.push('包含文档：' + docs.length + ' 篇（仅包含后台设置为“已发布”的文档）');
    lines.push('');
    lines.push('一、在线部署（任意服务器 / 任意域名 / 任意子目录）');
    lines.push('1. 将本压缩包内的全部文件解压并上传到 Web 服务器的任意目录，例如：');
    lines.push('   https://your-domain.edu.cn/          或');
    lines.push('   https://your-domain.edu.cn/cgzjbg/    或');
    lines.push('   https://your-domain.edu.cn/2026/jxcga/');
    lines.push('2. 直接访问该目录下的 index.html 即可。');
    lines.push('3. 站点全部使用相对路径，无需修改任何配置，也不需要数据库或后端程序。');
    lines.push('');
    lines.push('二、离线使用');
    lines.push('1. 不联网时可直接双击解压目录中的 index.html 打开首页；');
    lines.push('2. 点击任意报告即可弹出文档浏览页（PDF.js / docx-preview 全部内置，无需联网）；');
    lines.push('3. 若浏览器对本地文件限制较多，可双击“启动浏览.bat”（需本机有 Python），');
    lines.push('   或用任意静态 Web 服务器（Nginx / IIS / Apache / VS Code Live Server）打开本目录。');
    lines.push('');
    lines.push('三、更新内容');
    lines.push('在源站点后台修改文档、LOGO、图片、菜单、公告、单页、首页简介与分区、前台文案（首页 / 列表页 / 单页的全部固定文字）或模板后，重新生成静态站点并覆盖上传即可。');
    lines.push('');
    lines.push('四、说明');
    lines.push('本发布包为纯浏览站点（首页、成果奖简介等单页、成果报告列表、在线文档浏览），不包含后台管理入口与登录功能。');
    lines.push('首页的简介、栏目分区（奖励类别 / 政策文件 / 评审动态 / 申报指南等）与各单页内容均由后台管理维护，发布后保持只读。');
    lines.push('');
    lines.push('目录结构：');
    lines.push('  index.html            首页（门户：简介、报告精选、通知公告、栏目分区、成果风采）');
    lines.push('  page.html             单页（成果奖简介 / 组织机构 / 评审办法 / 申报指南 / 常见问题 / 联系我们）');
    lines.push('  reports.html          成果报告列表');
    lines.push('  viewer.html           在线文档浏览（PDF.js + docx-preview）');
    lines.push('  admin.html            静态版提示页（只读，不含后台管理功能）');
    lines.push('  启动浏览.bat          离线一键本地浏览（需本机有 Python，可选）');
    lines.push('  data/site-data.js     站点配置与文档元数据（自动生成）');
    lines.push('  data/files/*.js       内嵌的文档文件（自动生成，按需加载）');
    lines.push('  assets/               样式与脚本');
    lines.push('  libs/                 本地离线运行库（Bootstrap、Bootstrap Icons、Swiper、AOS、PDF.js、JSZip、docx-preview）');
    return lines.join('\r\n');
  }

  function buildAdminNotice(settings) {
    var title = String((settings && settings.siteTitle) || '教学成果奖').replace(/[<>&"]/g, '');
    var logo = (settings && typeof settings.logo === 'string' && /^data:image\//.test(settings.logo)) ? settings.logo : '';
    var html = [];
    html.push('<!DOCTYPE html>');
    html.push('<html lang="zh-CN">');
    html.push('<head>');
    html.push('<meta charset="utf-8">');
    html.push('<meta name="viewport" content="width=device-width, initial-scale=1">');
    html.push('<meta name="robots" content="noindex">');
    html.push('<title>静态发布版 · ' + title + '</title>');
    html.push('<link rel="icon" href="assets/img/favicon.svg">');
    html.push('<style>');
    html.push('*{box-sizing:border-box}html,body{height:100%}');
    html.push('body{margin:0;font-family:"Microsoft YaHei","PingFang SC","Noto Sans SC",system-ui,sans-serif;color:#1f2a3d;background:radial-gradient(1200px 600px at 15% -10%,#dfe9ff 0,rgba(223,233,255,0) 60%),radial-gradient(1000px 520px at 110% 110%,#fdecd2 0,rgba(253,236,210,0) 55%),#f4f6fb;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:28px}');
    html.push('.card{width:min(640px,100%);background:rgba(255,255,255,.92);border:1px solid rgba(31,42,61,.08);border-radius:22px;box-shadow:0 30px 70px -30px rgba(24,39,75,.35);padding:44px 42px 36px;text-align:center}');
    html.push('.logo{width:74px;height:74px;border-radius:20px;object-fit:contain;background:#fff;border:1px solid rgba(31,42,61,.08);padding:8px;margin-bottom:20px;box-shadow:0 10px 24px -12px rgba(24,39,75,.35)}');
    html.push('.badge{display:inline-block;font-size:12px;letter-spacing:.22em;font-weight:700;color:#8a5a14;background:#fdf1d8;border:1px solid #f1d9a6;border-radius:999px;padding:6px 14px;margin-bottom:16px}');
    html.push('h1{margin:0 0 14px;font-size:clamp(22px,3.4vw,30px);letter-spacing:.02em;color:#16233a}');
    html.push('p{margin:0 auto 12px;max-width:520px;font-size:15px;line-height:1.9;color:#4a5872}');
    html.push('.actions{display:flex;flex-wrap:wrap;gap:12px;justify-content:center;margin:26px 0 20px}');
    html.push('.btn{display:inline-flex;align-items:center;justify-content:center;min-width:148px;padding:12px 24px;border-radius:999px;font-size:15px;font-weight:600;text-decoration:none;transition:transform .2s ease,box-shadow .2s ease;border:1px solid rgba(31,42,61,.16);color:#22304a;background:#fff}');
    html.push('.btn:hover{transform:translateY(-2px);box-shadow:0 14px 26px -14px rgba(24,39,75,.45)}');
    html.push('.btn.primary{background:linear-gradient(135deg,#1c3f8f,#2f6fd6);border-color:transparent;color:#fff;box-shadow:0 16px 30px -16px rgba(28,63,143,.75)}');
    html.push('.hint{font-size:13px;color:#7a869c;margin-bottom:0}');
    html.push('.foot{margin-top:22px;padding-top:16px;border-top:1px dashed rgba(31,42,61,.14);font-size:12.5px;color:#93a0b5}');
    html.push('@media(max-width:520px){.card{padding:34px 22px 28px;border-radius:18px}.btn{flex:1 1 100%}}');
    html.push('</style>');
    html.push('</head>');
    html.push('<body>');
    html.push('<main class="card">');
    if (logo) html.push('  <img class="logo" src="' + logo + '" alt="站点 LOGO">');
    html.push('  <div class="badge">STATIC RELEASE · 全静态发布版</div>');
    html.push('  <h1>' + title + ' · 静态浏览站点</h1>');
    html.push('  <p>当前站点是由后台一键生成的全静态发布包，<strong>只读运行、不包含后台登录与管理功能</strong>，可部署在任意服务器、任意域名或子目录，也可以离线直接打开。</p>');
    html.push('  <p>如需修改文档、LOGO、横幅、风采图片、菜单、公告、单页、首页简介与分区或切换模板，请打开源站点的后台管理（<code>admin.html</code>），修改完成后重新生成静态发布包并覆盖上传即可。</p>');
    html.push('  <div class="actions">');
    html.push('    <a class="btn primary" href="index.html">返回首页</a>');
    html.push('    <a class="btn" href="reports.html">浏览成果报告</a>');
    html.push('  </div>');
    html.push('  <p class="hint">PDF 与 Word 文档均在本机浏览器内解析渲染，文档内容不会上传到任何第三方服务。</p>');
    html.push('  <div class="foot">' + title + ' · 教学成果奖文档展示平台</div>');
    html.push('</main>');
    html.push('</body>');
    html.push('</html>');
    return html.join('\n');
  }

  function buildLauncherBat() {
    var L = [];
    L.push('@echo off');
    L.push('chcp 65001 >nul');
    L.push('setlocal EnableExtensions');
    L.push('title 教学成果奖 · 本地离线浏览');
    L.push('cd /d "%~dp0"');
    L.push('');
    L.push('set "PORT=8080"');
    L.push(':findport');
    L.push('netstat -ano -p tcp 2>nul | findstr /R /C:":%PORT% .*LISTENING" >nul 2>nul');
    L.push('if errorlevel 1 goto :portok');
    L.push('set /a PORT+=1');
    L.push('if %PORT% LEQ 8099 goto :findport');
    L.push('echo [提示] 8080-8099 端口均被占用，将直接以本地文件方式打开首页。');
    L.push('goto :nopython');
    L.push('');
    L.push(':portok');
    L.push('set "PY="');
    L.push('where py >nul 2>nul && set "PY=py -3"');
    L.push('if not defined PY (where python >nul 2>nul && set "PY=python")');
    L.push('if not defined PY goto :nopython');
    L.push('');
    L.push('echo ====================================================');
    L.push('echo    教学成果奖 · 全静态站点（本地离线浏览）');
    L.push('echo ----------------------------------------------------');
    L.push('echo    首页地址：http://localhost:%PORT%/index.html');
    L.push('echo    成果列表：http://localhost:%PORT%/reports.html');
    L.push('echo ----------------------------------------------------');
    L.push('echo    按 Ctrl+C 可停止服务；关闭本窗口即退出。');
    L.push('echo ====================================================');
    L.push('echo.');
    L.push('start "" "http://localhost:%PORT%/index.html"');
    L.push('%PY% -m http.server %PORT% --bind 127.0.0.1');
    L.push('goto :eof');
    L.push('');
    L.push(':nopython');
    L.push('echo 未检测到可用的 Python，已直接为你打开 index.html。');
    L.push('echo 若页面显示异常，请安装 Python 后重新双击本文件，或把整个目录上传到任意 Web 服务器。');
    L.push('start "" "%~dp0index.html"');
    L.push('pause');
    L.push('goto :eof');
    return L.join('\r\n') + '\r\n';
  }

  async function build(onProgress) {
    if (!global.JSZip) throw new Error('JSZip 未加载，无法生成 ZIP');
    if (!global.Store) throw new Error('数据层未加载');
    var files = global.JXCGA_SHELL;
    if (!Array.isArray(files) || !files.length) throw new Error('缺少静态发布文件清单 assets/js/shell-manifest.js');

    var settings = await Store.getSettings();
    var docs = await Store.listDocs(); // 仅 visible !== false
    var zip = new global.JSZip();
    var totalSteps = files.length + docs.length + 5;
    var done = 0;
    function progress(text) {
      if (typeof onProgress === 'function') onProgress(Math.min(0.98, done / totalSteps), text);
    }
    function tick(text) { done += 1; progress(text); }

    progress('读取站点资源…');
    var cursor = 0;
    var concurrency = Math.min(8, files.length);
    async function worker() {
      while (cursor < files.length) {
        var path = files[cursor++];
        var res;
        try { res = await fetch(path, { cache: 'no-store' }); }
        catch (e) { throw new Error('读取资源失败：' + path + '（请通过本地服务器打开后台，运行 启动浏览.bat）'); }
        if (!res.ok) throw new Error('读取资源失败：' + path + '（HTTP ' + res.status + '）');
        if (path === 'index.html' || path === 'reports.html' || path === 'viewer.html' || path === 'page.html') {
          var html = await res.text();
          zip.file(path, injectDataScript(html));
        } else {
          zip.file(path, await res.arrayBuffer());
        }
        tick('读取资源：' + path);
      }
    }
    await Promise.all(Array.from({ length: concurrency }, worker));

    // 站点数据（设置 + 文档元数据）
    var staticSettings = Object.assign({}, settings);
    delete staticSettings.adminPasswordHash;
    delete staticSettings.passwordChanged;
    var staticDocs = docs.map(function (d) { return Object.assign({}, d); });
    var payload = {
      app: 'jxcga-static',
      version: 1,
      builtAt: new Date().toISOString(),
      settings: staticSettings,
      docs: staticDocs
    };
    zip.file('data/site-data.js', 'window.__JXCGA_STATIC__ = ' + escapeForScript(JSON.stringify(payload)) + ';\n');
    tick('写入站点数据');

    // 内嵌文档文件（每篇文档一个按需加载的数据脚本）
    for (var i = 0; i < docs.length; i++) {
      var d = docs[i];
      var blob = await Store.getFileBlob(d.id);
      if (!blob) throw new Error('文档文件缺失，无法打包：' + (d.title || d.id));
      var dataUrl = await blobToDataURL(blob);
      var fid = Store.staticFileId ? Store.staticFileId(d.id) : String(d.id).replace(/[^A-Za-z0-9_-]/g, '_');
      var body = 'window.__JXCGA_FILES__ = window.__JXCGA_FILES__ || {};\n' +
        'window.__JXCGA_FILES__[' + JSON.stringify(d.id) + '] = ' + JSON.stringify(dataUrl) + ';\n';
      zip.file('data/files/' + fid + '.js', body);
      tick('嵌入文档：' + (d.title || d.fileName || d.id));
    }

    zip.file('使用说明.txt', buildReadme(settings, docs));
    tick('写入使用说明');

    zip.file('admin.html', buildAdminNotice(settings));
    tick('写入静态版提示页');

    zip.file('启动浏览.bat', buildLauncherBat());
    tick('写入离线启动脚本');

    var outBlob = await zip.generateAsync(
      { type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 1 } },
      function (meta) {
        if (typeof onProgress === 'function') {
          var base = done / totalSteps;
          var ratio = Math.min(0.99, base + (meta.percent / 100) * (1 / totalSteps));
          onProgress(ratio, '正在压缩打包 ' + Math.round(meta.percent) + '%');
        }
      }
    );
    if (typeof onProgress === 'function') onProgress(1, '打包完成');
    return {
      blob: outBlob,
      filename: '教学成果奖-静态站点-' + dateStamp() + '.zip',
      docCount: docs.length,
      fileCount: files.length,
      size: outBlob.size
    };
  }

  global.StaticPublisher = { build: build };
})(typeof window !== 'undefined' ? window : globalThis);
