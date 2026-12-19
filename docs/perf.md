# Rim Rush — Performance Optimization Audit

Source audited: `~/workspace/user/files/Rim_Rush.html` (728,564 bytes, 689 lines; ~671 KB is the bundled Three.js, ~51 KB is game code, ~3.9 KB CSS). Static code audit only — no device frame times were measured, so every item below is a ranked hypothesis with a verification step, not a claimed result. Sign-off is play on Jonathan's PC and phone.

## What's already good (don't regress)

- **Static world is batched.** `batch(world)` / `batch(hoop)` merge skyline, palms, fence posts, benches and hoop frame into two vertex-colored meshes (flat + lit). This is the single best perf decision in the file.
- **No shadow maps at all.** Fake radial-gradient blob shadows (`shadow()`) — zero shadow render passes, correct call for this art style.
- **FX are pooled.** Fixed 64-instance `InstancedMesh` sparks, 4 rings, 10 tail sprites, `DynamicDrawUsage`, no per-burst allocation. Model for how multiplayer FX should behave too.
- **Pixel ratio capped** at `min(devicePixelRatio, 1.6)`.
- **Materials/geometries cached** via `cache`/`geo` for boxes and dodecahedra; seeded scenery RNG.
- **No external requests** — everything inline, no font/CDN stalls. (Multiplayer signaling/relay will be the first network dependency; keep it off the render path.)
- Sim sub-steps at 90 Hz inside rAF with dt clamped to 64 ms; rAF naturally stops when tab hidden.

## P0 — likely frame-rate costs

### 1. Halftone "print" post-process is ON by default and full-screen
`printing=true` at boot. Every frame: render scene into a full-drawing-buffer `WebGLRenderTarget` with up to 4× MSAA (`samples:min(4,maxSamples)`), then a full-screen fragment shader with 3 texture taps, 3 halftone dot grids, noise and vignette. At DPR 1.6 on a 1080p+ window that's ~5.3 Mpx through the shader plus an MSAA resolve — the most expensive thing in the game on integrated GPUs and phones, and it's pure decoration.
- Fix options, in order: (a) render target at 0.75× drawing buffer (halftone hides resolution loss — that's its aesthetic); (b) drop RT MSAA to 0–2 when print is on (the dot grid anti-aliases perceptually); (c) auto-disable print if sustained frame time > budget (see dynamic quality below), keeping the H toggle manual override.
- Also `paper.setSize(x,y)` is called every frame — harmless when unchanged in current Three.js, but move it into `resize()` to remove the question entirely.
- Verify: GPU frame time with print on/off at fixed window size; expect print-off to be dramatically cheaper on weak GPUs.

### 2. The net is 72 separate draw calls
Net construction: 12 × 2 × 3 = 72 `rod()` cylinders, and `batch()` explicitly excludes `o.parent===net`. The net only animates via `net.scale.y` pulse — it does not need 72 meshes.
- Fix: merge net rods into one BufferGeometry (same technique as `batch()`), keep it as a single mesh under the `net` group so the scale pulse still works. 72 calls → 1.
- Verify: `gl.info.render.calls` before/after.

### 3. Players are ~70 meshes each, unbatched
Per player: torso pieces, 4 canvas-label planes, head with 17 individual hair orbs, ears/brows/nose/mouth, 2× (shoe 4 boxes + thigh/shorts/hem/shin/sock/knee + upper/lower/elbow/wrist/hand/cap). Roughly 65–75 draw calls per player, ~140 for two — likely the largest remaining draw-call block after the net.
- Cheap wins first: hair 17 orbs → 1 merged geometry (rigid to head); shoe 4 boxes → 1 merged; face features → merged into head group geometry where they don't articulate. Limbs must stay separate (they're posed by `fit()`), torso/head rigid parts can merge per material.
- Target: ≤25 calls/player without changing the look.
- Multiplayer note: remote player is the same rig — every call saved is saved for both peers; spectators multiply this, so do it before spectator mode.

### 4. Per-frame allocations in `pose()` / render loop
59 `V()`/`.clone()` sites in game code, many inside `pose()` which runs 2×/frame: `p.aimPoint.clone()`, `ball.position.clone()` in `worldToLocal`, `b.clone().sub(a)`, `e.clone().lerp(...)` ×2 per arm, `V(me.x+.83,...)` for the meter, plus `fit()` cloning endpoints. Small individually; at 60–120 Hz it's steady GC pressure and a classic source of periodic hitches on phones.
- Fix: module-level scratch vectors (`const _a=V(),_b=V(),...`), reuse in `pose`/`fit`/meter. `pollPad()` also does `Array.from(navigator.getGamepads()).filter(...)` every frame — cache the pad index, re-scan only on `gamepadconnected/disconnected` or when the cached pad reads null.
- Verify: Chrome Performance panel minor-GC frequency during 60 s of play.

### 5. DOM writes every frame
Render loop writes `$('time').textContent` + style color every frame, clears `$('flash')` repeatedly, and when gathering writes meter `left/top/height/bottom` (4 style writes + layout-affecting properties) per frame. `$()` lookups are repeated instead of cached.
- Fix: cache element refs once; write clock text only when the displayed second changes; meter position via `transform: translate()` instead of `left/top`; inner meter bars via `transform: scaleY` with transform-origin, or keep height but only while gathering (already gated — keep that).
- HUD text elsewhere (`hud()`, score) is event-driven already — good.

## P1 — startup / load

### 6. Court texture: 2048×2048 canvas with 80,000 speckle rects
The court `ink(2048,2048,...)` draws 80k tiny `fillRect` speckles plus 100 stripes synchronously at boot — likely the longest single main-thread block before first frame on a phone. Texture is 16 MB GPU memory (2048² RGBA + mips ~21 MB).
- Fix: speckle via a small repeating noise pattern (`createPattern` from a 256² tile) or pre-rendered `ImageData` noise; consider 1024² court (it's viewed at an angle, halftone on top) — halving saves ~12 MB and upload time. Keep anisotropy 4.
- Other canvas textures: labels 512×128 ×10 (4/player + 2 signs) ≈ fine; glow 512², sky 16×1024, fence 256², shadow 128² — all reasonable. Jersey labels could share one atlas, minor.
- Verify: time-to-first-frame on a mid phone, cold cache.

### 7. Three.js bundle is 92% of the file
671 KB inline script parse/compile before game code runs. As a shareable Space this also affects first load for the friend joining.
- Fix: ship the minified build with gzip/brotli (host-dependent), or import-map + CDN module build with HTTP caching so repeat joins are instant — but that reintroduces an external dependency; decide deliberately. Tree-shaking via a bundler would cut far more (game uses a small slice of Three) if a build step is acceptable.
- Do not hand-edit the bundled library.

### 8. No loading state
Boot is synchronous scene construction; on slow devices the page is blank until first frame. Add a static HTML/CSS loading card that paints before the script runs, removed on first rendered frame. Cheap, and multiplayer lobby needs this pattern anyway.

## P2 — robustness / quality scaling

### 9. No dynamic quality governor
Fixed DPR cap 1.6, antialias always on, print always on. A weak laptop at fullscreen and a gaming PC get identical settings.
- Add a simple governor: rolling frame-time average; step down in order — print RT scale → print off → DPR 1.6→1.25→1.0 — and step back up only with hysteresis. Never touch sim rate or gameplay. Manual toggles (H) override. This is the "well oiled machine" requirement applied to Rim Rush.
- `antialias:true` on the default framebuffer is wasted while print mode renders to the RT (which has its own MSAA) — but needed when print is off; keep, it's cheap when unused. Power preference: consider `powerPreference:'high-performance'` on desktop; leave default on battery devices — or just leave default everywhere, this scene is light.

### 10. Resize handling
`onresize=resize` — no debounce, reallocates drawing buffer per event during window drag; also doesn't resize the print RT (handled per-frame instead, see #1). Debounce ~100 ms or resize on rAF flag. Handle `visualViewport` for mobile browser chrome show/hide.

### 11. Minor items
- `stripe.opacity` sin pulse, net scale, camera math per frame: negligible.
- `fxUpdate` sets `instanceColor.needsUpdate` for whole buffer when any spark lives — fine at 64 instances.
- Ball: sphere 20×14 + 2 torus + 2 tube geometries (48×5) — trivial.
- Sky plane 205×65 at z=-70 with far plane 125: fine; glow plane transparent overdraw is one quad.
- Fence planes transparent + DoubleSide ink material: 3 quads, fine.
- Audio: node graph created on unlock; verify no per-shot node leaks over a long session (not audited in depth).
- `console.*` appears 158× in file but that's inside bundled Three.js; game code should still ship with zero per-frame logging — confirm none in hot paths when editing.

## Multiplayer perf rules (carry into netcode build)

- No new timers/loops: network send/receive piggybacks the existing rAF; snapshot interpolation in the render step, never a second render.
- Remote player pose from interpolated state at render rate; sim stays 90 Hz host-side.
- Relay-only (IP-hidden) mode adds latency, not frame cost — budget interpolation delay accordingly, don't compensate by raising render rate.
- Lobby/menu must pause or cheapen the 3D scene (print off, DPR floor) while waiting — a friend sitting in a lobby shouldn't spin a GPU.
- Disconnect/reconnect overlays are DOM; keep them off the per-frame path (event-driven writes only, per #5).

## Budgets to verify against

| Metric | Target |
|---|---|
| Draw calls, gameplay | ≤120 total (from an estimated ~260+ today: net 72, players ~140, world/hoop batched ~6, court/sky/glow/fence/labels/glass/ball/shadows/rings/FX ~35) |
| Frame time, mid phone / integrated GPU laptop | ≤16.7 ms sustained, print on |
| Time to first frame, cold, mid phone | ≤2.5 s |
| Per-frame allocations in pose/render | ~0 (scratch vectors) |
| DOM writes per frame | 0 unless displayed value changed |
| GPU texture memory | ≤32 MB |

Measure with `gl.info.render.calls`, Chrome Performance + GPU track, and a real phone + Jonathan's PC. Sandbox probes don't sign this off.
