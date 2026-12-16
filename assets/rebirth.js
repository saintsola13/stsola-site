/* StSola REBIRTH site integration on REANIV_CORE. No inline scripts, no eval, no network except same-origin /api/admin?action=tips (public read). */
(function () {
  'use strict';
  var DEFAULT_MAT = 'a';
  var d = document, html = d.documentElement, body = d.body;
  var reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  var isHome = body.classList.contains('pg-home');

  /* 1b. REANIV material presets (v3). DEFAULT_MAT is the chosen default; ?m=a|b|c switches on PREVIEW hosts only (never on stsola.com). */
  var LOOKS = { a: 0, b: 1, c: 2 }, MAT = DEFAULT_MAT;
  try {
    var h = location.hostname, isPreview = h !== 'stsola.com' && h !== 'www.stsola.com';
    var q = (new URLSearchParams(location.search).get('m') || '').toLowerCase();
    if (isPreview && LOOKS.hasOwnProperty(q)) MAT = q;
  } catch (e) {}
  html.setAttribute('data-mat', MAT);
  var LOOK = LOOKS[MAT];


  /* 1. Old homepage anchors -> new routes (hash fragments never reach the server, so this lives client-side). */
  if (isHome && location.hash) {
    var MAP = { '#null-society': '/null-society', '#radio': '/lab', '#lofi': '/lab', '#djvaped': '/lab',
      '#mudwater-feature': '/lab', '#services': '/services', '#socials': '/connections', '#guestbook': '/', '#hero': '/' };
    var to = MAP[location.hash];
    if (to && to !== '/') { location.replace(to); return; }
    if (to === '/') { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} }
  }

  function boot() {
  /* 2. One engine per page. */
  var canvas = d.getElementById('rv-field'), R = window.REANIV_CORE, eng = null;
  var visit = 0;
  try { visit = (+localStorage.getItem('rv:visit') || 0) + (isHome ? 1 : 0); if (isHome) localStorage.setItem('rv:visit', String(visit)); } catch (e) {}
  var ACC = ['cyan', 'ultraviolet', 'lime', 'spectral'];
  if (R && canvas) {
    try { eng = R.create({ canvas: canvas, accent: ACC[visit % ACC.length], atmosphere: body.getAttribute('data-atmosphere') === 'void' ? 'void' : 'graphite', look: LOOK }); } catch (e) { eng = null; }
  }
  if (!eng || !eng.live) html.classList.add('rv-static');
  window.__reaniv = eng;

  /* 2b. REANIV_SOUND: interaction sound driven by the engine's event bus. OFF by default; toggle unlocks audio (iOS). */
  var SND = null;
  if (window.REANIV_SOUND) {
    try {
      SND = REANIV_SOUND.create({ engine: eng || { on: R && R.on }, reducedMotion: reduce });
      REANIV_SOUND.mount(SND);
      window.__reanivSound = SND;
    } catch (e) { SND = null; }
  }
  var live = !!(eng && eng.live);

  /* 3. Surfaces: panel first (drawn beneath), then gateways and tiles. */
  if (live) {
    var panel = d.querySelector('[data-rv-panel]');
    var voidish = body.getAttribute('data-atmosphere') === 'void';
    if (panel) eng.surface(panel, { material: voidish ? 'void' : 'glass', radius: 22 });
    Array.prototype.forEach.call(d.querySelectorAll('.svc-page .card'), function (el) { eng.surface(el, { material: 'glass', radius: 16 }); });
    Array.prototype.forEach.call(d.querySelectorAll('[data-rv-gate]'), function (el) { eng.surface(el, { material: el.getAttribute('data-material') || 'glass', radius: 14 }); });
    Array.prototype.forEach.call(d.querySelectorAll('[data-rv-tile]'), function (el) { eng.surface(el, { material: 'tile', radius: voidish ? 6 : 12 }); });
  }

  /* 4. Living identity. */
  var hero = d.querySelector('[data-rv-text]'), T = null;
  if (live && hero) {
    var COMPS = [
      { family: 'RV Unbounded', weight: 800, material: 'liquid-chrome' },
      { family: 'RV Playfair', weight: 900, material: 'platinum' },
      { family: 'RV Michroma', weight: 400, material: 'gunmetal' },
      { family: 'RV Shoulders', weight: 900, material: 'polished-silver' },
      { family: 'RV Syne', weight: 800, material: 'liquid-chrome' }
    ];
    T = eng.text(hero, { content: 'StSola', compositions: COMPS, index: visit % COMPS.length });
    var lastT = 0, lastInteract = Date.now();
    var transform = function (x, y) {
      if (Date.now() - lastT < 1700) return; lastT = Date.now();
      var r = hero.getBoundingClientRect();
      eng.pulse(x != null ? x : r.left + r.width / 2, y != null ? y : r.top + r.height / 2, 1, 'transform');
      T.transform();
    };
    var btn = d.querySelector('[data-rv-transform]');
    if (btn) btn.addEventListener('click', function () { transform(); });
    hero.addEventListener('dblclick', function (e) { transform(e.clientX, e.clientY); });
    var lastTap = 0, travel = 0, px = null, py = null;
    hero.addEventListener('touchstart', function (e) { var t = e.touches[0]; var n = Date.now(); if (n - lastTap < 320) transform(t.clientX, t.clientY); lastTap = n; px = t.clientX; py = t.clientY; lastInteract = n; }, { passive: true });
    hero.addEventListener('touchmove', function (e) { var t = e.touches[0]; if (px != null) travel += Math.hypot(t.clientX - px, t.clientY - py); px = t.clientX; py = t.clientY; lastInteract = Date.now(); if (travel > 1600) { travel = 0; transform(t.clientX, t.clientY); } }, { passive: true });
    hero.addEventListener('pointermove', function (e) { if (e.pointerType !== 'mouse' || !(e.buttons & 1)) return; travel += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0); lastInteract = Date.now(); if (travel > 1800) { travel = 0; transform(e.clientX, e.clientY); } }, { passive: true });
    /* slow evolution: a new composition now and then while visible and untouched; never under reduced motion */
    if (!reduce) setInterval(function () {
      if (d.hidden || Date.now() - lastInteract < 9000) return;
      var r = hero.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return;
      transform();
    }, 42000);
    var rw = innerWidth, rt = 0;
    window.addEventListener('resize', function () { if (Math.abs(innerWidth - rw) < 2) return; rw = innerWidth; clearTimeout(rt); rt = setTimeout(function () { T.refresh(); }, 180); }, { passive: true });
    if (d.fonts && d.fonts.ready) d.fonts.ready.then(function () { eng.request(); });
  }

  /* 5. Gateways open like glass expanding; back returns predictably. */
  function plain(e) { return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey; }
  if (live) {
    Array.prototype.forEach.call(d.querySelectorAll('[data-rv-gate]'), function (el) {
      el.addEventListener('click', function (e) { if (!plain(e) || eng.reducedMotion) return; e.preventDefault(); eng.open(el, el.getAttribute('href'), { id: el.getAttribute('data-gate'), material: el.getAttribute('data-material') || 'glass' }); });
    });
  }
  var back = d.querySelector('[data-rv-back]');
  if (back) back.addEventListener('click', function (e) {
    if (!plain(e)) return;
    try { sessionStorage.setItem('reaniv:return', JSON.stringify({ id: body.getAttribute('data-gate'), t: Date.now() })); } catch (x) {}
    var fromHome = false; try { var ref = new URL(d.referrer); fromHome = ref.origin === location.origin && ref.pathname === '/'; } catch (x) {}
    if (fromHome && history.length > 1) { e.preventDefault(); history.back(); }
  });
  function settle() {
    html.classList.remove('rv-opening');
    if (!live) return;
    var panel = d.querySelector('[data-rv-panel]');
    if (panel) { eng.arrive(panel, { material: body.getAttribute('data-atmosphere') === 'void' ? 'void' : 'glass', radius: 22 }); return; }
    if (isHome) {
      var st = null; try { st = JSON.parse(sessionStorage.getItem('reaniv:return') || 'null'); sessionStorage.removeItem('reaniv:return'); } catch (x) {}
      if (!st) try { var p = JSON.parse(sessionStorage.getItem('reaniv:portal') || 'null'); if (p && Date.now() - p.t < 60000 && (d.referrer.indexOf(location.origin) === 0)) st = p; sessionStorage.removeItem('reaniv:portal'); } catch (x) {}
      if (st && st.id) { var g = d.querySelector('[data-rv-gate][data-gate="' + String(st.id).replace(/[^a-z-]/g, '') + '"]'); if (g) eng.arrive(g, { radius: 14 }); }
    }
  }
  settle();
  window.addEventListener('pageshow', function (e) { if (e.persisted) settle(); if (live) eng.request(); });

  /* 6. NULL signal video: reactive WebGL texture, tap-to-unmute audio reactivity. */
  var v = d.getElementById('null-video');
  if (v) {
    var frame = v.closest('[data-rv-video-frame]'), playBtn = d.querySelector('[data-vid-play]'), snd = d.querySelector('[data-vid-sound]');
    var VH = live ? eng.video(v, frame) : null;
    var sync = function () { if (playBtn) { playBtn.textContent = v.paused ? 'Play' : 'Pause'; playBtn.setAttribute('aria-pressed', String(!v.paused)); } if (snd) { snd.textContent = v.muted ? 'Sound on' : 'Sound off'; snd.setAttribute('aria-pressed', String(!v.muted)); } };
    v.addEventListener('play', function () { sync(); if (VH) VH.start(); });
    v.addEventListener('pause', sync); v.addEventListener('volumechange', sync);
    v.addEventListener('loadeddata', function () { if (VH) VH.start(); });
    if (playBtn) playBtn.addEventListener('click', function () { if (v.paused) v.play().catch(function () {}); else v.pause(); });
    if (snd) snd.addEventListener('click', function () {
      if (VH) setTimeout(function () { if (eng) eng.emit('videoaudio', { active: !v.muted && !v.paused }); }, 0);
      if (v.muted) { if (VH) VH.enableAudio(); v.muted = false; if (v.paused) v.play().catch(function () {}); }
      else v.muted = true;
      sync();
    });
    if (!reduce) { v.muted = true; v.play().catch(function () { sync(); }); }
    else if (VH) { v.addEventListener('loadeddata', function () { VH.start(); }); }
    sync();
  }

  /* 6b. Site preview thumbnails: load the data-URI pack once, only on pages with tiles; fill each <img> lazily. Monogram stays as fallback. */
  var thumbImgs = d.querySelectorAll('img[data-thumb]');
  if (thumbImgs.length) {
    var fill = function () {
      var M = window.RV_THUMBS || {};
      Array.prototype.forEach.call(thumbImgs, function (img) {
        var src = M[img.getAttribute('data-thumb')]; if (!src) return;
        img.addEventListener('load', function () { img.parentNode.classList.add('has-img'); }, { once: true });
        img.addEventListener('error', function () { img.remove(); }, { once: true });
        img.src = src;
      });
    };
    var loadPack = function () {
      if (window.RV_THUMBS) return fill();
      var sc = d.createElement('script'); sc.src = '/assets/thumbs-data.js?v=rb3'; sc.async = true;
      sc.onload = fill; d.head.appendChild(sc);
    };
    if ('IntersectionObserver' in window) {
      var tio = new IntersectionObserver(function (en) { if (en.some(function (x) { return x.isIntersecting; })) { tio.disconnect(); loadPack(); } }, { rootMargin: '300px 0px' });
      tio.observe(thumbImgs[0]);
    } else loadPack();
  }

  /* 7. Support: copy addresses; keep them in sync with the admin-managed KV values (same validation as services.js). */
  var status = d.getElementById('copy-status');
  Array.prototype.forEach.call(d.querySelectorAll('[data-copy]'), function (b) {
    b.addEventListener('click', function () {
      var el = d.getElementById(b.getAttribute('data-copy')); if (!el) return; var txt = el.textContent.trim();
      var done = function (ok) { b.textContent = ok ? 'Copied ✓' : 'Copy'; if (status) status.textContent = ok ? 'Address copied.' : 'Copy failed. Press and hold the address to copy it.'; setTimeout(function () { b.textContent = 'Copy'; }, 1800); };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(txt).then(function () { done(true); }, function () { done(fallback(el)); });
      else done(fallback(el));
    });
  });
  function fallback(el) { try { var r = d.createRange(); r.selectNodeContents(el); var s = getSelection(); s.removeAllRanges(); s.addRange(r); var ok = d.execCommand('copy'); s.removeAllRanges(); return ok; } catch (e) { return false; } }
  if (d.getElementById('addr-sol')) {
    fetch('/api/admin?action=tips').then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) {
      if (j && typeof j.sol === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(j.sol)) d.getElementById('addr-sol').textContent = j.sol;
      if (j && typeof j.eth === 'string' && /^0x[0-9a-fA-F]{40}$/.test(j.eth)) d.getElementById('addr-eth').textContent = j.eth;
    }).catch(function () {});
  }
  }
  /* Boot after first paint so the page (real DOM links) is usable before GPU work starts. */
  var go = function () { setTimeout(boot, 0); };
  if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 300 }); else requestAnimationFrame(go);
})();
