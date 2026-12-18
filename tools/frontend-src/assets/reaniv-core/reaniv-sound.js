/*! REANIV_SOUND v1.4.0-media | REANIV_CORE audio layer | candidate by MEDIA
 * Pure Web Audio synthesis: no audio files, no network, no AudioWorklet, no WASM, no eval.
 * v1.4 direction: fluid, liquid, organic ambient. ZERO bells, chirps, clicks, plucks or percussive transients.
 *   Everything is a slow swell (raised-cosine attack >= 0.4 s, long release) over a slowly drifting detuned pad,
 *   a filtered-noise "breath", slow LFOs and a lush generated-impulse reverb.
 * v1.4 iOS: synchronous unlock inside the gesture (AudioContext create/resume + silent looping <audio> element so the
 *   session plays past the hardware silent switch + navigator.audioSession.type = 'playback'), handling of the
 *   'interrupted' state and of visibility changes (resume on the next gesture), midrange body (200 Hz - 2 kHz),
 *   master gain never scheduled from / to exact 0 with a hard edge.
 */
(function (global) {
  'use strict';
  var VERSION = '1.5.0';
  var KEY = 'rv:sound';
  var d = global.document;
  var EPS = 0.0001; /* floor for gains: silence in practice, but never a literal 0 in a ramp */

  /* ---- harmony: one key, C Lydian (C D E F# G A B). Every degree is consonant with every other. ---- */
  var LYDIAN = [0, 2, 4, 6, 7, 9, 11];
  var ROOT = 48; /* C3 */
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function deg(i, oct) { var n = LYDIAN.length, o = Math.floor(i / n), k = ((i % n) + n) % n; return ROOT + LYDIAN[k] + 12 * (o + (oct || 0)); }
  var COLORS = {
    home: [0, 2, 4, 6], lab: [1, 3, 5, 7], 'null-society': [0, 3, 4, 6], connections: [2, 4, 6, 8], support: [3, 5, 7, 9], services: [0, 2, 5, 6],
    'security-utilities': [0, 2, 4, 6], 'web3-crypto': [1, 3, 5, 8], 'creative-tools-art': [2, 4, 6, 9], 'games-arcade': [0, 4, 5, 7], 'music-media': [3, 5, 7, 10], 'bots-automation': [1, 4, 6, 8],
    socials: [2, 4, 6, 8], community: [0, 3, 6, 8], contact: [1, 3, 5, 7], 'null-builds': [0, 3, 4, 7], 'inside-the-server': [0, 2, 3, 6]
  };
  function hash(s) { var h = 2166136261; s = String(s || ''); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0); }
  function colorOf(region) { if (COLORS[region]) return COLORS[region]; var h = hash(region); var base = h % 4; return [base, base + 2, base + 4, base + 6]; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  /* raised-cosine (Hann half) curves: zero slope at both ends, so an attack or release never has a corner = no click */
  function riseCurve(n) { var a = new Float32Array(n); for (var i = 0; i < n; i++) a[i] = 0.5 - 0.5 * Math.cos(Math.PI * i / (n - 1)); return a; }
  function fallCurve(n) { var a = new Float32Array(n); for (var i = 0; i < n; i++) { var x = i / (n - 1); a[i] = Math.pow(0.5 + 0.5 * Math.cos(Math.PI * x), 1.35); } return a; }
  var RISE = riseCurve(64), FALL = fallCurve(96);

  /* silent WAV as raw bytes (generated, no file). ~0.5 s of digital silence, looped by the unlock element.
     Served to <audio> as a blob: URL (media-src 'self' blob:), never a data: URI, so CSP stays unchanged. */
  var SILENT_WAV_URL = null;
  function silentWavBlobUrl() {
    if (SILENT_WAV_URL) return SILENT_WAV_URL;
    var sr = 8000, n = sr / 2, bytes = 44 + n * 2;
    var u8 = new Uint8Array(bytes), dv = new DataView(u8.buffer);
    function str(o, t) { for (var i = 0; i < t.length; i++) u8[o + i] = t.charCodeAt(i); }
    str(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true);
    dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); str(36, 'data'); dv.setUint32(40, n * 2, true);
    if (global.Blob && global.URL && URL.createObjectURL) {
      SILENT_WAV_URL = URL.createObjectURL(new Blob([u8], { type: 'audio/wav' }));
    }
    return SILENT_WAV_URL;
  }

  function create(opts) {
    opts = opts || {};
    var AC = global.AudioContext || global.webkitAudioContext;
    var page = d.body.getAttribute('data-gate') || 'home';
    var S = {
      ctx: null, on: false, supported: !!AC, voices: 0, started: 0, swells: 0, ducked: false, padOn: false, lastActive: 0, lastTap: 0, lastDrag: 0,
      hidden: !!d.hidden, reduced: !!opts.reducedMotion, tapCount: 0, silentEl: null, silentOk: false, needsGesture: false,
      interrupted: false, built: false, energy: 0, unlocks: 0, lastGesture: 0
    };
    var MAX_SWELLS = 4;       /* concurrent swell voices (each = up to 5 notes x 2 osc) */
    var swellsLive = [];
    var g = {};

    /* ---------- reverb impulse: stereo decaying noise, soft 30 ms build-up (no impulse spike), darkening tail ---------- */
    function impulse(ctx, secs, decay) {
      var len = Math.floor(ctx.sampleRate * secs), buf = ctx.createBuffer(2, len, ctx.sampleRate);
      var build = Math.floor(ctx.sampleRate * 0.03);
      for (var c = 0; c < 2; c++) {
        var ch = buf.getChannelData(c), lp = 0, lp2 = 0;
        for (var i = 0; i < len; i++) {
          var t = i / len;
          var env = Math.pow(1 - t, decay) * (i < build ? 0.5 - 0.5 * Math.cos(Math.PI * i / build) : 1);
          var n = (Math.random() * 2 - 1) * env;
          lp += (n - lp) * (0.5 - 0.32 * t);
          lp2 += (lp - lp2) * 0.6; /* two-pole: smooth, no fizzy tail */
          ch[i] = lp2 * 1.6;
        }
      }
      return buf;
    }

    function noiseBuffer(ctx, secs) {
      var len = Math.floor(ctx.sampleRate * secs), b = ctx.createBuffer(1, len, ctx.sampleRate), ch = b.getChannelData(0);
      for (var i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      /* crossfade the loop seam so the loop point is inaudible */
      var x = Math.floor(ctx.sampleRate * 0.05);
      for (var j = 0; j < x; j++) { var w = j / x; ch[j] = ch[j] * w + ch[len - x + j] * (1 - w); }
      return b;
    }

    function build() {
      if (S.built) return;
      var ctx = S.ctx;
      /* master -> limiter -> out. master starts at the floor, never literal 0. */
      g.master = ctx.createGain(); g.master.gain.value = EPS;
      g.comp = ctx.createDynamicsCompressor();
      g.comp.threshold.value = -14; g.comp.knee.value = 12; g.comp.ratio.value = 12; g.comp.attack.value = 0.01; g.comp.release.value = 0.4;
      g.out = ctx.createGain(); g.out.gain.value = 0.9;
      g.master.connect(g.comp); g.comp.connect(g.out); g.out.connect(ctx.destination);

      /* tone bus: gentle lowpass for softness, highpass 110 Hz removes rumble phone speakers cannot play anyway */
      g.bus = ctx.createGain(); g.bus.gain.value = 1;
      g.tone = ctx.createBiquadFilter(); g.tone.type = 'lowpass'; g.tone.frequency.value = 5200; g.tone.Q.value = 0.4;
      g.hp = ctx.createBiquadFilter(); g.hp.type = 'highpass'; g.hp.frequency.value = 110; g.hp.Q.value = 0.5;
      /* body shelf: lift 250-900 Hz slightly so the pad has weight on small speakers */
      g.body = ctx.createBiquadFilter(); g.body.type = 'peaking'; g.body.frequency.value = 480; g.body.Q.value = 0.7; g.body.gain.value = 2.0;
      g.bus.connect(g.tone); g.tone.connect(g.body); g.body.connect(g.hp); g.hp.connect(g.master);

      /* lush reverb */
      g.verb = ctx.createConvolver(); g.verb.normalize = true; g.verb.buffer = impulse(ctx, 5.0, 2.2);
      g.verbSend = ctx.createGain(); g.verbSend.gain.value = 0.62;
      g.verbRet = ctx.createGain(); g.verbRet.gain.value = 1.0;
      g.verbHP = ctx.createBiquadFilter(); g.verbHP.type = 'highpass'; g.verbHP.frequency.value = 160;
      g.bus.connect(g.verbSend); g.verbSend.connect(g.verb); g.verb.connect(g.verbHP); g.verbHP.connect(g.verbRet); g.verbRet.connect(g.master);

      /* slow stereo drift delay: long, heavily damped, low feedback -> spacious, no rhythmic echoes */
      g.dlySend = ctx.createGain(); g.dlySend.gain.value = 0.26;
      g.dL = ctx.createDelay(2); g.dL.delayTime.value = 0.47; g.dR = ctx.createDelay(2); g.dR.delayTime.value = 0.71;
      g.fbL = ctx.createGain(); g.fbL.gain.value = 0.34; g.fbR = ctx.createGain(); g.fbR.gain.value = 0.34;
      g.dampL = ctx.createBiquadFilter(); g.dampL.type = 'lowpass'; g.dampL.frequency.value = 1800;
      g.dampR = ctx.createBiquadFilter(); g.dampR.type = 'lowpass'; g.dampR.frequency.value = 1800;
      g.panL = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); if (g.panL.pan) g.panL.pan.value = -0.75;
      g.panR = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); if (g.panR.pan) g.panR.pan.value = 0.75;
      g.bus.connect(g.dlySend); g.dlySend.connect(g.dL);
      g.dL.connect(g.dampL); g.dampL.connect(g.fbL); g.fbL.connect(g.dR);
      g.dR.connect(g.dampR); g.dampR.connect(g.fbR); g.fbR.connect(g.dL);
      g.dampL.connect(g.panL); g.dampR.connect(g.panR); g.panL.connect(g.master); g.panR.connect(g.master);
      g.panL.connect(g.verbSend); g.panR.connect(g.verbSend);

      g.noise = noiseBuffer(ctx, 4);
      buildPad();
      buildBreath();
      S.built = true;
    }

    function panNode(x, width) {
      var w = width == null ? 0.8 : width;
      var p = x == null ? 0 : (x / Math.max(1, global.innerWidth)) * 2 * w - w;
      var n = S.ctx.createStereoPanner ? S.ctx.createStereoPanner() : S.ctx.createGain();
      if (n.pan) n.pan.value = clamp(p, -0.9, 0.9);
      n.connect(g.bus); return n;
    }

    /* ---------- ambient pad: 4 chord tones x 3 slightly detuned osc (sine / triangle / sine), slow drift ---------- */
    var PAD_LEVEL = 0.05; /* rb8: subtle breathing floor -> headroom for touch blooms */
    function buildPad() {
      var ctx = S.ctx, col = colorOf(page);
      g.pad = ctx.createGain(); g.pad.gain.value = EPS;
      g.padBreath = ctx.createGain(); g.padBreath.gain.value = 1;
      g.padLp = ctx.createBiquadFilter(); g.padLp.type = 'lowpass'; g.padLp.frequency.value = 1500; g.padLp.Q.value = 0.5;
      g.padPan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      g.pad.connect(g.padBreath); g.padBreath.connect(g.padLp);
      if (g.padPan) { g.padLp.connect(g.padPan); g.padPan.connect(g.bus); } else g.padLp.connect(g.bus);
      g.padOsc = [];
      var DET = [[-9, 0, 0.55, 'triangle'], [0, 0, 0.5, 'sine'], [8, 0, 0.4, 'sine']];
      for (var i = 0; i < 4; i++) {
        var f = mtof(deg(col[i], 1)); /* 260-500 Hz base: midrange body that iPhone speakers reproduce */
        for (var k = 0; k < DET.length; k++) {
          var o = ctx.createOscillator(); o.type = DET[k][3]; o.frequency.value = f; o.detune.value = DET[k][0] + (i - 1.5) * 1.5;
          var og = ctx.createGain(); og.gain.value = DET[k][2] * (i === 0 ? 1.0 : 0.72);
          /* each oscillator gets its own ultra-slow drift LFO on detune: organic, never static */
          var lf = ctx.createOscillator(); lf.type = 'sine'; lf.frequency.value = 0.017 + 0.009 * ((i * 3 + k) % 5) + 0.003 * k;
          var lg = ctx.createGain(); lg.gain.value = 2.2 + 0.8 * k;
          lf.connect(lg); lg.connect(o.detune); lf.start();
          o.connect(og); og.connect(g.pad); o.start();
          g.padOsc.push({ o: o, i: i });
        }
      }
      /* octave shimmer layer: one soft sine an octave above the root, very quiet, adds air on small speakers */
      var hi = ctx.createOscillator(); hi.type = 'sine'; hi.frequency.value = mtof(deg(col[0], 2));
      var hg = ctx.createGain(); hg.gain.value = 0.12; hi.connect(hg); hg.connect(g.pad); hi.start();
      g.padHi = hi;
      /* slow filter breathing + slow stereo sway */
      g.lfo = ctx.createOscillator(); g.lfo.frequency.value = 0.041; g.lfoG = ctx.createGain(); g.lfoG.gain.value = 520;
      g.lfo.connect(g.lfoG); g.lfoG.connect(g.padLp.frequency); g.lfo.start();
      g.lfo2 = ctx.createOscillator(); g.lfo2.frequency.value = 0.023; g.lfo2G = ctx.createGain(); g.lfo2G.gain.value = 0.22;
      g.lfo2.connect(g.lfo2G); g.lfo2G.connect(g.padBreath.gain); g.lfo2.start();
      if (g.padPan) { g.lfo3 = ctx.createOscillator(); g.lfo3.frequency.value = 0.031; g.lfo3G = ctx.createGain(); g.lfo3G.gain.value = 0.35; g.lfo3.connect(g.lfo3G); g.lfo3G.connect(g.padPan.pan); g.lfo3.start(); }
    }

    /* ---------- breath: filtered noise, slowly wandering band, swells with interaction ---------- */
    function buildBreath() {
      var ctx = S.ctx;
      g.brSrc = ctx.createBufferSource(); g.brSrc.buffer = g.noise; g.brSrc.loop = true;
      g.brBP = ctx.createBiquadFilter(); g.brBP.type = 'bandpass'; g.brBP.frequency.value = 900; g.brBP.Q.value = 0.9;
      g.brLP = ctx.createBiquadFilter(); g.brLP.type = 'lowpass'; g.brLP.frequency.value = 2600;
      g.brGain = ctx.createGain(); g.brGain.gain.value = EPS;
      g.brAmp = ctx.createGain(); g.brAmp.gain.value = 1; /* breath amplitude LFO lives here so it can never push brGain negative */
      g.brPan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      g.brSrc.connect(g.brBP); g.brBP.connect(g.brLP); g.brLP.connect(g.brAmp); g.brAmp.connect(g.brGain);
      if (g.brPan) { g.brGain.connect(g.brPan); g.brPan.connect(g.bus); g.brPan.connect(g.verbSend); } else g.brGain.connect(g.bus);
      g.brLfo = ctx.createOscillator(); g.brLfo.frequency.value = 0.057; g.brLfoG = ctx.createGain(); g.brLfoG.gain.value = 380;
      g.brLfo.connect(g.brLfoG); g.brLfoG.connect(g.brBP.frequency); g.brLfo.start();
      g.brLfo2 = ctx.createOscillator(); g.brLfo2.frequency.value = 0.071; g.brLfo2G = ctx.createGain(); g.brLfo2G.gain.value = 0.3;
      g.brLfo2.connect(g.brLfo2G); g.brLfo2G.connect(g.brAmp.gain); g.brLfo2.start();
      if (g.brPan) { g.brLfo3 = ctx.createOscillator(); g.brLfo3.frequency.value = 0.019; g.brLfo3G = ctx.createGain(); g.brLfo3G.gain.value = 0.6; g.brLfo3.connect(g.brLfo3G); g.brLfo3G.connect(g.brPan.pan); g.brLfo3.start(); }
      g.brSrc.start();
    }
    var BREATH_LEVEL = 0.028;
    function breathSwell(k, attack, release) {
      if (!g.brGain) return;
      var t = S.ctx.currentTime, p = g.brGain.gain, base = S.padOn ? BREATH_LEVEL : BREATH_LEVEL * 0.5;
      var cur = Math.max(EPS, p.value);
      p.cancelScheduledValues(t); p.setValueAtTime(cur, t);
      p.linearRampToValueAtTime(base + 0.07 * k, t + attack);
      p.setTargetAtTime(base, t + attack + 0.4, release / 3);
      g.brBP.frequency.setTargetAtTime(900 + 700 * k, t, attack * 0.6);
      g.brBP.frequency.setTargetAtTime(900, t + attack + 1.2, 2.0);
    }

    /* ---------- pad evolution: taps glide the pad to a new voicing inside the consonant scale ---------- */
    var VOICINGS = [[0, 0, 0, 0], [0, 0, 1, 0], [0, 1, 0, 1], [0, 0, 0, 1], [0, -1, 0, 1], [0, 1, 1, 0], [0, 0, 2, 1], [0, 1, 0, 0]];
    function pickVoicing(x, y) {
      var nx = x == null ? 0.5 : clamp(x / Math.max(1, global.innerWidth), 0, 0.999);
      var ny = y == null ? 0.5 : clamp(y / Math.max(1, global.innerHeight), 0, 0.999);
      S.tapCount++;
      return { v: VOICINGS[(Math.floor(nx * 4) + Math.floor(ny * 3) + S.tapCount) % VOICINGS.length], ny: ny, nx: nx };
    }
    function padEvolve(x, y, strength) {
      if (!S.ctx || !g.padOsc) return null;
      var ctx = S.ctx, t = ctx.currentTime, col = colorOf(page);
      var pv = pickVoicing(x, y), v = pv.v;
      var shift = pv.ny < 0.34 ? 12 : 0;
      g.padOsc.forEach(function (vo) {
        var m = deg(col[vo.i] + v[vo.i], 1) + shift;
        vo.o.frequency.setTargetAtTime(mtof(m), t, 0.9); /* slow glide: floaty, never struck */
      });
      if (g.padHi) g.padHi.frequency.setTargetAtTime(mtof(deg(col[0] + v[0], 2) + shift), t, 1.1);
      var k = strength == null ? 1 : strength;
      var lp = g.padLp.frequency;
      lp.cancelScheduledValues(t); lp.setTargetAtTime(1500 + 1700 * k, t, 0.6);
      lp.setTargetAtTime(1500 + 250 * (S.tapCount % 3), t + 2.2, 2.2);
      var base = S.padOn ? PAD_LEVEL : EPS;
      var pg = g.pad.gain; pg.cancelScheduledValues(t);
      pg.setTargetAtTime(Math.min(0.16, base + 0.035 * k), t, 0.7);
      pg.setTargetAtTime(base, t + 2.6, 2.0);
      return v;
    }

    /* ---------- liquid swell: chord tones rolling in one after another, raised-cosine attack, long soft release ---------- */
    function chordSwell(x, y, o) {
      var ctx = S.ctx; if (!ctx || !S.on) return false;
      o = o || {};
      /* polyphony cap: retire the oldest swell early with a soft fade instead of stacking forever */
      while (swellsLive.length >= MAX_SWELLS) retireSwell(swellsLive[0]);
      var t0 = ctx.currentTime + 0.005, col = colorOf(o.region || page);
      var ny = y == null ? 0.5 : clamp(y / Math.max(1, global.innerHeight), 0, 0.999);
      var v = o.voicing || [0, 0, 0, 0];
      var up = ny < 0.34 ? 12 : 0;
      var amp = o.amp == null ? 0.1 : o.amp;
      var atk = Math.max(0.4, o.attack == null ? 0.6 : o.attack);
      var rel = o.release == null ? 4.6 : o.release;
      var spread = o.spread == null ? 0.12 : o.spread;
      var notes = o.notes || 4;
      var p = panNode(x, o.width == null ? 0.6 : o.width);
      var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.6;
      lp.frequency.setValueAtTime(520, t0);
      lp.frequency.setTargetAtTime(2400 + 1000 * (o.bright || 0), t0 + atk * 0.3, atk * 0.7); /* filter opens as it swells */
      lp.frequency.setTargetAtTime(800, t0 + atk + rel * 0.35, rel * 0.3);
      var sg = ctx.createGain(); sg.gain.value = 1; /* swell trim, used for early retirement */
      lp.connect(sg); sg.connect(p);
      var nodes = [lp, sg, p], end = t0;
      for (var i = 0; i < notes; i++) {
        var m = deg(col[i % 4] + v[i % 4] + (i >= 4 ? 7 : 0), 1) + (i === notes - 1 ? up : 0);
        if (o.lift && i >= 2) m += 12;
        /* keep every swell tone inside the phone-audible body: 200 Hz .. 2.1 kHz */
        var f = clamp(mtof(m), 196, 2100);
        var st = t0 + i * spread;
        var env = ctx.createGain(); env.gain.value = 0;
        var a = atk + i * 0.1;
        env.gain.setValueCurveAtTime(scaleCurve(RISE, EPS, amp * (i === 0 ? 1 : 0.82)), st, a);
        var hold = 0.25;
        env.gain.setValueCurveAtTime(scaleCurve(FALL, EPS, amp * (i === 0 ? 1 : 0.82)), st + a + hold, rel);
        env.connect(lp); nodes.push(env);
        [['sine', -4, 1], ['triangle', 5, 0.32], ['sine', 11, 0.18]].forEach(function (spec, j) {
          if (j === 2 && i > 1) return; /* third osc only on the lower tones: CPU light */
          var osc = ctx.createOscillator(); osc.type = spec[0]; osc.frequency.value = f; osc.detune.value = spec[1];
          var og = ctx.createGain(); og.gain.value = spec[2];
          osc.connect(og); og.connect(env);
          osc.start(st); osc.stop(st + a + hold + rel + 0.2);
          nodes.push(osc, og);
        });
        end = Math.max(end, st + a + hold + rel + 0.2);
      }
      var sw = { sg: sg, nodes: nodes, end: end, timer: 0 };
      sw.timer = setTimeout(function () { finishSwell(sw); }, Math.max(0, (end - ctx.currentTime) * 1000) + 80);
      swellsLive.push(sw);
      S.started++; S.swells++;
      return true;
    }
    function scaleCurve(curve, floor, peak) { var a = new Float32Array(curve.length); for (var i = 0; i < curve.length; i++) a[i] = floor + (peak - floor) * curve[i]; return a; }
    function finishSwell(sw) {
      var ix = swellsLive.indexOf(sw); if (ix >= 0) swellsLive.splice(ix, 1);
      clearTimeout(sw.timer);
      sw.nodes.forEach(function (n) { try { n.disconnect(); } catch (e) {} });
    }
    function retireSwell(sw) {
      var ix = swellsLive.indexOf(sw); if (ix >= 0) swellsLive.splice(ix, 1);
      var t = S.ctx.currentTime;
      try { sw.sg.gain.cancelScheduledValues(t); sw.sg.gain.setTargetAtTime(0, t, 0.6); } catch (e) {}
      clearTimeout(sw.timer);
      sw.timer = setTimeout(function () { sw.nodes.forEach(function (n) { try { n.disconnect(); } catch (e) {} }); }, 3200);
    }
    function endAllSwells() { swellsLive.slice().forEach(retireSwell); }

    function padFade(on) {
      if (!S.ctx || S.padOn === on) return; S.padOn = on;
      var t = S.ctx.currentTime;
      g.pad.gain.cancelScheduledValues(t); g.pad.gain.setTargetAtTime(on ? PAD_LEVEL : EPS, t, on ? 1.8 : 3.0);
      g.brGain.gain.cancelScheduledValues(t); g.brGain.gain.setTargetAtTime(on ? BREATH_LEVEL : EPS, t, on ? 2.2 : 3.0);
    }

    function duck(on) {
      on = !!on;
      if (!S.ctx || S.ducked === on) return; S.ducked = on;
      var t = S.ctx.currentTime; g.bus.gain.cancelScheduledValues(t); g.bus.gain.setTargetAtTime(on ? 0.22 : 1, t, on ? 0.25 : 0.9);
    }

    function active() { S.lastActive = Date.now(); if (S.on) padFade(true); }
    var idleTimer = setInterval(function () { if (S.on && S.padOn && Date.now() - S.lastActive > 12000) padFade(false); }, 1500);

    /* ================= rb8 (ROOT 8:28 AM ET): instant, unmistakable, fluid touch response =================
       Touch voice: warm sine + triangle (+ soft octave sine), resonant lowpass. Fast smooth raised-cosine attack
       (55 ms tap / 60 ms burst) so it is heard immediately, no click, no bell/FM overtones. Pitch follows touch X
       continuously across C Lydian; Y sets brightness (deep low-mid at the bottom, airy high-mid at the top).
       While held / dragged, pitch, filter and pan glide with the finger (setTargetAtTime 30 ms, no zipper noise).
       On release it glides out over ~1.6-2.4 s. */
    var TV = null;
    function lydianHz(x) {
      var nx = x == null ? 0.5 : clamp(x / Math.max(1, global.innerWidth), 0, 1);
      var pos = nx * 14; /* two octaves of C Lydian, left -> right = low -> high */
      var i = Math.floor(pos), fr = pos - i;
      var m0 = deg(i, 1), m1 = deg(i + 1, 1);
      return mtof(m0 + (m1 - m0) * fr);
    }
    function brightHz(y, boost) {
      var ny = y == null ? 0.5 : clamp(y / Math.max(1, global.innerHeight), 0, 1);
      return (650 + Math.pow(1 - ny, 1.4) * 3600) * (boost || 1); /* bottom ~650 Hz, top ~4250 Hz */
    }
    function touchVoiceStart() {
      var ctx = S.ctx;
      if (TV) return TV;
      var t = ctx.currentTime;
      var o1 = ctx.createOscillator(); o1.type = 'sine';
      var o2 = ctx.createOscillator(); o2.type = 'triangle';
      var o3 = ctx.createOscillator(); o3.type = 'sine';
      var g1 = ctx.createGain(); g1.gain.value = 1;
      var g2 = ctx.createGain(); g2.gain.value = 0.38;
      var g3 = ctx.createGain(); g3.gain.value = 0.16;
      var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2.2;
      var env = ctx.createGain(); env.gain.value = 0;
      var pn = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      o1.connect(g1); o2.connect(g2); o3.connect(g3);
      g1.connect(lp); g2.connect(lp); g3.connect(lp); lp.connect(env);
      if (pn) { env.connect(pn); pn.connect(g.bus); } else env.connect(g.bus);
      o1.start(t); o2.start(t); o3.start(t);
      TV = { o1: o1, o2: o2, o3: o3, lp: lp, env: env, pan: pn, nodes: [o1, o2, o3, g1, g2, g3, lp, env, pn].filter(Boolean), held: false, f: 0, timer: 0 };
      S.touchVoices = (S.touchVoices || 0) + 1;
      return TV;
    }
    function touchSet(x, y, tc, boost) {
      var v = TV; if (!v) return; var t = S.ctx.currentTime;
      var f = lydianHz(x);
      v.f = f;
      v.o1.frequency.setTargetAtTime(f, t, tc);
      v.o2.frequency.setTargetAtTime(f * 1.5, t, tc); /* fifth above: open, consonant */
      v.o3.frequency.setTargetAtTime(f * 2, t, tc);
      v.lp.frequency.setTargetAtTime(brightHz(y, boost), t, tc);
      if (v.pan && v.pan.pan && x != null) v.pan.pan.setTargetAtTime(clamp((x / Math.max(1, global.innerWidth)) * 1.4 - 0.7, -0.8, 0.8), t, tc);
    }
    function touchBloom(x, y, peak, attack, release, boost) {
      var ctx = S.ctx; if (!ctx || !S.on) return;
      var v = touchVoiceStart(), t = ctx.currentTime;
      clearTimeout(v.timer);
      if (!v.f) { /* first note: set pitch instantly (before it is audible) */
        var f = lydianHz(x); v.f = f;
        v.o1.frequency.setValueAtTime(f, t); v.o2.frequency.setValueAtTime(f * 1.5, t); v.o3.frequency.setValueAtTime(f * 2, t);
        v.lp.frequency.setValueAtTime(brightHz(y, boost), t);
      } else touchSet(x, y, 0.03, boost);
      var p = v.env.gain, cur = Math.max(0, p.value);
      p.cancelScheduledValues(t); p.setValueAtTime(cur, t);
      var n = 32, curve = new Float32Array(n);
      for (var i = 0; i < n; i++) curve[i] = cur + (peak - cur) * (0.5 - 0.5 * Math.cos(Math.PI * i / (n - 1)));
      p.setValueCurveAtTime(curve, t, attack);
      v.peak = peak; v.release = release; v.held = true;
      S.blooms = (S.blooms || 0) + 1;
    }
    function touchMoveTo(x, y, speed) {
      var v = TV; if (!v || !v.held) return;
      touchSet(x, y, 0.03);
      var t = S.ctx.currentTime;
      /* faster finger = slightly more open, louder: liquid motion */
      var k = clamp((speed || 0) * 0.5, 0, 0.6);
      v.lp.frequency.setTargetAtTime(brightHz(y, 1 + k), t, 0.035);
    }
    function touchRelease(release) {
      var v = TV; if (!v) return;
      v.held = false; TV = null;
      var t = S.ctx.currentTime, p = v.env.gain, rel = release || v.release || 2.0;
      try { if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else p.cancelScheduledValues(t); } catch (e) {}
      p.setTargetAtTime(0, t, rel / 3.5);
      clearTimeout(v.timer);
      v.timer = setTimeout(function () { v.nodes.forEach(function (n) { try { n.disconnect(); } catch (e) {} }); try { v.o1.stop(); v.o2.stop(); v.o3.stop(); } catch (e) {} }, rel * 1000 + 600);
    }

    /* ---------- engine events ---------- */
    function onEngine(ev) {
      if (!ev) return;
      if (ev.type === 'videoaudio') { duck(!!ev.active); return; }
      if (!S.on || !S.ctx || S.hidden) return;
      if (S.ctx.state !== 'running') resumeCtx();
      var now = Date.now();
      switch (ev.type) {
        case 'down': {
          active();
          if (now - S.lastTap < 40) break;
          S.lastTap = now;
          S.energy = Math.min(1, S.energy * 0.8 + 0.25);
          var v1 = padEvolve(ev.x, ev.y, 0.8 + 0.3 * S.energy);
          /* rb8: instant fluid bloom (55 ms rise), held while the finger is down */
          touchBloom(ev.x, ev.y, 0.34, 0.045, 1.9);
          chordSwell(ev.x, ev.y, { voicing: v1, region: ev.region, amp: 0.05, attack: 0.45, release: 3.6 });
          break;
        }
        case 'drag':
          active();
          touchMoveTo(ev.x, ev.y, ev.speed);
          if (now - S.lastDrag > 320) { S.lastDrag = now; padEvolve(ev.x, ev.y, 0.45); }
          break;
        case 'up':
          if (TV && TV.held && !S.burstHold) touchRelease(TV.release);
          break;
        case 'hover':
        case 'scroll':
          break;
        case 'pulse':
          if (ev.kind === 'open') break;
          active();
          if (ev.kind === 'burst' || ev.kind === 'transform') {
            /* "St Sola" plasma burst: instant (60 ms) deeper, wider whoosh-chord bloom + airy breath that tracks the eruption */
            var vb = padEvolve(ev.x, ev.y, 1.4);
            touchRelease(0.25); /* fade the tap bloom from touchstart, if still ringing */
            touchBloom(ev.x, ev.y, 0.42, 0.06, 2.6, 1.15);
            var bv = TV;
            if (bv) { bv.held = false; TV = null; setTimeout(function () { /* let it bloom, then glide out over ~2.6 s */
              var t = S.ctx.currentTime, p = bv.env.gain;
              try { if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else p.cancelScheduledValues(t); } catch (e) {}
              p.setTargetAtTime(0, t, 2.6 / 3.5);
              setTimeout(function () { bv.nodes.forEach(function (n) { try { n.disconnect(); } catch (e) {} }); try { bv.o1.stop(); bv.o2.stop(); bv.o3.stop(); } catch (e) {} }, 3400);
            }, 420); }
            chordSwell(ev.x, ev.y, { voicing: vb, amp: 0.07, attack: 0.5, release: 6.0, spread: 0.2, bright: 1, notes: 5, width: 0.9 });
            breathSwell(1.8, 0.25, 5.0);
          }
          break;
        case 'open': {
          active();
          var v2 = padEvolve(null, null, 0.9);
          chordSwell(null, null, { voicing: v2, region: ev.id, amp: 0.07, attack: 0.5, release: 4.0 });
          break;
        }
        case 'arrive': {
          active();
          var v3 = padEvolve(null, null, 0.6);
          chordSwell(null, null, { voicing: v3, amp: 0.06, attack: 0.7, release: 4.5, spread: 0.18 });
          break;
        }
      }
    }

    /* ================= iOS / autoplay unlock ================= */
    function ensureCtx() {
      if (S.ctx || !S.supported) return S.ctx;
      try { S.ctx = new AC(); } catch (e) { S.supported = false; return null; }
      try { build(); } catch (e) { S.supported = false; }
      try {
        S.ctx.addEventListener('statechange', function () {
          var st = S.ctx.state;
          if (st === 'interrupted') { S.interrupted = true; S.needsGesture = true; }
          else if (st === 'running') { S.interrupted = false; S.needsGesture = false; }
          else if (st !== 'closed' && S.on) { S.needsGesture = true; }
        });
      } catch (e) {}
      return S.ctx;
    }
    function setPlaybackSession() {
      try { if (global.navigator && navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch (e) {}
    }
    /* Silent looping HTML5 <audio>: on iOS, a playing media element moves the page's audio session to "playback",
       so Web Audio is heard even when the hardware Ring/Silent switch is on. Must be started inside the gesture. */
    function playSilentElement() {
      try {
        if (!S.silentEl) {
          var a = d.createElement('audio');
          a.setAttribute('playsinline', ''); a.setAttribute('webkit-playsinline', ''); a.setAttribute('x-webkit-airplay', 'deny');
          a.setAttribute('aria-hidden', 'true'); a.setAttribute('data-rv-unlock', '');
          a.preload = 'auto'; a.loop = true; a.controls = false;
          var silentUrl = silentWavBlobUrl(); if (silentUrl) a.src = silentUrl;
          a.style.cssText = 'position:absolute;width:0;height:0;opacity:0;pointer-events:none';
          S.silentEl = a;
        }
        var el = S.silentEl;
        if (el.paused) {
          var p = el.play();
          if (p && p.then) p.then(function () { S.silentOk = true; }, function () { S.silentOk = false; });
          else S.silentOk = true;
        }
      } catch (e) {}
    }
    function unlockBuffer() {
      try { var ctx = S.ctx; if (!ctx) return; var b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0); } catch (e) {}
    }
    function resumeCtx() {
      var ctx = S.ctx; if (!ctx) return null;
      if (ctx.state === 'running') return null;
      try { var p = ctx.resume(); if (p && p.catch) p.catch(function () {}); return p; } catch (e) { return null; }
    }
    /* Everything here runs SYNCHRONOUSLY inside the user-gesture call stack. */
    function unlockInGesture() {
      if (!S.supported) return;
      setPlaybackSession();
      ensureCtx();
      unlockBuffer();
      resumeCtx();
      playSilentElement();
      S.unlocks++;
    }
    var GESTURES = ['touchend', 'pointerup', 'click', 'keydown'];
    function onGesture() {
      S.lastGesture = Date.now();
      if (!S.on || !S.ctx) return;
      if (S.ctx.state !== 'running' || S.needsGesture || S.interrupted || (S.silentEl && S.silentEl.paused)) unlockInGesture();
    }
    GESTURES.forEach(function (t) { global.addEventListener(t, onGesture, { passive: true, capture: true }); });

    /* master gain fades: linear ramps between values floored at EPS, so no ramp ever starts from a literal 0 */
    var MASTER = 0.85;
    function fadeMaster(v, secs) {
      if (!S.ctx || !g.master) return;
      var t = S.ctx.currentTime, p = g.master.gain, cur = Math.max(EPS, p.value);
      try { if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else { p.cancelScheduledValues(t); p.setValueAtTime(cur, t); } } catch (e) {}
      p.linearRampToValueAtTime(Math.max(EPS, v), t + Math.max(0.05, secs || 0.6));
    }

    function enable(persist) {
      if (!S.supported) return Promise.resolve(false);
      unlockInGesture(); /* synchronous: context + resume + silent element, all before any await */
      if (!S.ctx || !S.built) { S.supported = false; return Promise.resolve(false); }
      S.on = true; /* set immediately so taps right after the toggle are voiced even if resume() settles late */
      fadeMaster(MASTER, 1.2);
      active();
      if (persist !== false) { try { localStorage.setItem(KEY, 'on'); } catch (e) {} }
      d.documentElement.classList.add('rv-sound-on');
      var nv = d.getElementById('null-video'); if (nv) duck(!nv.muted && !nv.paused && nv.volume > 0);
      /* welcome: one soft, slow bloom so turning sound on is audibly confirmed */
      chordSwell(null, null, { amp: 0.085, attack: 1.0, release: 5.0, spread: 0.2 });
      breathSwell(0.8, 1.4, 4.0);
      var rp;
      try { rp = S.ctx.state !== 'running' ? S.ctx.resume() : null; } catch (e) { rp = null; }
      return Promise.resolve(rp).catch(function () {}).then(function () { return true; });
    }
    function disable() {
      S.on = false; endAllSwells();
      if (S.ctx) {
        fadeMaster(EPS, 0.5); padFade(false);
        setTimeout(function () {
          if (!S.on && S.ctx && S.ctx.state === 'running') { try { S.ctx.suspend().catch(function () {}); } catch (e) {} }
          if (!S.on && S.silentEl && !S.silentEl.paused) { try { S.silentEl.pause(); } catch (e) {} }
        }, 1600);
      }
      try { localStorage.setItem(KEY, 'off'); } catch (e) {}
      d.documentElement.classList.remove('rv-sound-on');
    }
    function remembered() { try { return localStorage.getItem(KEY) === 'on'; } catch (e) { return false; } }

    d.addEventListener('visibilitychange', function () {
      S.hidden = d.hidden;
      if (!S.ctx) return;
      if (d.hidden) {
        endAllSwells();
        if (S.ctx.state === 'running') { try { S.ctx.suspend().catch(function () {}); } catch (e) {} }
      } else if (S.on) {
        /* iOS often refuses resume() outside a gesture: try, and arm the next gesture as a guaranteed resume */
        S.needsGesture = true;
        resumeCtx();
        setTimeout(function () { if (S.on && S.ctx && S.ctx.state !== 'running') S.needsGesture = true; else if (S.silentEl && S.silentEl.paused) S.needsGesture = true; }, 300);
      }
    });
    global.addEventListener('pageshow', function (e) { if (e.persisted && S.on && S.ctx && !d.hidden) { S.needsGesture = true; resumeCtx(); } });
    global.addEventListener('focus', function () { if (S.on && S.ctx && !d.hidden && S.ctx.state !== 'running') { S.needsGesture = true; resumeCtx(); } });
    global.addEventListener('touchcancel', function () {}, { passive: true });

    if (opts.engine && opts.engine.on) opts.engine.on(onEngine);
    else if (global.REANIV_CORE && REANIV_CORE.on) REANIV_CORE.on(onEngine);

    /* legacy API kept for compatibility. bell/shimmer no longer make bell or chirp sounds: they voice a soft swell. */
    function bell(midi, o) { if (!S.ctx || !S.on) return false; o = o || {}; return chordSwell(o.x, null, { amp: 0.07, attack: 0.6, release: 4.0 }); }
    function shimmer(o) { if (!S.ctx || !S.on) return; breathSwell(0.5, 1.0, 3.0); }

    return {
      version: VERSION, enable: enable, disable: disable, toggle: function () { return S.on ? (disable(), Promise.resolve(false)) : enable(); },
      remembered: remembered, get on() { return S.on; }, get supported() { return S.supported; },
      handle: onEngine, bell: bell, shimmer: shimmer, duck: duck,
      unlock: unlockInGesture,
      report: function () {
        return {
          version: VERSION, supported: S.supported, on: S.on, state: S.ctx ? S.ctx.state : 'none', voices: swellsLive.length, started: S.started, swells: S.swells,
          padLevel: PAD_LEVEL, pad: S.padOn, ducked: S.ducked, reducedMotion: S.reduced, page: page, worklet: false,
          silentEl: S.silentEl ? (S.silentEl.paused ? 'paused' : 'playing') : 'none', silentOk: S.silentOk, needsGesture: S.needsGesture,
          audioSession: (function () { try { return navigator.audioSession ? navigator.audioSession.type : 'unsupported'; } catch (e) { return 'error'; } })(), unlocks: S.unlocks
        };
      }
    };
  }

  /* ---- toggle UI: injected button (no inline handlers), platinum icon ---- */
  function mount(sound, o) {
    o = o || {};
    if (!sound.supported || d.querySelector('[data-rv-sound]')) return null;
    var b = d.createElement('button');
    b.type = 'button'; b.className = 'rv-sound'; b.setAttribute('data-rv-sound', '');
    b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path class="spk" d="M4 9.5v5h3.2L12 18.5v-13L7.2 9.5H4z"/><path class="wv wv1" d="M15 9.2c1 .8 1.5 1.7 1.5 2.8s-.5 2-1.5 2.8"/><path class="wv wv2" d="M17.6 6.8c1.7 1.4 2.6 3.1 2.6 5.2s-.9 3.8-2.6 5.2"/><path class="off" d="M15.5 9.5l5 5m0-5l-5 5"/></svg>';
    var sync = function () { b.setAttribute('aria-pressed', String(sound.on)); b.setAttribute('aria-label', sound.on ? 'Sound on. Turn interaction sound off' : 'Sound off. Turn interaction sound on'); b.title = sound.on ? 'Sound on' : 'Sound off'; };
    sync();
    b.addEventListener('click', function () { Promise.resolve(sound.toggle()).then(sync, sync); });
    var host = o.host || d.body; host.appendChild(b);
    if (sound.remembered() && !sound.report().reducedMotion) {
      var resume = function (e) {
        if (e.target && e.target.closest && e.target.closest('[data-rv-sound]')) return;
        global.removeEventListener('pointerup', resume, true); global.removeEventListener('touchend', resume, true); global.removeEventListener('click', resume, true); global.removeEventListener('keydown', resume, true);
        sound.enable(false).then(sync);
      };
      /* touchend / click / pointerup are the gestures iOS treats as user activation (pointerdown is not, on older iOS) */
      global.addEventListener('pointerup', resume, true); global.addEventListener('touchend', resume, true); global.addEventListener('click', resume, true); global.addEventListener('keydown', resume, true);
    }
    return b;
  }

  global.REANIV_SOUND = { VERSION: VERSION, create: create, mount: mount, COLORS: COLORS };
})(window);
