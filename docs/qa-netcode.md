# Rim Rush — Netcode QA: Edge Cases

Reviewed: `~/workspace/rim-rush/netcode-spec.md` against the actual game script in
`~/workspace/user/files/Rim_Rush.html` (~51 KB game code, Three.js embedded),
cross-checked against `lobby-ux.md` and `ip-privacy-turn.md` where they conflict.

**Verdict up front:** the spec's game analysis is accurate — phases, ball model,
pose-coupled steal, unseeded gameplay RNG, lock-on assist in `human()` all check
out against the code. But the spec's central decision (§2, authoritative server,
explicitly *not* host-authoritative) has been superseded by the chosen build:
**peer-to-peer, host-authoritative, relay-only ICE, shareable static page.**
That single change invalidates or weakens §2 (fairness/anti-cheat), §5
(reconnect tokens, room lifetime, server pause), §6 (rewind fairness), and §8
(host cheating is now undetectable by construction). QA below is written for
the P2P host-authoritative build actually shipping, with spec sections flagged
where they no longer hold. Do not sign off against the spec as written.

Severity: **P0** = breaks game / fairness / privacy claim. **P1** = visible
desync, exploit, or dead-end state. **P2** = polish / rare.

---

## 1. Architecture conflicts to resolve before QA sign-off (P0)

These are contradictions between the three docs and the chosen build. Each
needs one written decision; QA cannot pass/fail behavior that is specified two
ways.

1. **Authority model.** Spec §2: server. Build: host peer. Consequences that
   must be accepted in writing or mitigated: host has 0 ms input latency vs
   guest RTT on steal/block/green-zone timing (spec §2.2 called this
   "decisive"); host rolls shot make/miss and ankle-breaker for both players;
   a modified host client wins undetectably. Mitigations to decide: delay
   host inputs by ~guest RTT/2, guest-visible "host" label, or accept
   friend-game trust explicitly.
2. **Rewind (§6.4) under host authority is asymmetric.** Rewinding the
   guest's steal/block/contest evaluation to what the guest saw is correct;
   the host's own actions are evaluated at current state with no rewind and
   no interpolation delay on the guest's avatar as the host sees it (host
   sees guest at snapshot-current; guest sees host 100 ms + RTT/2 stale).
   Test both directions; document the residual host edge in ms.
3. **Reconnect (§5 vs lobby §7).** Spec: 30 s grace, server-held slot,
   128-bit token, clock pauses. Lobby: 60 s. P2P reality: if the **host**
   drops, there is no server holding state — the game is gone unless state
   was mirrored to the guest (it isn't, beyond snapshots). Guest-drop
   reconnect to a live host is feasible; host-drop reconnect is not.
   Decide: host drop = forfeit/void (say so in UI), or implement guest-side
   state mirror + host migration (large). Also pick 30 s **or** 60 s.
4. **Pause.** Spec §5: no local pause online; server pauses only for
   reconnect grace. P2P: host tab hidden/minimized throttles rAF → host sim
   effectively pauses for **both** players, clock included — a free
   lag-switch / stall exploit and an accidental freeze. Guest tab hidden
   only stops guest inputs (host keeps simulating). Decide host-hidden
   behavior: keep sim running via worker/timer, auto-forfeit after N s, or
   accept and label. This is the single biggest P2P-specific exploit.
5. **Room code length.** Spec §5: 6 chars (~1.07B). Lobby §3: 4 chars.
   With PeerJS-style signaling the code is effectively the peer ID —
   4 chars from a ~31-symbol alphabet ≈ 923k, enumerable by a script
   probing the signaling server, and collisions with unrelated PeerJS users
   are possible if IDs aren't namespaced. Decide length + namespace prefix;
   test collision handling (host ID taken → regenerate, never silent fail).
6. **First possession.** Spec §5 recommends coin flip; lobby §5 says host
   ball game 1, alternate on rematch. Pick one. Note host-ball + host
   authority stacks advantages.
7. **Spectators.** Spec §5/§11: not v1. Lobby §8: ship spectator, ~20 cap,
   slot jump-in. P2P spectator = host fans out snapshots to N peers (host
   uplink + relay quota ×N) and every spectator is another relay
   allocation. Decide in/out; if in, cap by measured host bandwidth, and
   jump-in mid-game inherits score — test identity/score attribution.
8. **Snapshot/event transport.** Spec assumes WebSocket (ordered reliable).
   WebRTC data channels need an explicit choice: one reliable ordered
   channel (head-of-line blocking: a lost snapshot stalls events behind it)
   vs two channels (unreliable/unordered snapshots + reliable events).
   Spec §4's "press carried redundantly in next 2 frames, dedupe by seq"
   is underspecified — each frame has a new seq, so dedupe needs a
   per-press event ID, not frame seq. Decide channel layout + press IDs.

## 2. Spec-vs-code audit: gaps in the state/snapshot inventory

Verified against code. Items the spec's snapshot (§4) omits or understates —
each will cause visual desync or a stuck state if not replicated or derived
identically on both clients:

- **Missing from snapshot:** `wait` (dead-phase timer), `shotSide`,
  `queued`/`prev` (dribble queue + chain identity — spec has chain/chainTime
  but not which move is queued), `carry {at,t}`, `loose {t, source, from}`,
  per-player `cycle`, `follow`, `fallSide`, `swipe`, `aimPoint`, `touched`,
  `move {dur, power, start}` (spec sends `{k,u,s,t,dir}` only — guest pose
  needs `start` for the first 24% of a move and `power` is modified by pad
  turbo, see §4 below), ball rotation (visual), `energy` (dead field,
  initialized 1, never used — do not replicate, delete in refactor).
- **Dynamically-added fields:** `follow, fall, grace, fallSide, swipe,
  aimPoint, prevPalm, touched` don't exist on `player()` objects until
  `check()`/first steal. Snapshot code must default them; `undefined`
  comparisons (`p.jump<=0` style) silently change behavior if a field
  arrives missing. Test first-possession snapshot specifically.
- **`pose()` mutates gameplay-adjacent state:** `p.drib` advances inside
  `pose()` by render `dt`, `carry.t` advances inside `pose()`, ball
  position is *written* by `pose(off)`. If guest renders interpolated state
  through the same `pose()`, `drib`/`carry` double-advance (snapshot value
  + local pose increment) → dribble phase drift, carry pop. Refactor must
  make pose pure or exclude these fields from replication and derive them
  from sim tick. QA: dribble phase visually synced at 30 Hz snapshots,
  144 Hz vs 60 Hz displays.
- **`release()` calls `pose(off, 0, tick)`** to place the ball before
  computing flight start — flight origin depends on pose math and the
  global `tick`. Host must compute this in sim; guest must not recompute a
  different origin. Test shot from gather at extreme court positions.
- **`dribbleMove()` reads `off.root.worldToLocal(ball.position)`** for
  `move.start` — render-graph state inside a gameplay function. Same
  extraction requirement; test move started while ball is low/high in
  dribble cycle (start lerp differs).
- **`tryBreak()` reads local input devices** (`pad.lock`, Shift keys) and
  applies a `def===me ? .72 : 1` chance multiplier — i.e. the human
  defender is harder to break than CPU by identity. Online, both defenders
  are human: the `.72` and lock-on `.48` factors must key on the
  *defender's* replicated input state, identically for host/guest, or host
  and guest get different ankle-breaker odds depending on who defends.
  Same identity-coupling in `quality()`: `def===me && pad.up<0 ? .75 : .96`
  (pad contest direction) and `dribbleMove()` pad-turbo `power *= 1.26`
  only `if(off===me)`. All three must generalize to "the player whose
  input says so," with those input bits in the input frame. **P0 fairness.**
- **`human()` is not the only input path:** `pollPad()` calls
  `dribbleMove/shotStart/release/steal/jump` directly, and pad stick-shot
  sets `hold = f.dt` retroactively (hold time accumulated during flick
  recognition). Spec §4 "server measures hold from shotStart→shotRelease
  arrival" breaks pad stick shots (hold would read ~0) and changes
  green-zone feel. Input frame needs a shot-start *timestamp offset* or
  flick-duration field, validated/clamped host-side (guest could claim
  perfect hold — clamp to plausible flick window, e.g. ≤ .30 s). **P0.**
- **AI removal changes RNG call order:** `defendAI/attackAI/check()` consume
  `Math.random()` (ai.shootAt, react, read…). If any shared-seed determinism
  is assumed for prediction, removing AI shifts every subsequent roll.
  Prediction must never roll (spec §7.5) — QA probe: guest predicted state
  must not include ankle-breaker/make outcomes before host event arrives.
- **Clock only runs in `live`/`gather`.** `loose`, `air`, `dead`, `ready`
  freeze the shot clock (code: `active` gate in `simulation()`). Spec
  doesn't state this. Edge: shot released at clock 0.01, long flight +
  loose scramble — clock resumes at whatever remained on recovery
  (`recovered()`: same player `clock=max(clock,1.5)`, changed player
  resets to 12). Verify guest HUD clock matches host through loose/air;
  buzzer must be host event, not local timer (spec §9 agrees).
- **`ready` phase exists only for the first check** (`check(me,true)`);
  subsequent possessions go straight to `live`. Online countdown/lobby
  ready-up is new state — ensure rematch re-enters the same path as game 1
  (scores zeroed, first possession per §1.6 decision, chain/queue cleared).

## 3. Gameplay timing edge cases (host-authoritative)

Each: setup → expected. Test at 0 / 50 / 150 / 300 ms RTT, ±30 ms jitter.

1. **Shot hold compression/expansion (P0).** Host measures hold from
   arrival of shotStart to arrival of shotRelease. Asymmetric jitter
   (start delayed 80 ms, release delayed 10 ms) compresses measured hold
   by 70 ms — larger than the green zone (.095–.135 s × contest scaling).
   Guest hits green locally, host reads EARLY. Spec §6.4 claims RTT
   symmetry saves this; jitter breaks the claim. Mitigation to test:
   guest sends hold duration + start tick, host validates against arrival
   window and clamps. QA metric: green-release success rate guest vs host
   at each network profile must be within noise.
2. **Fake shot threshold.** `hold < .14 && clock > .1` → fake, back to
   live. Jitter pushing measured hold across .14 turns a fake into a real
   shot (or vice versa); clock ≤ .1 disables fakes entirely. Test fake at
   clock 0.05 / 0.15, guest and host.
3. **Auto-release at hold > .99** in sim. Guest release input in flight
   while host auto-releases: duplicate release must be phase-gated
   (`phase==='gather'` guard exists) — verify no double flight/event.
4. **Block window** `def.jump ∈ (.09,.64)`, dist < 1.26, contest > .48,
   evaluated at release. Guest defender jumps on reaction to gather;
   with RTT + interpolation the host may evaluate jump already expired or
   not started. Rewind (§1.2) must cover jump start tick. Test block
   success rate by RTT; also defender jump *before* gather (pre-jump)
   must not gain from rewind.
5. **Steal contact** is a swept segment test (`.232` m) once per render
   frame today; at 90 Hz sim it becomes per-tick. First tick after
   `steal()` has no `prevPalm` → contact impossible that tick (code:
   `if(p.prevPalm && …)`). Guest steal press arriving 1 tick late shifts
   the whole .51 s reaching window. Also `carry` blocks steal entirely —
   steal pressed during opponent's .28 s carry window is eaten, not
   queued. Decide: buffer steal press ~100 ms or accept eat; test both
   players. Whiff penalty: reaching ends untouched → `stun=.18`; verify
   guest sees stun, can't immediately re-steal (cd 1.06 s host-enforced).
6. **Loose-ball recovery tie:** closest player within .76 m, `t>.25`,
   ball y<1.29, gates `jump<.15, reaching<.17, stun<=0`; iteration order
   `players=[me,cpu]` with strict `<` gives exact ties to player 0 (host).
   Online: ties/near-ties within one tick must resolve by a stated rule
   (host order is a host advantage — measure frequency; consider
   distance-then-earlier-entry). Also recovery while either player is
   mid-move/falling (`fall` not gated — falling player can recover;
   verify intended).
7. **Clear-the-arc boundary:** `outside()` = `hypot(x, max(0,z)) >= 6.75`;
   points use same test at release. Player straddling exactly 6.75,
   shotStart gated by `clearNeeded` but release is not re-gated — gather
   started after clear, momentum carries shooter inside arc before
   release: 1 or 2 points? (Code: points from position at release.)
   Guest prediction of clearNeeded vs host: shotStart pressed the tick
   host still says clearNeeded → eaten press. Buffer or reject-with-event?
8. **Win condition:** `score>=11` checked only after `dead` wait (1.22 s);
   10 + 2 = 12 wins, no win-by-2, no cap. During dead phase inputs must
   not queue into next possession (`queued=''` in endPoss; verify guest
   press during dead doesn't fire after check). Rematch press during dead
   phase race.
9. **Shot clock expiry same tick as release:** sim decrements clock and
   checks `clock<=0` before gather hold/release processing in the same
   tick. Release input stamped that tick: buzzer or shot? Define by host
   tick order; test guest release at clock 0.02 with 150 ms RTT (arrives
   after expiry — shot eaten, possession flips; is that communicated as
   SHOT CLOCK, not silent?).
10. **Chain/queue:** one queued move, overwritten by newer press
    (`queued=k` unconditional), chain max 4, window 1.16 s, `prev` identity
    matters. Guest press spam during a move: last press wins — verify host
    applies same rule to delayed inputs, and queued move doesn't survive
    steal/loose/shotStart (code clears in looseStart/shotStart/endPoss/
    check — verify all paths online, incl. disconnect-reconnect snapshot).
11. **Collision separation** (`gap<.81` pushes both players, amount depends
    on defender stun) runs in sim and moves the *remote* player too.
    Guest prediction will fight host separation → rubber-band when bodies
    touch. Test sustained contact (lock-on defense) at 150 ms: correction
    magnitude, no oscillation/jitter.
12. **Move displacement vs input:** during `move`, dx/dz are scaled
    (.14/.35/.64 factors) plus scripted delta; stepback direction uses
    `sign(off.vx||s)`. Guest analog input during move must replicate
    host result under prediction; vx near 0 at stepback start → sign
    flips on tiny velocity differences between predicted and host state.
    Test stepback from standstill, both roles.

## 4. Input edge cases

- **Stuck keys / focus loss:** `onblur` clears keys and opens menu (solo).
  Online: blur must send neutral input frame immediately, not leave last
  analog/sprint latched on host. Keyup lost while alt-tabbed → player
  runs forever on host. Host-side: input silence > 250 ms decays to
  neutral (spec §9) — verify sprint/hands also decay, and shot hold in
  progress on blur: gather continues to auto-release .99 or cancels?
  (Solo menu-close cancels gather→live; online must define.)
- **Opposing keys** (A+D) cancel in `human()`; keyboard+pad sum then
  normalize by `max(1,hypot)` — combined input can exceed pad-only
  magnitude. Input frame normalization must match host validation clamp
  (magnitude ≤1) or prediction diverges from host clamp.
- **Pad disconnect mid-gather:** `pollPad` opens menu solo; online define:
  shot auto-releases, cancels, or holds? Pad reconnect with different
  index/type (Xbox↔PS glyphs) mid-game; second pad connected (which one
  drives? code picks first active — guest with two pads).
- **Press redundancy duplicates:** same press in 3 consecutive frames must
  fire once (event ID dedupe, §1.8); press arriving after phase changed
  (steal pressed in live, arrives in gather — code gates steal to live
  only) eaten vs buffered — consistent for host/guest.
- **Input flood / forged frames (guest→host):** analog magnitude 10,
  NaN/Infinity, negative seq, seq replay after reconnect, press flood
  >20/s, invalid moveId, shotRelease without shotStart, inputs for the
  host's player ID, oversized message. Host must clamp/drop, never crash
  sim (NaN position poisons everything — `cl()` with NaN returns NaN).
  Fuzz the host input handler. **P0.**
- **Rematch/ready inputs** are press events too: double-tap rematch,
  rematch during countdown, un-ready during countdown (lobby §5 cancels),
  both players toggling ready rapidly — state machine must not double-start
  or start with one ready.

## 5. Connection / session edge cases

- **Join races:** two guests open link simultaneously (one gets slot, other
  gets full/spectate — never both player 1); guest joins during countdown,
  during dead phase, after gameOver; host cancels room while guest is
  mid-handshake; guest joins with stale code after host created a new room
  (same code reused).
- **Duplicate tab:** same player opens link twice — second tab must not
  hijack slot without token; with token it replaces first socket and first
  tab shows "moved to another tab," inputs from zombie tab ignored.
- **ICE/relay failures (privacy P0):** relay allocation fails on one side
  only; TURN credentials expired/quota exhausted mid-match; ICE restart
  after network switch (Wi-Fi→cellular, VPN toggle) must re-relay, never
  fall back direct; verify selected candidate pair relay/relay via
  getStats before showing 🔒, and re-verify after any ICE restart.
  Direct-connect opt-in requires both players' tap — test one-side-only
  opt-in does not connect direct. SDP must contain no host/srflx
  candidates in relay mode (inspect actual offer/answer).
- **Signaling abuse:** room code enumeration, join flood to host peer ID,
  malformed SDP/datachannel messages pre-game. Host must rate-limit and
  survive garbage without crashing the tab.
- **Version skew:** guest on cached old build (static page + share link =
  stale cache is likely). Protocol version in handshake; mismatch →
  "refresh" message, not desync. Test old guest / new host and reverse.
- **Clock sync:** client tick offset estimation under jitter/outliers;
  guest clock set wrong / performance.now drift; snapshot tick going
  backwards after host restart/rematch (tick reset must be epoch-tagged
  or monotonic across rematches).
- **Snapshot starvation:** 500 ms / 2 s / 10 s gaps (relay hiccup):
  interpolation extrapolate ≤150 ms then freeze (spec §4), connection
  indicator, on resume no teleport-snap of local player, events during
  gap (score, phase change) not lost (reliable channel) and not
  double-applied.
- **Host performance:** host at 30 fps / thermal throttle / heavy tab:
  sim dt clamp .064 means host sim runs slow-motion below ~15.6 fps —
  guest experiences slow-mo game, shot clock stretches in real time.
  Define minimum host performance / warning. Guest at low fps: input
  send rate drops; host must not extrapolate guest inputs beyond decay
  window.
- **Display rate variance:** 240 Hz host vs 60 Hz guest — pose/swipe
  extraction to 90 Hz sim must make steal windows identical; regression
  test steal success at matched setups across refresh rates (this is a
  pre-existing solo bug the refactor claims to fix — prove it).

## 6. Presentation / HUD edge cases

- Names: empty, 100-char, emoji, RTL, HTML/script payload (must escape —
  HUD uses innerHTML for strip; name injection is XSS into opponent's
  page). **P1 security.** Duplicate names both players.
- Scoreboard identity: host cyan / guest red on both screens; "YOU" labels
  from local perspective; flash text ("YOUR BALL", "CPU must clear")
  rewritten per-viewer — audit every `$('tip')`/`flash()` string for
  me/cpu assumptions.
- Shot meter: guest meter uses predicted hold + last snapshot contest;
  green zone shown may differ from host's zone at release (contest moved).
  Meter must not promise green the host won't grant — test contested
  release where defender closes during gather.
- Countdown/ready/rematch UI states under disconnect at each step;
  forfeit card shows correct winner/score on both sides; series score
  survives rematch but not room re-create.
- Audio: unlock on first input (autoplay policy) for guest joining via
  link; mute state local only; event-driven sounds (bounce from pose
  dribble wrap is render-side — guest hears bounce synced to visual, not
  host tick; acceptable, verify no double-bounce from snapshot+pose).

## 7. Test matrix (minimum before calling it done)

| Axis | Values |
|---|---|
| RTT / jitter / loss | 0, 50, 150, 300 ms; ±10/±30 ms; 0/2/5% (relay path, not just localhost) |
| Roles | host offense/defense, guest offense/defense (every timing test both ways) |
| Input | keyboard, Xbox pad, PS pad, pad stick-shot, pad disconnect mid-gather |
| Refresh | 60 / 120 / 144 Hz, 30 fps capped, host tab hidden, guest tab hidden |
| Disconnect at | lobby, countdown, live, gather, air, loose, dead, gameOver, rematch-wait |
| Join | link, code, wrong code, full room, duplicate tab, stale build, phone browser (no touch controls — must show needs-keyboard/controller, not a broken game) |
| Abuse | forged inputs (§4), name XSS, code enumeration, press flood, lag-switch (host & guest) |
| Privacy | SDP candidate inspection, getStats relay/relay, relay-down fail-closed, one-sided direct opt-in |

Deterministic harness: record host input trace + RNG seed per match;
replay must reproduce score/phase timeline exactly (catches float/order
nondeterminism in sim extraction). Solo vs CPU regression: same trace,
same outcomes as pre-refactor build for move timings, steal window, shot
meter — extraction must not change the game (spec §10, still binding).

## 8. Acceptance gates

1. §1 decisions written down (authority trust model, host-drop, pause/
   hidden-tab, code length, first possession, spectators, channels).
2. Green-release, block, and steal success rates guest-vs-host within
   noise at 150 ms RTT ±30 ms jitter (measured, not eyeballed).
3. No NaN/crash from fuzzed guest inputs; host sim survives.
4. Relay-only proven by SDP + getStats; relay failure fails closed with
   IP unexposed; 🔒 shown only when verified.
5. Disconnect at every phase in §7 matrix ends in a defined state with a
   visible exit on both screens — no frozen court, no silent desync.
6. Solo CPU mode regression pass; deterministic replay pass.
