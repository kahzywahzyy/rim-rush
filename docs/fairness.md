# Rim Rush — Fairness: Anti-Cheat & Host-Advantage Mitigation (P2P)

Companion to `netcode-spec.md` (which recommended an authoritative server),
`lobby-ux.md`, and `ip-privacy-turn.md`. Jonathan chose **peer-to-peer with a
shareable link**, relay-only (TURN) so opponents never see each other's IP.
This spec adapts the netcode design to **host-authoritative P2P** and is
honest about what that can and cannot guarantee.

---

## 0. The honest headline

In pure P2P there is **no arrangement where a determined host cannot cheat**.
The host's browser runs the simulation; whoever runs the sim can edit it.
No protocol trick changes that — commit-reveal, shadow sims, and hash
chains make cheating **detectable and provable after the fact**, not
impossible. For friend-link games that is the right target:

1. **Casual cheating is impossible** — editing variables in devtools does
   nothing useful because outcomes are derived from a shared seed + input
   log both sides hold (§3).
2. **Determined cheating is caught** — guest shadow-simulation flags any
   snapshot that doesn't follow from the agreed inputs (§4), and the game
   says so plainly instead of silently accepting it.
3. **Host timing advantage is neutralized by construction** — symmetric
   input delay + rewind (§2), so honest hosts gain nothing from 0 ms ping.
4. **Guest cheating is prevented outright** — guest sends inputs only;
   host validates everything (§5). The asymmetry is one-directional and
   the UI should not pretend otherwise.

If Rim Rush ever gets ranked play or strangers, this whole document is
superseded by the authoritative-server design in `netcode-spec.md` §2.
Do not market P2P mode as cheat-proof. Label in lobby: *"Host runs the
game. Fair-play checks on."*

---

## 1. Threat model

| Threat | Who | Realistic? | Answer |
|---|---|---|---|
| Edit score/position/clock in console | either | yes, trivial today | inputs-only guest (§5); host edits caught by shadow sim (§4) |
| Host rolls own makes / ankle-breakers | host | the big one — shot outcome is a dice roll | commit-reveal shared seed, deterministic PRNG, rolls derivable by guest (§3) |
| Host 0 ms vs guest RTT on timing windows | honest host | **always present** | symmetric delay + rewind (§2) |
| Guest speedhack / teleport / no-cooldown | guest | yes | host sim caps + validation (§5) |
| Guest perfect-release bot (metronome) | guest | possible in principle | out of scope v1 (friend games); input-pattern flag §5.4 |
| Host delays guest inputs selectively (lag switch) | host | possible | input timestamping + arrival audit (§4.3); detectable, not preventable |
| Host reads guest inputs early / input peeking | host | inherent — host receives inputs before simulating | symmetric delay means host's own input is also committed before guest's is applied (§2.3) |
| Replay / impersonation via room code | third party | low | code entropy + join lock once game starts (§5.3) |
| IP exposure via ICE candidates | either | solved separately | relay-only TURN, fail closed (`ip-privacy-turn.md`) |

Out of scope: accounts, bans, kernel anti-cheat, ranked integrity,
spectator cheating (spectators get delayed snapshots, §6).

---

## 2. Host-advantage mitigation (the timing problem)

### 2.1 Why it matters here, in numbers

Rim Rush's skill windows are smaller than a typical guest RTT:

- **Green release zone:** `zone() ≈ 0.095–0.135 s` of hold error.
- **Block window:** defender `jump ∈ (0.09, 0.64)` within 1.26 m.
- **Steal:** swept hand-vs-ball contact, cooldown 1.06 s.
- **Shot clock:** 12 s, buzzer decided by sim tick.

Guest path: input → TURN relay → host sim → snapshot → relay → guest
render, plus ~100 ms interpolation buffer. Even a good relayed connection
is 40–120 ms RTT. Unmitigated, the host sees the guest's dribble move,
reacts, and has the steal evaluated **before the guest's screen shows the
move finishing**. On green-zone timing the host is playing a different,
easier game. This must be engineered out, not tuned around.

### 2.2 Symmetric input delay (primary mechanism)

**The host's own inputs are delayed by the same amount the guest's are.**

- Host measures guest RTT continuously (ping/pong over the data channel,
  1 Hz, EMA + outlier rejection — same clock-sync as netcode-spec §6).
- Host input delay `D = clamp(RTT/2 + interpBuffer, 30 ms, 150 ms)`,
  where `interpBuffer` is the guest's current interpolation delay
  (80–160 ms adaptive). `D` updates at most once per second and only
  between possessions — never mid-`gather`/`air`, so the meter feel
  doesn't shift under a shooter.
- Host inputs enter a timestamped queue and are applied to the sim at
  `pressTime + D`. Guest inputs are applied on arrival (they have already
  spent ~RTT/2 in transit) but **timestamped by guest send-tick** for
  rewind evaluation (§2.4).
- Host local prediction still renders movement instantly (responsiveness),
  but the authoritative sim — the one that decides steals, blocks,
  contests — sees both players' inputs at equivalent age. Prediction
  reconciliation absorbs the difference exactly as it does for the guest.
- Cap honesty: above ~300 ms RTT, `D` clamps at 150 ms and residual host
  advantage returns. Lobby shows connection quality (ping both ways)
  before ready-up so nobody starts a laggy game blind. Above 300 ms
  sustained, show *"connection too laggy for fair play"* — warn, don't block.

Effect: host reaction advantage ≈ 0 by construction. Both players are
effectively playing at guest latency. This is the standard fighting-game
answer (delay-based netcode fairness) adapted to host-authoritative sim.

### 2.3 Input commitment (anti-peeking)

Because host inputs sit in a delay queue, add commitment so the host
cannot peek at the guest's press and then choose their own:

- Every input frame from **both** sides carries `seq` + a rolling hash
  chain: `H_n = hash(H_{n-1} ‖ frame_n)`. Host sends its input hashes to
  the guest in each snapshot batch (hashes only, not frames — guest
  doesn't need host inputs in real time, shadow sim gets them in the log,
  §4).
- A host who changes a queued input after seeing the guest's press breaks
  the chain the guest already holds. Detectable, provable, cheap.
- Guest frames are hash-chained the same way, so the guest can't later
  dispute what they sent (matters for §4 dispute display).

### 2.4 Rewind for contested actions (both directions)

Keep the netcode-spec §6 ring buffer (1 s of states at 90 Hz) on the host.
Steal press, block jump, and shot-release contest quality are evaluated
against the world **as the acting player saw it**:

- Guest action: rewind `RTT/2 + interpBuffer`, clamp 250 ms.
- Host action: rewind `D` (the symmetric delay) — same formula, same
  clamp. Identical code path for both players; no host special case.
- Shot hold duration: measured between `shotStart`/`shotRelease` arrival
  ticks for guest (RTT-symmetric, self-correcting) and between queued
  apply-ticks for host (delay-symmetric). Green-zone fairness holds for
  both without trusting either client's claimed timing.
- Ankle-breaker: rolled from shared PRNG (§3) using rewound defender
  velocity, whichever side attacks.

### 2.5 Structural fairness (free wins, take them)

- **First possession:** coin flip from shared seed (§3), shown in lobby.
  Never host ball by default. Rematch alternates first possession.
- **Host alternation on rematch:** offer "swap host" in rematch flow —
  guest becomes host for game 2 (new room code/link generated, one tap
  each). Even with §2.2, alternating kills any residual-advantage
  argument across a series. Series score persists across the swap.
- **Identical sim code both sides:** extracted pure `sim.js`
  (netcode-spec §7) — same movement caps, lock-on assist inside sim,
  steal contact at 90 Hz in sim (not render pose). Host framerate must
  not change steal windows; fixed `dt = 1/90` accumulator on host,
  tab-throttling pauses host sim = pauses game for both (show
  "host tab inactive" to guest; §6).
- **No host-only information:** snapshots to guest withhold
  `flight.make/block` until resolution (netcode-spec §4). Host obviously
  knows — host UI must not render outcome early either (no early flash,
  no meter color leak). Same presentation rules both screens.
- **Relay latency is symmetric-ish:** relay-only TURN adds the same path
  to both directions; region choice affects both players equally. IP
  privacy does not create a fairness asymmetry worth compensating beyond
  §2.2's measured-RTT approach, which already includes relay time.

---

## 3. Shared-seed RNG: nobody rolls their own dice

Shot make/miss, ankle-breaker, miss direction, block deflection, coin
flip — every gameplay roll derives from a seed **neither player chose
alone**, revealed only after both committed.

### 3.1 Commit-reveal handshake (lobby, before ready-up completes)

1. Each side generates a random 128-bit `secret` (`crypto.getRandomValues`).
2. Each sends `commit = SHA-256(secret ‖ roomCode)` to the other.
3. Only after both commits received, each reveals `secret`. Verify
   against commit; mismatch or timeout → abort to lobby with plain error.
4. `gameSeed = SHA-256(hostSecret ‖ guestSecret ‖ roomCode)`.
   Rematch: fresh secrets, fresh seed. Never reuse.

Neither side can bias the seed: changing your secret after seeing the
other's reveal breaks your commit; choosing it beforehand gains nothing
because the other half is unknown.

### 3.2 Deterministic roll stream

- PRNG: small deterministic generator (e.g. mulberry32 / sfc32) seeded
  from `gameSeed`. **All** gameplay randomness in sim goes through it —
  replace every `Math.random()` in gameplay paths (netcode-spec §1
  inventory). Scenery PRNG untouched.
- Rolls are consumed in sim-tick order inside `step()`. Because sim is
  deterministic given (seed, input log), the guest shadow sim (§4)
  reproduces every roll exactly. A host who "re-rolls" a miss produces a
  snapshot the shadow sim cannot reproduce → flagged.
- Roll outcomes are never sent pre-resolution (§2.5); guest derives them
  in shadow sim at the same tick the host does, but guest **UI** reveals
  on the resolution event like everyone else. (A modified guest client
  could peek at its own shadow sim — that only tells them make/miss a
  fraction early for rebound positioning. Acceptable v1; note as known
  minor leak, same class as flight-goal leak in netcode-spec §4.)

### 3.3 What this does not fix

Seed fairness ≠ input fairness. Host can still (in theory) feed the sim
different guest inputs than the guest sent. That's what §4 catches.

---

## 4. Guest shadow simulation & dispute evidence

### 4.1 Shadow sim

Guest runs the identical `sim.js` locally, fed by:

- own inputs (known exactly),
- host inputs (sent in snapshot batches — small: 60 Hz × ~40 B, or
  batched at snapshot rate with press edges; bandwidth trivial),
- `gameSeed` (§3).

Guest shadow state should track host snapshots within float tolerance
(positions ±2 cm, timers ±1 tick, score/phase exact). Divergence beyond
tolerance for >0.5 s, or any score/phase/possession mismatch, raises a
**fair-play flag**: game pauses at next dead ball, both screens show
*"Fair-play check failed — game states don't match."* with options
[Resume anyway] [End game] [Download log]. Never silently continue,
never accuse in UI copy beyond the factual mismatch (could be a bug —
and during development, usually will be).

### 4.2 Input log as evidence

Both sides keep the full match log: seed commits/reveals, both input
streams with hash chains (§2.3), snapshot hashes every second
(`hash(state)` from host, compared against shadow). Log is small
(<1 MB/game). Downloadable from pause menu / game-over screen. Anyone
with the log + `sim.js` can replay and verify every roll and score.
This is the P2P substitute for a server's authority: **replayable proof**.

### 4.3 Lag-switch / selective-delay detection

Host delaying guest inputs (or snapshots) to gain reaction time:

- Guest input frames carry send-tick; host snapshots carry
  `lastGuestSeqApplied` + host tick. Guest computes applied-input age
  distribution; sustained age ≫ RTT/2 + jitter budget, or age spikes
  correlated with host defensive actions, logs a flag in the match log
  and shows guest a subtle *"connection unstable"* indicator.
- Honest limit: indistinguishable from genuine network jitter in the
  small. This is evidence for the log, not an auto-forfeit trigger.
  Symmetric delay (§2.2) already removes most of the profit: delaying
  guest inputs also delays the world the host's queued inputs act on.

### 4.4 Host disconnect = game over (no migration v1)

Host leaving kills the sim. Guest gets "host left" + log download +
series score as-is. Host migration (guest promotes shadow sim to
authority) is technically feasible *because* the shadow sim exists —
flag as v2, do not build v1. Reconnect grace (lobby-ux: 60 s) applies
to guest drops; host drop grace is pointless without migration, so
host-drop = immediate end after 10 s reconnect window to same room.

---

## 5. Guest-side anti-cheat (host-enforced, fully preventable)

Everything from netcode-spec §8 applies, enforced by host sim:

1. **Inputs only.** Guest never sends position/score/outcome. Host
   validates: analog magnitude ≤ 1 (clamp), press rate ≤ ~20/s,
   phase-gating (`shotRelease` only in `gather` as offense, steal only
   on defense with `cd` expired, etc. — same guards as solo functions,
   enforced in sim).
2. **Sim caps:** speed 4.08 / sprint 5.6, court clamps, move durations,
   chain window 1.16 s, steal `cd` 1.06 s, jump/stun/fall timers — all
   host sim state. Guest client edits change nothing the host simulates.
3. **Timing sanity:** input `seq` monotonic, hash chain intact (§2.3),
   send-tick within plausible window of arrival (clamp, don't trust),
   hold duration measured host-side. Press flood → drop frames + flag;
   malformed message → drop connection after small tolerance.
4. **Bot/metronome:** perfect-green release every time is statistically
   visible in the log (hold-error distribution). v1: log it, no action.
   Friend games self-police; do not build detection theater.
5. **Room security:** 4-char lobby code is for humans; the actual join
   secret is the full invite link token (≥128-bit in URL fragment —
   fragments don't hit servers/logs). Code-only join rate-limited;
   room locks to 2 players + spectators once game starts; reconnect
   token per lobby-ux spec, single-slot, expires with room. Display
   names sanitized/length-capped. Max message size enforced both sides.
6. **Version check:** protocol version + build hash in handshake;
   mismatch → "refresh to update," never a desync mystery. Shadow sim
   (§4) makes version skew loud anyway — catch it in lobby instead.

Host-side equivalents of 1–3 are exactly what §3+§4 make verifiable
rather than preventable. Say so in any fairness UI copy.

---

## 6. Edge cases

- **Spectators:** receive snapshots delayed ≥5 s, no input channel, no
  seed secrets until game over (else spectator relays rolls to a player).
  Spectator count shown (lobby-ux). Shadow-sim verification available to
  spectators post-game from the log.
- **Host tab hidden/throttled:** host sim stalls → both freeze. Guest
  sees "waiting for host…" after 1 s snapshot silence; 10 s → host-drop
  path (§4.4). Host blur auto-pause does not exist online (lobby-ux);
  throttling is the host hurting both equally, log shows it.
- **Guest tab hidden:** inputs stop → host decays guest input to neutral
  after 250 ms silence (netcode-spec §9). Game continues. Guest's problem.
- **Clock/buzzer disputes:** host sim tick decides; guest shadow sim
  verifies the same tick from the log. Shot-clock violation event is
  authoritative and replayable.
- **Desync from float drift:** tolerance bands §4.1; reconciliation
  smoothing on guest render; shadow sim resyncs from host snapshot only
  at dead-ball/check states (never mid-flight — that's where cheating
  would hide), and every resync is logged with magnitude.
- **Rematch:** new seed handshake (§3.1), alternate first possession,
  optional host swap (§2.5). Series score is presentation state, kept
  by both, shown from both logs if disputed.
- **Same household / same IP:** fine; relay-only still applies (no
  direct-mode shortcut that leaks IPs to save latency — fail closed per
  `ip-privacy-turn.md`; direct connect only via explicit both-tap opt-in
  with IP-exposure label).

---

## 7. Verification checklist (before calling it fair)

- [ ] Two browsers, relay-only confirmed (`getStats()` relay/relay),
      full game to 11 + rematch + host swap.
- [ ] Artificial latency 50 / 150 / 300 ms RTT ± jitter: measure host
      vs guest steal/block/green success on scripted identical inputs —
      rates statistically indistinguishable at ≤150 ms.
- [ ] Symmetric delay audit: log host input press→apply age vs guest
      send→apply age; means within ±10 ms.
- [ ] Cheat probes, guest: forged position/score messages ignored,
      magnitude 10 clamped, press flood dropped, phase-illegal presses
      ignored.
- [ ] Cheat probes, host: edit score mid-game → shadow flag fires;
      re-roll a miss → flag fires; alter queued input → hash chain
      breaks; delay guest inputs 200 ms → age audit flags in log.
- [ ] Seed handshake: abort on reveal mismatch; same seed + log replay
      reproduces final score exactly on a third machine.
- [ ] `flight.make/block` absent from guest-bound traffic pre-resolution
      (packet/log inspection); host UI shows no early outcome.
- [ ] Fair-play flag UX: pauses at dead ball, factual copy, log download
      works, resume/end both function.
- [ ] Solo vs CPU regression: sim extraction + PRNG swap didn't change
      feel (move timings, steal window, meter) — fairness work must not
      break the game Codex shipped.

---

## 8. Summary for the builder

Build order: sim extraction (netcode-spec §7) → host-authoritative
transport with inputs-only guest (§5) → symmetric delay + rewind (§2) →
commit-reveal seed + deterministic rolls (§3) → hash chains + shadow sim
+ log (§4) → fairness UI copy (honest, §0). Every mechanism here is
cheap because the sim is tiny and deterministic; the expensive mistake
would be shipping host-authoritative P2P with none of it and calling the
result fair.
