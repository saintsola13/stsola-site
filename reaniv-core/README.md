# REANIV_CORE v1.1.0

One shared interaction engine for REANIV-powered sites. StSola.com is the first showcase.
Runtime: `/assets/reaniv-core/reaniv-core.js` (single file, no dependencies, no build step, ~41 KB unminified).
Docs live here in `/reaniv-core/`. The runtime lives under `/assets/` so it is served as a static asset (no Functions invocation).

## What it does
One full-viewport WebGL canvas (one GPU context per page) renders a shared energy field:

TOUCH / POINTER -> ENERGY FIELD (GPU height-field wave sim) -> LOCAL DISPLACEMENT -> MATERIAL RESPONSE -> DECAY -> EQUILIBRIUM

The same field drives every surface, each with its own material:
- background: subtle atmospheric medium (black, graphite haze, wave-induced platinum light only; idle = black)
- living typography: SDF-like bevel texture + reflection-mapped metal (liquid chrome, platinum, polished silver, gunmetal), liquid transitions between compositions, chromatic energy rim at high energy only
- glass gateways/tiles/panels: smoked glass with bevel, Fresnel hairline, refraction gain, spring "press" + delayed ring "glow" on the DOM element
- video: live video texture displaced by the field, RGB split proportional to slope, optional audio reactivity
- portals: open/close transitions as glass expanding from the touched tile to the viewport (and back)

## Tiers (automatic)
1. `webgl2|webgl1 + heightfield`: ping-pong half-float simulation (9-point Laplacian, symplectic integration, damping), normals pass, composite pass.
2. `+analytic`: if half-float render targets are unavailable, the proven REANIV ripple model (from the REANIV Social Runtime, reaniv-itia-ripple) runs analytically in the composite shader (max 8 waves).
3. `static`: no WebGL or context lost: `html.rv-static`; CSS glass + CSS metallic type, all links work.

## API
```js
const eng = REANIV_CORE.create({ canvas, accent: 'cyan'|'lime'|'ultraviolet'|'spectral', atmosphere: 'graphite'|'void', reducedMotion?: bool, forceAnalytic?: bool });
eng.live                      // false => static fallback active
eng.surface(el, { material: 'glass'|'platinum'|'void'|'tile', radius: 14 })  // registers a reactive surface (max 12 drawn at once, visible ones first)
const T = eng.text(h1, { content: 'StSola', compositions: [{ family, weight, style?, material, tracking? }], index, onReady?, onChange? });
T.transform()                 // liquid transition to the next composition
T.refresh()                   // rebuild after resize
const V = eng.video(videoEl, frameEl); V.start(); V.enableAudio();   // call enableAudio from a user gesture
eng.pulse(clientX, clientY, strength)   // inject an energy event
eng.open(el, href, { id, material })    // glass expands from el to viewport, then navigates (immediate under reduced motion)
eng.arrive(el, { material, radius, reverse })  // glass settles into el on arrival
eng.request()                 // request one frame (e.g. after layout change)
eng.report()                  // { backend, tier, renderScale, canvas, sim, frames, frameP50, frameP95, active, reducedMotion }
eng.on(fn)                    // v1.1: subscribe to interaction events {type: down|drag|up|hover|scroll|pulse|open|arrive|videoaudio|energy, ...}; returns unsubscribe
eng.emit(type, ev)            // v1.1: publish an event to subscribers
REANIV_CORE.on(fn)            // same bus (works even if the engine falls back to static)
eng.destroy()
REANIV_CORE.MATERIALS / METALS / ACCENTS  // configurable registries
```
CSS hooks written by the engine on surfaces: `--rv-x`, `--rv-y` (contact point), `--rv-p` (press spring), `--rv-e` (energy 0..1).
Root classes: `rv-live`, `rv-static`, `rv-text-live`, `rv-video-live`, `rv-opening`, `rv-arrived`.

## Rules for adopters
- Keep essential navigation in the DOM (the canvas is `aria-hidden`, `pointer-events:none`).
- Self-host. No CDN. No inline scripts. Works under a CSP without 'unsafe-eval' / 'unsafe-inline' / 'wasm-unsafe-eval'.
- Signature only on genuine REANIV-powered experiences: "Powered by REANIV" / "Art awakened."
- Not EMBRYO. No experimental AXIOM modules are included.

See SECURITY.md for the audit sheet.

## REANIV_SOUND (audio layer, `/assets/reaniv-core/reaniv-sound.js`)
Optional. Load after `reaniv-core.js`, then:
```js
const snd = REANIV_SOUND.create({ engine: eng, reducedMotion });
REANIV_SOUND.mount(snd);   // injects the platinum sound toggle (top-right, 44 px, aria-pressed)
snd.report();              // { on, state, voices, started, pad, ducked, ... }
```
Pure Web Audio synthesis (FM bells/glass, filtered-noise shimmer, generated reverb, stereo delay); all notes quantized to C Lydian, chord color per section/tile. OFF by default; the toggle unlocks audio on tap; preference in localStorage `rv:sound`. See SECURITY.md section 9.
