/*! REANIV_SOUND v1.3.0 | REANIV_CORE audio layer | pure Web Audio synthesis: no audio files, no network, no AudioWorklet, no WASM */
(function (global) {
  'use strict';
  var VERSION = '1.3.0';
  var KEY = 'rv:sound';
  var d = global.document;

  /* ---- harmony: one key, C Lydian (C D E F# G A B). Every degree is consonant with every other. ---- */
  var LYDIAN = [0, 2, 4, 6, 7, 9, 11];
  var ROOT = 48; /* C3 */
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function deg(i, oct) { var n = LYDIAN.length, o = Math.floor(i / n), k = ((i % n) + n) % n; return ROOT + LYDIAN[k] + 12 * (o + (oct || 0)); }
  /* chord colors: scale-degree stacks (indices into the lydian ladder) per region */
  var COLORS = {
    home: [0, 2, 4, 6], lab: [1, 3, 5, 7], 'null-society': [0, 3, 4, 6], connections: [2, 4, 6, 8], support: [3, 5, 7, 9], services: [0, 2, 5, 6],
    'security-utilities': [0, 2, 4, 6], 'web3-crypto': [1, 3, 5, 8], 'creative-tools-art': [2, 4, 6, 9], 'games-arcade': [0, 4, 5, 7], 'music-media': [3, 5, 7, 10], 'bots-automation': [1, 4, 6, 8],
    socials: [2, 4, 6, 8], community: [0, 3, 6, 8], contact: [1, 3, 5, 7], 'null-builds': [0, 3, 4, 7], 'inside-the-server': [0, 2, 3, 6]
  };
  function hash(s) { var h = 2166136261; s = String(s || ''); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0); }
  function colorOf(region) { if (COLORS[region]) return COLORS[region]; var h = hash(region); var base = h % 4; return [base, base + 2, base + 4, base + 6]; }

  function create(opts) {
    opts = opts || {};
    var AC = global.AudioContext || global.webkitAudioContext;
    var page = d.body.getAttribute('data-gate') || (d.body.classList.contains('pg-home') ? 'home' : 'home');
    var S = { ctx: null, on: false, supported: !!AC, voices: 0, started: 0, peak: 0, ducked: false, padOn: false, lastActive: 0, lastTap: 0, lastShim: 0, lastDrag: 0, swell: null, hidden: false, reduced: !!opts.reducedMotion };
    var MAX_VOICES = 12;
    var g = {}; /* graph nodes */

    function impulse(ctx, secs, decay) {
      var len = Math.floor(ctx.sampleRate * secs), buf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (var c = 0; c < 2; c++) {
        var ch = buf.getChannelData(c), lp = 0;
        for (var i = 0; i < len; i++) {
          var t = i / len;
          var env = Math.pow(1 - t, decay) * Math.min(1, i / (ctx.sampleRate * 0.02));
          var n = (Math.random() * 2 - 1) * env;
          lp += (n - lp) * (0.55 - 0.4 * t); /* progressively darker tail = soft, airy hall */
          ch[i] = lp;
        }
      }
      return buf;
    }

    function build() {
      var ctx = new AC(); S.ctx = ctx;
      /* master: gentle compressor acting as limiter -> soft ceiling */
      g.master = ctx.createGain(); g.master.gain.value = 0;
      g.comp = ctx.createDynamicsCompressor();
      g.comp.threshold.value = -16; g.comp.knee.value = 18; g.comp.ratio.value = 10; g.comp.attack.value = 0.006; g.comp.release.value = 0.35;
      g.out = ctx.createGain(); g.out.gain.value = 0.9;
      g.master.connect(g.comp); g.comp.connect(g.out); g.out.connect(ctx.destination);
      /* tone bus: lowpass keeps everything soft */
      g.bus = ctx.createGain(); g.bus.gain.value = 1;
      g.tone = ctx.createBiquadFilter(); g.tone.type = 'lowpass'; g.tone.frequency.value = 6500; g.tone.Q.value = 0.4;
      g.hp = ctx.createBiquadFilter(); g.hp.type = 'highpass'; g.hp.frequency.value = 60;
      g.bus.connect(g.tone); g.tone.connect(g.hp); g.hp.connect(g.master);
      /* reverb */
      g.verb = ctx.createConvolver(); g.verb.buffer = impulse(ctx, 4.2, 2.4);
      g.verbSend = ctx.createGain(); g.verbSend.gain.value = 0.55;
      g.verbRet = ctx.createGain(); g.verbRet.gain.value = 0.9;
      g.bus.connect(g.verbSend); g.verbSend.connect(g.verb); g.verb.connect(g.verbRet); g.verbRet.connect(g.master);
      /* stereo ping-pong delay (dotted-eighth-ish, ~0.42 / 0.63 s), damped */
      g.dlySend = ctx.createGain(); g.dlySend.gain.value = 0.32;
      g.dL = ctx.createDelay(2); g.dL.delayTime.value = 0.42; g.dR = ctx.createDelay(2); g.dR.delayTime.value = 0.63;
      g.fbL = ctx.createGain(); g.fbL.gain.value = 0.36; g.fbR = ctx.createGain(); g.fbR.gain.value = 0.36;
      g.dampL = ctx.createBiquadFilter(); g.dampL.type = 'lowpass'; g.dampL.frequency.value = 2600;
      g.dampR = ctx.createBiquadFilter(); g.dampR.type = 'lowpass'; g.dampR.frequency.value = 2600;
      g.panL = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); if (g.panL.pan) g.panL.pan.value = -0.7;
      g.panR = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); if (g.panR.pan) g.panR.pan.value = 0.7;
      g.bus.connect(g.dlySend); g.dlySend.connect(g.dL);
      g.dL.connect(g.dampL); g.dampL.connect(g.fbL); g.fbL.connect(g.dR);
      g.dR.connect(g.dampR); g.dampR.connect(g.fbR); g.fbR.connect(g.dL);
      g.dampL.connect(g.panL); g.dampR.connect(g.panR); g.panL.connect(g.master); g.panR.connect(g.master);
      g.panL.connect(g.verbSend); g.panR.connect(g.verbSend);
      /* noise buffer for shimmer (shared) */
      var nl = Math.floor(ctx.sampleRate * 2); g.noise = ctx.createBuffer(1, nl, ctx.sampleRate);
      var nd = g.noise.getChannelData(0); for (var i = 0; i < nl; i++) nd[i] = Math.random() * 2 - 1;
      buildPad();
    }

    function pan(x) { var p = x == null ? 0 : (x / Math.max(1, global.innerWidth)) * 1.6 - 0.8; var n = S.ctx.createStereoPanner ? S.ctx.createStereoPanner() : S.ctx.createGain(); if (n.pan) n.pan.value = Math.max(-0.85, Math.min(0.85, p)); n.connect(g.bus); return n; }

    function voiceDone(nodes, at) {
      S.voices++;
      setTimeout(function () { S.voices = Math.max(0, S.voices - 1); nodes.forEach(function (n) { try { n.disconnect(); } catch (e) {} }); }, Math.max(0, (at - S.ctx.currentTime) * 1000) + 60);
    }

    /* FM bell / glass tone: slow attack, long exponential tail, gentle inharmonic modulator that fades first */
    function bell(midi, o) {
      o = o || {}; var ctx = S.ctx; if (!ctx || !S.on) return false;
      if (S.voices >= MAX_VOICES) return false; /* voice cap: drop rather than pile up */
      var t = ctx.currentTime + (o.delay || 0), f = mtof(midi) * (o.detune ? Math.pow(2, o.detune / 1200) : 1);
      var amp = (o.amp == null ? 0.16 : o.amp), atk = o.attack == null ? 0.035 : o.attack, rel = o.release == null ? 3.2 : o.release;
      var car = ctx.createOscillator(); car.type = 'sine'; car.frequency.value = f;
      var mod = ctx.createOscillator(); mod.type = 'sine'; mod.frequency.value = f * (o.ratio || 2.0);
      var mg = ctx.createGain(); mg.gain.setValueAtTime(f * (o.index == null ? 0.9 : o.index), t); mg.gain.exponentialRampToValueAtTime(f * 0.01, t + Math.min(rel, 1.6));
      mod.connect(mg); mg.connect(car.frequency);
      var env = ctx.createGain(); env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(amp, t + atk); env.gain.exponentialRampToValueAtTime(0.0001, t + atk + rel);
      var p = pan(o.x);
      car.connect(env); env.connect(p);
      /* airy partial: quiet high sine for glass sheen */
      var hi = ctx.createOscillator(); hi.type = 'sine'; hi.frequency.value = f * 3.0;
      var he = ctx.createGain(); he.gain.setValueAtTime(0.0001, t); he.gain.exponentialRampToValueAtTime(amp * 0.08, t + atk * 1.5); he.gain.exponentialRampToValueAtTime(0.0001, t + atk + rel * 0.45);
      hi.connect(he); he.connect(p);
      [car, mod, hi].forEach(function (n) { n.start(t); n.stop(t + atk + rel + 0.1); });
      voiceDone([car, mod, mg, env, hi, he, p], t + atk + rel + 0.1); S.started++;
      return true;
    }

    /* airy filtered-noise shimmer: bandpass sweep, very quiet */
    function shimmer(o) {
      o = o || {}; var ctx = S.ctx; if (!ctx || !S.on || S.voices >= MAX_VOICES) return;
      var t = ctx.currentTime, dur = o.dur || 1.4, amp = o.amp == null ? 0.018 : o.amp;
      var src = ctx.createBufferSource(); src.buffer = g.noise; src.loop = true;
      var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = o.q || 3.5;
      var f0 = o.freq || 3800; bp.frequency.setValueAtTime(f0, t); bp.frequency.exponentialRampToValueAtTime(f0 * (o.sweep || 1.5), t + dur);
      var env = ctx.createGain(); env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(amp, t + dur * 0.35); env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      var p = pan(o.x);
      src.connect(bp); bp.connect(env); env.connect(p);
      src.start(t); src.stop(t + dur + 0.05);
      voiceDone([src, bp, env, p], t + dur + 0.05); S.started++;
    }

    /* drag swell: one sustained voice, pitch glides (portamento) through quantized notes, brightness follows speed */
    function swellStart(x, y) {
      var ctx = S.ctx; if (!ctx || !S.on || S.swell) return;
      var t = ctx.currentTime;
      var o1 = ctx.createOscillator(); o1.type = 'sine'; var o2 = ctx.createOscillator(); o2.type = 'triangle';
      var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; lp.Q.value = 0.8;
      var env = ctx.createGain(); env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.07, t + 0.25);
      var p = pan(x);
      o1.connect(lp); o2.connect(lp); lp.connect(env); env.connect(p);
      o1.start(t); o2.start(t);
      S.swell = { o1: o1, o2: o2, lp: lp, env: env, p: p, midi: null };
      swellMove(x, y, 0.2);
    }
    function noteAt(x, y) {
      var nx = Math.max(0, Math.min(0.999, x / Math.max(1, global.innerWidth))), ny = Math.max(0, Math.min(0.999, y / Math.max(1, global.innerHeight)));
      var i = Math.floor(nx * 8); /* left->right = low->high across a bit more than an octave */
      var oct = ny < 0.33 ? 2 : ny < 0.7 ? 1 : 0; /* top of screen = higher */
      return deg(i + 7, oct - 1) + 12;
    }
    function swellMove(x, y, speed) {
      var s = S.swell; if (!s) return; var ctx = S.ctx, t = ctx.currentTime;
      var m = noteAt(x, y);
      if (m !== s.midi) { s.midi = m; var f = mtof(m); s.o1.frequency.setTargetAtTime(f, t, 0.12); s.o2.frequency.setTargetAtTime(f * 1.5, t, 0.16); }
      s.lp.frequency.setTargetAtTime(600 + Math.min(1.5, speed || 0) * 1800, t, 0.1);
      if (s.p.pan) s.p.pan.setTargetAtTime(Math.max(-0.85, Math.min(0.85, (x / Math.max(1, global.innerWidth)) * 1.6 - 0.8)), t, 0.1);
    }
    function swellEnd() {
      var s = S.swell; if (!s) return; S.swell = null; var t = S.ctx.currentTime;
      s.env.gain.cancelScheduledValues(t); s.env.gain.setTargetAtTime(0.0001, t, 0.35);
      [s.o1, s.o2].forEach(function (n) { n.stop(t + 2.2); });
      setTimeout(function () { [s.o1, s.o2, s.lp, s.env, s.p].forEach(function (n) { try { n.disconnect(); } catch (e) {} }); }, 2400);
    }

    /* ambient pad: 4 detuned voices on the page chord, slow filter breathing, very quiet */
    function buildPad() {
      var ctx = S.ctx, col = colorOf(page);
      g.pad = ctx.createGain(); g.pad.gain.value = 0.0001;
      g.padLp = ctx.createBiquadFilter(); g.padLp.type = 'lowpass'; g.padLp.frequency.value = 1800; g.padLp.Q.value = 0.6;
      g.pad.connect(g.padLp); g.padLp.connect(g.bus);
      g.padOsc = [];
      for (var i = 0; i < 4; i++) {
        var f = mtof(deg(col[i], 1)); /* v1.3: all pad voices in 260-500 Hz midrange so iPhone speakers reproduce them */
        [-6, 6].forEach(function (dt) {
          var o = ctx.createOscillator(); o.type = i % 2 ? 'sine' : 'triangle'; o.frequency.value = f; o.detune.value = dt;
          var og = ctx.createGain(); og.gain.value = i === 0 ? 0.5 : 0.32;
          o.connect(og); og.connect(g.pad); o.start(); g.padOsc.push({ o: o, f: f, i: i });
        });
      }
      g.lfo = ctx.createOscillator(); g.lfo.frequency.value = 0.035; g.lfoG = ctx.createGain(); g.lfoG.gain.value = 600;
      g.lfo.connect(g.lfoG); g.lfoG.connect(g.padLp.frequency); g.lfo.start();
      g.lfo2 = ctx.createOscillator(); g.lfo2.frequency.value = 0.021; g.lfo2G = ctx.createGain(); g.lfo2G.gain.value = 0.25;
      g.padBreath = ctx.createGain(); g.padBreath.gain.value = 1;
      /* breathing amplitude via a second gain in series */
      g.pad.disconnect(); g.pad.connect(g.padBreath); g.padBreath.connect(g.padLp);
      g.lfo2.connect(g.lfo2G); g.lfo2G.connect(g.padBreath.gain); g.lfo2.start();
    }
    /* v1.3 (ROOT 12:03 AM ET "It's not playing the cool music sounds now"):
       v1.2 removed every tap/burst voice and left only the quiet pad (gain 0.05, lowpass 900 Hz, voices down to 65 Hz),
       which is close to inaudible on iPhone speakers and barely changed on tap. Now: audible midrange pad + a slow-attack,
       long-release lush chord swell on every tap / wordmark burst. Still ZERO bells, chimes, plucks or clicks. */
    var PAD_LEVEL = 0.12;
    var VOICINGS = [[0, 0, 0, 0], [0, 0, 1, 0], [0, 1, 0, 1], [0, 0, 0, 1], [0, -1, 0, 1], [0, 1, 1, 0], [0, 0, 2, 1], [0, 1, 0, 0]];
    function pickVoicing(x, y) {
      var nx = x == null ? 0.5 : Math.max(0, Math.min(0.999, x / Math.max(1, global.innerWidth)));
      var ny = y == null ? 0.5 : Math.max(0, Math.min(0.999, y / Math.max(1, global.innerHeight)));
      S.tapCount = (S.tapCount || 0) + 1;
      return { v: VOICINGS[(Math.floor(nx * 4) + Math.floor(ny * 3) + S.tapCount) % VOICINGS.length], ny: ny };
    }
    function padEvolve(x, y, strength) {
      if (!S.ctx || !g.padOsc) return null;
      var ctx = S.ctx, t = ctx.currentTime, col = colorOf(page);
      var pv = pickVoicing(x, y), v = pv.v;
      var shift = pv.ny < 0.34 ? 12 : 0; /* top of screen lifts the pad an octave; never drop below the midrange */
      g.padOsc.forEach(function (vo) {
        var m = deg(col[vo.i] + v[vo.i], 1) + shift;
        vo.o.frequency.setTargetAtTime(mtof(m), t, 0.7); /* slow glide = floaty, never a struck note */
      });
      var k = strength == null ? 1 : strength;
      g.padLp.frequency.cancelScheduledValues(t);
      g.padLp.frequency.setTargetAtTime(1800 + 1600 * k, t, 0.4);
      g.padLp.frequency.setTargetAtTime(1800 + 300 * (S.tapCount % 3), t + 1.6, 1.8);
      g.pad.gain.cancelScheduledValues(t);
      var base = S.padOn ? PAD_LEVEL : 0.0001;
      g.pad.gain.setTargetAtTime(Math.min(0.2, base + 0.05 * k), t, 0.5);
      g.pad.gain.setTargetAtTime(base, t + 2.0, 1.6);
      return v;
    }

    /* lush chord swell: 4 chord tones, each 2 detuned oscillators (sine + soft triangle), slow attack, long release,
       gentle lowpass sweep opening then closing. Midrange 260-1050 Hz. Attack >= 0.35 s so nothing sounds struck. */
    function chordSwell(x, y, o) {
      var ctx = S.ctx; if (!ctx || !S.on) return;
      o = o || {};
      var t0 = ctx.currentTime, col = colorOf(o.region || page);
      var ny = y == null ? 0.5 : Math.max(0, Math.min(0.999, y / Math.max(1, global.innerHeight)));
      var v = o.voicing || [0, 0, 0, 0];
      var up = ny < 0.34 ? 12 : 0;
      var amp = o.amp == null ? 0.085 : o.amp, atk = o.attack == null ? 0.5 : o.attack, rel = o.release == null ? 4.2 : o.release;
      var p = pan(x);
      var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.7;
      lp.frequency.setValueAtTime(700, t0); lp.frequency.exponentialRampToValueAtTime(2600 + 800 * (o.bright || 0), t0 + atk + 0.9);
      lp.frequency.exponentialRampToValueAtTime(900, t0 + atk + rel);
      lp.connect(p);
      var nodes = [lp, p], end = t0;
      for (var i = 0; i < 4; i++) {
        var m = deg(col[i] + v[i], 1) + (i === 3 ? up : 0);
        if (o.lift && i >= 2) m += 12 * (o.lift > 1 && i === 3 ? 1 : 0);
        var f = mtof(m);
        var st = t0 + i * (o.spread == null ? 0.07 : o.spread); /* slight roll through the chord = flowing, not a hit */
        var env = ctx.createGain(); env.gain.setValueAtTime(0.0001, st);
        env.gain.exponentialRampToValueAtTime(amp * (i === 0 ? 1 : 0.8), st + atk + i * 0.08);
        env.gain.setTargetAtTime(0.0001, st + atk + i * 0.08 + 0.3, rel / 3.2);
        env.connect(lp); nodes.push(env);
        [['sine', 0, 1], ['triangle', 7, 0.35]].forEach(function (spec) {
          var osc = ctx.createOscillator(); osc.type = spec[0]; osc.frequency.value = f; osc.detune.value = spec[1] - 3.5;
          var og = ctx.createGain(); og.gain.value = spec[2];
          osc.connect(og); og.connect(env);
          osc.start(st); osc.stop(st + atk + rel + 1.2);
          nodes.push(osc, og);
        });
        end = Math.max(end, st + atk + rel + 1.2);
      }
      voiceDone(nodes, end); S.started++; S.swells = (S.swells || 0) + 1;
    }

    function padFade(on) {
      if (!S.ctx || S.padOn === on) return; S.padOn = on;
      var t = S.ctx.currentTime; g.pad.gain.cancelScheduledValues(t); g.pad.gain.setTargetAtTime(on ? PAD_LEVEL : 0.0001, t, on ? 1.4 : 3.0);
    }

    function duck(on) {
      if (!S.ctx || S.ducked === on) return; S.ducked = on;
      var t = S.ctx.currentTime; g.bus.gain.cancelScheduledValues(t); g.bus.gain.setTargetAtTime(on ? 0.22 : 1, t, on ? 0.25 : 0.9);
    }

    function active() { S.lastActive = Date.now(); if (S.on) padFade(true); }
    var idleTimer = setInterval(function () { if (S.on && S.padOn && Date.now() - S.lastActive > 9000) padFade(false); }, 1500);

    /* ---- engine events ---- */
    function onEngine(ev) {
      if (ev.type === 'videoaudio') { duck(!!ev.active); return; }
      if (!S.on || !S.ctx || S.hidden) return;
      if (S.ctx.state !== 'running') { try { S.ctx.resume().catch(function () {}); } catch (e) {} }
      var now = Date.now();
      switch (ev.type) {
        case 'down': {
          active();
          if (now - S.lastTap < 90) break;
          S.lastTap = now;
          var v1 = padEvolve(ev.x, ev.y, 0.8);
          chordSwell(ev.x, ev.y, { voicing: v1, region: ev.region, amp: 0.08, attack: 0.45, release: 3.8 });
          break;
        }
        case 'drag':
          active();
          if (now - S.lastDrag > 260) { S.lastDrag = now; padEvolve(ev.x, ev.y, 0.45); }
          break;
        case 'up':
          break;
        case 'hover':
        case 'scroll':
          break; /* no shimmer / hover sounds */
        case 'pulse':
          if (ev.kind === 'open') break;
          active();
          if (ev.kind === 'burst' || ev.kind === 'transform') {
            /* wordmark burst: big, slow, spacious chord swell that rises through the chord, plus pad morph */
            var vb = padEvolve(ev.x, ev.y, 1.3);
            chordSwell(ev.x, ev.y, { voicing: vb, amp: 0.1, attack: 0.75, release: 6.0, spread: 0.16, bright: 1, lift: 1 });
          }
          break;
        case 'open': {
          active();
          var v2 = padEvolve(null, null, 0.9);
          chordSwell(null, null, { voicing: v2, region: ev.id, amp: 0.075, attack: 0.5, release: 3.6 });
          break;
        }
        case 'arrive': {
          active();
          var v3 = padEvolve(null, null, 0.6);
          chordSwell(null, null, { voicing: v3, amp: 0.06, attack: 0.8, release: 4.5, spread: 0.14 });
          break;
        }
      }
    }

    /* ---- on / off ---- */
    /* iOS Safari: playing a 1-sample silent buffer inside the user gesture reliably unlocks the audio session */
    function unlockIOS() {
      try {
        var ctx = S.ctx; if (!ctx) return;
        var b = ctx.createBuffer(1, 1, 22050), src = ctx.createBufferSource(); src.buffer = b; src.connect(ctx.destination); src.start(0);
      } catch (e) {}
    }
    function resumeIfNeeded() { if (S.on && S.ctx && !d.hidden && S.ctx.state !== 'running') { unlockIOS(); try { S.ctx.resume().catch(function () {}); } catch (e) {} } }
    global.addEventListener('pointerdown', resumeIfNeeded, { passive: true, capture: true });
    global.addEventListener('touchend', resumeIfNeeded, { passive: true, capture: true });
    global.addEventListener('keydown', resumeIfNeeded, { passive: true, capture: true });

    function fadeMaster(v, tc) { var t = S.ctx.currentTime; g.master.gain.cancelScheduledValues(t); g.master.gain.setTargetAtTime(v, t, tc || 0.4); }
    function enable(persist) {
      if (!S.supported) return Promise.resolve(false);
      if (!S.ctx) { try { build(); } catch (e) { S.supported = false; return Promise.resolve(false); } }
      unlockIOS();
      var p = S.ctx.state !== 'running' ? S.ctx.resume() : Promise.resolve();
      return Promise.resolve(p).catch(function () {}).then(function () {
        S.on = true; fadeMaster(0.8, 0.6); active();
        if (persist !== false) { try { localStorage.setItem(KEY, 'on'); } catch (e) {} }
        d.documentElement.classList.add('rv-sound-on');
        var nv = d.getElementById('null-video'); if (nv) duck(!nv.muted && !nv.paused && nv.volume > 0);
        /* welcome: one soft slow chord swell (no chime) so turning sound on is audibly confirmed */
        chordSwell(null, null, { amp: 0.075, attack: 0.9, release: 4.5, spread: 0.16 });
        return true;
      });
    }
    function disable() {
      S.on = false; swellEnd();
      if (S.ctx) { fadeMaster(0, 0.25); padFade(false); setTimeout(function () { if (!S.on && S.ctx && S.ctx.state === 'running') S.ctx.suspend().catch(function () {}); }, 1400); }
      try { localStorage.setItem(KEY, 'off'); } catch (e) {}
      d.documentElement.classList.remove('rv-sound-on');
    }
    function remembered() { try { return localStorage.getItem(KEY) === 'on'; } catch (e) { return false; } }

    d.addEventListener('visibilitychange', function () {
      S.hidden = d.hidden;
      if (!S.ctx) return;
      if (d.hidden) { swellEnd(); if (S.ctx.state === 'running') S.ctx.suspend().catch(function () {}); }
      else if (S.on) { S.ctx.resume().catch(function () {}); }
    });
    /* returning from bfcache: context may be suspended */
    global.addEventListener('pageshow', function (e) { if (e.persisted && S.on && S.ctx && !d.hidden) S.ctx.resume().catch(function () {}); });
    /* safety: end swells if pointer leaves without up */
    global.addEventListener('touchcancel', swellEnd, { passive: true });

    if (opts.engine && opts.engine.on) opts.engine.on(onEngine);
    else if (global.REANIV_CORE && REANIV_CORE.on) REANIV_CORE.on(onEngine);

    return {
      version: VERSION, enable: enable, disable: disable, toggle: function () { return S.on ? (disable(), Promise.resolve(false)) : enable(); },
      remembered: remembered, get on() { return S.on; }, get supported() { return S.supported; },
      handle: onEngine, bell: bell, shimmer: shimmer, duck: duck,
      report: function () { return { version: VERSION, supported: S.supported, on: S.on, state: S.ctx ? S.ctx.state : 'none', voices: S.voices, started: S.started, swells: S.swells || 0, padLevel: PAD_LEVEL, pad: S.padOn, ducked: S.ducked, reducedMotion: S.reduced, page: page, worklet: false }; }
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
    /* remembered ON: browsers need a gesture, so resume on the first interaction (not under reduced motion) */
    if (sound.remembered() && !sound.report().reducedMotion) {
      var resume = function (e) {
        if (e.target && e.target.closest && e.target.closest('[data-rv-sound]')) return;
        global.removeEventListener('pointerdown', resume, true); global.removeEventListener('touchend', resume, true); global.removeEventListener('keydown', resume, true);
        sound.enable(false).then(sync);
      };
      global.addEventListener('pointerdown', resume, true); global.addEventListener('touchend', resume, true); global.addEventListener('keydown', resume, true);
    }
    return b;
  }

  global.REANIV_SOUND = { VERSION: VERSION, create: create, mount: mount, COLORS: COLORS };
})(window);
