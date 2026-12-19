# Rim Rush — Retro Shading Improvement (Halftone Print v2)

Worker spec for builder integration. Scope: improve the existing halftone
"print" post-process **a little** — richer sunset ink, cleaner dots, team
colors intact, cheaper per frame. Not a new art direction. No gameplay,
sim, netcode, or HUD changes. HUD is DOM and stays unprinted (correct:
shot meter/score must stay crisp).

Source audited: `~/workspace/user/files/Rim_Rush.html` (`poster`
ShaderMaterial, `paper` RT, `drawScene()`, `togglePrint()` / H key) and
`~/workspace/rim-rush/perf.md` §1 (print is the most expensive thing in
the game: full-res RT, up to 4× MSAA, 3 taps, ~5.3 Mpx at DPR 1.6/1080p).

---

## 1. What the current shader does (keep the identity)

- Renders scene to `paper` RT, then fullscreen quad: manual linear→sRGB
  (`sampleInk`), saturation ×1.13, 7-band posterize at 28%, navy
  `(.074,.082,.161)` → cream stock `(1,.944,.80)` duotone ramp, three
  rotated dot grids (navy key at 30°, cream light dots offset half-cell,
  vermilion `(.94,.23,.09)` at 15° keyed on `r-b`), edge border from
  left/right taps + `dFdy`, R/B misregistration fringe, static screen
  grain ±.047, vignette.
- Dot pitch scales with viewport height via `ratio`
  (`DPR × clamp(innerHeight/810,.86,1.36)`) — good, keep.
- Toggle: H key + `#print` button, `aria-pressed`. Keep both.

The look is already right for Sunset Park. The problems are execution:

## 2. Defects to fix

1. **Team colors get eaten.** The navy→cream ramp is per-channel
   interpolation toward cream; saturated cyan (YOU) and red (CPU) both
   wash toward the same stock color, and the only saturated ink is the
   vermilion dot layer at 14% mix. In a fast 1v1, player identity is
   gameplay information — print must not tax it.
2. **Dot coverage is not area-linear.** Radius grows linearly with
   shade (`.053+.365*shade`), so ink area grows quadratically — midtones
   print too light, shadows plug suddenly. Real halftone: radius ∝
   √coverage.
3. **Moiré / beating.** Key and light grids share one angle (30°) with a
   half-cell offset; red grid at 15° beats against both. Classic print
   separates screens by angle (15°/45°/75°) precisely to avoid this.
4. **Asymmetric, expensive edges.** Border uses left/right taps plus
   `dFdy(l)` — vertical edges and horizontal edges get different
   treatment, and it costs 2 extra taps each running a `pow()` vec3 in
   `sampleInk`. Derivatives (`fwidth`) give the same outline from the
   center tap alone.
5. **Posterize banding in the sky.** 7 hard bands at 28% across a smooth
   sunset gradient = visible steps, worst exactly where the improved
   skyline will draw the eye. Needs more bands + soft knees, or
   posterize luminance only and let hue stay continuous.
6. **Static grain = dirty lens.** `noise(floor(pix*1.25))` is fixed to
   the screen while the world moves under it. At ±.047 it reads as
   smudge, not paper. Paper grain should be finer, weaker, and either
   truly static-but-subtle or refreshed at low rate (see §4 — no new
   timers; reuse existing `tick`).
7. **Vignette too strong at corners** (`pow(dot(corners,corners),2)`
   reaches ~.058×~1.6⁴/… at corners, crushing the court edges where
   loose balls go). Gentler, and never darken the play area center.
8. **Perf:** full-res RT + 4× MSAA + 3 pow-heavy taps for a decorative
   pass (perf.md P0 #1). `paper.setSize(x,y)` also runs every frame in
   `drawScene()` — guard it to actual size changes.
9. **Color pipeline risk:** `paper.texture.colorSpace = SRGBColorSpace`
   plus manual linear→sRGB in `sampleInk` can double-convert depending
   on three.js version/renderer settings, washing the image. Builder
   must verify with a known-color test card (pure cyan/red/cream
   swatches, print on vs off) and keep exactly one conversion. The v2
   shader below assumes `sampleInk` output is display-referred sRGB as
   today; if the test card shows double conversion, drop the manual
   curve and sample raw.

## 3. Design targets (v2)

- **Three inks + paper, honestly:** navy key (shadows/outline),
  vermilion (warm/red channel), teal-cyan (cool channel — protects the
  cyan player and sky), cream stock. Each ink is a dot screen at a
  classic angle: key 45°, vermilion 15°, teal 75°. Light/cream dots
  deleted — paper shows through where ink coverage is low, which is
  how print actually works and removes one grid of moiré.
- **Area-linear dots:** radius = `0.5*sqrt(coverage)` capped at .5,
  with slight dot gain (coverage curve `pow(cov, 0.92)`).
- **Hue masks, not just luminance:** vermilion coverage from warm mask
  `smoothstep` on `r - max(g,b)`; teal from `max(g,b) - r`; key from
  `1-luminance`. Saturated team colors print as their own ink;
  neutrals print as key dots on cream.
- **Saturation preserved before ink separation** (×1.08, gentler than
  1.13 — inks add saturation back), posterize luminance only,
  10 bands, soft knee, 22% mix.
- **Edges from derivatives:** `fwidth(l)` outline, uniform in all
  directions, ink-navy, strength capped so the ball/hoop rim read
  without a cartoon outline everywhere.
- **Misregistration:** keep the charm, halve it (≤0.6 device px
  equivalent), apply as ink-layer offset rather than R/B channel
  fringe on the base — print plates misalign, channels don't.
- **Grain:** fine paper tooth, ±.02, cell ~1.6px, refreshed from
  existing `tick` at ~12 Hz steps (`floor(tick*12)`) so it feels like
  print shimmer, not a dirty screen; amplitude scaled by intensity.
  If builder prefers zero risk: static at ±.015. Either is fine;
  animated must reuse `tick`, no new timer/rAF.
- **Vignette:** max ~4% at extreme corners, smooth, center untouched.
- **Intensity setting** (feeds the new settings menu): `Print:
  Off / Light / Classic / Heavy`, default **Classic** (= today's
  strength, improved execution). Light = 55% ink mix, finer dots
  (pitch ×0.8), no grain animation. Heavy = 130% ink, pitch ×1.25,
  stronger posterize. H key cycles Off↔last non-off (preserve current
  muscle memory); `#print` button same. Persist in localStorage with
  other settings; online: purely local cosmetic, never synced, never
  in input frame.
- **Readability guard:** ball, hoop, and players must remain
  identifiable at a glance in every mode. If Heavy fails that in
  screenshots, Heavy's ink mix caps at 115% — gameplay readability
  outranks print density, always.

## 4. Drop-in shader (builder-ready)

Uniforms: existing `frame`, `size`, `ratio`, plus `intensity`
(0.55 / 1.0 / 1.3) and `grainSeed` (float, `floor(tick*12)` or 0).
One texture tap. Derivatives require WebGL2 (already assumed:
`samples` gated on `isWebGL2`); on WebGL1 fallback keep current shader
or print off — builder's call, must not crash Firefox.

```glsl
varying vec2 v;
uniform sampler2D frame;
uniform vec2 size;
uniform float ratio;
uniform float intensity;   // 0.55 Light / 1.0 Classic / 1.3 Heavy
uniform float grainSeed;   // floor(tick*12), or 0 for static

float luminance(vec3 rgb){ return dot(rgb, vec3(.299,.587,.114)); }

vec3 sampleInk(vec2 uv){
  vec3 c = texture2D(frame, uv).rgb;
  return mix(12.92*c,
             1.055*pow(max(c,vec3(0.)), vec3(1./2.4)) - .055,
             step(vec3(.0031308), c));
}

float screen(vec2 pix, float pitch, float angleDeg, float coverage){
  float a = radians(angleDeg);
  mat2 rot = mat2(cos(a),-sin(a), sin(a),cos(a));
  vec2 cell = fract(rot*pix/pitch) - .5;
  float r = .5*sqrt(clamp(coverage,0.,1.));       // area-linear
  float aa = fwidth(length(cell)) + 1e-4;          // derivative AA
  return 1. - smoothstep(r-aa, r+aa, length(cell));
}

float noise(vec2 p){
  vec3 p3 = fract(vec3(p.xyx)*.1031);
  p3 += dot(p3, p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}

void main(){
  vec2 pix = gl_FragCoord.xy / ratio;
  vec3 c = sampleInk(v);
  float l = luminance(c);

  // gentle saturation, luminance-only soft posterize
  vec3 dyes = mix(vec3(l), c, 1.08);
  float bands = 10.;
  float pl = floor(l*bands+.5)/bands;
  float lum = mix(l, pl, .22*intensity);
  dyes *= (l > 1e-4) ? lum/l : 1.;

  // paper + inks
  vec3 paper = vec3(1.,.944,.80);
  vec3 navy  = vec3(.074,.082,.161);
  vec3 verm  = vec3(.94,.23,.09);
  vec3 teal  = vec3(.05,.62,.66);

  // base: duotone ramp, less crush than v1
  vec3 base = mix(navy, paper, clamp((dyes-.03)*1.06,0.,1.));

  float pitch = 4.65 * mix(.8, 1.25, clamp((intensity-.55)/.75,0.,1.));
  float shade = clamp(1.-lum, 0., 1.);

  // ink coverages (dot gain via pow .92)
  float covK = pow(shade, 1.6) * .85;                              // key: shadows
  float covV = pow(clamp((c.r-max(c.g,c.b))*1.6,0.,1.), .92) * .8; // warm
  float covT = pow(clamp((max(c.g,c.b)-c.r)*1.6,0.,1.), .92) * .8; // cool

  float ink = clamp(intensity, 0., 1.15);
  // misregistration: plates offset by <1px, not channel fringe
  vec2 mis = vec2(.35,-.25);
  base = mix(base, teal, screen(pix+mis, pitch, 75., covT) * .34 * ink);
  base = mix(base, verm, screen(pix-mis, pitch, 15., covV) * .38 * ink);
  base = mix(base, navy, screen(pix,     pitch, 45., covK) * (.16+.30*shade) * ink);

  // derivative outline, all directions equal
  float edge = smoothstep(.10,.55, fwidth(l)*2.2);
  base = mix(base, navy, edge * .30 * ink);

  // paper grain (fine, weak, optional 12Hz refresh via grainSeed)
  base += (noise(floor(pix*1.6) + grainSeed*17.) - .5) * .04 * ink;

  // gentle vignette, corners only
  vec2 q = (v-.5)*1.35;
  base *= 1. - .045*pow(clamp(dot(q,q)-.35,0.,1.), 1.5);

  gl_FragColor = vec4(clamp(base,0.,1.), 1.);
}
```

Notes for builder:
- `fwidth` in `screen()` and main: WebGL2/GLSL ES 3.0 via three.js is
  fine; if the material compiles as ES 1.0, add
  `#extension GL_OES_standard_derivatives` guard or fall back to v1
  shader. Verify in Firefox (CEO's browser) explicitly.
- Keep `depthTest/depthWrite:false`, fullscreen triangle/plane as-is.
- `grainSeed` update rides the existing render loop (set uniform from
  `tick` in `drawScene`), zero new timers/loops.

## 5. Performance (with perf.md, non-negotiable)

- RT scale **0.75×** drawing buffer when print on (halftone hides it;
  dot pitch math uses `ratio`, so compensate: `ratio *= 0.75` for the
  post pass or dots shrink — builder verify pitch visually matches
  Classic reference screenshots).
- RT MSAA: **2** max when print on (dot grid + derivative AA carry
  edges), 0 on the governor's low step.
- `paper.setSize` only when size actually changes.
- Governor order (perf.md): RT scale 1→0.75→0.6, MSAA 2→0, print
  auto-off (manual H/setting overrides), then DPR steps. Never touch
  sim rate. Lobby/menu: print off or Light + DPR floor while waiting.
- Budget: print pass ≤ ~2.5 ms at 1080p/DPR1.6 on integrated GPU,
  total frame ≤16.7 ms sustained print-on (perf.md table). One tap +
  no per-tap pow beyond `sampleInk` should land well under v1 cost.
- Zero external requests, zero new allocations per frame (uniform
  updates only).

## 6. Settings integration

- Settings menu row: `Retro print: Off | Light | Classic | Heavy`
  (default Classic), persisted localStorage, applies immediately
  (redraw once if paused, like `togglePrint` does today).
- H key + `#print` button toggle Off↔last-used; `aria-pressed`
  reflects non-off. Button tooltip/label names current mode.
- Online/spectator: local cosmetic only; not in lobby state, not
  synced, spectators choose their own. Direct/relay mode irrelevant.
- Touch: setting reachable in menu; no in-match gesture needed.

## 7. Acceptance gates

1. **A/B screenshots** (same scene, print Off/Light/Classic/Heavy,
   desktop + phone width): sunset sky gradient shows no hard banding;
   cyan vs red player instantly distinguishable in all modes; ball and
   rim readable against skyline and court; dots visibly angled screens,
   no moiré shimmer at rest.
2. **Motion check:** camera pan — grain does not read as fixed dirt;
   dots don't crawl/swim against the court lines.
3. **Color test card:** known cyan/red/cream/navy swatches print on vs
   off — single sRGB conversion confirmed, team colors within
   tolerance of v1-or-better saturation.
4. **Perf:** frame time print on/off at fixed window (perf.md method);
   governor steps down under load and recovers with hysteresis;
   lobby doesn't spin GPU.
5. **Firefox + Chrome:** shader compiles, derivatives work, H toggle,
   settings persist across reload; WebGL1/no-derivatives path degrades
   to print-off or v1 shader, never black screen.
6. **CEO playtest is sign-off** — screenshots are evidence, his eyes on
   his PC/phone decide Classic default and Heavy cap. Until then:
   "probe-verified, device-unverified."

## 8. Explicitly not doing

- No CRT scanlines/barrel distortion (wrong era — this is print/poster,
  not arcade monitor), no chromatic-aberration slider, no film
  scratches, no adaptive-trigger-style gimmicks. One improved print
  look, four strengths, done.
- No change to scene lighting/materials in this task (skyline worker
  owns the backdrop; if skyline palette shifts, ink masks above are
  hue-based and should follow automatically — re-run gate 1 after
  skyline lands).
