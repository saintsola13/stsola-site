// StSola.com scroll-driven intro driver: AXIOM engine-free starter (handoff 2026-12-04, section 05), unchanged logic.
// Native scroll only: passive listeners, one queued rAF, geometry reads before style writes, no scroll writes.
export function mountStory(root) {
  if (!root) return () => {};
  const rail=root.querySelector('.lob-rail');
  const scenes=[...root.querySelectorAll('[data-scene]')];
  const plates=[...root.querySelectorAll('.lob-plate')];
  if (!rail || scenes.length!==plates.length || !scenes.length) return () => {};
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const narrow=matchMedia('(max-width: 640px)');
  const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
  const ease=t=>t*t*(3-2*t); // Proposed smoothstep. Not a Pulse Field curve.
  let frame=0;
  function draw() {
    frame=0;
    if (reduce.matches || document.hidden) return;
    // Read all geometry before mutating presentation.
    const viewport=rail.getBoundingClientRect();
    const bounds=root.getBoundingClientRect();
    const h=viewport.height;
    if (!h || bounds.bottom<=0 || bounds.top>=h) return;
    const centers=scenes.map(node=>{
      const r=node.getBoundingClientRect();return r.top+r.height/2;
    });
    const guide=.52*h, last=centers.length-1;
    let left=0;
    while(left<last && guide>=centers[left+1])left++;
    const right=Math.min(left+1,last);
    const u=right===left?0:clamp((guide-centers[left])/
      Math.max(1,centers[right]-centers[left]));
    const blend=right===left?0:ease(clamp((u-.35)/.30));
    const scale=narrow.matches?1.04:1.08;
    const maxY=Math.min(narrow.matches?8:24,h*(scale-1)/2);
    plates.forEach((plate,i)=>{
      // The outgoing plate stays opaque underneath the incoming one.
      const alpha=i===left?1:i===right?blend:0;
      const y=clamp((guide-centers[i])/h,-1,1)*maxY;
      plate.style.setProperty('--photo-a',String(alpha));
      plate.style.setProperty('--photo-y',y.toFixed(1)+'px');
      plate.style.setProperty('--photo-s',String(scale));
    });
  }
  const queue=()=>{if(!frame)frame=requestAnimationFrame(draw)};
  addEventListener('scroll',queue,{passive:true});
  addEventListener('resize',queue);
  reduce.addEventListener('change',queue);
  narrow.addEventListener('change',queue);
  document.addEventListener('visibilitychange',queue);
  const ro=typeof ResizeObserver==='function'?new ResizeObserver(queue):null;
  ro?.observe(rail);scenes.forEach(scene=>ro?.observe(scene));
  queue();
  return ()=>{
    if(frame)cancelAnimationFrame(frame);
    removeEventListener('scroll',queue);removeEventListener('resize',queue);
    reduce.removeEventListener('change',queue);narrow.removeEventListener('change',queue);
    document.removeEventListener('visibilitychange',queue);ro?.disconnect();
    for(const plate of plates)for(const name of ['--photo-a','--photo-y','--photo-s'])
      plate.style.removeProperty(name);
  };
}
// Static page: mount once (no client router, so no teardown is needed).
mountStory(document.querySelector('[data-lob-story]'));

// r1300: NULL SOCIETY scroll-glitch. Same clock as the intro: passive scroll, one queued rAF,
// geometry reads before style writes, no scroll writes, no third-party code.
export function mountNullGlitch(section, rail) {
  if (!section) return () => {};
  rail = rail || document.querySelector('[data-ns-glitch]');
  const canvas = rail && rail.querySelector('canvas');
  if (!rail || !canvas) return () => {};
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return () => {};
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const ease = (t) => t * t * (3 - 2 * t);
  const hash = (n) => {
    n = Math.imul(n ^ (n >>> 16), 2246822507);
    n = Math.imul(n ^ (n >>> 13), 3266489909);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  let frame = 0, cssW = 0, baked = null;
  // AUDIT SV-05 / r1400: pattern re-seed is time-gated to <= ~2.8 Hz. Intensity still follows scroll.
  const MIN_REROLL_MS = 1000 / 2.5; // 400ms; ~2.5 Hz, under the WCAG 3/s line and ~AUDIT's 2.8 cap
  let patternTick = 0, lastRerollAt = -1e9;

  function bake(img) {
    const maxW = 640;
    const W = Math.min(maxW, img.naturalWidth || maxW);
    const H = Math.max(1, Math.round(W * (img.naturalHeight || 720) / (img.naturalWidth || 1280)));
    const full = document.createElement('canvas');
    full.width = W; full.height = H;
    const f = full.getContext('2d');
    f.drawImage(img, 0, 0, W, H);
    let id;
    try { id = f.getImageData(0, 0, W, H); } catch { return { full, r: full, g: full, b: full, W, H }; }
    const mk = (ch) => {
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const x = c.getContext('2d');
      const o = x.createImageData(W, H);
      const s = id.data, d = o.data;
      for (let i = 0; i < s.length; i += 4) { d[i + ch] = s[i + ch]; d[i + 3] = s[i + 3]; }
      x.putImageData(o, 0, 0);
      return c;
    };
    return { full, r: mk(0), g: mk(1), b: mk(2), W, H };
  }
  const img = new Image();
  img.onload = () => { baked = bake(img); queue(); };
  img.src = 'assets/null-society-poster.jpg?v=r1031';

  function surface() {
    const r = rail.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    const mobile = w < 641; // canvas width switch, not a user-agent test
    const dpr = Math.max(1, Math.min(mobile ? 1 : 2, devicePixelRatio || 1));
    const tw = Math.max(1, Math.round(w * dpr)), th = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== tw || canvas.height !== th) { canvas.width = tw; canvas.height = th; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cssW = w;
    return { w, h, mobile };
  }

  function intensity(r, vh) {
    if (r.bottom <= 0 || r.top >= vh) return 0;
    const center = r.top + r.height / 2, guide = vh * 0.52;
    // 0 at first intersection / last exit, 1 when the section center hits the 52% guide.
    const enterCenter = vh + r.height / 2;
    const exitCenter = -r.height / 2;
    const span = center >= guide ? (enterCenter - guide) : (guide - exitCenter);
    return ease(1 - clamp(Math.abs(center - guide) / Math.max(1, span)));
  }

  function paint(w, h, g, mobile, cr, tick) {
    ctx.clearRect(0, 0, w, h);
    if (g <= 0.01) return;
    const flicker = hash(tick * 19) > 0.82 ? 0.4 + hash(tick) * 0.6 : 1;
    const amp = g * flicker;
    ctx.fillStyle = 'rgba(4,0,8,' + (0.22 * g).toFixed(3) + ')';
    ctx.fillRect(0, 0, w, h);
    // procedural RGB tears under the poster (keeps empty regions alive)
    const bars = mobile ? 6 : 12;
    for (let i = 0; i < bars; i++) {
      const y = hash(tick * 7 + i) * h;
      const bh = 1 + hash(tick * 11 + i + 2) * (mobile ? 14 : 28);
      const ox = (hash(tick * 13 + i + 4) - 0.5) * (mobile ? 16 : 36) * amp;
      ctx.fillStyle = i % 2
        ? 'rgba(255,40,60,' + (0.16 * amp).toFixed(3) + ')'
        : 'rgba(0,210,255,' + (0.14 * amp).toFixed(3) + ')';
      ctx.fillRect(ox, y, w, bh);
    }
    if (baked) {
      const scale = Math.max(w / baked.W, h / baked.H);
      const dw = baked.W * scale, dh = baked.H * scale;
      const dx = (w - dw) / 2, dy = (h - dh) / 2;
      const split = (mobile ? 5 : 12) * amp;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.55 * g;
      ctx.drawImage(baked.r, dx - split, dy, dw, dh);
      ctx.drawImage(baked.g, dx, dy, dw, dh);
      ctx.drawImage(baked.b, dx + split, dy, dw, dh);
      ctx.restore();
      const slices = mobile ? 8 : 16;
      for (let i = 0; i < slices; i++) {
        const y0 = hash(tick * 17 + i) * h;
        const sh = Math.max(2, hash(tick * 23 + i + 3) * (mobile ? 16 : 32) * (0.35 + amp));
        const ox = (hash(tick * 29 + i + 5) - 0.5) * (mobile ? 20 : 48) * amp;
        const sy = Math.max(0, Math.min(baked.H - 1, ((y0 - dy) / scale)));
        const sH = Math.max(1, Math.min(baked.H - sy, sh / scale));
        ctx.globalAlpha = 0.85 * g;
        ctx.drawImage(baked.full, 0, sy, baked.W, sH, dx + ox, y0, dw, sh);
        ctx.globalAlpha = 1;
      }
    }
    ctx.fillStyle = 'rgba(0,0,0,' + (0.22 * g).toFixed(3) + ')';
    const step = mobile ? 4 : 3;
    for (let y = 0; y < h; y += step) ctx.fillRect(0, y, w, 1);
    ctx.fillStyle = 'rgba(255,255,255,' + (0.14 * amp).toFixed(3) + ')';
    for (let i = 0, n = mobile ? 2 : 4; i < n; i++) {
      ctx.fillRect(0, hash(tick * 31 + i + 9) * h, w, 1);
    }
    // Keep typography and controls readable: fade the glitch out under the card.
    if (cr && cr.width > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      const fade = mobile ? 0.88 : 0.92;
      ctx.fillStyle = 'rgba(0,0,0,' + fade + ')';
      const rad = 14;
      const x = cr.left, y = cr.top, cw = cr.width, ch = cr.height;
      ctx.beginPath();
      ctx.moveTo(x + rad, y);
      ctx.arcTo(x + cw, y, x + cw, y + ch, rad);
      ctx.arcTo(x + cw, y + ch, x, y + ch, rad);
      ctx.arcTo(x, y + ch, x, y, rad);
      ctx.arcTo(x, y, x + cw, y, rad);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function draw() {
    frame = 0;
    if (document.hidden) return;
    const r = section.getBoundingClientRect();
    const card = section.querySelector('.ns-box');
    const cr = card ? card.getBoundingClientRect() : null;
    const vh = window.innerHeight;
    const g = reduce.matches ? 0 : intensity(r, vh);
    // writes after the geometry read
    rail.style.setProperty('--ns-g', g.toFixed(3));
    if (g <= 0.01 || reduce.matches) {
      if (cssW) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        cssW = 0;
      }
      return;
    }
    const now = performance.now();
    if (lastRerollAt < 0 || now - lastRerollAt >= MIN_REROLL_MS) {
      patternTick = Math.floor(g * 48);
      lastRerollAt = now;
      rail.dataset.nsTick = String(patternTick);
      rail.dataset.nsTickAt = String(Math.round(now));
    }
    const { w, h, mobile } = surface();
    paint(w, h, g, mobile, cr, patternTick);
  }

  const queue = () => { if (!frame) frame = requestAnimationFrame(draw); };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  reduce.addEventListener('change', queue);
  document.addEventListener('visibilitychange', queue);
  const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver(() => queue()) : null;
  io && io.observe(section);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(queue) : null;
  ro && ro.observe(rail);
  queue();
  return () => {
    if (frame) cancelAnimationFrame(frame);
    removeEventListener('scroll', queue);
    removeEventListener('resize', queue);
    reduce.removeEventListener('change', queue);
    document.removeEventListener('visibilitychange', queue);
    io && io.disconnect();
    ro && ro.disconnect();
    rail.style.removeProperty('--ns-g');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };
}

mountNullGlitch(
  document.getElementById('null-society'),
  document.querySelector('[data-ns-glitch]')
);

