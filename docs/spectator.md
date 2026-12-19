# Rim Rush — Spectator / Rematch / Series Design Review

Review of `lobby-ux.md` §8 (Spectator), §10 (Rematch), §5/§7 interactions,
against the actual chosen architecture: **static shareable page, peer-to-peer
WebRTC, host-authoritative, relay-only ICE by default so opponents cannot see
each other's IPs** (`ip-privacy-turn.md`). Where `netcode-spec.md` assumed an
authoritative server, this review translates its snapshot/event model to the
host peer: the host simulates, the guest sends inputs, spectators receive a
read-only copy of the same snapshot/event stream.

**Verdict up front:** lobby-ux §8/§10 are directionally right and mostly
ship-able as written. Four things need changing before build: (1) the ~20
spectator cap is too high for a host peer on a shared free relay — cap at 8
in v1; (2) spectators must also be relay-only or they become an IP-leak side
door; (3) "jump in" mid-game is unfair and state-hostile — replace with a
next-game queue; (4) series/rematch needs an explicit state machine for the
disconnect and host-leaves cases, which §10 currently hand-waves.

---

## 1. Spectator topology (the constraint lobby-ux didn't price in)

With no server, every spectator is another WebRTC data channel **to the
host**. The host is simultaneously: player 0, simulation authority, and
broadcast source. Consequences:

- **Host uplink multiplies.** Snapshots at 30 Hz × ~300 B ≈ 9 KB/s per
  recipient (netcode-spec §3). 8 spectators + 1 guest ≈ 81 KB/s ≈ 650 kbps
  sustained host upload, plus relay overhead. Fine on broadband, marginal on
  weak Wi-Fi. 20 spectators ≈ 1.5 Mbps sustained — that is how the host's
  own game starts stuttering for everyone. **Cap spectators at 8 in v1**,
  and make the cap adaptive: if host snapshot send-queue backs up or host
  RTT to guest degrades >50 ms after spectators join, stop admitting new
  spectators (existing ones keep watching; never kick mid-game for perf
  unless the guest connection itself is dying — players outrank audience).
- **Relay quota multiplies too.** Relay-only means spectator traffic also
  flows through TURN. 9 KB/s × 8 spectators × 1 h ≈ 260 MB/h of relay
  traffic, vs 30–90 MB/h for the match itself. Metered Open Relay's free
  20 GB/mo still covers ~70 spectator-heavy hours — acceptable for friends,
  but another reason the cap is 8, not 20. Spectators get a **reduced
  snapshot rate (15 Hz)** with interpolation; broadcast viewing does not need
  30 Hz and it halves both costs. Events (score, steal, flash) still go
  immediately — those are what make spectating feel live.
- **Star, not mesh.** Spectators connect only to the host, never to the
  guest or each other. The guest's connection count stays exactly 1, so
  spectating can never degrade the guest's IP privacy or bandwidth. The host
  rebroadcasts; the guest neither knows nor cares how many are watching
  beyond the 👁 count.
- **Host leaves = court closes.** There is no host migration in v1 (the sim
  state, room code, and relay allocations all live in the host tab).
  Spectators and guest get "Host left the court" with [Create your own
  court] / [Menu]. Say this plainly in UI copy; do not promise continuity
  the architecture can't deliver. (Series score survives locally — §4.)

## 2. IP privacy for spectators (non-negotiable)

Relay-only was Jonathan's explicit requirement for players; spectators are
the obvious hole:

- **Every spectator connection is also `iceTransportPolicy: 'relay'`.**
  A direct spectator↔host channel would hand the host's IP to anyone with
  the link — and links get forwarded. Same fail-closed rule: if relay
  fails, spectator sees "Couldn't reach the privacy relay — your IP was not
  exposed" + [Retry] / [Play vs CPU]. No silent direct fallback, ever,
  for any role.
- **Spectators never learn player IPs, players never learn spectator IPs.**
  Star topology + relay-only on every leg guarantees this. The 🔒 indicator
  logic from ip-privacy-turn §2 applies per-connection; the spectator HUD
  shows "🔒 Watching via relay — players can't see your IP."
- **Spectator identity is minimal:** display name optional (default
  "Spectator"), shown to players only as a count (👁 n) in v1, names list
  in pause menu if cheap (lobby-ux §8 already says this — keep). No chat,
  so no moderation surface. Emotes from spectators: **no** in v1 — a
  spectator emote channel is a ghosting/signaling channel (see §3).
- **Link forwarding risk is inherent:** anyone with the room link can watch.
  That's the friends-with-a-link model Jonathan chose; the mitigation is
  the 4-char code + room dies with host, not accounts. Host gets a
  **"Lock court" toggle** in lobby/pause: when locked, new joins (player or
  spectator) are refused with "Court is locked" — one tap for when the link
  escapes the friend group. Cheap to build, high trust value. Default
  unlocked.

## 3. Ghosting / information leak

A spectator sees both players, the score, and (if we send it) the shot
meter. A spectator on a voice call with one player can relay defender
positioning in real time. For friend games this is mostly a non-issue, but
two cheap guards keep it honest:

- **Withhold `make/block` from spectators exactly as from players**
  (netcode-spec §4). Spectators must never know a shot's outcome before the
  players do. Same snapshot, same redaction — no special spectator feed.
- **Optional broadcast delay is v2.** A 5 s delay buffer is easy (ring
  buffer of snapshots) but kills the "watching live with friends" feel and
  complicates rematch sync. Skip in v1; note as the fix if ghosting ever
  actually happens. Do not build it preemptively.
- Spectator HUD shows the same connection dots and clock as players; no
  extra telemetry (ping numbers, input display) that players don't get.

## 4. Spectator UX (review of lobby-ux §8)

Keep, with amendments:

- **Entry paths:** invite link to a full/started room → join card offers
  [Watch] as primary, [Play vs CPU] secondary (lobby-ux §4). Also allow
  **watching a lobby** (room created, guest not yet joined): spectator sees
  lobby card + attract court, transitions to game view at countdown. This
  is how a third friend waits for next game — it must work, it's the main
  spectator use case.
- **Camera:** broadcast camera v1 (same as players) — keep. Add one cheap
  upgrade: spectator can toggle **follow-ball / broadcast** with one key/
  button if the existing camera code makes it trivial; otherwise cut.
  Free camera stays v2. Spectator controls strip: "Watching Jonathan vs
  Marcus · 👁 3 · [Leave]" — keep lobby-ux copy, add count.
- **SPECTATING chip** top-centre — keep. Scoreboard names/colors identical
  to players' view so screenshots/streams read consistently.
- **Mid-game join:** spectator joining at 9–7 gets a full snapshot
  immediately (host sends one on connect) plus series score and "Game 3 ·
  Series 2–1" context line. No catching up on history beyond that.
- **Disconnect:** spectator drop is silent for players (👁 count decrements).
  Spectator reconnect = fresh join, no token, no grace — they hold no slot
  worth protecting. If the host drops, spectators get the same 60 s
  "host reconnecting…" freeze as the guest (§7 lobby-ux), then court-closed
  card. Spectators never trigger the auto-pause themselves.
- **Cap message:** at 8, "Court's packed (8 watching) — [Play vs CPU]
  [Try again]" — keep lobby-ux's offer, update the number.

### Jump-in: replace with next-game queue

Lobby-ux §8's stretch "spot opened — [Jump in], score carries over" should
**not ship**, even as stretch, in that form:

- Inheriting someone else's 9–7 deficit (or lead) is competitively unfair
  and feels bad for both the joiner and the remaining player.
- It breaks series accounting (who owns the game/series record?).
- It invites griefing: rage-quit at 10–0, friend jumps in, series muddied.

Replacement, same social goal, clean state: **"Next up" queue.** Spectators
can tap [Queue for next game]; queue order shown in lobby/spectator strip
("Next up: Dana"). When a player leaves between games (or after game over
declines rematch), the first queued spectator is offered the slot in the
lobby — fresh game, series resets or carries per §5, first possession per
alternation. Mid-game player disconnect still resolves via grace/forfeit
(lobby-ux §7), never by substitution. This is also less code: slot-filling
only ever happens in lobby state, where state is already clean.

## 5. Rematch & series (review of lobby-ux §10)

Keep the shape: both-tap rematch, same room/colors, alternating first
possession, series score in game-over card and lobby. Amendments:

### Series definition

- **Series = open-ended session score**, not best-of-N, in v1: "Series
  2–1" counting game wins since the room formed (or since last reset).
  Best-of-3/5 selection is a lobby setting — v2, only if asked. Open-ended
  matches "run it back" streetball culture and needs zero configuration.
- **Series belongs to the pairing, not the room.** If the guest leaves and
  a queued spectator takes the slot, series resets to 0–0 with a visible
  "New matchup — series reset" line in lobby. If the same two players
  re-form in a new room later, series starts 0–0 (no accounts, no
  persistence beyond the session — say so, don't fake it). Optionally
  persist last series in localStorage per opponent name as a *display*
  nicety ("Last time vs Marcus: 3–2") — stretch, clearly labelled as local
  memory, never authoritative.
- **Forfeits count, labelled.** A grace-expired disconnect (lobby-ux §7)
  increments series with a "(forfeit)" tag on the game-over card. Claim-win
  farming is bounded by the fact that these are friends with a link; the
  honest label is the deterrent.
- **First possession alternates every game** regardless of who won —
  lobby-ux §10 has this; keep, and state it in lobby ("Marcus starts with
  ball · Game 4"). Game 1 host ball (or coin flip if netcode open decision
  #3 lands there — either way, displayed, never a surprise).

### Rematch state machine (the part §10 under-specifies)

```
game over ──A taps Rematch──▶ waiting-on-B (30s) ──B taps──▶ countdown ──▶ game N+1
    │                              │ 30s expires                    ▲
    │                              ▼                                │
    │                         back to game-over card                │
    ├──either taps Menu/Leave──▶ lobby (one slot) or room closes ──┘ (queue fills slot)
    └──disconnect──▶ grace 60s ──rejoin──▶ game-over card, rematch state preserved
                       └──expiry──▶ remaining player: [Wait in lobby] [Menu]
```

Rules:

- Rematch tap is **toggleable** until countdown starts (tap again =
  withdraw, opponent's "wants a rematch 🔥" prompt disappears). Countdown
  (3-2-1) is cancellable by either player leaving, not by un-tapping —
  once both committed, it runs.
- **30 s wait then revert** (lobby-ux) — keep, but the prompt on the other
  side persists as long as the first player stays on the game-over card;
  only the "Waiting…" spinner state times out, not the invitation. No
  re-nagging: prompt appears once, no sound loop, no badge escalation.
- **Disconnect on game-over card:** series and rematch taps are host-held
  state; guest rejoin within grace restores the exact card. Host
  disconnect = court closes (§1); guest keeps a local copy of final series
  for the "host left" card ("Series ended 2–1") so the result isn't lost
  even though the room is.
- **Spectators during rematch:** stay connected through game-over →
  countdown → next game seamlessly; spectator strip updates series/game
  number. Spectator "next up" queue persists across rematches. If both
  players rematch repeatedly, queued spectators simply keep watching —
  queue only advances when a slot actually opens. Show queue position so
  waiting feels finite ("Next up: Dana · then Priya").
- **Ready-up vs rematch:** rematch both-tap *is* the ready-up; do not
  bounce players back through the lobby ready screen between games. Lobby
  is only re-entered when a slot opens or a player chooses [Lobby] from
  game-over card (add that button — it's where lock-court, queue, and
  invite link live between games).

### Game-over card (final copy shape)

```
        YOU WIN!                    (or MARCUS WINS / FORFEIT)
        Final · Jonathan 11 — 7 Marcus
        Series · Jonathan 2 — 1 Marcus   (Game 3)
  [ Rematch ]  [ Lobby ]  [ Menu ]
  Marcus wants a rematch! 🔥        (live, when applicable)
  👁 3 watching · Next up: Dana
```

## 6. What this means for the builder (binding deltas to lobby-ux)

1. Spectator cap **8**, 15 Hz snapshots to spectators, events immediate,
   adaptive admission stop if host→guest RTT degrades.
2. **All** connections relay-only incl. spectators; fail-closed; 🔒 copy
   per role; never "anonymous."
3. Star topology: spectators ↔ host only. Guest connection count = 1.
4. Host-leaves = court closes, honest copy, local series result preserved
   on the card. No host migration v1.
5. **Lock court** toggle (host, lobby + pause menu) refusing new joins.
6. No mid-game jump-in. **Next-up queue**, slot fills only in lobby.
7. Series = open-ended session wins, bound to the pairing, resets on
   player change, forfeits count labelled, alternates first possession.
8. Rematch state machine per §5: toggleable tap, 30 s spinner timeout,
   invitation persists, countdown uncancellable by un-tap, disconnect
   grace preserves card state, spectators ride through.
9. `make/block` withheld from spectators identically to players. No
   spectator emotes/chat v1. Broadcast delay deferred to v2.
10. Spectator join works in lobby state and mid-game; full snapshot +
    series context on connect; spectator drop/rejoin is stateless.

## 7. V1 cut line (this slice)

**Ship:** watch via link/code when full or started, lobby spectating,
broadcast cam, SPECTATING chip, 👁 count, 8-cap/15 Hz, relay-only
spectators, lock court, next-up queue, both-tap rematch with state machine,
open-ended series with alternation and forfeit labels.
**Stretch:** follow-ball spectator cam toggle, localStorage last-series
display, spectator names in pause menu.
**Not v1:** free camera, broadcast delay, best-of-N, host migration,
spectator chat/emotes, mid-game substitution, accounts/persistent records.
