# REANIV_CORE v1.0.0 — SECURITY / AUDIT SHEET
Scope: `/assets/reaniv-core/reaniv-core.js` (engine) and its StSola integration `/assets/rebirth.js`. Branch `rebirth`. Generated 2026-12-16 (ET).

## 1. Rendering libraries (vendored / self-hosted)
| Component | Version | Source | Notes |
|---|---|---|---|
| REANIV_CORE | 1.0.0 | written for REBIRTH; wave model ported from REANIV Social Runtime (reaniv-itia-ripple.pages.dev/runtime.js, ROOT's own deploy) | single file, no dependencies |
| Third-party rendering libraries | NONE | — | no three.js, no regl, no CDN, native WebGL1/2 API only |
| Fonts (hero subsets, glyphs S t o l a only) | Google Fonts API subsets fetched 2026-12-16, SIL OFL 1.1 | self-hosted as data: URLs inside `/assets/rebirth.css` (no font requests; originals in /workspace/stsola-rebirth/fonts-src) | Unbounded 800, Playfair Display 900, Michroma 400, Big Shoulders Display 900, Syne 800 (1.1–1.5 KB each; data: already allowed by font-src) |

SHA-256 at build time:
```
134f1d7f0c313caeb338a4170381b0ca79bbd10dc331b6bdc547b0d794c98b3c assets/reaniv-core/reaniv-core.js
e228f19b8514bc8f454acb40906351f17a815f162a3a5bfb80be495e751d61c5 assets/rebirth.js
0b0e553107d9049204d9d8be86ae3935d7b8674f51bffdb054f570c0998f2d7b assets/legacy.js
3133ca0ef791d9539ffc12ca1dd6767a0f36a5dbdfae69eaf1e32df8d96985c6 assets/fonts/BigShouldersDisplay.woff2
054ea87746a50bd277e677817c498be7111079910317ea0dfc510166b90a5ffd assets/fonts/Michroma.woff2
1d6489322fe506d83b5bb090e98856d4410752d95348b2d7879a53a7bba90b69 assets/fonts/PlayfairDisplay.woff2
7fc02ef004dc1e610ba93b2de18a96edfc4b4c737d99391a1ce4c5184797c106 assets/fonts/Syne.woff2
c230bea1de115708a79f174fb1f1ab24db39b9104124dfedd83edd1ce07b46ff assets/fonts/Unbounded.woff2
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
- Integration (rebirth.js): localStorage `rv:visit` (integer visit counter, used to rotate the hero composition/accent), sessionStorage `reaniv:return`; same-origin GET `/api/admin?action=tips` on /support only (public read of tip addresses, values validated by regex before display, inserted with textContent).
- Pre-existing site telemetry kept unchanged (not part of REANIV_CORE): GA4 gtag `G-QTEKXNP9S3` via googletagmanager.com (in CSP since before REBIRTH). PROPOSAL for ROOT: keep or remove.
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
