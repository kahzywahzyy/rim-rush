# Rim Rush — Footwear/Locker QA addendum vs shipped footwear

- Date: 2026-12-19
- Base verified: `index.html` at main `34956394946b3a585563cfc0d6b334c301d352c1`
  (footwear ship). Current main head is
  `0022d5bb552cf54a9c9758e2a7b611cadb00d5c6` (Codex merged PR #2 controller
  changes on top). I fetched `index.html` at both commits read-only and diffed:
  42 changed lines, all controller/flick/pause-help; **zero** changed lines in
  footwear/locker regions (`rrRow`/`rrAdjust`/`rrBuild`/`menuPad`/`buildShoe`/
  `makeKicks`/`dressPlayer`/`strideStep`/`plantedLeg`/`guestDraw`). Line refs
  below are to 3495639.
- Method: static code verification + simulated arithmetic
  (`qa/footwear-qa-addendum-sim.mjs`, 15/15 pass — roll curve, cycling ranges,
  invalid-value math, `menuPad` axis latch). **Simulated/code only. No physical
  DualSense/Xbox/XInput pad and no separate-network guest session was tested;
  both remain unverified gates.**
- PR #3 stays draft/held separate; this addendum is for the coordinator to
  publish. No Astra direction received as of writing.

Verdict key: **Confirmed** = PR #3 prediction/risk holds in shipped code;
**Refuted** = shipped code does the right thing / risk absent;
**Partially** = holds in part or latent; **Not verifiable** = needs hardware/
visual capture.

## Per-prediction verdicts

| # | PR #3 prediction | Verdict | Evidence (3495639) |
|---|---|---|---|
| 1 | Four shoe fields pad-navigable only as separate `[data-row][data-key]` cycle rows | **Refuted as a risk — requirement met** | `rrBuild` L2209: locker rows `number,hair,skin,shoe,upper,trim,sole` each via `rrRow` (L2185–2199, `data-row data-key`), then Turn, Back = 9 rows. `rrNames` L2184: Model/Upper/Trim/Sole. |
| 2 | 1-D nav: up/down wrap, left/right cycle, confirm advances, back returns | **Confirmed** | `menuPad` L2274–2280; `rrSelect` modulo wrap + `scrollIntoView` L2216; `rrAdjust` L2217–2233; `rrAct` L2234–2237 (value row → `rrAdjust(1)`); `rrBack` L2172–2174 restores home index 3. |
| 3 | Chip grids/tabs/plain buttons pad-unreachable | **Partially** | No tabs/plain-button shoe fields shipped. But upper/trim/sole (and skin) render 8/6 chips *inside* the row (L2190–2196); individual chips are mouse/touch/keyboard-focus only — pad reaches the *values* by cycling the row, cannot jump to a chip. Chip rows have no prev/next arrows (L2197). |
| 4 | Inputs/selects expecting DOM focus pad-unreachable | **Partially** | Shoe fields are cycle rows (good). Jersey `number` is still an `<input>` (L2196); pad can only increment/decrement 00–99 wrap (L2220), typing is keyboard/mouse only. |
| 5 | Chip rendering hard-coded to `skin`/`shoe`; raw values would show | **Refuted** | Chip branch extended to `['skin','upper','trim','sole']` (L2190,2197) using `swatches[0..7]` (L204); model shows names `shoeNames=['Club 89','Jet Low','Orbit','Air Shift']` (L204,2189). No raw indices/hex in locker. |
| 6 | Invalid initial value skips an option when left-cycling | **Partially (latent, unreachable via shipped paths)** | Math unchanged: `a[(a.indexOf(v)+dir+a.length)%a.length]` L2221; simulated: invalid+right→option 0, invalid+left→`length-2` (skips last). But defaults are valid (`look={shoe:3,upper:0,trim:2,sole:0}` L2133), chip choice sets valid values, remote look is range-validated by `opt()` in `dressPlayer` (L2117,2121), and there is no persistence to load a stale value (see New findings). |
| 7 | No hold-to-repeat | **Confirmed** | D-pad/buttons edge-triggered (`edge()` L2275); LS axis latch `rrAxis` L2275. Simulated: holding LS-down 5 frames = 1 step. 8-color fields = up to 7 presses. (Keyboard arrows *do* OS-repeat — asymmetry, see below.) |
| 8 | Diagonal stick vertical-first | **Confirmed, one sub-claim refuted** | `axis=|lz|>.6?…:|lx|>.6?…` L2275: down-right diagonal moves row only (simulated). But PR #3's "rolling down→right without recentering will not cycle" is wrong: axis change −1/1→2 fires `rrAdjust` (simulated `1,2`). Only holding the *same* axis is latched. |
| 9 | Confirm cycles forward only; ○/B is Back, not decrement | **Confirmed** | `rrAct` value row → `rrAdjust(1)` L2236; `edge(1)||edge(9)` → `rrBack()` L2276. Overshoot = cycle around or D-pad left. |
| 10 | Locker footer glyphs must follow PS vs Xbox family | **Partially — no footer exists** | `rrBuild` L2212 emits only the "Sunset Park / 1 on 1" stamp; no pad legend in locker at all, so nothing is wrong-family, but pad users get no in-locker hint that left/right changes values or ○/B goes back. Pause help glyphs are family-correct via `pad.ps` in `hints()` L861–866 (✕/○/Options vs A/B/Menu/Start). |
| 11 | No right-stick/trigger/bumper menu input | **Confirmed** | `menuPad(b,prevB,lx,lz)` reads only buttons 0,1,9,12–15 and LS. |
| 12 | DOM-focus loss on adjust (`outerHTML` replace) | **Confirmed** | `row.outerHTML=rrRow(k)` L2232 (plus three extra row replaces on model change, L2226). Pad `rrIndex` survives; mouse/keyboard focus inside the row drops to `<body>`. |
| 13 | Panel height: 9 rows overflow short viewports | **Partially mitigated; visual = not verifiable in code** | Locker rows shrink to 2.94em and chips 1.29em (CSS L80); panel scrolls and `rrSelect` scrolls hot row into view. Whether Back starts off-screen at small heights needs a real viewport check. |
| 14 | Left/right on Turn/Back rows is dead | **Confirmed** | No `data-key` → `rrAdjust` returns L2218. Harmless; highlight stays. |
| 15 | Planted roll residue ~48° pitch at touchdown, no decay | **Refuted** | `a.roll=arc*(.43-.85*cos(pi*a.u))*.66` with `arc=sin(pi*a.u)` (`strideStep` L1840): roll is **0 at u=0 and u=1** (simulated roll(1)≈0), max 0.496 rad (28.4°) at u≈0.70 mid-swing, 14.5° at u=0.9 decaying to flat at touchdown. PR #3 omitted the `arc` factor. New `articulateLeg` (L418–450) also floor-clamps the shoe so lowest tread stays ≥ court. |
| 16 | Guest double-interpolation skate/detachment | **Confirmed (unchanged)** | `objects` L2596 includes root + shoe + every leg segment; `sendFrame` L2598–2607 sends all transforms mm-quantized; `guestDraw` L2608–2615 lerps/slerps each independently, `a=1-exp(-55dt)`, no extrapolation. World plant lock cannot survive parent+child interpolation. Magnitude = not verifiable without host/guest capture. |
| 17 | Landing plant snap to stance target | **Confirmed in code** | Plants nulled while blocked/airborne (L1814–1822); on unblock, plant re-seeds at stance target `tx/tz` (L1834), not touchdown point. Launch blend (L1906–1909) covers takeoff only. Snap size = capture-only. |
| 18 | Crossover midline clamp + span clamp skating | **Confirmed** | `plantedLeg` L1855 `if(b.x*l.s<.09)b.x=l.s*.09`; L1856–1857 span clamp 0.928. Crossing foot still cannot cross midline; hard cuts/moves still pull shoe off world plant. |
| 19 | Launch point stored in local space, dragged with root | **Confirmed** | `l.launch={point:l.shoe.position.clone()…}` L1816 (local to root), lerped in local `b` space L1907 for 0.125 s. |
| 20 | Direction-agnostic roll (backpedal) + `postFoot` skating | **Confirmed** | Roll formula has no velocity-direction sign (L1840). `postFoot` L1272–1278 overrides `b` in local space, bypassing world plants entirely. |
| 21 | Recolor-by-child-index fragility | **Refuted / replaced** | `makeKicks` L206–410 builds one vertex-colored geometry from `(model,upper,trim,sole)`; `buildShoe` L412–416 swaps `children[0].geometry`. No index recoloring. New assumption: `children[1]` is the ankle joint (`articulateLeg` L449, `guestDraw` L2614) — fragile only if shoe children change again. |

Counts: 21 predictions — **11 confirmed, 4 refuted (incl. requirement-met),
6 partially, 0 purely not-verifiable** (visual/hardware magnitude sub-parts
noted in rows 13/16/17).

## New findings in shipped code (not in PR #3)

1. **Changing model resets custom colors.** `rrAdjust` shoe branch (L2224–2227)
   overwrites `upper/trim/sole` with a per-model preset
   `[[0,2,0],[1,5,0],[6,4,0],[0,2,0]]`. PR #3's acceptance expectation
   "changing one field does not reset the others" fails for model→colors.
   May be intended as presets, but a pad user who customized colors then
   taps confirm on Model loses them with no undo. Note presets for model 0
   (Club 89) and 3 (Air Shift) are identical.
2. **No persistence at all.** The load block L2135–2141 reads from
   `const data={}` and there is no `localStorage` anywhere in the file, so
   locker look (and all config) resets on reload. Dead-code smell; if
   persistence was intended, it isn't wired. (This is also why prediction 6
   is unreachable.)
3. **Chip color ≠ exact shoe color for default indices.** `makeKicks`
   special-cases `upper===0` (off-white/grey, not `swatches[0]` cream),
   `trim===2` (red `0xc61932` vs chip `0xca3038`), `sole===0` (white vs
   cream chip) at L227. Minor WYSIWYG mismatch on the default look.
4. **Keyboard/pad repeat asymmetry.** Arrow keys auto-repeat (keydown handler
   L2266–2272 doesn't guard `e.repeat` for arrows; Enter/Space are guarded),
   pad has no repeat. Keyboard users cycle 8 colors fast; pad users press
   per step.
5. **`shoeCache` eviction can dispose in-use geometry.** Cache capped at 20
   (L408); evicted geometry is `dispose()`d even if a shoe still references
   it. Three.js re-uploads from retained attributes, so this is a perf
   hitch risk, not a visual bug — but cycling all 4×8×8×8 combos in the
   locker will churn it. Cached `geo.userData.treads` (articulateLeg) rides
   along.
6. **Floor clamp is pitch-only.** `articulateLeg` L433–440 computes tread
   height using `rotation.x` only, keyed by geometry z; yaw (toe-out/pivot)
   and any z-rotation are ignored, and correction lifts the whole shoe
   vertically. Prevents court penetration in the common case; could float
   the shoe slightly at extreme pitch+pivot. Visual check only.
7. **Guest ankle joint is hard-coded, not articulated.** `guestDraw` L2614
   pins `children[1]` to fixed per-model offsets/scale, while host
   `articulateLeg` varies joint scale with ankle flex (`lift`). Guest ankle
   may read stiffer/detached in deep flex — capture-only.
8. **Immediate redress works.** Every `rrAdjust` on locker calls
   `dressPlayer(me,look)` (L2229), and model change also re-renders the
   three color rows so chips show preset values (L2226). Online: `look` is
   sent in `hello` (L2594) and remote look validated in `dressPlayer`.
   Changing shoes mid-lobby after `hello` does not re-send — locker is
   pre-match only in practice, worth confirming in flow QA.

## Remaining physical-device / capture gates (none done here)

- **Physical pads:** DualSense (Chrome/Edge standard + Firefox raw Sony, USB
  + Bluetooth) and Xbox/XInput (USB + Bluetooth, generic XInput if
  available): full PR #3 locker acceptance list — 9-row traversal/wrap, each
  shoe field full cycle both directions, LS vs D-pad, diagonals, confirm/
  back, Turn, disconnect/reconnect in locker, second-pad takeover, custom
  mapping + restore, glyph family flip mid-session. Simulated input does
  not count.
- **Separate-network guest:** host+guest captures for guest skating/joint
  detachment (prediction 16), ankle joint (finding 7), latency/jitter,
  guest's own crossover/shot timing. Same-LAN or simulated does not count.
- **Visual transform capture:** landing snap size (17), crossover read (18),
  launch drag (19), backpedal roll sign (20), floor-clamp float (finding 6),
  small-viewport locker (13) — side/front stills per PR #3
  `footwear-transform-qa.md` criteria F1–F10. Planted-roll F2 is expected to
  pass now (prediction 15 refuted in code) but still needs one side-profile
  touchdown capture to close.
- **Flow:** locker choices persist into Play CPU match and online `hello`;
  model-preset color reset (finding 1) accepted or changed by Astra/Codex;
  reload persistence (finding 2) intended or not.
