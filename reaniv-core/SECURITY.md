# REANIV_CORE v1.1.0 — SECURITY / AUDIT SHEET
Scope: `/assets/reaniv-core/reaniv-core.js` (engine, v1.1.0 adds the interaction event bus), `/assets/reaniv-core/reaniv-sound.js` (audio layer, v1.0.0) and the StSola integration `/assets/rebirth.js`. Branch `rebirth`. Generated 2026-12-16 (ET).

## 1. Rendering libraries (vendored / self-hosted)
| Component | Version | Source | Notes |
|---|---|---|---|
| REANIV_CORE | 1.1.0 | written for REBIRTH; wave model ported from REANIV Social Runtime (reaniv-itia-ripple.pages.dev/runtime.js, ROOT's own deploy) | single file, no dependencies |
| Third-party rendering libraries | NONE | — | no three.js, no regl, no CDN, native WebGL1/2 API only |
| Fonts (hero subsets, glyphs S t o l a only) | Google Fonts subsets, SIL OFL 1.1 | embedded as `data:font/woff2` URIs inside `/assets/rebirth.css` (no separate font files, no font requests; `data:` already allowed by font-src) | Unbounded 800, Playfair Display 900, Michroma 400, Big Shoulders Display 900, Syne 800 (1.1-1.5 KB each) |

SHA-256 at build time:
```
7ac115b2c4c0efd5dda6167b65e2339193a6cc3fa13d91256694e089f773c3d6 assets/reaniv-core/reaniv-core.js
b395570244cee2c5a97bd19610de4a283628330dd7382f9ad4ba6a5e519fd564 assets/reaniv-core/reaniv-sound.js
ffda3d557322d7ecd62a5232a2bf46ba0eac8b3bdb2fb153307a9176db7b45e0 assets/rebirth.js
754250e09622c0e952dd1d3c52f058e1cd40cd9c671235cbaf19b4df068f03b5 assets/rebirth.css
e424bb6524de24ef5bc37d12f9c19d3c62dc9c358c967ebd8982573cc4fc4159 assets/thumbs-data.js
0b0e553107d9049204d9d8be86ae3935d7b8674f51bffdb054f570c0998f2d7b assets/legacy.js
```

## 2. Shaders (GLSL ES 1.00, compiled at runtime from string constants in the file; no eval)
- VS: full-screen quad (one attribute, 4 vertices, TRIANGLE_STRIP).
- SIM_FS (height-field step, ping-pong RGBA16F/half-float): 9-point Laplacian, v += (avg-h)*K, damping 0.986 (0.955 reduced-motion), h clamped to [-4,4]; up to 8 capsule splats per frame (Gaussian falloff, smooth, no stepping). 2 steps per frame.
- NRM_FS: central-difference gradient -> RG normal texture (bilinear-filtered on read => continuous normals, no faceting/pixel stepping).
- Composite FS (two variants: heightfield / ANALYTIC): background atmosphere (3-octave value noise, static unless displaced), wave-only specular (flat surface subtracts to black => idle is black), up to 12 rounded-rect glass surfaces (SDF, AA edges, bevel, Fresnel hairline), metal typography (2 textures for liquid transitions, env-mapped chrome bands, chromatic rim only at high energy), video texture with slope-driven displacement/RGB split, 1/255 dither to prevent banding.
- All loops are constant-bounded (3/8/12). No dynamic indexing beyond constant loops. No texture readback (no readPixels), no transform feedback.

## 3. WASM
NONE. No WebAssembly, no workers, no blob: scripts. Works under CSP without 'unsafe-eval', 'unsafe-inline' or 'wasm-unsafe-eval'.
Static scan of the engine for `eval( | new Function | WebAssembly | fetch( | XMLHttpRequest | sendBeacon | WebSocket | importScripts | Worker(`: 0 matches.

## 4. External requests & telemetry
- Engine: ZERO network requests, ZERO telemetry, no storage except sessionStorage key `reaniv:portal` (last opened tile rect + id + timestamp; no personal data).
- Thumbnails (assets/thumbs-data.js): same-origin script injected by rebirth.js on pages with tiles; contains WebP previews as `data:image/webp` URIs. No third-party requests.
- Integration (rebirth.js): localStorage `rv:visit` (integer visit counter, used to rotate the hero composition/accent), sessionStorage `reaniv:return`; same-origin GET `/api/admin?action=tips` on /support only (public read of tip addresses, values validated by regex before display, inserted with textContent).
- Site telemetry (not part of REANIV_CORE): GA4 gtag `G-QTEKXNP9S3` via googletagmanager.com (origin already in CSP before REBIRTH). SCOPE CHANGE: on production (main d1311d37) GA4 loads only on the homepage; on branch `rebirth` it loads on 5 pages (index, lab, null-society, connections, support). services.html and 404.html do not load it. GA4 also runs on preview deployments for Access-authenticated viewers, sending preview hostnames/pageviews to the production GA property. ROOT 2026-12-16 10:31 ET: KEEP GA4 on all pages.
- legacy.js (admin, unchanged auth flow): GET `/api/manage` (redirect: manual) only when the admin overlay opens; tips GET/POST via `/api/manage?action=tips` (Access-gated).

## 5. WebGL context loss / restore
- `webglcontextlost`: preventDefault, stop RAF, `html.rv-static` (CSS glass + CSS metal type visible; DOM video visible), all navigation unaffected.
- `webglcontextrestored`: rebuild programs, buffers, sim targets, text textures and video texture; return to `rv-live`.
- Init failure (no WebGL, shader compile/link error, FBO incomplete): automatic fall back heightfield -> analytic -> static.

## 6. Memory, GPU and frame budgets
- One WebGL context per page (canvas fixed, pointer-events:none, aria-hidden).
- Back buffer: min(devicePixelRatio, tier scale [2, 1.5, 1.0]) capped at [2.4M, 1.5M, 0.8M] pixels => <= ~9.6 MB RGBA at tier 0 (x2-3 for swap chain).
- Simulation: 3 targets (A, B, normals) RGBA16F at sim scale [0.5, 0.38, 0.28] of CSS px, capped 300k texels => <= 7.2 MB.
- Text textures: 2 x RGBA8 sized to the h1 rect x min(dpr,2) x 1.12, capped 2048x1024 (typical 900x330 ~ 1.2 MB each).
- Video texture: 1280x720 RGBA8 (3.7 MB), uploaded only when currentTime changes and the frame is on screen.
- Per active frame: 2 sim passes + 1 normal pass (sim res) + 1 composite pass (screen res). Target 16.7 ms.
- Adaptive quality: 10 consecutive frames > 24 ms => tier down (lower render + sim scale); 180 frames < 15 ms => tier up. Coarse-pointer devices start at tier 1.
- Idle: no RAF at all when there is no input for 4.2 s (1.4 s reduced motion), no springs/portal/transition/visible playing video. Verified in headless Chrome: frame counter stops (see reports/REBIRTH-REPORT.md §7).
- Hidden tab: RAF stopped on visibilitychange.

## 7. Mobile and reduced-motion fallback
- Touch handled with passive touchstart/touchmove listeners on window: page scrolling and native gestures are never blocked; links are plain DOM anchors (tap vs drag handled natively by the browser).
- Safe-area insets, 16px inputs, 44px targets in the integration CSS.
- prefers-reduced-motion: field strength x0.35 and fast damping, no hero auto-evolution, composition changes swap instantly, no portal open/close animation (immediate navigation), CSS animations/transitions disabled, NULL video does not autoplay (Play button), no audio-driven distortion.
- No WebGL / context lost: static CSS fallback (`rv-static`).

## 8. Known limitations
- iOS momentum scrolling runs on the compositor; the fixed canvas can lag the DOM by a frame during fast scroll (glass light only; borders/text are DOM and stay crisp).
- Lab measurements used SwiftShader (software GL) in headless Chrome; real-device GPU numbers are UNVERIFIED until ROOT tests on iPhone.
- Audio reactivity uses Web Audio MediaElementSource (same-origin MP4). If the browser refuses, sound still plays without reactivity.

## 9. Audio layer: REANIV_SOUND v1.0.0 (`/assets/reaniv-core/reaniv-sound.js`, ~20 KB)
- Synthesis: 100% Web Audio API on the main thread. NO audio files, NO network requests, NO AudioWorklet (no worklet/worker CSP considerations), NO WASM, no dependencies.
  Voices: FM bell/glass (sine carrier + sine modulator, ratio 1.41/2.0/3.0, modulation index decaying), quiet 3rd-partial glass sheen, filtered-noise shimmer (shared 2 s noise buffer -> bandpass sweep), drag swell (sine + triangle -> lowpass, portamento), ambient pad (8 detuned oscillators on the page chord + 2 slow LFOs).
  Space: generated stereo convolution impulse (4.2 s, exponentially decaying, progressively low-passed noise, decorrelated channels) + stereo ping-pong delay (0.42 s / 0.63 s, feedback 0.36, 2.6 kHz damping).
  Master: bus -> lowpass 6.5 kHz / highpass 60 Hz -> master gain (0.8 when on) -> DynamicsCompressor (threshold -16 dB, knee 18, ratio 10:1, attack 6 ms, release 350 ms) -> output gain 0.9 -> destination.
- Harmony: all pitches quantized to C Lydian (C D E F# G A B); touch pitch from x (left = low) and y (top = high); each page/tile region has a chord color (COLORS registry, hash fallback).
- Event source: subscribes to the REANIV_CORE v1.1 event bus (`REANIV_CORE.on(fn)` / `eng.on(fn)`): down, drag, up, hover, scroll, pulse(kind=transform), open, arrive, videoaudio. Engine wraps listener calls in try/catch, so an audio error cannot break rendering.
- Network: ZERO. Storage: localStorage `rv:sound` = `on`|`off` only (no personal data).
- DOM: toggle `<button class="rv-sound" data-rv-sound aria-pressed aria-label>` injected by script with a static inline SVG string (no user input, no handlers in markup); click via addEventListener. No inline scripts or handlers.
- CPU / memory budget:
  - AudioContext created lazily on first enable (toggle tap, or first gesture when remembered ON); none exists while sound has never been on. 1 context per page.
  - Fixed nodes ~30 (buses, filters, convolver, 2 delays, pad). Per bell: 3 oscillators + gains/panner; shimmer: 1 source + 3 nodes; swell: 2 oscillators.
  - Voice cap: max 12 concurrent one-shot voices; extra requests are dropped (never queued). Every voice has a finite envelope (<= ~4.5 s) and stops itself; nodes disconnected after stop (auto-release). Drag swell is one voice, ended on pointer/touch up or cancel.
  - Convolver impulse 4.2 s stereo (~1.6 MB at 48 kHz), generated once per page.
  - Idle: pad fades out after 9 s without interaction (checked every 1.5 s). Off: master fades, context suspended after 1.4 s. Hidden tab: context suspended on visibilitychange; resumed when visible only if sound is on.
- UX / fallback:
  - OFF by default. Toggle tap unlocks audio (required by iOS Safari). Choice remembered in localStorage; when remembered ON, sound resumes on the first user gesture of the next page (browsers block autoplay without a gesture). Until then the toggle shows OFF.
  - prefers-reduced-motion: stays OFF even if remembered ON; only an explicit toggle turns it on.
  - No Web Audio support: no toggle rendered; site unaffected.
  - NULL video: `videoaudio` event (unmuted + playing) ducks the UI bus to 0.22 (250 ms), restored over ~0.9 s when muted/paused/ended. The video keeps its own audio path (MediaElementSource -> analyser -> destination); audio reactivity on unmute unchanged.
- Known limitations: verified in headless Chrome by state/voice counts/ducking/persistence, not by listening and not on a real iPhone; iOS silent-switch behaviour for Web Audio is UNVERIFIED.
