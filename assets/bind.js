/* St Sola: event wiring that used to live in inline on* attributes (CSP-friendly). Same behavior, no visual change. */
(function () {
  'use strict';
  function call(name, arg) { var f = window[name]; if (typeof f === 'function') return f(arg); }

  /* Font CSS loaded as media="print" then switched to all (was onload="this.media='all'"). */
  Array.prototype.forEach.call(document.querySelectorAll('link[data-async-css]'), function (l) {
    var on = function () { l.media = 'all'; };
    if (l.sheet) on(); else l.addEventListener('load', on);
  });

  /* Clicks: data-act="fnA,fnB" [data-arg="x" | data-arg-this], data-act-self (only when the element itself is clicked), data-scroll-to="id". */
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target : null; if (!t) return;
    var self = t.closest('[data-act-self]');
    if (self && e.target === self) call(self.getAttribute('data-act-self'));
    var s = t.closest('[data-scroll-to]');
    if (s) { var el = document.getElementById(s.getAttribute('data-scroll-to')); if (el) el.scrollIntoView({ behavior: 'smooth' }); }
    var a = t.closest('[data-act]');
    if (a) {
      var arg = a.hasAttribute('data-arg-this') ? a : (a.hasAttribute('data-arg') ? a.getAttribute('data-arg') : undefined);
      a.getAttribute('data-act').split(',').forEach(function (n) { call(n.trim(), arg); });
    }
  });

  /* Focus border on guestbook inputs (was onfocus/onblur). */
  Array.prototype.forEach.call(document.querySelectorAll('[data-focus-border]'), function (el) {
    el.addEventListener('focus', function () { el.style.borderColor = 'rgba(255,58,0,.5)'; });
    el.addEventListener('blur', function () { el.style.borderColor = 'rgba(255,255,255,.12)'; });
  });

  /* Hover styles (was onmouseover/onmouseout): data-hover="prop|over|out". */
  Array.prototype.forEach.call(document.querySelectorAll('[data-hover]'), function (el) {
    var p = el.getAttribute('data-hover').split('|');
    el.addEventListener('mouseover', function () { el.style[p[0]] = p[1]; });
    el.addEventListener('mouseout', function () { el.style[p[0]] = p[2]; });
  });

  /* Lofi thumbnail fallback (was onload/onerror on the <img>). */
  Array.prototype.forEach.call(document.querySelectorAll('img[data-lofi-thumb]'), function (img) {
    img.addEventListener('load', function () { call('lofiThumbCheck', img); });
    img.addEventListener('error', function () { call('lofiThumbFallback', img); });
    if (img.complete) { if (img.naturalWidth) call('lofiThumbCheck', img); else if (img.getAttribute('src')) call('lofiThumbFallback', img); }
  });
})();
