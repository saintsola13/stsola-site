/* StSola REBIRTH site integration on REANIV_CORE. No inline scripts, no eval, no network except same-origin /api/admin?action=tips (public read). */
(function () {
  'use strict';
  var DEFAULT_MAT = 'b';
  var d = document, html = d.documentElement, body = d.body;
  var reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  var isHome = body.classList.contains('pg-home');

  /* 1b. REANIV material: ROOT picked direction b (frosted light) at 11:48 ET. The v3 ?m= switch is removed. */
  var LOOKS = { a: 0, b: 1, c: 2 }, MAT = DEFAULT_MAT;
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

  var canvas, R, eng = null, visit = 0, SND = null, live = false;
  function bootEngine() {
  /* 2. One engine per page. */
  canvas = d.getElementById('rv-field'); R = window.REANIV_CORE;
  try { visit = (+localStorage.getItem('rv:visit') || 0) + (isHome ? 1 : 0); if (isHome) localStorage.setItem('rv:visit', String(visit)); } catch (e) {}
  var ACC = ['cyan', 'ultraviolet', 'lime', 'spectral'];
  if (R && canvas) {
    try { eng = R.create({ canvas: canvas, accent: ACC[visit % ACC.length], atmosphere: body.getAttribute('data-atmosphere') === 'void' ? 'void' : 'graphite', look: LOOK }); } catch (e) { eng = null; }
  }
  if (!eng || !eng.live) html.classList.add('rv-static');
  window.__reaniv = eng;

  /* 2b. REANIV_SOUND: interaction sound driven by the engine's event bus. OFF by default; toggle unlocks audio (iOS). */
  if (window.REANIV_SOUND) {
    try {
      SND = REANIV_SOUND.create({ engine: eng || { on: R && R.on }, reducedMotion: reduce });
      REANIV_SOUND.mount(SND);
      window.__reanivSound = SND;
    } catch (e) { SND = null; }
  }
  live = !!(eng && eng.live);
  }
  var pageCleanups = [], pageSurfaces = [], pageVideo = null;
  function bindPage(initial) {
  isHome = body.classList.contains('pg-home');

  /* 3. Surfaces: panel first (drawn beneath), then gateways and tiles. */
  if (live) {
    var panel = d.querySelector('[data-rv-panel]');
    var voidish = body.getAttribute('data-atmosphere') === 'void';
    if (panel) pageSurfaces.push(eng.surface(panel, { material: voidish ? 'void' : 'glass', radius: 22 }));
    Array.prototype.forEach.call(d.querySelectorAll('.svc-page .card'), function (el) { pageSurfaces.push(eng.surface(el, { material: 'glass', radius: 16 })); });
    Array.prototype.forEach.call(d.querySelectorAll('[data-rv-gate]'), function (el) { pageSurfaces.push(eng.surface(el, { material: el.getAttribute('data-material') || 'glass', radius: 14 })); });
    Array.prototype.forEach.call(d.querySelectorAll('[data-rv-tile]'), function (el) { pageSurfaces.push(eng.surface(el, { material: 'tile', radius: voidish ? 6 : 12 })); });
  }

  /* 4. Original wordmark + plasma burst (ROOT 11:48 ET). The wordmark keeps the pre-REBIRTH font (UnifrakturMaguntia, "St Sola").
     Touch/click: liquid ripple through the letters, glow brighter then ease back, plasma gas burst across the background (REANIV_CORE.burst).
     No composition cycling any more, so the wordmark never changes shape or travels sideways. */
  var hero = d.querySelector('[data-rv-text]'), T = null;
  if (live && hero) {
    T = eng.text(hero, { content: hero.textContent.trim() || 'St Sola', compositions: [{ family: 'UnifrakturMaguntia', weight: 400, material: 'platinum', tracking: 0.02 }] });
    var lastB = 0;
    var burst = function (x, y) {
      var n = Date.now(); if (n - lastB < 450) return; lastB = n;
      var r = hero.getBoundingClientRect();
      eng.burst(x != null ? x : r.left + r.width / 2, y != null ? y : r.top + r.height / 2);
    };
    hero.style.cursor = 'pointer';
    var dn = null;
    hero.addEventListener('pointerdown', function (e) { dn = { x: e.clientX, y: e.clientY, t: Date.now() }; }, { passive: true });
    hero.addEventListener('pointerup', function (e) { var hr = hero.getBoundingClientRect(), pad = 18; var onName = e.clientX >= hr.left - pad && e.clientX <= hr.right + pad && e.clientY >= hr.top - pad && e.clientY <= hr.bottom + pad; /* rb9: vibrant burst only when tapping directly on the wordmark */ if (onName && dn && Math.hypot(e.clientX - dn.x, e.clientY - dn.y) < 14 && Date.now() - dn.t < 700) burst(e.clientX, e.clientY); dn = null; }, { passive: true });
    hero.addEventListener('pointercancel', function () { dn = null; }, { passive: true });
    var rw = innerWidth, rt = 0;
    window.addEventListener('resize', function () { if (!hero.isConnected) return; if (Math.abs(innerWidth - rw) < 2) return; rw = innerWidth; clearTimeout(rt); rt = setTimeout(function () { T.refresh(); }, 180); }, { passive: true });
    /* rb9 (ROOT 8:40 AM ET): the visible wordmark lives INSIDE the scrolling hero (a local canvas layered over the h1),
       so it scrolls on the same compositor layer as the page. The fixed REANIV canvas no longer draws the letters,
       which removes the 1-2 frame lag / doubled "St Sola" during iPhone momentum scrolling.
       The local canvas reproduces the frosted-light platinum look and adds the burst glow + prism colour halo. */
    (function () {
      var cv = d.createElement('canvas'); cv.className = 'identity-fx'; cv.setAttribute('aria-hidden', 'true');
      hero.appendChild(cv);
      var cx = cv.getContext('2d'), tc = null, tex = null, ready = false, rafL = 0, lastKey = '';
      var reduceM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      function prep() {
        tex = T.texture && T.texture(); if (!tex) return false;
        tc = d.createElement('canvas'); tc.width = tex.width; tc.height = tex.height;
        var g = tc.getContext('2d'), im = g.createImageData(tex.width, tex.height), src = tex.getContext('2d').getImageData(0, 0, tex.width, tex.height).data, o = im.data;
        var H = tex.height;
        for (var y = 0; y < H; y++) {
          var yy = y / H, v = yy < .55 ? 255 - (255 - 217) * (yy / .55) : 217 - (217 - 174) * ((yy - .55) / .45);
          for (var x = 0; x < tex.width; x++) { var i = (y * tex.width + x) * 4; o[i] = v; o[i + 1] = Math.min(255, v + 2); o[i + 2] = Math.min(255, v + 6); o[i + 3] = src[i]; }
        }
        g.putImageData(im, 0, 0);
        var dpr = cv.width / Math.max(1, parseFloat(cv.style.width) || cv.width);
        return true;
      }
      function size() {
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        var hr = hero.getBoundingClientRect(), r = hero.getBoundingClientRect();
        if (!tex) return;
        var w = tex.width / dpr, h = tex.height / dpr;
        cv.style.width = w + 'px'; cv.style.height = h + 'px';
        cv.style.left = (r.left - hr.left + r.width / 2 - w / 2) + 'px';
        cv.style.top = (r.top - hr.top + r.height / 2 - h / 2) + 'px';
        if (cv.width !== tex.width || cv.height !== tex.height) { cv.width = tex.width; cv.height = tex.height; }
      }
      function prismC(h, a) { var c = function (o) { return Math.round(255 * (.55 + .45 * Math.cos(6.28318 * (h + o)))); }; return 'rgba(' + c(0) + ',' + c(.33) + ',' + c(.67) + ',' + a + ')'; }
      function draw(force) {
        if (!ready && T.ready) { if (getComputedStyle(hero.parentNode).position === 'static') hero.parentNode.style.position = 'relative'; if (prep()) { size(); ready = true; d.documentElement.classList.add('rv-word-local'); } }
        if (!ready) return false;
        var gl = T._glow ? T._glow() : 0, pr = T._prism ? T._prism() : 0, t = performance.now();
        var key = gl.toFixed(3) + '|' + pr.toFixed(3);
        if (!force && key === lastKey) return gl > 0.001 || pr > 0.001;
        lastKey = key;
        var W = cv.width, Hh = cv.height; cx.clearRect(0, 0, W, Hh);
        var dx = reduceM ? 0 : Math.sin(t * .0009) * W * .004, dy = reduceM ? 0 : Math.cos(t * .0007) * Hh * .01;
        /* halo: white glow that ignites into iridescent prism colours on tap */
        var halo = Math.max(gl, pr * .9);
        if (halo > .002) {
          cx.save();
          cx.shadowColor = 'rgba(255,255,255,' + Math.min(1, .85 * halo) + ')'; cx.shadowBlur = W * .035 * (0.6 + halo);
          cx.globalAlpha = Math.min(1, halo * 1.1); cx.drawImage(tc, dx, dy);
          if (pr > .002) {
            cx.shadowColor = 'transparent'; cx.globalCompositeOperation = 'source-atop';
            var grd = cx.createLinearGradient(0, 0, W, Hh);
            var ph = t * .00012;
            grd.addColorStop(0, prismC(ph, Math.min(1, pr))); grd.addColorStop(.28, prismC(ph + .18, Math.min(1, pr)));
            grd.addColorStop(.55, prismC(ph + .42, Math.min(1, pr))); grd.addColorStop(.8, prismC(ph + .62, Math.min(1, pr))); grd.addColorStop(1, prismC(ph + .85, Math.min(1, pr)));
            cx.fillStyle = grd; cx.fillRect(0, 0, W, Hh);
          }
          cx.restore();
          /* outer coloured bloom */
          cx.save(); cx.globalCompositeOperation = 'destination-over';
          cx.shadowColor = pr > .002 ? prismC(t * .00012 + .5, Math.min(1, pr)) : 'rgba(236,240,246,' + Math.min(1, .6 * gl) + ')';
          cx.shadowBlur = W * .09 * (0.5 + halo); cx.globalAlpha = Math.min(1, halo); cx.drawImage(tc, dx, dy); cx.drawImage(tc, dx, dy);
          cx.restore();
        }
        /* letters */
        cx.save(); cx.shadowColor = 'rgba(0,0,0,.85)'; cx.shadowBlur = W * .012; cx.shadowOffsetY = W * .004;
        cx.drawImage(tc, dx, dy); cx.restore();
        if (gl > .001 || pr > .001) {
          cx.save(); cx.globalCompositeOperation = 'source-atop';
          if (pr > .002) {
            var g2 = cx.createLinearGradient(0, 0, W, Hh), p2 = t * .00015 + .1;
            g2.addColorStop(0, prismC(p2, 1)); g2.addColorStop(.35, prismC(p2 + .25, 1)); g2.addColorStop(.7, prismC(p2 + .5, 1)); g2.addColorStop(1, prismC(p2 + .75, 1));
            cx.globalAlpha = Math.min(.95, Math.max(gl * .6, pr)); cx.fillStyle = g2;
          } else { cx.globalAlpha = gl * .75; cx.fillStyle = '#fff'; }
          cx.fillRect(0, 0, W, Hh); cx.restore();
        }
        return gl > 0.001 || pr > 0.001;
      }
      function loop() { rafL = 0; var more = draw(true); if (more || !ready) rafL = requestAnimationFrame(loop); }
      function kick() { if (!rafL) rafL = requestAnimationFrame(loop); }
      hero.addEventListener('pointerdown', kick, { passive: true });
      hero.addEventListener('pointerup', kick, { passive: true });
      var onScrollL = function () { if (!hero.isConnected) { removeEventListener('scroll', onScrollL); return; } if (!ready) kick(); };
      addEventListener('scroll', onScrollL, { passive: true });
      var tries = 0, poll = setInterval(function () { kick(); if (ready || ++tries > 60 || !hero.isConnected) clearInterval(poll); }, 120);
      pageCleanups.push(function () { clearInterval(poll); });
      var onResizeL = function () { if (!hero.isConnected) { removeEventListener('resize', onResizeL); return; } setTimeout(function () { if (prep()) { size(); draw(true); } }, 260); };
      addEventListener('resize', onResizeL, { passive: true });
      if (d.fonts && d.fonts.ready) d.fonts.ready.then(function () { setTimeout(function () { if (prep()) { size(); draw(true); } kick(); }, 60); });
    })();

    if (d.fonts && d.fonts.ready) d.fonts.ready.then(function () { eng.request(); });
  }

  /* 5. Gateways open like glass expanding; back returns predictably. */
  function plain(e) { return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey; }
  if (live) {
    Array.prototype.forEach.call(d.querySelectorAll('[data-rv-gate]'), function (el) {
      el.addEventListener('click', function (e) { if (!plain(e) || eng.reducedMotion) return; e.preventDefault();
        if (window.__rbSoftNav) { gateOpenSoft(el, el.getAttribute('href')); return; }
        eng.open(el, el.getAttribute('href'), { id: el.getAttribute('data-gate'), material: el.getAttribute('data-material') || 'glass' }); });
    });
  }
  var back = d.querySelector('[data-rv-back]');
  if (back) back.addEventListener('click', function (e) {
    if (!plain(e)) return;
    try { sessionStorage.setItem('reaniv:return', JSON.stringify({ id: body.getAttribute('data-gate'), t: Date.now() })); } catch (x) {}
    var fromHome = false; try { var ref = new URL(d.referrer); fromHome = ref.origin === location.origin && ref.pathname === '/'; } catch (x) {}
    if (window.__rbSoftNav) { e.preventDefault(); window.__rbSoftNav.back(fromHome); return; }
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
  if (initial) settle();
  if (initial) window.addEventListener('pageshow', function (e) { if (e.persisted) settle(); if (live) eng.request(); });

  /* 6. NULL signal video: reactive WebGL texture, tap-to-unmute audio reactivity. */
  var v = d.getElementById('null-video');
  if (v) {
    var frame = v.closest('[data-rv-video-frame]'), playBtn = d.querySelector('[data-vid-play]'), snd = d.querySelector('[data-vid-sound]');
    var VH = live ? eng.video(v, frame) : null; pageVideo = { v: v, VH: VH };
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
      var sc = d.createElement('script'); sc.src = '/assets/thumbs-data.js?v=rb12'; sc.async = true;
      sc.onload = fill; d.head.appendChild(sc);
    };
    if (!initial && window.RV_THUMBS) { fill(); }
    else if ('IntersectionObserver' in window) {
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
  function boot() { bootEngine(); bindPage(true); if (window.__rbSoftNavInit) window.__rbSoftNavInit(); }
  /* Boot after first paint so the page (real DOM links) is usable before GPU work starts. */
  var go = function () { setTimeout(boot, 0); };
  if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 300 }); else requestAnimationFrame(go);

  /* ===== rb12 (ROOT 8:2x PM ET): seamless internal navigation =====
     The WebGL background canvas, the REANIV_SOUND instance (AudioContext + iOS unlock <audio>) and the sound toggle
     live for the whole visit. Internal links swap only the page content, so audio and background never cut out or restart.
     Back/forward (popstate) use the same swap. */
  var ROUTES = { '/': 1, '/lab': 1, '/null-society': 1, '/connections': 1, '/support': 1, '/services': 1 };
  function normPath(p) { p = p.replace(/\.html$/, '').replace(/\/index$/, '/'); if (p.length > 1) p = p.replace(/\/+$/, ''); return p || '/'; }
  function gateOpenSoft(el, href) {
    var r = el.getBoundingClientRect();
    try { sessionStorage.setItem('reaniv:portal', JSON.stringify({ id: el.getAttribute('data-gate') || '', t: Date.now(), r: [r.left, r.top, r.width, r.height] })); } catch (x) {}
    if (live && !reduce) { try { eng.pulse(r.left + r.width / 2, r.top + r.height / 2, 1, 'open'); } catch (x) {} }
    try { eng.emit('open', { id: el.getAttribute('data-gate') || '', el: el, material: el.getAttribute('data-material') || 'glass' }); } catch (x) {}
    window.__rbSoftNav.go(href, { gate: true });
  }
  window.__rbSoftNavInit = function () {
    if (!window.history || !history.pushState || !window.DOMParser || !window.fetch) return;
    if (!ROUTES[normPath(location.pathname)]) return;
    var cache = {}, navSeq = 0, cur = normPath(location.pathname), depth = 0;
    try { history.scrollRestoration = 'manual'; } catch (x) {}
    try { history.replaceState({ rb12: true, y: 0 }, '', location.href); } catch (x) {}
    var scrollSave = 0;
    addEventListener('scroll', function () { clearTimeout(scrollSave); scrollSave = setTimeout(function () { try { if (history.state && history.state.rb12) history.replaceState({ rb12: true, y: scrollY }, '', location.href); } catch (x) {} }, 120); }, { passive: true });

    function fetchPage(path) {
      if (cache[path]) return Promise.resolve(cache[path]);
      return fetch(path, { credentials: 'same-origin', headers: { Accept: 'text/html' } }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      }).then(function (t) { cache[path] = t; return t; });
    }
    function keep(n) { return n.nodeType === 1 && (n.id === 'rv-field' || n.hasAttribute('data-rv-sound') || n.hasAttribute('data-rv-unlock') || n.id === 'payModal' || n.tagName === 'SCRIPT'); }
    function contentNodes() { return Array.prototype.filter.call(body.children, function (n) { return !keep(n); }); }
    function teardown() {
      pageCleanups.forEach(function (f) { try { f(); } catch (x) {} }); pageCleanups = [];
      pageSurfaces.forEach(function (s) { try { if (s && s.remove) s.remove(); } catch (x) {} }); pageSurfaces = [];
      if (pageVideo) {
        try { pageVideo.v.pause(); } catch (x) {}
        if (pageVideo.VH) pageVideo.VH.on = false;
        try { eng.emit('videoaudio', { active: false }); } catch (x) {}
        pageVideo = null;
      }
      html.classList.remove('rv-video-live', 'rv-opening');
    }
    function swap(docNew) {
      teardown();
      var nb = docNew.body;
      Array.prototype.slice.call(body.childNodes).forEach(function (n) { if (!(n.nodeType === 1 && keep(n))) body.removeChild(n); });
      var anchor = d.getElementById('rv-field');
      Array.prototype.slice.call(nb.childNodes).forEach(function (n) {
        if (n.nodeType === 1 && (n.id === 'rv-field' || n.tagName === 'SCRIPT')) return;
        if (n.nodeType !== 1 && !/\S/.test(n.nodeValue || '')) return;
        var c = d.importNode(n, true);
        if (anchor && anchor.parentNode === body) { body.insertBefore(c, anchor.nextSibling); anchor = c; } else body.appendChild(c);
      });
      body.className = nb.className;
      ['data-gate', 'data-atmosphere'].forEach(function (a) { if (nb.hasAttribute(a)) body.setAttribute(a, nb.getAttribute(a)); else body.removeAttribute(a); });
      d.title = docNew.title;
    }
    function loadScript(src, test) {
      if (test()) return Promise.resolve();
      return new Promise(function (res) { var sc = d.createElement('script'); sc.src = src; sc.onload = res; sc.onerror = res; d.head.appendChild(sc); });
    }
    function arriveSoft(reverse) {
      if (!live) return;
      var panel = d.querySelector('[data-rv-panel]');
      try {
        if (panel) eng.arrive(panel, { material: body.getAttribute('data-atmosphere') === 'void' ? 'void' : 'glass', radius: 22, reverse: reverse });
        else if (body.classList.contains('pg-home')) {
          var st = null; try { st = JSON.parse(sessionStorage.getItem('reaniv:return') || 'null'); sessionStorage.removeItem('reaniv:return'); } catch (x) {}
          if (st && st.id) { var g = d.querySelector('[data-rv-gate][data-gate="' + String(st.id).replace(/[^a-z-]/g, '') + '"]'); if (g) eng.arrive(g, { radius: 14, reverse: true }); }
        }
      } catch (x) {}
      eng.request();
    }
    function afterSwap() {
      bindPage(false);
      if (d.getElementById('svcForm')) {
        if (typeof window.stsolaServicesInit === 'function') window.stsolaServicesInit();
        else loadScript('/assets/services.js?v=r1031', function () { return typeof window.stsolaServicesInit === 'function'; }); /* fresh load binds itself on load */
      }
    }
    function fade(nodes, to, ms) { nodes.forEach(function (n) { n.style.transition = reduce ? '' : 'opacity ' + ms + 'ms ease'; n.style.opacity = to; }); }
    function navigate(url, o) {
      o = o || {};
      var u = new URL(url, location.href), path = normPath(u.pathname), seq = ++navSeq;
      fetchPage(path).then(function (text) {
        if (seq !== navSeq) return;
        var docNew = new DOMParser().parseFromString(text, 'text/html');
        try { if (!o.pop && history.state && history.state.rb12) history.replaceState({ rb12: true, y: scrollY }, '', location.href); } catch (x) {}
        fade(contentNodes(), '0', 160);
        setTimeout(function () {
          if (seq !== navSeq) return;
          if (!o.pop) { depth++; try { history.pushState({ rb12: true, y: 0 }, '', path + u.search + u.hash); } catch (x) {} }
          cur = path;
          swap(docNew);
          afterSwap();
          var target = u.hash ? d.getElementById(decodeURIComponent(u.hash.slice(1))) : null;
          if (o.pop) window.scrollTo(0, o.y || 0);
          else if (target) target.scrollIntoView();
          else window.scrollTo(0, 0);
          var inn = contentNodes();
          inn.forEach(function (n) { n.style.transition = 'none'; n.style.opacity = '0'; });
          void body.offsetHeight;
          fade(inn, '1', 200);
          setTimeout(function () { inn.forEach(function (n) { n.style.transition = ''; n.style.opacity = ''; }); }, 280);
          arriveSoft(!!o.pop);
          try { if (window.gtag) window.gtag('event', 'page_view', { page_location: location.href, page_title: d.title }); } catch (x) {}
          var h1 = d.querySelector('main h1'); if (h1) { h1.setAttribute('tabindex', '-1'); try { h1.focus({ preventScroll: true }); } catch (x) {} }
        }, reduce ? 0 : 160);
      }).catch(function () { location.href = u.href; });
    }
    window.__rbSoftNav = {
      go: function (href, o) { navigate(href, o || {}); },
      back: function () {
        if (depth > 0) { history.back(); return; }
        navigate('/', {});
      }
    };

    d.addEventListener('click', function (e) {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null; if (!a) return;
      if (a.hasAttribute('download') || (a.getAttribute('target') && a.getAttribute('target') !== '_self')) return;
      var raw = a.getAttribute('href'); if (!raw || raw.charAt(0) === '#') return;
      var u; try { u = new URL(a.href, location.href); } catch (x) { return; }
      if (u.origin !== location.origin) return;
      var path = normPath(u.pathname);
      if (!ROUTES[path]) return;
      if (a.hasAttribute('data-rv-gate') && live && !eng.reducedMotion) return; /* gate handler: portal pulse + soft nav */
      if (a.hasAttribute('data-rv-back')) return; /* back handler decides (history.back or soft home) */
      e.preventDefault();
      if (path === cur && !u.hash && !u.search) { window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); return; }
      if (path === cur && u.hash) { var t = d.getElementById(u.hash.slice(1)); try { history.pushState({ rb12: true, y: scrollY }, '', path + u.hash); } catch (x) {} if (t) t.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }); return; }
      navigate(u.href, {});
    }, false);

    addEventListener('popstate', function (e) {
      var path = normPath(location.pathname);
      if (!ROUTES[path]) { location.reload(); return; }
      if (depth > 0) depth--;
      if (path === cur) { var t = location.hash ? d.getElementById(location.hash.slice(1)) : null; if (t) t.scrollIntoView(); else if (e.state && e.state.rb12) window.scrollTo(0, e.state.y || 0); return; }
      navigate(location.href, { pop: true, y: e.state && e.state.rb12 ? e.state.y || 0 : 0 });
    });
    setTimeout(function () { Object.keys(ROUTES).forEach(function (p) { if (p !== cur) fetchPage(p).catch(function () {}); }); }, 1200);
  };

})();
