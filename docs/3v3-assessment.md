# Rim Rush — 3v3 Mode Feasibility Assessment

Worker assessment, 2026-12-18. Scope: sim / netcode / AI teammates.
**No stamina meter** — explicitly excluded by Jonathan; nothing below adds
fatigue, energy, or sprint rationing. Sprint stays free and unlimited.

Grounded in the shipped code: `sim.js` (640 lines, pure deterministic,
90 Hz, 35/35 tests), `input-sync.js`, `netcode-spec.md`, `fairness.md`,
`spectator.md`, `perf.md`, `qa-netcode.md`.

## Verdict up front

**Feasible, and the right next mode — but it is a sim refactor, not a
settings toggle.** The current sim is hardwired 1v1 at its core:
`players: [blankPlayer(0), blankPlayer(1)]`, a single ball-handler
(`offId`), and a single defender derived as `def = players[1 - offId]`.
Almost every gameplay function assumes exactly one opponent. 3v3 means
generalizing "the defender" into "the defending team" everywhere that
matters: contest, steal, block, ankle-breaker, lock-on, collision,
rebounding, and check-ball positioning.

Recommended shape for v1 (see §6 for phasing):

> **2 humans + 4 AI** — Jonathan + 2 AI teammates vs friend + 2 AI
> teammates, host-authoritative, same P2P/direct-connect transport as
> 1v1. Solo 3v3 (1 human + 2 AI vs 3 AI) falls out of the same code
> for free. **6-human 3v3 is v2** — the netcode supports it, but lobby,
> disconnect, and fairness surface area triple; don't block the mode on it.

The single biggest gameplay addition is not the extra bodies — it's
**passing**. Without a pass, 3v3 is 1v1 with four mannequins. Passing
is a new input, a new sim phase, a new AI decision, and the reason
teammates exist. Budget for it as the headline feature.

---

## 1. What the current sim assumes (and where)

Measured, not guessed — from `sim.js` as shipped:

| Assumption | Where | 3v3 impact |
|---|---|---|
| Exactly 2 players | `createState`: `players:[blankPlayer(0),blankPlayer(1)]`; `step` loops `id<2` | Generalize to N=6, team-tagged |
| One handler, one defender | `offId`, `def() = players[1-offId]` | Handler stays singular (one ball); defender becomes a set of 3 |
| Score lives on the player | `off(s).score += point`, win check `off(s).score>=11` | Score must move to team; win target becomes settings-driven anyway |
| Possession flips to "the other" | `check(s, 1-offId)` after a score | Next possession = other *team*, handler chosen by inbound/check rule |
| Contest = nearest defender's geometry | `quality()` uses single `def` distance/front/hands | Contest = max over 3 defenders, help-defense weighted |
| Steal = the defender swipes | `steal()` gated `id===offId` reject; `swipeContact` uses `def(s)` palm | Any of 3 defenders can swipe; contact test per reaching defender |
| Block = the defender jumps | `release()` block check on single `def` | Any defender in range/airborne can block |
| Ankle-breaker fells the defender | `tryBreak` on `def(s)` | Fells the *primary* (on-ball) defender only — help stays up |
| Lock-on assist targets handler | `applyMovement` defender branch steers to `off(s)` | Only on-ball defender gets lock-on; off-ball humans move free |
| Collision = one pair separation | end of `step`, `gap<.81` handler vs defender | All-pairs separation (15 pairs at 6 players — trivial cost) |
| Loose ball: 2 chasers, tie-break | `chase()`, `enterTick:[null,null]` | 6 chasers; tie-break logic already generalizes (earlier entry wins) |
| Check-ball spots for 2 | `check()` places handler + defender | 6 spots: handler top, wings/corners, defenders matched |
| AI is one brain for player 1 | `aiInput()` reads `players[1]` vs `players[0]`, `s.ai` singleton | Per-AI brain state ×4–5, role-based (see §4) |
| Clear-the-arc on change of possession | `clearNeeded` on handler | Team rule: ball must clear arc after defensive rebound/steal — handler-based check still works |
| Shot clock 12 s, first to 11 | literals in `createState`/`check`/`step` | Already becoming settings (custom shot clock / points to win) — 3v3 should consume the same settings object, defaults maybe 14 s / 21 for 3v3 |

What does **not** need to change: ball anchor/dribble math, move table
and chains, gather/release timing and green zone, parametric flight,
loose-ball physics, deterministic RNG, snapshot/hash machinery (they
already iterate `s.players`), input frame shape (per-human, unchanged),
press types (plus one new `pass` press).

Sim cost is a non-issue: measured 9,000 ticks of the 2-player sim in
~11 ms in Node. Even at 5× the per-tick work, 90 Hz × 6 players is
noise. The cost is correctness and feel, not CPU.

## 2. Sim refactor — the actual work

### 2.1 State model

```js
players: [6 × blankPlayer(id)] each with team: 0|1, role/home spot
teams: [{score}, {score}]
offId: handler id (unchanged concept)
possessionTeam: team of handler (derived, but store for clarity)
settings: { pointsToWin, shotClock, mode:'1v1'|'3v3' }
```

Keep 1v1 as `mode:'1v1'` with 2 players through the **same** generalized
code path — one sim, two configurations. Two parallel sims would fork
fairness fixes forever. The 35 existing tests must pass unchanged in
1v1 config; that's the regression gate.

### 2.2 Function-by-function

- **`def(s)` → `defenders(s)` / `onBallDefender(s)`**: primary defender
  = nearest defending-team player to handler (recomputed per tick, or
  assigned by matchup and switched on screens — nearest is simpler and
  streetball-honest for v1). Ankle-breaker, lock-on, and swipe-aim use
  primary; contest/block/steal consider all three.
- **`quality()` contest**: `max` over defenders of the current formula,
  with help defenders (not primary) scaled ~0.7 so driving into help
  matters but a distant wing doesn't contest a layup. Green-zone math
  unchanged downstream.
- **`steal()` / `swipeContact()`**: gate becomes "not handler's team";
  contact test loops reaching defenders (max 3, each with own
  `aimPoint/prevPalm` — already per-player fields). Double-swipe
  cooldowns already per-player. Fouls: none exist in 1v1, none added —
  reaching spam is already punished by `cd 1.06` + whiff stun.
- **`release()` block**: any defender airborne, in range, contest
  threshold — take the best. Blocked-ball loose start unchanged.
- **`tryBreak()`**: primary defender only. Felling help defenders too
  would make every crossover a team wipe.
- **Collision**: all-pairs positional separation, same `.81` radius,
  handler-vs-defender asymmetry (`.24/.81` split) only for the primary
  pair; other pairs split 50/50. 15 pairs/tick is nothing. Screens
  emerge naturally from bodies being solid — no screen mechanic needed
  in v1, AI can set incidental picks by standing in lanes.
- **`check()` positioning**: handler top of arc, teammates wing/corner,
  defenders between their matchup and the rim. After a made basket,
  other team checks it up (streetball make-it-take-it is a settings
  candidate later; v1 alternate possession like 1v1).
- **`recovered()` / clear rule**: unchanged logic, `changed` = team
  changed. Clear-the-arc applies to the recovering team.
- **Rebounding**: loose-ball chase already supports N chasers. Add
  box-out-lite: AI defenders prioritize rim-side position on shot
  release (AI behavior, §4 — no new sim physics).
- **Yaw facing**: handler faces rim; primary defender faces handler;
  off-ball players face ball (or their matchup when close). Render-only
  concern except swipe aim, which is primary-only.

### 2.3 Passing — the new mechanic (headline)

- **Input**: one new press type `pass`, aimed by movement stick
  direction (pass to teammate nearest the stick angle; neutral stick =
  nearest open teammate). Keyboard: one key (e.g. `C`/`V` — builder
  picks, must not collide with Q/E/F/R/Space/Shift). Pad: one face/
  shoulder button, glyph per controller-support.md table. Touch: one
  more button in the arc cluster, relabels by possession like the rest.
- **Sim**: new phase `pass` (or flight-variant): ball travels handler →
  receiver over distance-scaled time (~0.25–0.45 s), receiver becomes
  `offId` on catch with a short catch/carry blend (reuse `carry`).
  During flight: shot clock keeps running, handler's teammates relocate,
  defenders rotate. **Interception**: defender whose body crosses the
  pass lane within radius during flight steals it (deterministic
  segment test, same family as swipeContact) — passing into traffic
  must be punishable or offense is free. Lead the receiver slightly if
  moving; pass speed capped so cross-court passes are risky.
- **No pass-back cheese**: after passing, ex-handler is a normal
  off-ball player; immediate re-pass allowed (real basketball), but
  catch has a brief gather so ping-pong doesn't beat the clock for free.
- **AI passing** (§4) and **human→AI / AI→human** both go through the
  identical press path — AI teammates are input producers, exactly like
  solo CPU today. That preserves determinism and shadow-sim fairness.

### 2.4 Court, camera, spacing

- Current court bounds: x ±7.08, z −1.06…9.88, arc 6.75. Six bodies on
  a 1v1 court will be crowded but streetball-crowded is arguably the
  aesthetic. Options: (a) ship on same court, tune spacing spots;
  (b) widen x to ~±8.5 and deepen z for 3v3 only. Recommendation:
  **same court v1**, widen only if playtest says it's a mosh pit —
  court geometry is baked into scenery batching, arc math, and clear
  rule; changing it is a render+sim project of its own.
- Camera: current framing follows 1v1 action. 3v3 needs a wider/
  higher broadcast framing that keeps all six + rim readable, slight
  ball-follow pan. Spectator broadcast camera work (spectator.md)
  partially overlaps — reuse.
- Player rigs: ~70 meshes/player unmerged (perf.md) × 6 = ~420 draw
  calls before world/net. **The perf merges (net 72→1, player ≤25
  each) become mandatory, not optional, for 3v3**: 6×25=150 + world
  still busts the ≤120 budget; target ≤15/player merged rigid parts
  (hair/shoes/face) → 90 + ~35 world/FX ≈ 125, governor covers the
  rest. Halftone governor already specified. This is the main render
  risk on phones.

## 3. Netcode

Current: host-authoritative, guest inputs-only at 60 Hz, snapshots
30 Hz, symmetric host input delay, commit-reveal seed, guest shadow
sim, direct-connect trusted-friends (relay dead — fix-relay.md),
spectators cap 8 at 15 Hz.

### 3.1 2 humans + 4 AI (recommended v1) — almost free

- Transport, lobby, room code, direct-connect consent: **unchanged**.
  Still one guest channel. AI teammates run inside host sim as input
  producers; guest never sends or receives AI inputs.
- Snapshot size: measured 877 B JSON for 2 players (259 B/player).
  6 players ≈ 1.9 KB/snapshot → ~57 KB/s at 30 Hz JSON to the guest,
  vs ~26 KB/s today. Fine on home broadband direct-connect; noticeable
  but acceptable. Spectators at 15 Hz: ~28 KB/s each × 8 ≈ 230 KB/s
  host upload — **spectator cap should drop to ~4 in 3v3** or snapshot
  encoding gets fixed first (below).
- Snapshot encoding debt: JSON with full float precision is wasteful.
  A compact binary/delta encoding (quantized positions, changed-fields)
  cuts this 4–8× and helps 1v1 too. Not required for 2-human 3v3;
  required before 6-human or spectator-heavy 3v3. Flag as its own task.
- Prediction: guest predicts own player only (as today); AI teammates
  and opponents interpolate from snapshots. Own-team AI lagging 100 ms
  visually is fine — they're not under guest control.
- Fairness: shadow sim still works (guest replays seed + both human
  input logs; AI is deterministic from seed). Hash includes all 6
  players automatically (`hashState` flatMaps players). Symmetric
  delay unchanged. AI quality must be identical for both teams — same
  brain, same parameters, mirrored roles; any difficulty setting
  applies to both teams' AI equally online.
- Disconnect: guest drops → their 2 AI teammates keep playing, guest's
  player AI-takes-over during grace (better than 1v1 freeze), forfeit
  rules unchanged after grace. Host drops → court closes, as today.

### 3.2 6 humans (v2) — supported, not free

- Star topology: host + 5 guest channels. Inputs 5×60 Hz small frames
  in; snapshots 30 Hz × 5 out ≈ 285 KB/s host upload JSON (~70 KB/s
  encoded). Feasible on broadband, rude on weak Wi-Fi — encoding fix
  first.
- Lobby becomes real work: team slots, ready-up ×6, host assigns/
  balances teams, late join = spectator/next-up (existing queue),
  per-player disconnect/AI takeover, rematch with team shuffle.
- Fairness: symmetric delay per-guest (each guest's RTT differs; host
  delays own inputs by worst/median guest RTT — pick median, cap
  150 ms, document it). Shadow sim per guest still works. Commit-
  reveal seed becomes 6-way (hash of all commitments — same scheme).
- IP privacy: direct-connect means host IP visible to 5 people and
  each guest's IP visible to host (guests don't see each other in star
  topology — keep it that way, never mesh). Consent copy must say so.
- Verdict: architect v1 so player→channel mapping is a table, not
  hardcoded guest=1, and 6-human becomes a lobby project instead of a
  netcode rewrite.

## 4. AI teammates (and opponents)

Current AI (`aiInput`): single brain, defend (track handler, hands up,
timed jump/steal) / attack (clear arc, dribble moves, shoot on timer),
`_direct` exact-velocity steering, deterministic from sim RNG.

3v3 needs **role-based team AI**, still as input producers:

- **Per-AI state**: replace `s.ai` singleton with `ai[id]` brains
  (think timers, matchup assignment, reaction). All rolls through
  `rngNext` — determinism and shadow-sim preserved.
- **Offense (AI handler)**: current attack brain + pass decision:
  drive if lane open, pass if help defender commits / teammate open /
  clock low, shoot on quality. Simple utility scoring per option,
  evaluated on think ticks (~10 Hz), not per-tick.
- **Offense (AI off-ball)**: spacing spots (wing/corner/top), relocate
  on drive (drift to open window), cut occasionally when defender
  ball-watches, crash boards on shot. Must not stand in handler's lane.
- **Defense (AI on-ball)**: current defend brain, unchanged.
- **Defense (AI off-ball)**: guard matchup, help-and-recover: sag
  toward drive, close out on pass, box out on shot. This is what makes
  passing necessary and driving punishable.
- **Human's AI teammates** must feel like help, not ball-hogs: bias
  AI handler to pass back to the human, take open shots only, never
  freeze the human out. Opponent AI same brain, same bias toward
  *their* human. Symmetry keeps it fair; bias keeps it fun.
- **Difficulty**: reaction time, steal/jump probability, shot quality
  thresholds, pass vision — one parameter set, settings-exposed later.
  Solo CPU `.72` break-odds fudge stays solo-1v1-only; 3v3 AI uses
  honest odds both teams.
- **Cost**: 4–5 brains × think-tick utility eval — trivial. The cost
  is tuning: spacing/help/closeout constants need playtest iteration
  on Jonathan's PC. Expect 2–3 tuning passes; expose constants in one
  table.

Biggest AI risk is not intelligence, it's **traffic**: six bodies,
solid collision, small court. AI spacing discipline (home spots,
lane avoidance, separation steering) matters more than cleverness.

## 5. Rules/settings integration

- Consume the settings menu being built: `pointsToWin`, `shotClock`
  apply to both modes; suggest 3v3 defaults 21 points / 14 s clock
  (more possessions, more players to involve) — Jonathan's call.
- Scoring stays 1s/2s (streetball). Team score on HUD, scorer name
  flash per basket.
- Make-it-take-it vs alternate possession: settings candidate, v1
  alternate (matches 1v1).
- **No stamina** (explicit): no fatigue on sprint, defense, or shot
  quality. Do not smuggle it in as "recovery" or cooldown creep.
- Mode select in lobby: 1v1 / 3v3, team preview with AI names/colors,
  jersey colors per team (cyan/red identity already exists — extend
  shades per player so teammates read as a team).

## 6. Phasing & effort estimate

| Phase | Work | Size |
|---|---|---|
| A. Sim generalization | N players, teams, defender set, contest/steal/block/break rework, collision all-pairs, check spots, team score; 1v1 tests green | M — the core refactor, ~40% of sim.js touched |
| B. Passing | press, phase, interception, catch, HUD/touch/pad bindings | M — new mechanic, needs feel tuning |
| C. Team AI | per-AI brains, spacing, help/closeout, pass decisions, human-bias | M–L — mostly tuning iterations |
| D. Render/camera | 6 rigs, team colors, wider camera, player mesh merges (perf P0 becomes blocking) | M |
| E. Net/lobby (2-human) | mode select, snapshot size, spectator cap 4 in 3v3, AI takeover on disconnect | S — transport unchanged |
| F. QA | determinism/shadow/hash with AI, fairness both teams, join matrix re-run, phone perf | M |

Total: a multi-builder wave, comparable to the original multiplayer
build. **Not** a same-night add-on. Solo 3v3 (vs 3 AI) can ship first
as the tuning sandbox before online 3v3 — same sim, no netcode risk,
and it playtests AI/spacing/passing where iteration is cheapest.

## 7. Risks / honest gaps

- **Feel**: 1v1 Rim Rush is a duel — moves, chains, ankle-breakers.
  3v3 dilutes that; if AI help defense is too good, driving dies; too
  weak, teammates are decoration. Tuning decides whether the mode is
  fun. No spec settles this — Jonathan playtest does.
- **Court crowding** on 1v1 geometry (see §2.4) — may force court
  widening after first playtest.
- **Phone perf**: 6 rigs + halftone. Mesh merges + governor are
  prerequisites, and sign-off is a real phone, not sandbox.
- **Snapshot bandwidth** JSON at 6 players — fine for 2 humans,
  spectator cap must drop or encoding fixed.
- **AI determinism**: every AI roll through sim RNG, no `Math.random`,
  no wall-clock — one leak breaks shadow-sim fairness silently. Add a
  grep gate + determinism test with 4 AI (same seed+inputs → same hash).
- This assessment is code-grounded but **nothing was prototyped**;
  estimates are relative, and Phase A touching 40% of sim.js means
  regression risk to shipped 1v1 — mitigated by keeping 1v1 as a
  config of the same sim with the 35-test suite as gate.

## Recommendation

Green-light as the next major mode after settings + join fix ship.
Order: **A+B+C solo 3v3 first** (tuning sandbox, Jonathan playtests
feel/spacing/passing), then D+E online 2-human 3v3, 6-human only if
the mode proves fun and encoding debt is paid. No stamina anywhere.
