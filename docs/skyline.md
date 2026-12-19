# Rim Rush — Sunset Park Skyline Improvement

Worker deliverable for the builder. Scope: skyline/background only. Do not change
gameplay, sim, netcode, settings values, or court dimensions while implementing
this. Jonathan asked for a better skyline alongside improved retro shading; the
skyline must therefore read well both with the halftone/print pass on and off.

## 1. What exists today (grounded in `Rim_Rush.html`)

- Sky: one 205×65 gradient plane at `z=-70`, center `y=8`, stops
  `#4954ab → #db85a8 → #ff9b79 → #ffce8c → #fec999 → #b27891`.
- Sun glow: one transparent radial plane at `(-12, 7.2, -59)`, 29×29.
- Buildings: three seeded-random rows of flat boxes:
  - row 0: `z≈-47`, color `0xb57589`
  - row 1: `z≈-34`, color `0x825e80`
  - row 2: `z≈-21`, color `0x474769`
  - 33 columns per row, spacing shrinking toward the camera, width
    `1.4–4.05`, nominal height randomized, center columns dipped slightly.
  - ~55% get a small roof cap + thin antenna.
  - Windows only on rows 1–2: up to 7 rows × 3 columns of tiny flat quads,
    ~38% lit, colors `0xffbf86` / `0xb38093`, placed at `z+1.51`.
- Clouds: 18 very flat dodecahedron orbs at `z=-50`, `y=6–15`, color
  `0xffb18a`.
- Palms at the park edge, fence at `z=-3.5`, court signs, floodlights.
- Camera: FOV 43, roughly `z=9.7–14.7`, `y=3.48–6.2`, x follows play.
- Everything static is merged by `batch(world)` into flat + lit
  vertex-colored meshes. This is the best perf decision in the file — keep it.
- Seeded scenery RNG (`rand()`, Park–Miller) already exists. Skyline layout
  must stay deterministic: same skyline every load, both peers, spectators.

### Why it looks weak

1. Three rows of near-identical boxes read as a bar chart, not a city.
   No landmarks, no roofline variety, no setbacks, no street-level layer.
2. Depth is only three flat colors. No atmospheric falloff within a row,
   no rim light on the sun side, no darker bases — rows float on the sky.
3. Windows are sparse, tiny, and randomly scattered. At gameplay distance
   (and through halftone) they alias into noise instead of reading as lit
   apartments. Far row has none, so it reads as blank cardboard.
4. The sun glow sits behind buildings with no visible disc and no
   compositional relationship to the skyline gap; the center dip is too
   subtle to frame the hoop.
5. Clouds are flat orange ellipses at one depth. They neither layer nor
   catch sunset color variation.
6. Nothing wraps the sides. When the camera pans with play or the window
   is ultrawide, the city just ends; palms carry the whole foreground.
7. No life: no blinking beacon, no lit signage, no birds, no window
   variation over time. It is a backdrop, not a place.

## 2. Design target

A layered sunset city behind a neighborhood park court: warm horizon,
silhouetted mid-rise blocks, a few recognizable landmarks, lit windows
coming on at dusk, palms and fence in front. Retro print-poster look —
flat color shapes with strong silhouettes first, detail second. If a detail
does not survive the halftone pass at phone size, it is too small; make it
bigger or cut it.

Composition rules:

- **Hoop readability is sacred.** Keep a deliberate skyline valley behind
  the backboard (`x≈-4…4` at the near layer): no bright windows, no beacon,
  no sign text directly behind the rim/glass. Landmarks sit off-center.
- **Sun left, landmarks right.** Sun disc/glow stays around `x=-12…-16`;
  tallest landmark cluster around `x=14…24`. Balanced, not symmetrical.
- **Four depth layers** instead of three, each with its own value/color
  temperature (see §3). Near layer is low park-edge rooftops, not towers.
- **Silhouette variety:** setbacks, water towers, pitched/angled roofs,
  a crane, a church-like spire or clock tower, one stepped art-deco tower,
  rooftop AC boxes and antennas. Still boxes — just composed boxes.
- **Windows as texture, not noise:** bigger, gridded, clustered by
  building, warm/cool mix, density increasing toward the near layer.
- **Sides wrap:** buildings continue to at least `x=±70` at far layers so
  ultrawide + camera pan never shows sky-plane edge or city cutoff.
- **Static by default.** All geometry merged; only clouds, one beacon, and
  optional birds move, driven from the existing render tick. No new timers,
  no new loops, no per-frame allocation.

## 3. Layer specification

Coordinates assume current court/fence/hoop placement. Heights are roof
height above `y=0`; bases extend below `y=0` (to `y=-14`) so no gap can
appear at any camera height. Colors are starting points — tune against the
improved retro shading pass, then lock.

| Layer | z | Roof heights | Base color | Window treatment |
|---|---|---|---|---|
| L0 far skyline | -58 | 9–19, landmarks to 23 | `#8a5f83` hazed toward sky | none; silhouette only |
| L1 mid skyline | -44 | 7–15 | `#6d4f73` | sparse, large, dim warm |
| L2 near blocks | -30 | 5–11 | `#463a5e` | gridded, warm + few cool |
| L3 park edge | -17 | 2.5–5.5 rooftops | `#2c2a44` | few, brightest; signs |

Rules per layer:

- **Atmospheric falloff:** blend each building's color toward the horizon
  color (`#f2a183`) by layer factor — L0 45%, L1 30%, L2 15%, L3 0% —
  baked into vertex colors at build time. Do not use scene fog; it would
  wash the court. Slight per-building value jitter (±4%) so a row is not
  one flat ribbon, but keep jitter seeded and subtle.
- **Sun-side rim:** left face of each near/mid building gets a warm rim
  strip (thin box or vertex-colored face) in `#ffb37c` at low intensity.
  Cheapest version: one thin vertical quad on the sun-facing edge of L2/L3
  buildings taller than 7. This sells sunset direction without lights.
- **Bases darken:** bottom 20% of each building face vertex-colored 15%
  darker (fake ambient occlusion / street shadow). With merged boxes this
  means building bodies should be built as custom quad strips or two stacked
  boxes (upper/lower) — two stacked boxes is simplest and batch-friendly.
- **Roofs:** every building gets a parapet cap slightly wider than the body
  and 0.25–0.5 tall, colored 8% lighter than the body (catches sky).
  Then 0–2 rooftop props from the kit in §4.
- **Spacing:** buildings in a row separated by 0.4–1.6 gaps; occasional
  double-width building; occasional missing slot (street gap) revealing
  the layer behind, more often at L2/L3. Never a perfectly even comb.
- **Center valley:** within `|x|<5`, L2 roofs ≤6.5 and L3 roofs ≤4;
  L0/L1 may rise behind but no lit windows in `|x|<4` on any layer.
- **Determinism:** all randomness from existing seeded `rand()`. Do not
  reseed per quality tier in a way that changes building placement —
  quality tiers may only drop windows/props/clouds, never move buildings.

## 4. Landmark + rooftop kit

Build from the same box/cylinder primitives, merged into the flat batch.
Place landmarks at fixed seeded positions (not fully random) so composition
is authored:

1. **Stepped deco tower** (L1, `x≈18`): 3 setbacks, crown, thin spire,
   vertical window strip up the center. Tallest thing in frame.
2. **Water towers** (L2, two of them, `x≈-20` and `x≈27`): cylinder tank
   on 4 legs with cone roof. Instant neighborhood read.
3. **Clock/spire tower** (L1, `x≈-26`): narrow body, pyramidal roof,
   one warm clock face quad (no numerals — halftone will eat them).
4. **Construction crane** (L0/L1, `x≈34`): mast + jib + counter-jib +
   hanging cable/block, silhouette only, plus the blinking beacon (§6).
5. **Rooftop billboard** (L3, `x≈-14` or `x≈15`, clear of the hoop):
   reuse existing `label()` canvas texture, text `SUNSET PARK` or
   `RIM RUSH`, cream on navy like the court signs. One only. It must not
   compete with the in-court signs — dimmer and higher.
6. **Rooftop props kit:** AC boxes, vent cylinders, antenna masts with
   crossbars, stair bulkheads, pigeon-coop boxes. 0–2 per roof, seeded.
7. **Fire escapes** (L2/L3, a few buildings): 2–3 horizontal slats +
   diagonal, dark silhouette against lit windows. High detail-per-box;
   keep to ≤6 buildings so it stays a garnish.

## 5. Windows

Replace the current sparse random quads:

- **Grid per building:** columns spaced 0.55–0.8, floors spaced 0.75–1.0,
  window quad ≈0.34×0.48 at L2, ≈0.42×0.58 at L3, ≈0.4×0.55 dim at L1.
  Inset from building edges by ≥0.35. Windows sit 0.02 proud of the face.
- **Lit ratio:** L1 18%, L2 32%, L3 40% of grid cells lit. Cluster lit
  windows (a lit cell raises neighbor probability) so they read as homes,
  not dice. A few whole dark buildings per row for contrast.
- **Colors:** warm `#ffd9a0` / `#ffbf86` majority, cool `#bfe3e8` ~15%,
  one or two saturated accent windows (TV blue `#7fd4ff`) per layer.
  Brightness varies per window ±15% via vertex color.
- **Unlit windows:** very subtle darker-than-wall quads only at L3 where
  they can read; skip at L1/L2 (noise through halftone).
- **Geometry:** all window quads merged into the flat vertex-colored batch.
  Budget ≤2,500 window quads total across layers at high quality
  (5k triangles — trivial). Quality tiers scale lit density, not size.
- **No window textures.** Vertex color only; textures would break batching
  and alias worse than flat quads under the print pass.

## 6. Sky, sun, clouds, life

- **Sky gradient:** keep the canvas-gradient plane but enrich stops:
  deep indigo top `#3d4486`, violet `#7a5f9e`, rose `#d97f9b`, coral
  `#ff9b79`, amber horizon `#ffd9a3`, with the brightest band low behind
  the skyline. Add a subtle horizontal banding (posterized steps) in the
  canvas so it matches retro shading instead of fighting it — 8–12 bands.
- **Stars:** sprinkle ~120 tiny dots in the top third of the sky canvas,
  alpha fading downward. Baked into the texture, zero runtime cost.
- **Sun:** add a visible disc (flat circle, `#fff3c4`) low at
  `(-14, 6.5, -62)`, partially occluded by L0 buildings, keep the existing
  glow plane but soften it. Disc + glow + rim strips must agree on sun
  direction (left, low).
- **Clouds:** replace 18 identical flat orbs with 10–14 grouped cloud
  shapes: each 3–5 overlapping flattened orbs, two depths (`z=-52` and
  `z=-64`), colors gradient by height (rose tops `#f7a58b`, violet
  undersides `#8a5f83` — two-tone via two orb rows). Drift slowly
  (+x, wrap at edges) from the existing tick; speed ≈0.15 units/s far,
  0.3 near. Parallax against camera x at 10–20% for depth.
- **Beacon:** one small red sphere/quad on the crane or deco spire,
  opacity pulsing via existing tick (`sin(tick*2)`), transparent material,
  1 draw call. Aviation blink, not a strobe: slow swell, mostly dim.
- **Birds (optional, cheap):** 5–7 tiny dark "⌄" quads/line pairs crossing
  high sky on a slow loop, wing flap by scale-y sin. One merged geometry
  moved as a group. Cut first if perf or taste says so.
- **Window flicker:** do not animate individual windows. If any life is
  needed beyond beacon/clouds, one shared material pulse is enough — but
  windows are vertex-colored in the batch, so skip it. Static is fine.

## 7. Foreground tie-in

- Keep palms, fence, signs, floodlights. Add 2–3 darker palm silhouettes
  at L3 depth (`z≈-14`, x at edges only) to bridge park and city.
- Streetlight dots along the park edge: small warm quads on thin poles at
  `z≈-15`, spacing ~9, clear of center. Merged, static, no glow planes.
- Ground/horizon seam: a long dark ground strip from fence to L3 bases
  (`#241f38`) so buildings sit in a city, not on the sky. Check it does
  not z-fight the court plane (different z extent, slight y offset).

## 8. Implementation notes for the builder

- Generate skyline geometry directly into merged BufferGeometries
  (positions + vertex colors), or keep authoring with `box()` helpers and
  let `batch(world)` merge — either is fine, but **final skyline cost must
  be ≤4 draw calls** (flat batch, sky, glow/disc, clouds/beacon/birds).
  Current world already batches to ~2; do not regress the ≤120 total
  draw-call budget from `perf.md`.
- No new textures except the existing sky canvas (extended) and the one
  billboard label. No external assets, no fonts, no network.
- No new timers/loops: cloud drift, beacon, birds update inside the
  existing render tick; pause with the game; hidden tab already stops rAF.
- Quality tiers (tie into the perf governor / settings if present):
  - High: all layers, full windows, props, clouds, beacon, birds.
  - Medium: window density ×0.6, no birds, fewer props.
  - Low: L0–L2 only + L3 silhouettes, windows ×0.35, static clouds.
  Tier changes must not move buildings or change the seed layout.
- Lobby/menu: skyline is static merged geometry — safe to keep visible;
  the perf rule about cheapening the lobby scene still applies to the
  print pass/DPR, not to deleting the skyline.
- Multiplayer: purely cosmetic and deterministic; no state sync, no
  host/guest difference. Spectators see the same skyline.
- Retro shading coordination: skyline colors above are pre-halftone.
  Verify with print ON at phone size: silhouettes and lit windows must
  survive dot-grid; if windows shimmer, enlarge quads before adding more.
  Avoid pure black and pure white in the skyline — halftone crushes both.

## 9. Acceptance gates

1. Screenshots: desktop + phone, print on + off, menu/lobby + live play.
   Skyline reads as layered city; hoop/backboard area stays clean.
2. Ultrawide/pan check: no city cutoff, no sky-plane edge, sun and
   landmarks stay composed at camera extremes.
3. Determinism: two loads (and host vs guest) show identical skyline.
4. Perf: skyline ≤4 draw calls; total gameplay calls still ≤120;
   no frame-time regression vs current build on Jonathan's PC + phone.
5. Windows legible as lit homes at phone size with print on; no aliasing
   shimmer during camera pan.
6. Beacon/cloud motion subtle, pauses with game, no new timers in code.
7. Jonathan's eyes on his PC + phone are sign-off. Sandbox screenshots
   are evidence, not proof.
