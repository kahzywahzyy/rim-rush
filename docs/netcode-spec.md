# Rim Rush — Online Multiplayer Netcode Spec

Source analyzed: `~/workspace/user/files/Rim_Rush.html` (712 KB single file;
~671 KB embedded Three.js, ~51 KB game script, no external requests, no
networking, no persistence). User requirement: **online multiplayer, friends
join from a link** (1v1, replacing the CPU).

---

## 1. What the game actually is today

1v1 streetball at Sunset Park. First to **11**. Shots inside the arc = 1,
outside = 2. **12-second shot clock**. After a change of possession the new
offense must **clear the arc** (6.75 m) before shooting. Loose balls /
rebounds are chased live.

### Game loop (as built)

- `render(now)` via `requestAnimationFrame`; frame `dt` clamped to
  `[0, 0.064]` s.
- Simulation sub-stepped at **90 Hz**: `for (t=dt; t>0; t-=1/90)
  simulation(min(t, 1/90))`. Note the last sub-step can be a partial,
  variable-size step — not a true fixed timestep.
- After simulation, per frame (variable `dt`, not sub-stepped):
  `pose(off)`, `pose(def)`, then `swipeContact(dt)`, camera, HUD, FX, draw.
- **Critical coupling:** the held ball's world position is computed inside
  `pose()` (dribble cycle / dribble-move path / gather / carry lerp), and
  steal contact (`swipeContact`) is tested against the rendered hand
  position vs. ball position, using `oldBall` from the previous frame.
  Gameplay outcomes currently depend on render-frame pose math. This must
  move into the simulation (see §7) or online steal/block timing will
  differ per client framerate.

### Phases

`ready → live ⇄ gather → air → dead → (check | over)`, plus `loose`
(rebound/steal scramble) from `air` (miss/block) or a successful swipe,
back to `live` on recovery. `dead` waits 1.22 s, then either `over`
(score ≥ 11) or `check(def)` — possession flips, positions reset mirrored
by side, clock back to 12.

### State inventory (what must be replicated)

Globals: `off`, `def` (object refs to `me`/`cpu`), `phase`, `clock`,
`elapsed`, `hold`, `flight {start, goal, t, dur, high, make, block,
points}`, `wait`, `chain`, `chainTime`, `prev`, `queued`, `aim`,
`shotSide`, `clearNeeded`, `loose {from, v, t, source}`, `carry {at, t}`,
ball position/rotation.

Per player (`player(id)` + fields added in `check()`): `score, x, z, yaw,
side, vx, vz, cycle, drib, jump, reaching, cd, stun, hands, move {k, dur,
u, s, t, power, dir, start}, energy, follow, fall, grace, fallSide, swipe,
aimPoint, prevPalm, touched`.

Derived/visual only (never replicate): torso/head/leg/arm transforms, rings,
shadows, camera (`cx/cy/cz`, shake), FX bursts, audio, HUD text, combo
label, flash text (send as an event instead).

### Inputs (as built)

- Keyboard: WASD move, Shift sprint (offense/loose) or lock-on slide
  (defense), Q crossover / steal, E behind-back / hands-up (hold),
  F between-legs, R stepback, Space shoot (hold-release) / block jump.
  Esc/P pause, M mute, H print-poster toggle.
- Gamepad: left stick move, RT dash, RB/LB face-up, right-stick flicks for
  dribble moves (incl. Hesi/InOut variants keyboard can't reach except via
  pad), X/□ or stick-down shoot, A/✕ swipe, Y/△ block.
- Dribble moves table: Hesi .39s, InOut .45s, Cross .39s, Behind .49s,
  Between .43s, Stepback .42s, each with a power (displacement) value;
  one queued move while a move is active; chain counter (max 4) for varied
  moves inside a 1.16 s window.
- Defense has a **lock-on assist** in `human()`: holding Shift blends the
  player's input with an automatic slide toward the spot between handler
  and hoop. This is gameplay logic, not input — it must run identically
  for the remote defender (server-side, §7).

### Randomness (as built)

Seeded PRNG (`seed=875`, LCG) is used **only** for scenery/hair — every
load looks identical. All gameplay randomness is unseeded `Math.random()`:
ankle-breaker roll (`tryBreak`, chance capped .48), shot make/miss
(`release()`), miss direction, block deflection, fake-shot defender jump,
and all AI decisions (`defendAI`/`attackAI`). None of this can run on
clients in online play (§2, §8).

### Ball model (as built) — unusually netcode-friendly

- **Held:** purely a function of handler state (dribble phase, move
  progress, gather hold). No free physics.
- **In flight (`air`):** fully parametric and **predetermined at release**:
  `make/block/points` decided in `release()`, ball lerps `start → goal`
  over `dur = .45 + dist*.067` with a parabolic lift. No rim physics.
- **Loose:** simple ballistic sim (gravity 12.8, wall clamps x ±7.22 /
  z −1.21…10.04, floor bounce, drag), recovery = first player within
  .76 m after .25 s while ball below 1.29 m.
- **Dead:** scripted drop animation from `flight.goal`.

Only the loose ball is a real physics object, and it's one sphere with no
player collision. This is about as easy as sports-game netcode gets.

---

## 2. Authoritative server vs peer-to-peer — decision

**Authoritative server. Not peer-to-peer, not host-authoritative.**

Why, specific to this game:

1. **Shot outcome is a dice roll** (`release()`: make probability from
   release error, contest quality, distance; green-zone auto-make unless
   heavily contested). Whoever rolls, wins arguments. A host peer rolling
   their own makes is unverifiable; clients must never roll.
2. **Timing is the skill**: green zone is `zone() ≈ .095–.135 s` of hold
   error, steal contact is a swept hand-vs-ball test, block window is
   `def.jump ∈ (.09, .64)` within 1.26 m. Host advantage (0 ms vs guest
   RTT) would be decisive on every one of these. Server + lag compensation
   (§6) is the only fair arrangement.
3. **Join-from-a-link** means no NAT traversal, no port forwarding, no
   "host must stay in the tab." A relayed P2P (WebRTC + TURN fallback)
   still needs a signaling/relay server, at which point the server might
   as well simulate — the sim is tiny (2 players, 1 ball, 90 Hz).
4. **Cheat surface**: client currently owns score, positions, clock,
   everything. With an authoritative server the client sends *inputs only*
   (§8); with P2P every cheat is trivial and undetectable.

Cost: one small always-on process (Node + `ws`, or a Durable Object /
equivalent room actor). Per-room CPU is negligible; hundreds of rooms per
small instance. Transport: **WebSocket** (ordered, reliable; head-of-line
blocking is a non-issue at this message size/rate). WebRTC data channels
(unreliable mode) are a later optimization only if measured jitter demands
it — do not build for it in v1.

Solo vs CPU stays as-is locally (same sim module, AI as an input producer,
§7) — online is an additional mode, not a replacement.

---

## 3. Tick rates

| Loop | Rate | Notes |
|---|---|---|
| Server simulation | **90 Hz fixed** (`dt = 1/90`) | Matches current sub-step; preserves move durations, steal/block windows, shot timing feel exactly. Fixed accumulator, no partial steps. |
| Client input send | **60 Hz** (every other-ish sim tick; send on change + heartbeat) | Analog stick + button edges. Each input stamped with client tick + sequence. |
| Server snapshot broadcast | **30 Hz** (every 3rd sim tick) | 2 players + ball; ~200–400 B JSON, less binary. 30 Hz + interpolation (§6) is smooth; 60 Hz snapshots are affordable too — start 30, raise if remote motion looks steppy in testing. |
| Client render | display rate (rAF) | Local player predicted at render rate; remote player + loose ball interpolated. |
| Ping/clock sync | 1 Hz | RTT + server-tick offset estimate (§6). |

Bandwidth per player ≈ 60 inputs × ~40 B + 30 snapshots × ~300 B ≈
**< 15 KB/s**. Trivial; JSON is fine for v1, binary packing optional later.

---

## 4. State sync model

**Server simulates everything. Clients send inputs, receive snapshots +
events. No client ever sends position, score, or outcome.**

### Client → server: input frame (60 Hz)

```
{ seq, clientTick, mx, mz,        // analog move, each [-1,1], magnitude ≤1
  sprint, hands,                  // held buttons (bool)
  press: [moveId|steal|jump|shotStart|shotRelease|ready|rematch] }
```

- Keyboard and gamepad both normalize to this frame (pad flicks resolve to
  a moveId client-side — flick *recognition* is input, flick *effect* is
  server). Hesi/InOut remain pad-only, as today.
- `press` events are edge-triggered and also carried redundantly in the
  next 2 input frames (dedupe by `seq`) so a dropped packet can't eat a
  shot release.
- Shot hold duration is **measured by the server** (tick of `shotStart`
  input → tick of `shotRelease` input), never claimed by the client.

### Server → client: snapshot (30 Hz)

```
{ tick, phase, clock, elapsed, hold, aim, clearNeeded,
  offId, chain, chainTime,
  players: [ {x,z,yaw,vx,vz,side,score,drib,jump,reaching,cd,stun,fall,
              grace,hands, move:{k,u,s,t,dir}|null}, ×2 ],
  ball: {mode: held|flight|loose|dead, x,y,z, vx,vy,vz},   // loose only needs v
  flight: {start,goal,t,dur,high,points} | null,            // NOT make/block pre-resolution*
  ackSeq }                                                  // last input seq applied, per recipient
```

\* `make/block` must not be in the snapshot before the ball arrives, or a
modified client knows the outcome early (and could, e.g., pre-position for
the rebound with certainty). Send the flight path; reveal outcome via the
`score`/`loose` event at resolution. (The goal point of a miss leaks a
little — acceptable; alternatively send a goal that is only finalized
mid-flight. Note as known minor leak, fix only if exploited.)

Quantization (if/when binary): positions to cm (int16 over court range),
velocities to cm/s, timers to ticks. Not needed for v1 JSON.

### Server → client: reliable events (immediate, not snapshot-bound)

`check{offId}`, `phaseChange`, `moveStart{playerId,moveId,chain}`,
`ankleBreaker{playerId}`, `shotReleased{playerId,quality:green|early|late,
contest}`, `blocked`, `score{playerId,points,scores}`, `loose{source}`,
`recovered{playerId,changed}`, `cleared`, `shotClockViolation`,
`gameOver{winnerId,scores}`, `flash{text,color}` (or derive client-side
from the above — preferred), `opponentDisconnected`, `opponentReconnected`,
`forfeit`. Events drive sound/FX/HUD exactly where `sound()`/`fxBurst()`/
`flash()` are called today — those calls move out of the sim into event
handlers.

### Client rendering of state

- **Own player:** client-side prediction — run the shared movement code
  (§7) on local inputs immediately; reconcile against snapshot using
  `ackSeq` (replay unacked inputs). Corrections should be cm-scale;
  smooth any residual over ~100 ms, never snap visibly.
- **Remote player + loose ball:** interpolation buffer, render ~100 ms in
  the past (3 snapshots at 30 Hz), extrapolate max 150 ms on starvation,
  then freeze.
- **Held ball:** derived from handler state via the same anchor function
  the server uses (§7) — no separate ball sync while held.
- **Flight ball:** parametric from snapshot `flight` — perfectly smooth
  regardless of snapshot rate.
- **Shot meter:** local prediction for responsiveness (hold starts on local
  press), corrected by snapshot `hold/aim`. Green zone shown is the
  server's `zone()` inputs (contest etc.) as of last snapshot — close
  enough; outcome is server's regardless.

---

## 5. Rooms, lobby codes, join-from-link

- **Create:** host clicks "Play online" → server creates room, returns
  `roomCode` (6 chars, unambiguous alphabet — no 0/O/1/I; e.g. `K7QX2M`)
  and link `https://…/?room=K7QX2M`. Host is player 0.
- **Join:** opening the link (or entering the code) joins as player 1 if a
  slot is free; if full, offer spectate (v2) or "room full" (v1). No
  accounts, no names required — optional display name, sanitized,
  length-capped, defaulting to RUSH/RIVAL.
- **Lobby state:** `waiting → bothReady → countdown(3…2…1) → live`.
  Either player can toggle ready; game starts when both ready. First
  possession: host, or coin flip server-side (recommend flip, shown in
  lobby — removes host advantage complaint). Rematch button after
  `gameOver` resets scores, flips first possession.
- **Room lifetime:** created on demand, destroyed when both leave or after
  10 min empty/idle in lobby. Codes unique among live rooms only; reuse
  after destruction is fine.
- **Reconnect:** server issues each player a reconnect token (random
  128-bit, stored in `sessionStorage`) at join. On socket drop: player
  slot held **30 s**, opponent sees "opponent reconnecting…", game clock
  **pauses** (see §6 — pausing is safe because server is authoritative;
  cap total pause per game, e.g. 2 × 30 s, then forfeit). Reconnect with
  token + code resumes slot, full snapshot sent. Token never in the URL.
- **Disconnect/forfeit:** grace expiry or explicit leave mid-game →
  `forfeit`, remaining player wins (or offered "finish vs CPU" — nice
  touch, AI input producer takes over the slot; cheap once §7 is done).
- **Pause:** local pause (Esc/P, blur auto-pause) **does not exist
  online**. Esc opens a menu (mute, print toggle, forfeit, copy link);
  the game continues. Blur = your problem, same as every online game.
  Only server-side pause is the reconnect grace above.
- **Spectators:** not v1. Design snapshots so a third socket can receive
  them read-only later without protocol change.

---

## 6. Latency compensation

Targets: playable to ~150 ms RTT, graceful to 300 ms.

1. **Clock sync:** client estimates server tick from snapshot `tick` +
   RTT/2 (ping/pong 1 Hz, EMA-smoothed, outlier-rejected). All lag-comp
   math in server ticks.
2. **Local prediction + reconciliation** (§4) hides RTT for own movement —
   the most important feel item, since WASD/stick response is currently
   instant.
3. **Remote interpolation** 100 ms buffer (§4). Remote defender will appear
   ~100 ms + RTT/2 behind true position; compensated by (4).
4. **Server-side rewind for contested actions.** Server keeps a ring
   buffer of both players' positions/states for the last **1 s** (90
   ticks). When a time-critical input arrives — steal press, block jump,
   shot release (contest quality) — evaluate it against the world as the
   acting player saw it: `serverTick − (RTT/2 + interpDelay)`, clamped to
   max **250 ms** rewind. This is what makes steals/blocks/green-release
   contest fair at distance. Outcomes still fully server-decided.
   - Shot timing specifically: hold duration measured server-side between
     the two input arrivals is RTT-symmetric (both delayed equally), so
     green-zone fairness mostly takes care of itself; rewind applies to
     the *contest* component (`quality()` from defender distance/jump/
     hands at release moment as shooter saw it).
   - Ankle-breaker roll: server RNG at move start, using rewound defender
     velocity (the `wrong`-footedness term) — as the attacker saw it.
5. **Input buffering:** server applies each input at its stamped tick if
   within a small window (±3 ticks), else on arrival. Press events never
   dropped for lateness — applied late is better than eaten, within the
   rewind clamp.
6. **Jitter:** interpolation buffer adapts 80–160 ms based on snapshot
   arrival variance. Snapshot loss over WebSocket/TCP manifests as delay,
   not loss; a stall > 500 ms shows a "connection…" indicator, prediction
   continues, reconciliation on resume.
7. **Shot clock / phase timers:** server ticks only. Client displays
   interpolated `clock`; buzzer event is authoritative. No client can
   stall the clock (tab-throttling rAF only hurts the throttled player).

---

## 7. Refactor required (the real work)

The sim is currently entangled with DOM, audio, FX, and render pose.
Extract a **pure simulation module** shared verbatim by server (authority)
and client (prediction):

1. `sim.js`: `createState()`, `step(state, inputs[2], dt, rng) → events[]`.
   No DOM, no Three.js, no `sound/fxBurst/flash/hud` — emits events (§4).
   Fixed `dt = 1/90`.
2. Replace `me`/`cpu` identity checks with `players[0]/players[1]` +
   `offId/defId`. Every `off===me` / `def===cpu` branch (HUD text, AI
   triggers, meter, flash wording) becomes either sim logic keyed on ids
   or client presentation keyed on "is this me."
3. **Input producers** replace `human()`/`defendAI()`/`attackAI()` as sim
   callers: keyboard/pad → input frame; AI → input frame (solo mode and
   disconnect fill-in); network → input frame. The defensive lock-on
   assist moves *into* `step()` (it modifies velocity from state + held
   `sprint` flag), so it applies identically to both online defenders.
4. **Ball anchor + hand position into sim:** port the held-ball path math
   and swipe hand trajectory from `pose()` into pure functions of player
   state (`ballAnchor(state)`, `handPos(player, ball)`), used by sim for
   steal contact and by client pose for rendering. `swipeContact` becomes
   a sim step at 90 Hz (today it's once per render frame — this also fixes
   a framerate-dependent steal window in solo).
5. **RNG:** server-side seeded PRNG per room (seed from `crypto`), all
   gameplay rolls through it. Client prediction never rolls — predicted
   state excludes outcomes (ankle-breaker, make/miss arrive via snapshot/
   event; a predicted dribble move that breaks ankles just gets corrected
   by the `ankleBreaker` event + snapshot).
6. **Pose/camera/HUD/audio/FX** stay client-only, driven by (predicted
   local + interpolated remote) state and events. `pose()` keeps its
   current math; it just reads replicated fields instead of globals.
7. Timers currently in seconds-as-floats (`jump`, `cd`, `stun`, `fall`,
   `grace`, `reaching`, `chainTime`, `hold`, `clock`) — keep floats in
   sim, decrement by fixed `dt`; snapshot as-is. Determinism between
   server and predicting client only needs same code + same inputs, not
   bit-exactness across engines; reconciliation absorbs float drift.

Estimated shape: sim extraction is the bulk of the work; transport/lobby
is small. Do not attempt online on top of the current entangled script.

---

## 8. Anti-cheat basics

Threat model: casual friend-link games. Goal is "modified client can't
win by editing variables," not esports-grade integrity.

- **Inputs only** from clients; server validates every field: analog
  magnitude clamped ≤ 1, press events rate-limited and phase-gated
  (e.g. `shotRelease` ignored unless phase=`gather` and you're offense —
  same guards as today's functions, enforced server-side).
- **Movement caps in sim:** velocity smoothing + speed caps (4.08 / 5.6
  sprint) already in the movement model; server applies them, so
  speed hacks have nothing to grab. Position clamps to court bounds in sim.
- **Cooldowns server-side:** steal `cd` 1.06 s, move durations, chain
  window, jump — all sim state, client can't reset them.
- **Outcomes server-rolled:** make/miss, ankle-breaker, miss direction,
  block deflection, first-possession flip. Client never sees `make`
  before resolution (§4).
- **Timing sanity:** input `seq` monotonic; inputs stamped implausibly far
  in the future/past clamped; press-event flood (> ~20/s) → drop + flag;
  shot hold measured server-side (§4), so a client can't claim a perfect
  release it didn't time. (Aimbots don't exist here — shooting is a
  timing meter; a metronome bot releasing in green is possible in
  principle and out of scope for friend games.)
- **Room security:** codes unguessable enough for casual use (6 chars from
  32-symbol alphabet ≈ 1.07B, plus join rate-limiting per IP); reconnect
  tokens 128-bit random, single-slot, expire with room; display names
  sanitized/escaped; max message size enforced; malformed JSON → drop
  connection after small tolerance.
- **No client trust for:** score, clock, phase, possession, clear-arc
  status, energy — all snapshot-derived on client.
- Out of scope v1: accounts, bans, replay review, input-pattern bot
  detection, encryption beyond TLS (`wss://` required — also avoids
  mixed-content issues when the page is served over HTTPS).

---

## 9. Failure modes & edge cases

- **Tab hidden / rAF throttled:** client stops sending inputs → player
  stands still (server applies last input decayed to neutral after
  250 ms silence). Game continues. No auto-pause.
- **Both players same household / same IP:** fine, rooms are code-keyed.
- **Join link opened twice by same person:** second socket = spectator-
  denied ("room full") unless it presents the reconnect token, in which
  case it replaces the first socket.
- **Server restart:** rooms are in-memory; restart kills live games.
  Acceptable v1 (friend games, short matches); note in UI if connection
  drops irrecoverably. Persisting room state is a v2 concern.
- **Version skew:** client sends `protocolVersion` + build hash at join;
  mismatch → "refresh to update" instead of desync weirdness.
- **Clock/clock-display disagreement at buzzer:** event wins; client
  flashes SHOT CLOCK on event, not on local timer hitting 0.

---

## 10. Testing checklist (before calling it done)

- Two browsers (one incognito) full game to 11 via link; rematch; forfeit.
- Artificial latency (devtools / proxy): 50 / 150 / 300 ms RTT, ±30 ms
  jitter, 2% loss — steals, blocks, green releases still feel fair;
  no rubber-banding of local player.
- Disconnect mid-`gather`, mid-`loose`, mid-`air`; reconnect within grace;
  grace expiry → forfeit; pause-cap enforced.
- Cheat probes: send forged position/score/phase messages (ignored),
  analog magnitude 10 (clamped), press flood (rate-limited), early
  `shotRelease` spam (phase-gated).
- Solo vs CPU regression: same feel after sim extraction (move timings,
  steal window, shot meter) — extraction must not change the game.
- Phone browser join via link (touch controls are out of scope unless
  separately requested — today there are none; keyboard/pad only. Flag:
  a friend opening the link on a phone currently cannot play. Decide
  explicitly whether v1 adds touch input or shows "needs keyboard/
  controller.")

---

## 11. Open decisions for Jonathan / builder

1. **Hosting:** where does the room server live (same place the page is
   hosted, if it supports WebSocket processes / Durable Objects)? This
   decides implementation shape, not protocol.
2. **Touch controls** for phone joiners — in or out of v1 (§10).
3. **First possession:** coin flip (recommended) vs host ball.
4. **Disconnect fill-in:** forfeit immediately after grace, or CPU takes
   over the slot so the game can finish.
5. Spectators / public matchmaking: explicitly not v1 unless requested.
