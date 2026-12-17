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

## 10. v1.3.0 — wordmark burst: liquid ripple, glow, plasma gas (ROOT 2026-12-16 11:48 ET)
- Engine `/assets/reaniv-core/reaniv-core.js` v1.3.0 adds `eng.burst(x, y)`. Audio `/assets/reaniv-core/reaniv-sound.js` v1.1.0 adds a `pulse` handler for `kind === 'burst'`.
- Ripple: `burst` splats the existing liquid height-field (or analytic waves on the fallback tier) at the touch point, plus a horizontal double splat when motion is allowed. The wordmark texture is sampled at `q = lp + g*10/size`, where `g` is the liquid gradient, so the letters are displaced by the real simulation. No CSS ripple, no sideways travel.
- Glow: rises over 0.18 s, then eases back over ~5.8 s. Letter colour moves toward white; an outer halo uses the text texture alpha channel, which now stores the unmasked wide blur (the shader never read alpha before, so other looks are unchanged).
- Plasma gas: a separate GPU pass renders curl-flow fbm smoke into one low-resolution RGBA8 target. Scale is 0.40 of CSS px on desktop, 0.30 on coarse pointers, 0.22 at tier 2 (~117x253 on a 390x844 phone). The composite samples that texture behind the surfaces and wordmark. Frosted (look b) surfaces sample it with a liquid-gradient offset, so they catch the gas. Density is dimmed where the background is already bright, to keep text readable.
- Gas lifetime: fade in 0-0.45 s, fade out 7-14.5 s, removed at 15 s. Cap: 4 live clouds (GAS_MAX); older clouds are dropped. Repeated touches add clouds up to the cap.
- Adaptive cost: the gas target resolution follows tier and pointer type; at tier 2 the second density octave is skipped (uGasQ = 0). The RAF loop runs only while gas or glow is alive, stops on hidden tab (verified: frame counter frozen while `document.hidden`, resumes on visible), and stops entirely when idle.
- prefers-reduced-motion: no gas; weaker splat (x0.35 via existing reduce factor); soft 0.45 glow fading over 6 s. Verified by screenshot: background stays black, faint halo only.
- Fallback: if the gas program fails to compile or the gas framebuffer is incomplete, gas is simply not drawn; the ripple and glow still work. Existing heightfield -> analytic -> static fallback unchanged.
- Sound: the burst swell is synthesized (rising C Lydian bell chord, slow attacks, long tails, shimmer). It plays only when sound is on. Verified: oscillators created by a burst with sound off = 0; with sound on, voices started 4 -> 12.
- CSP / network: no new requests. The wordmark font is UnifrakturMaguntia (the pre-REBIRTH `.name-cutout` font, Google Fonts, SIL OFL 1.1), embedded unmodified as the Google Fonts latin woff2 `data:font/woff2` URI in `/assets/rebirth.css`. No eval, no WASM, no inline scripts; `_headers` and CSP unchanged.
- Static scan of the engine for `eval( | new Function | WebAssembly | fetch( | XMLHttpRequest | sendBeacon | WebSocket | importScripts | Worker(`: 0 matches.
- SHA-256 at v4 build time:
```
8dcd7cae0fb1749bec28a26eb2d0400be7ba39a2cb23db7c5adc2effd7410a38  assets/reaniv-core/reaniv-core.js
893d73ea1be90d9ef3dd22ba147fc27c63bc8c19dc75a220d38be5b027928763  assets/reaniv-core/reaniv-sound.js
ff2ecf7bb0b12c4f3b95097a93460db3efe4503e3db9c263a4c26af899b70a87  assets/rebirth.js
ad1cad6e20362226743bda4d33e407b48430311a1dbd771bd8119f9798461901  assets/rebirth.css
```
- Limitation: performance measured only in headless Chrome with SwiftShader (software GL) under heavy box load from other jobs; real iPhone GPU numbers remain UNVERIFIED.

## rb6 hotfix (2026-12-17 12:04 AM ET): REANIV_SOUND v1.3.0
- ROOT 11:53 PM ET: keep the floaty noise that changes with taps, remove the little bells. rb5 (v1.2.0) removed every tap/burst voice and left only the quiet pad (gain 0.05, lowpass 900 Hz, lowest voice 65 Hz), which is nearly inaudible on iPhone speakers. ROOT 12:03 AM ET: "It's not playing the cool music sounds now".
- v1.3.0: pad moved to midrange (voices ~262-494 Hz), pad level 0.12, lowpass 1800 Hz; new slow-attack (0.45-0.9 s) lush chord swell on tap, wordmark burst, open, arrive, and sound-on. No bells, chimes, plucks or shimmer. iOS unlock: silent 1-sample buffer + resume() inside the gesture; resume on pointerdown/touchend/keydown if suspended while on. Video-audio ducking unchanged.
- Unchanged: no network, no eval/WASM/worklet, CSP unchanged. Bell/shimmer functions remain in the file but are never called.
3ee680482233c4afc9f926d65de6a618e00d62692529e88da322d3495972bc50  assets/reaniv-core/reaniv-sound.js

## rb7 (2026-12-17 08:13 AM ET): REANIV_SOUND v1.4.0 (MEDIA candidate, authorized by ROOT at t1138u)
- Fluid liquid ambient layer from MEDIA: detuned drifting midrange pad (260-500 Hz), filtered-noise breath, slow LFOs, 5 s generated reverb; slow raised-cosine chord swells (attack >= 0.4 s) on tap, wordmark burst, open, arrive. No bells, chirps, clicks or plucks; legacy bell()/shimmer() now voice a soft swell / breath.
- iOS: synchronous unlock inside the gesture (AudioContext create/resume, 1-sample silent buffer, silent looping <audio playsinline>, navigator.audioSession.type = 'playback' where supported); handles 'interrupted' and resumes on the next gesture after visibility changes.
- CSP: the silent unlock <audio> source is a blob: URL built in JS from raw WAV bytes (new Blob + URL.createObjectURL), not a data: URI, because media-src is 'self' blob:. _headers / CSP unchanged.
- Static scan: 0 eval, new Function, WebAssembly, fetch, XMLHttpRequest, sendBeacon, Worker. API unchanged: REANIV_SOUND.{VERSION, create, mount, COLORS}, unlock(), rv:sound, rv-sound-on, videoaudio ducking.
- SHA-256: 594460373e65fc5d19344b023b1cb727a7001f3470fe01c4dbb1bac85671c076  assets/reaniv-core/reaniv-sound.js

## rb8 (2026-12-17 08:29 AM ET): REANIV_SOUND v1.5.0, instant touch reactivity (ROOT 8:28 AM ET)
- Diff 588af8ac..265526cc: engine reaniv-core.js unchanged, so touchstart/touchmove/touchend still emit down/drag/up. rebirth.js only lost the removed "Touch the name" button handler. In 588af8ac each touch fired an immediate bell (35 ms attack) and drags drove a sustained swell that followed the finger. rb5-rb7 removed those and answered taps with slow 0.45-0.95 s swells over a louder pad, so touches were not felt.
- v1.5.0: idle pad 0.05, breath 0.028. New touch voice (sine + triangle + soft octave sine, resonant lowpass): 45 ms raised-cosine bloom on every touchstart, held while the finger is down; drag glides pitch (continuous C Lydian by X), filter brightness (by Y) and pan with 30-35 ms setTargetAtTime; release glides out ~1.9 s. Wordmark burst: 60 ms deeper/wider bloom plus breath. MEDIA iOS unlock (playback session, silent blob: <audio playsinline>, gesture unlock) unchanged. No bells, chimes, FM, chirps or clicks.
- SHA-256: dfea607fb5f8af231b0eca45ce03036c8f23b684ef8cf7f120175aa03cfae5ee  assets/reaniv-core/reaniv-sound.js

## rb9 (2026-12-17 ~08:55 AM ET): REANIV_CORE v1.4.0, iPhone scroll doubling fix + vibrant wordmark tap (ROOT 8:40 AM ET)
- Cause: the position:fixed REANIV canvas drew the "St Sola" wordmark and the tile/box glass + edge outlines from getBoundingClientRect() each frame; on iOS Safari momentum scroll the fixed canvas repaint lags the compositor-thread scroll by 1-2 frames, so the name and box lines appeared doubled/ghosted.
- Fix: the fixed canvas no longer draws the wordmark (tOn = 0) or surface outlines (uRN = 0 except during the portal transition). The wordmark is drawn by a local 2D canvas (.identity-fx) placed inside the h1 in the scrolling hero, so it moves on the same compositor layer as the page. DOM frosted tiles own their borders.
- Scroll stays reactive: scroll events gently splat/stir the liquid field proportional to scroll velocity.
- Tap directly on "St Sola": vibrant prism colour (cyan/magenta/violet/gold/pink) ignites the letters, their halo, the ripple rings and the plasma gas; eases back to monochrome over ~13 s. Taps on the hero outside the wordmark no longer trigger the burst.
- reaniv-core.js v1.4.0 sha256 5a332b85fc18ada3d2df3b61e4728477699e7e47442131ba12f7fcde0dd6cd36
- rebirth.js sha256 23f4686ac28858aa42d858caf3cafac57bed23b86eda7b2d228fd1c8701d80db
- rebirth.css sha256 0d5fe65d6e5841bfc83950eeb93f3f3e44892b73db80a6ad4737f68579076e78
- reaniv-sound.js v1.5.0 unchanged, sha256 dfea607fb5f8af231b0eca45ce03036c8f23b684ef8cf7f120175aa03cfae5ee
- Cache-bust ?v=rb9. CSP unchanged.
