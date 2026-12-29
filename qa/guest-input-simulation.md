# Rim Rush — Guest controller/input verification (SIMULATED)

**Status: simulated / code-traced only. No physical DualSense, Xbox, or friend
controller was tested in this lane.** Device rows below mean "the standardized
axes/buttons a DualSense or Xbox pad produces after `standardize()`", not
hardware verification. Baseline: patched `index.html` on PR #2 branch
`juno/controller-flick-smoothing`. Line refs are to that file.

## How guest input actually flows

1. **Standardize (guest-local):** `standardize()` (660–695) normalizes both
   pad families to axes `[lx, ly, rx, ry]` and 17 positional buttons. Xbox /
   standard-mapping DualSense use axes 0–3 directly; raw Sony (Firefox,
   non-standard mapping) remaps RY to axis 5, triggers to axes 3/4, face
   buttons and D-pad hat (667–685). Everything downstream consumes only the
   normalized `o.a` / `o.b`, so flick classification is identical for both
   families; only glyphs differ (○/B drive, □/X shoot, ✕/A steal, R1/RB post).
2. **Classify (guest-local):** `pollPadInner()` runs every render frame even
   as guest (1797). Flick sectors: `flickMove()` (638–645), trigger `r>.63`,
   peak-direction tracking, >~70° sweep segmentation, resolve on `r<.40` or
   0.16 s (820–840). Ball-hand side comes from the last host frame
   (`stats` side, applied at 2417; host sends `move?.t ?? side`, 2371), and
   `phase`/`posting` also come from the host frame (2416–2419).
3. **Send:** `dribbleMove()` as guest immediately calls `guestInput(k)` and
   returns — **before** any phase/carry/jump validation (600).
   `guestInput()` (2384–2387) transmits `{type:'input', action, x, z, turbo,
   lock, post, hands, id, mark}` immediately for actions; a periodic copy
   with empty action goes every 25 ms (1798). `x/z` include the dead-zoned,
   response-curved left stick (`pad.x/pad.z`).
4. **Host validate/execute:** `receiveNet()` host branch (2395–2412) clamps
   `x/z` to [-1,1], coerces flags to boolean, then dispatches by host state:
   offense (`off===cpu`) + `phase==='live'` → `shotStart` / `startLob` /
   `dribbleMove(k)` only if `k` is an existing key of `moves` (2408);
   defense → `Space`=jump, `KeyQ`=steal (2410); `up` → release handling
   (2403–2406). `dribbleMove()` on host then re-checks phase/jump/carry,
   queues if a move is animating, or routes to `postMove()` (601–602).
5. **Return path:** host sends frames every 32 ms (1799) with quantized
   transforms; guest interpolates with `1-exp(-55·dt)` lerp/slerp, no
   extrapolation (2377–2383). Guest therefore sees its own move only after
   host execution + frame return — there is no local prediction of dribble
   moves, shots, or possession.

## Simulated test table (guest, both pad families)

Stick values are standardized right-stick `(rx, ry)`, down = +y. "Wire" is the
`action` string sent by `guestInput()`. DualSense and Xbox produce identical
wire actions; button names shown as PS/Xbox.

| # | Ball hand | Input (simulated) | Wire action | Host result |
|---|---|---|---|---|
| 1 | Left | RS right (1, 0), release | `KeyQ` | Crossover, 0.39 s |
| 2 | Left | RS right slight-down (.92, .40), release | `KeyQ` | Crossover (not Behind — the jon fix) |
| 3 | Left | RS down-right (.71, .71), release | `KeyE` | Behind back, 0.49 s |
| 4 | Left | RS up-right (.71, -.71), release | `KeyF` | Between legs, 0.43 s |
| 5 | Left | RS left (-1, 0) | `Hesi` | Hesitation, 0.39 s |
| 6 | Left | RS up (0, -1) | `InOut` | In and out, 0.45 s |
| 7 | Left | RS down (0, .95) quick, release <0.155 s | `KeyR` | Stepback, 0.42 s |
| 8 | Right | RS left (-1, 0) | `KeyQ` | Crossover (mirror of #1) |
| 9 | Right | RS down-left (-.71, .71) | `KeyE` | Behind back |
| 10 | Right | RS up-left (-.71, -.71) | `KeyF` | Between legs |
| 11 | Right | RS right (1, 0) | `Hesi` | Hesitation |
| 12 | Left | Sweep RS down → right, no recenter | `KeyR` then `KeyQ` | Stepback starts; Cross queued single-slot, executes at stepback end, chain ×2 |
| 13 | Left | Curved RS down-right arc (~45°) | `KeyE` once | Single Behind, no double-fire |
| 14 | Either | RS down-hold ≥0.155 s, then ry<.42 | `Space`, then `up` | Host gather/finish starts at `Space` arrival; release graded on host `hold` (see timing gap) |
| 15 | Either | □/X press, release | `Space`, then `up` | Same as #14; close range may become finish/dunk on host |
| 16 | Posting | RS left flick | `KeyQ` | Host `postMove`: post spin |
| 17 | Posting | RS right flick | `KeyE` | Host `postMove`: drop step |
| 18 | Posting | ○/B + LS left / right | `KeyQ` / `KeyE` | Spin / drop step (absolute, posting bypass at 816) |
| 19 | Defense | ✕/A press | `KeyQ` | Host `steal(cpu)` if phase/cooldown allow (856–857) |
| 20 | Defense | □/X or △/Y press | `Space` | Host `jump(cpu)` (923) |
| 21 | Defense | RS up/down held | *(periodic)* `hands:true` | Host `remoteInput.hands` → contest (2387, 2433) |
| 22 | Defense | R1/RB or L2/LT held + LS | *(periodic)* `lock:true, x/z` | Host lock-on movement blend (2435–2438) |
| 23 | Offense | R2/RT held | *(periodic)* `turbo:true` | Host dash speed; also ×1.26 move power (603) |
| 24 | Loose ball | □/X press | `Space` | Host `rebound(cpu)` (2402, 1122) |

Simulation method: extracted `flickMove()` from the patched file and ran it
in Node for both hands (all rows 1–11 match), plus a frame-by-frame mirror of
the 820–840 flick state machine for rows 12–14 and 16–17 (stepback→cross
sweep = `KeyR, KeyQ`; curved behind = single `KeyE`; down-hold = `Space`;
post left/right = `KeyQ`/`KeyE`). Host queue behavior simulated from
601–602 + 1550.

## Shot-stick guest timing

- Guest: initial direction must be strong-down (`sy>.86`, 834); at
  `f.dt>=.155` guest sends `Space`, sets `pad.shoot='stick'`, and locally
  sets `hold=f.dt` — but guest `hold` is overwritten by every host frame
  (2419), so that local value is cosmetic.
- Release: `ry<.42` → `release()` → `guestInput('up')` (819, 1488), with
  `mark = off.fin?.t ?? hold`, where `hold` is the **last host frame's**
  hold — stale by up to a frame interval plus latency.
- Host: `rememberRelease()` (1477–1486) only rewinds `hold` to the guest's
  mark if it exactly matches a `historyZone` sample for the current
  `attemptId` and is within 0.16 s of host hold; otherwise `release()`
  grades with host hold at `up` arrival. **Net effect: guest shot grading
  includes network latency unless the mark happens to match a sampled
  history entry.** Quick-release guard `hold<.14` cancels the shot (1490),
  so a very fast guest release after a slow `Space` arrival can cancel
  instead of shooting.
- Button shot close to the rim can double-send `up`: finish release at 810
  (`releaseFinish`) and `pad.shoot==='button'` release at 819 both fire.
  Host side is guarded (`releaseFinish` requires `f.mark<0`, 1128;
  `release` requires `phase==='gather'`, 1489), so it is benign but noisy.

## Protocol / queue / interpolation gaps

1. **No input sequence numbers, acks, or dedupe.** `guestInput` carries
   `id` = shot `attemptId` from the last frame and `mark`, not an input
   counter (2387). A duplicated or reordered action packet would execute
   twice / out of order; nothing on the host detects it (2395–2412).
2. **Silent action drop under backpressure.** `transmit()` drops the
   message if `bufferedAmount > 262144` (2146) with no retry. Periodic
   state (x/z/flags) self-heals in 25 ms; a dropped one-shot action
   (`KeyQ`, `Space`, `up`) is simply lost.
3. **Actions are not tagged with possession/phase epoch.** Guest sends
   before local validation (600); host reinterprets by *current* host
   state. A guest crossover `KeyQ` arriving after a possession flip becomes
   a steal attempt (2410); a shot `Space` arriving after the flip becomes
   a defensive jump. Same for `KeyL`/moves arriving during gather/finish:
   silently dropped because host requires `phase==='live'` (2405).
4. **Single-slot combo queue overwrites.** `queued` holds one move
   (602); a third input during an animation replaces the queued second
   move. Simulated: `KeyR`@0, `KeyQ`@0.10, `KeyE`@0.20 → Cross is lost,
   Behind executes after Stepback. The new sweep segmentation makes
   3-input bursts easier to produce, so guests will hit this more.
   Queue is also cleared by shot start (1416), post move (1001), loose
   ball (869), and possession end (924).
5. **Stale classification context.** Guest flick side/phase/posting come
   from the last host frame (32 ms cadence + latency). If the host-side
   ball hand flips or posting starts/ends between frame and flick, the
   guest can classify mirrored, or send a normal move (`KeyR`/`Hesi`/
   `InOut`) that cancels the post on the host (992) instead of spin/drop.
6. **No guest prediction; interpolation lag.** Guest renders host
   transforms with exponential smoothing and no extrapolation
   (2377–2383), so guest-perceived move start lags host execution by
   frame interval + transit + smoothing. Combo *input* timing is
   guest-local and unaffected, but visual confirmation is late, which can
   make chains feel unresponsive even when the host queued them correctly.
7. **Turbo move-power parity.** Guest turbo gives ×1.26 dribble power via
   `remoteInput.turbo` (603), matching host-local pad turbo — consistent
   between pad players, but still a pad-vs-keyboard difference already
   flagged in docs; not changed by PR #2.
8. **Pause asymmetry.** `guestInput` returns early while guest-local
   `paused` (2385) and host ignores input while host `paused` (2398);
   actions pressed during a pause edge are lost, not buffered.

## What still needs real hardware / two-network QA

- DualSense (Chrome standard + Firefox raw) and Xbox/XInput as guest:
  every table row, plus disconnect/reconnect mid-combo and mid-shot.
- Guest stepback→cross and 3-input bursts over a real two-network link:
  confirm queue overwrite behavior and whether latency turns `KeyQ` into
  steals after possession flips (gap 3).
- Guest stick-shot green window feel vs host-local, especially mark
  matching (gap in shot timing) at realistic latency.
- Friend/second controller as guest while another pad is connected on the
  guest machine (ownership thresholds in `pickController`, 697–705 —
  untouched by PR #2, verify no regression).
