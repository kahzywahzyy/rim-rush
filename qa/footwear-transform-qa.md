# Rim Rush — Footwear / Leg Transform QA Harness Checklist (Lane C)

Scope: **transform and animation QA only** — planted feet, crossovers, backpedals,
jump takeoff/landing, dribble-move footwork, and guest interpolation of the remote
player's legs/shoes. Footwear geometry/design (silhouette, colors, branding) is
explicitly out of scope; this checklist must pass for *any* shoe mesh hung on the
existing `shoe` group.

Baseline inspected: `index.html` as of the controller branch
(`juno/controller-flick-smoothing`, PR #2). Line refs below are to that file.
Nothing in this lane edits code; findings are for Astra/Juno to route.

---

## 1. How legs/shoes are built today (facts the harness must respect)

- `player()` (L204–222): each leg is `{s, shoe, thigh, shorts, hem, shin, sock, knee}`,
  all direct children of `root`. `shoe` is a group (L216) containing 4 boxes:
  upper (center y=.087, h=.129), sole (y=.036, h=.06 → **sole bottom at y=.006**
  relative to shoe origin), toe accent, heel/ankle accent. Shoe footprint is
  .19 wide × .357 long, toe toward local −z (sole center z=−.046).
- `dressPlayer()` (L1869–1902) appends laces/stripes as shoe children 4–8 on first
  call (L1881–1884) and recolors **by child index**: `children[0]` = base,
  `children[2]`/`children[3]` = accent (L1892–1895). Sole and laces stay cream.
  ⚠️ Any new shoe construction that reorders/adds children before first
  `dressPlayer()` silently breaks recoloring. QA must re-run the locker color
  cycle after any footwear change (see §7.6).
- Leg segments are unit cylinders stretched by `fit()` (L158): position = midpoint,
  `scale.y` = segment length, quaternion from up-vector. There is no fixed bone
  length enforcement in `fit()` itself — segments visually stretch/compress to
  whatever hip→knee→ankle points `pose()` produces.
- Knee placement is a 2-bone analytic bend, `bend(a,b,hint,len)` (L1559), with
  half-length `len` ≈ .457–.466 depending on caller. If hip→ankle distance exceeds
  ~.91–.93, the sqrt clamps to ~0 and the knee collapses to the midpoint while
  thigh/shin cylinders stretch — the "rubber leg" failure mode to watch for.
- Ankle target `b` is computed in `pose()` (L1664–1678), then optionally overridden
  in order by `plantedLeg()` → `postFoot()` → `finFoot()` → air-hang → launch
  blend → fadeaway offset (L1667–1677). Final shoe transform:
  `shoe.position = b − (0,.116,0)`, `shoe.rotation.x = l.roll − pitch(lift)`
  (or finish pitch), `shoe.rotation.y = −s*.17 + l.pivot` (constant ~9.7° toe-out
  plus plant pivot) at L1678. Sock is fit ankle→44% toward knee (L1678).

### Coordinate conventions for capture notes

- Local −z = facing/hoop direction; +z = behind the player (backpedal direction).
- `s = −1` left leg, `s = +1` right leg. Ball side `p.side`, move target side `m.t`.
- Court units ≈ meters. Sole bottom should rest at y≈.006 when planted flat.

---

## 2. Harness setup (do this before any capture)

There is no debug camera or state-injection hook in the build (no URL params;
camera is scripted at L1802–1804, home/locker camera at L1931–1936). Until a
harness hook exists, use these repeatable setups and record them on every capture:

- [ ] **Mode:** Freestyle for offense footwork (no defender collision, `B` returns
      ball); 1v1 vs CPU for defensive stance/backpedal/lock-on; online host+guest
      pair for §6. Note mode on each clip.
- [ ] **Input:** keyboard for repeatability (WASD + Q/E/F/R), then repeat key cases
      with pad flicks. Record input device; combo timing differs.
- [ ] **Capture:** 60 fps video minimum; extract stills at the timestamps in §3–§6.
      Default game camera is behind/above offense — feet are small and often
      occluded by the torso. For every scenario also capture:
      1. default broadcast angle (what players actually see),
      2. locker-room turntable (`Turn player`, L2002) for static stance/shoe fit,
      3. a low 3/4 front crop and a pure side profile if/when a free camera or
         replay zoom is available — flag as **blocked** until then, do not pass
         a case on broadcast angle alone for sole-contact criteria.
- [ ] **State log per clip:** phase, move key, `p.side`, approximate court position
      (paint / wing / top), speed state (walk / turbo / lock-on), and for guest
      clips the network condition (LAN / throttled / jitter injected).
- [ ] **Pass/fail evidence:** every FAIL needs a still or clip timestamp + which
      criterion in §8 it violates. "Looks off" without a criterion is not a fail.

### Suggested harness hooks (request, not implemented here)

Ask Astra/Codex before adding any of these; they are QA-only and must not ship
enabled: fixed camera presets (front/side/top/feet-close), slow-motion toggle,
plant-target debug markers (draw `l.plant.x/z` and swing arc), sole-contact
coloring (tint shoe when sole bottom y < 0 or > .02 while planted), and a
scripted input replay (deterministic key sequence + seed) so host/guest captures
are comparable frame-for-frame.

---

## 3. Planted feet & gait (strideStep L1562–1612, plantedLeg L1613–1625)

World-space plants are the core system: `strideStep()` runs once per physics
step (L1556), predicts the next plant, swings one foot at a time (`busy` gate,
L1604), and `plantedLeg()` converts the world plant back to local space.

### 3.1 Idle / ready stance
- [ ] Both soles flat on court (bottom y≈.006), no pitch/roll drift over 5 s idle.
- [ ] Toe-out symmetric (~9.7° each side), stance width attacker ≈ .46 total,
      defender wider (≈ .74, from L1592 stance offsets .232/.37).
- [ ] No slow foot creep while idle (plant error threshold .105+.104·run, L1607,
      should not trigger steps at rest). FAIL if a foot re-plants with no input.
- [ ] Dribble home-beat (L1635) bobs hips without lifting either sole.

### 3.2 Walk / jog / turbo straight lines (forward, backward, strafe L/R, diagonals)
- [ ] Planted shoe is **world-locked**: during stance phase it does not slide
      relative to court lines. Measure against a painted line in side view;
      FAIL if stance shoe translates > ~2 cm while `rise=0`.
      Known risk: `plantedLeg()` clamps the ankle to a max span (L1621–1622) and
      forces `b.x` to stay on its own side (`b.x*l.s >= .09`, L1620) — both
      clamps move the shoe off its world plant, i.e. visible skating at full
      extension / hard cuts. Capture the exact frame a clamp engages.
- [ ] Swing foot clears the court (rise .085–.214 by run speed, L1601; defender
      ×.62) without toe drag, and lands ahead of the body when moving forward,
      behind when backpedaling (prediction advance L1608–1609).
- [ ] **Foot roll check (suspected bug, verify first):** swing roll is
      `arc*(.43−.85·cos(πu))*.66` (L1602). At touchdown (u=1) roll ≈ **+.845 rad
      (~48°)** and nothing decays it while planted — `l.roll` is copied from
      `foot.roll` every frame (L1624) and applied as `shoe.rotation.x` (L1678).
      Capture side profile at touchdown + 100 ms + 300 ms. FAIL criteria:
      planted shoe pitched > ~10° after touchdown, heel/toe sole corner below
      court (pitch about shoe origin dips the .357-long sole's end by up to
      ~.13 at 48°), or a visible snap when the next swing resets roll toward
      −.28 rad at u≈0. If confirmed, this is the top footwear-transform fix.
- [ ] Step cadence matches ground speed at walk/turbo/lock-on (no moonwalking):
      stride duration .202–.11 s (L1608); only one foot swings at a time, so at
      turbo check for the trailing foot being dragged because `busy` (u<.89)
      blocks its step while plant error grows.
- [ ] Direction reversals (forward→backpedal, strafe L→R) at speed: feet
      re-plant within ~2 steps, no crossed-leg tangle, knees stay on their own
      side (hint x = s*.35 offense / s*.61 defense, L1623), no knee inversion
      (knee crossing the hip→ankle line backward).
- [ ] Turning in place / yaw spin (defender tracking ball handler): plant yaw
      eases toward body yaw (L1603), pivot clamp ±.43 rad (L1624). FAIL if shoe
      yaws through the court (sole corner clip) or lags > ~25° behind facing
      after the turn settles.

### 3.3 Backpedal (defense, lock-on held)
- [ ] Defender backpedals from paint to arc staying in stance: feet alternate,
      toes point at ball handler (shoe yaw follows body yaw, not velocity —
      by design; FAIL only if yaw flips or feet point backward).
- [ ] Heel-to-toe roll direction: swing roll (L1602) is identical for forward
      and backward motion. In side profile, FAIL if backpedal touchdown is
      toe-first with heel slam, or the roll sign reads as forward-gait while
      moving backward. (Likely needs direction-aware roll; record, don't fix here.)
- [ ] Lateral defensive slide (lock-on + strafe): lead foot plants, trail foot
      follows without crossing in front/behind; stance stays wide; no
      plant-target oscillation (rapid alternating micro-steps).
- [ ] Closeout: sprint forward → breakdown into stance → backpedal. Check the
      settle dip (`g.settle` .19 s, L1575–1577, hip −.088 at L1636) doesn't
      drive soles through the court or leave feet floating after the stop.

---

## 4. Dribble moves & crossovers (dribbleMove L600–607, pose L1628–1678)

Move durations/power: Hesi .39, Cross .39/1.14, Behind .49/1.28, Between
.43/.84, Stepback .42/1.31 (L569). Root translation is scripted (L1546–1551);
feet must sell the plant while the root moves up to ~1.3 units.

For **each** move (Q Cross, E Behind, F Between, R Stepback, Hesi, InOut),
from both ball hands, at walk and turbo entry speed:
- [ ] Plant foot (push-off side) stays world-locked through the move's impact
      beat (impact u: Hesi .62, InOut .56, Behind .47, else .5 — L1549);
      FAIL if the plant shoe slides with the root (span clamp L1622 engaging
      mid-move is the expected culprit — root outruns the .928 span).
- [ ] Crossover specifically: does the crossing foot actually cross the body's
      midline? `plantedLeg` forbids `b.x` crossing to the other side
      (min |b.x|=.09, L1620), so the "cross" may read as a wide lateral step
      with torso rotation doing all the work. Capture front view at impact;
      FAIL (design/transform mismatch) if feet never cross or knees collide/
      interpenetrate while trying.
- [ ] Between-legs: ball passes between legs without shoe/shin clipping the
      ball; feet wide enough at split u=.5 (ball path L1688–1690).
- [ ] Behind-back: plant foot pivots (pivot clamp ±.43) without sole skating
      in an arc; trailing foot doesn't clip the plant shoe.
- [ ] Stepback: both feet land behind the start point, staggered, soles flat
      within ~100 ms of move end; no backward toe-drag during the retreat;
      chained stepback→cross (queued move, L1551) doesn't snap either foot.
- [ ] Hesi/InOut: weight shift reads through hips (`push`, L1611/1636) while
      feet stay planted; no phantom step during the freeze.
- [ ] Combo chains (cross→behind, stepback→cross, cross→cross opposite):
      second move's first plant doesn't teleport; chain ×2/×3 at turbo.
- [ ] Moves into contact (defender gap clamp .81, L1555): feet don't
      interpenetrate defender's shoes; ankle-breaker fall (`slip`, L1630)
      slides the fall-side foot without court penetration.
- [ ] Post moves (postFoot L1038–1046): posting stance feet stagger
      (−side·s*.192 z-offset), spin/drop-step pivot foot stays planted,
      non-pivot foot steps around without crossing through the pivot shoe.
      Note postFoot bypasses plantedLeg entirely — check for skating there
      separately, and that exiting post re-seeds plants without a snap
      (stride blocked while posting, L1577).

---

## 5. Jump takeoff, air, landing

Three distinct jump paths — test all: defender contest jump (`jump()` L923,
.69 s timer), shot gather/follow (`lift` in pose L1629), finish/layup/dunk
(`finLift` L1271–1276, `finFoot` L1316–1326), plus rebound (`board`, L1124).

- [ ] **Takeoff:** last planted frame soles flat; launch blend (`l.launch`,
      L1579–1582, applied L1673–1676) keeps feet near the takeoff spot for
      .125 s. Known risk: launch point is stored in **local** space
      (`l.shoe.position` clone, L1580) so it travels with the root — in side
      view FAIL if takeoff feet are dragged forward with the body instead of
      leaving the plant point. Compare moving vs stationary takeoff.
- [ ] **Air pose:** feet hang under hips (hang blend L1668–1672), slight
      toe-point pitch (−.4·cl(lift/.65), L1678) without shin/sock detachment:
      sock top stays inside shoe collar, ankle gap never visible from front
      3/4. Defender jump lift is asymmetric (`lift*(s===1?1.2:1)`, L1665) —
      verify it reads as intentional stagger, not one leg dangling.
- [ ] **Finish feet:** drive foot (hand side) higher than trail foot
      (+.26 vs +.09, L1324), dunk shoe pitch ±.41·finWeight (L1678) doesn't
      clip rim-side leg; lob gather stride (L1319–1322) feet don't scissor
      through each other.
- [ ] **Landing:** stride system is blocked while airborne and plants are
      nulled (L1578–1585); on landing, plants re-initialize **at the stance
      target** (L1593) — capture first grounded frame vs last air frame.
      FAIL if either shoe teleports sideways/forward to stance instead of
      landing where it was coming down, or lands pitched (roll residue §3.2).
- [ ] Landing absorption: hip settle dip (L1636) + knee bend increase on
      touchdown; soles flat within ~120 ms; no bounce-through-court on
      dunk landing (finLift fall ends t≈1.04, stride unblocks t<1.025 —
      check the handoff frame specifically).
- [ ] Fadeaway landing (fadeAmt offsets L1677): staggered feet land without
      the shot-side foot clipping court on the way down.
- [ ] Rebound jump in traffic: landing feet don't interpenetrate opponent
      shoes; board arms path doesn't yank hips so far that legs over-extend
      (rubber-leg check §1: hip→ankle ≤ ~.93).

---

## 6. Guest interpolation / remote player pose

Architecture: host simulates; every 32 ms `sendFrame()` (L2364–2373) sends
**all** object transforms (root, torso, head, ring, shadow, every leg segment
incl. shoe, every arm segment — `objects` L2362), quantized to millimeters.
Guest `guestDraw()` (L2374–2383) lerps position, slerps quaternion, lerps
scale for **every object independently** with `a = 1−exp(−55·dt)`
(~.60/frame at 60 fps). Guest never runs `pose()`/`strideStep()` locally.

Test with host+guest captures of the *same* scripted sequence (§3–§5 cases),
side by side, plus these guest-specific cases:

- [ ] **Planted-foot skating (expected risk):** shoe is a child of root, and
      root + shoe local transforms are interpolated separately, so the
      world-space plant that was locked on host is **not** preserved on guest.
      Measure stance-shoe drift vs court line on guest during walk, crossover
      plant, and stepback landing. FAIL if guest stance shoe slides visibly
      (> ~3 cm) while host shoe is locked.
- [ ] **Joint detachment:** thigh/shin/sock are fit cylinders whose
      position/quaternion/scale.y are interpolated independently (L2378–2381).
      During fast moves (cross impact, jump takeoff, dunk), check knee sphere
      stays at thigh/shin junction, sock stays in shoe collar, shorts/hem
      stay on thigh. FAIL on any visible gap/overlap pop between segments.
- [ ] **Latency/jitter:** repeat with added 50 ms / 100 ms delay and jitter.
      No extrapolation or timestamp use exists in guestDraw (frame `id`
      is sent but ignored for pose), so expect pure lag + smoothing. FAIL if
      feet oscillate (overshoot) rather than lag smoothly, or if a dropped
      frame causes a shoe snap > ~10 cm in one rendered frame.
- [ ] **Frame-rate independence:** guest at 30 fps vs 120 fps — `a` is
      dt-based, so convergence should match; verify no extra foot lag at 30.
- [ ] **Remote defender backpedal/slide** and **remote crossover** as seen by
      guest: same criteria as §3.3/§4, judged on guest capture only.
- [ ] **Guest's own player** (host-simulated from guest input, 25 ms input
      cadence L1798): input→foot-plant delay acceptable; guest's own crossover
      plant doesn't rubber-band when host correction arrives.
- [ ] **Pause/resume & possession change:** `guestDraw(1)` snap on pause
      (L2420) and check()/reset teleports — feet arrive in stance, no
      half-interpolated leg pose frozen on screen; ring/shadow/foot-shade
      (L1856–1863) track the interpolated shoe, not the host plant.
- [ ] **Quantization:** mm rounding (L2367) should be invisible; FAIL only if
      a resting shoe visibly vibrates between two quantized positions.

---

## 7. Regression sweeps (run after any footwear/leg change)

- [ ] 7.1 Idle stance + locker turntable 360°: shoe/ankle/sock/shin junctions
      clean from front, side, back, top; no sole below court at any yaw.
- [ ] 7.2 All six dribble moves × both hands × walk/turbo (front + side).
- [ ] 7.3 Defensive slide L/R, backpedal, closeout, contest jump + landing.
- [ ] 7.4 Layup, dunk, hook, scoop, fadeaway: takeoff, air, landing frames.
- [ ] 7.5 Guest mirror of 7.2–7.4 (host vs guest stills at same move phase u).
- [ ] 7.6 Locker: cycle all 6 shoe colors × both players; confirm base/accent
      recolor hits the intended shoe parts (child-index risk §1) and transforms
      are unchanged by recolor.
- [ ] 7.7 Ankle-breaker fall + recovery; steal swipe lunge; loose-ball pickup
      bend (`pick`, L1630) — feet stay grounded, no court penetration.
- [ ] 7.8 Boundary cases: moves at court edge/clamp (x ±7.08, z −1.06/9.88,
      L1556), under the rim, and while clear-needed — plants don't target
      outside the court or under the hoop base.

---

## 8. Pass/fail criteria (summary, cite these in reports)

| # | Criterion | Fail threshold |
|---|-----------|----------------|
| F1 | Sole contact | Planted sole bottom below court (y<0) or floating >2 cm while `rise=0` |
| F2 | Planted pitch/roll | Shoe pitch >10° more than 100 ms after touchdown (see §3.2 roll suspect) |
| F3 | Stance skating | World-locked shoe translates >2 cm host / >3 cm guest during stance |
| F4 | Teleport/snap | Shoe moves >10 cm in one rendered frame outside possession resets |
| F5 | Joint integrity | Visible gap/overlap pop at knee, ankle/sock/collar, shorts/hem |
| F6 | Leg anatomy | Hip→ankle >~.93 (rubber leg), knee inversion, knees/shoes interpenetrating |
| F7 | Crossover read | Crossing foot never crosses midline or collides with plant shoe |
| F8 | Takeoff/landing | Feet dragged with root at takeoff; landing snap to stance target |
| F9 | Guest fidelity | Guest pose diverges from host beyond smooth lag (oscillation, detachment) |
| F10 | Recolor safety | Locker color change recolors wrong shoe parts or alters transforms |

## 9. Likely problem list to verify first (priority order)

1. **Planted roll residue** (L1602+L1624+L1678): ~48° pitch at touchdown, no
   decay, snap on next swing. Highest suspicion; side-profile capture decides.
2. **Guest double-interpolation skating/detachment** (L2362, L2374–2383):
   parent+child and segment-wise lerp break world plants and joints.
3. **Landing plant snap** (L1578–1585, L1593): plants re-seed at stance
   target, not touchdown point, after jump/finish.
4. **Crossover midline clamp** (L1620) + span clamp skating (L1621–1622)
   during high-power moves (Cross 1.14 / Behind 1.28 / Stepback 1.31).
5. **Launch point in local space** (L1580, L1673–1676): takeoff feet dragged
   with root.
6. **Backpedal roll direction** (L1602 direction-agnostic) and postFoot
   skating (L1038–1046, no world plant).
7. **Shoe child-index recolor fragility** (L1881–1895) for any new footwear
   construction.

Report format per finding: scenario (§), capture angle, timestamp/frame,
criterion (F#), host or guest, and line ref suspected. Route fixes via Astra;
this lane makes no code or design changes.
