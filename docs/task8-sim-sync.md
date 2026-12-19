# Task 8 — Rim Rush sim extraction + input sync (IMPLEMENTED)

Agent 8 deliverable. Code, not just spec — builder integrates these modules
into the Space; do not re-derive the sim from the entangled original.

## Files

- `sim.js` (~29 KB) — pure deterministic simulation. No DOM/Three/audio/FX.
  Works as CommonJS (`require`) and browser global (`window.RimSim`).
- `input-sync.js` (~12 KB) — transport-agnostic input/snapshot layer
  (`window.RimInputSync` / CommonJS).
- `test-sim-sync.js` — **35/35 tests pass** (`node test-sim-sync.js`).

## sim.js API

```js
const s = Sim.createState({ seed, solo, firstPossession });
const events = Sim.step(s, [frame0, frame1]); // fixed dt=1/90, returns events[]
Sim.snapshot(s)                 // full replicated state; flight.make/block WITHHELD
Sim.snapshot(s, {revealOutcome:true, includeRng:true, includeAi:true})
Sim.applySnapshot(s, snap); Sim.cloneState(s); Sim.hashState(s);
Sim.ballAnchorLocal(s); Sim.palmWorld(s); // render pose reads these
```

Input frame (both players, every tick):
`{mx,mz,sprint,lock,hands,turbo,contest:-1|0|1,presses:[{id,type,move?,holdOffset?}]}`
Press types: `move` (move = Hesi/InOut/KeyQ/KeyE/KeyF/KeyR), `steal`,
`jump`, `shotStart`, `shotRelease`. Events: check/start/moveStart/
ankleBreaker/stealStart/stealContact/loose/recovered/cleared/shotStart/
fakeShot/shotReleased{perfect,block,contest,quality}/score/miss/blocked/
endPossession/shotClockViolation/gameOver/jump/bounce.

## What was ported / fixed

- All gameplay from `Rim_Rush.html`: phases ready/live/gather/air/loose/
  dead/over, first-to-11, 1s/2s, 12 s clock (runs live/gather only),
  clear-the-arc, move table/durations/power, chain+queue, lock-on assist
  **inside sim** (was `human()`), collision separation, loose-ball physics,
  parametric flight, dead-ball drop, solo AI as input producer
  (`aiInput`, ported defend/attack/clear/chase).
- **Pose coupling removed:** dribble phase, carry timer, held-ball anchor
  and swipe-hand trajectory are sim state/functions (`ballAnchorLocal`,
  `palmWorld`); steal contact is a swept segment test at 90 Hz in sim
  (was once per render frame — framerate-dependent). Render `pose()` must
  become pure: read state, never advance `drib`/`carry.t`, never write ball.
- **QA P0 identity fairness fixed:** ankle-breaker `def===me ? .72`,
  contest `def===me && pad.up<0 ? .75`, turbo `off===me ? power*=1.26`
  now key on the acting player's replicated input (`lock/sprint`,
  `contest<0`, `turbo`). Solo-only exception: CPU defender keeps .72
  break factor when `state.solo` so solo feel is preserved; online both
  roles identical (tested both directions).
- **Pad stick-shot:** `shotStart` press carries `holdOffset`, clamped
  0–0.30 s host-side; hold otherwise measured by sim ticks.
- **Deterministic RNG:** mulberry32, state in `state.rngState`; every
  gameplay roll (make/miss, ankle-breaker, miss direction, block goal,
  fake-shot jump, AI) goes through it. Seed from commit-reveal handshake
  (fairness.md §3). Scenery PRNG untouched, stays client.
- Snapshot carries the full QA inventory (wait, shotSide, queued, prev,
  carry, loose{from,v,t,source,enterTick}, cycle, follow, fallSide,
  swipe, aimPoint, prevPalm, touched, move{dur,power,start}); dead
  `energy` field dropped. Loose-ball exact tie = earlier radius entry,
  not player-0/host order.

## input-sync.js API

- `normalizeInput(raw)` — keyboard/pad/touch → wire frame; magnitude
  clamped ≤1 here so prediction == host clamp.
- `InputSender(send)` — 60 Hz sampling, seq + clientTick, each press
  carried redundantly in 3 frames, rolling hash chain (fairness §2.3).
- `InputReceiver(now)` — host-side guest input: `validateFrame` fuzz-proof
  (NaN/Infinity → neutral, bad move/press dropped, holdOffset clamped,
  seq replay rejected, press flood >20/s dropped), press dedupe **by
  press id** (QA §1.8), silence >250 ms decays to neutral incl.
  sprint/hands (stuck-key/blur).
- `DelayQueue` — symmetric host delay D = clamp(RTT/2 + interp, 30, 150) ms
  (fairness §2.2); update between possessions only.
- `RewindBuffer` — 1 s ring, `atTick` clamped to 250 ms rewind (§2.4).
- `SnapshotBuffer` — remote interpolation ~100 ms, extrapolate ≤150 ms,
  then freeze; stale snapshots ignored.
- `Predictor(state, localId)` — local prediction + reconcile by replaying
  unacked inputs against snapshot `ackSeq`.
- `HostSession({seed, sendSnapshot, sendEvent, now})` — authoritative
  host glue: guest receiver + host delay + rewind; events immediate,
  snapshot every 3rd tick (30 Hz) with `ackSeq`, `hostHash`, `stateHash`.
  Guest sends inputs only; host never accepts position/score/outcome.

## Integration notes for builder

1. Host: `HostSession`, drive `tick()` from a fixed 90 Hz accumulator
   (not rAF dt — partial steps break determinism). Sample host input at
   60 Hz into `hostInput()`, guest messages into `receiveGuest()`.
   Wire `sendSnapshot` to unreliable/unordered channel, `sendEvent` +
   input frames to reliable channel (press redundancy covers input loss
   if inputs ride unreliable; either works with dedupe).
2. Guest: `InputSender` at 60 Hz; `Predictor` for own player (remote
   frame = last known host frame or neutral), `SnapshotBuffer` for
   remote/ball render; reconcile on each snapshot.
3. Shadow sim (fairness §4): guest runs second `createState({seed})`
   fed both input logs; compare `hashState` vs snapshot `stateHash`;
   flag at dead ball on score/phase mismatch or sustained divergence.
4. Render: pose from predicted-local + interpolated-remote state;
   ball from `ballAnchorLocal`/snapshot ball; sounds/FX/HUD from events
   only. Names via textContent, never innerHTML (QA XSS).
5. Solo: `createState({solo:true})`, player 1 frame ignored (AI producer
   inside step; `_direct` exact-velocity is solo-internal and stripped
   by `normalizeInput`/`validateFrame` on the wire).

## Verified

35/35: determinism (same seed+inputs → identical hash 1800 ticks),
snapshot roundtrip + outcome withheld, fuzz validation, press
redundancy/dedupe, delay clamp/merge, turbo+contest fairness both roles,
shot/fake/clock flows, interpolation midpoint + starvation freeze,
host session 30 Hz snapshots + ackSeq, predictor reconcile, solo AI
full game to 11 (CPU won 11–8 vs scripted input, no NaN), rewind clamp.
Scripted steal probe: 360 contacts / 520 starts in close defense.

## Honest gaps / unverified

- **Feel parity vs original not playtested.** Swipe palm is a deterministic
  port of pose math, not pixel-identical; steal contact rate may need
  tuning against the original on Jonathan's PC/phone (sign-off).
- AI `_direct` velocity preserves solo CPU speeds exactly; analog-frame
  AI was not used because it changed CPU speed caps.
- Shot-hold jitter compression (QA §3.1): mitigated only by tick-measured
  hold + clamped holdOffset; green-rate parity guest-vs-host at
  150 ms ±30 ms jitter still needs measured network test (acceptance gate).
- No transport in these files by design — WebRTC/relay/lobby are other
  tasks; this layer is transport-agnostic.
