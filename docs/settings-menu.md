# Rim Rush — Settings Menu: Custom Shot Clock, Points to Win, Presets, Host Sync

Status: builder-ready spec. Scope is deliberately narrow: match settings only.
No stamina meter and no 3-on-3 mode in this pass.

## 1. Grounding in the current game

- Current rules are fixed: first to **11**, **12-second shot clock**, 1 point
  inside the arc / 2 outside, clear-the-arc after a possession change.
- `sim.js` currently hard-codes those values in several places:
  initial/reset `clock = 12`, possession-change reset to 12, offensive-rebound
  floor `Math.max(clock, 1.5)`, AI late-clock threshold `clock < 2.15`, and
  game-over at `score >= 11`.
- Online play is host-authoritative P2P: host simulates, guest sends inputs,
  spectators receive host snapshots. Therefore match settings are part of the
  authoritative match state, not a per-client preference.
- Existing visual language stays: ink modal cards (`#101726`), Impact italic
  headings, cyan host / red guest identity, cream brand chip, orange focus
  outline (`#ffad53`). Settings must look native to the lobby, not like a
  browser form dropped on top of the game.

## 2. Settings model

One canonical object, shared by solo, online, spectator, shadow-sim, replay,
and tests:

```js
const DEFAULT_SETTINGS = Object.freeze({
  version: 1,
  preset: 'classic',       // 'classic' | 'quick' | 'street' | 'marathon' | 'custom'
  shotClockSec: 12,        // integer seconds; 0 = off
  pointsToWin: 11,         // integer
});
```

Rules:

- `shotClockSec`: `0` (off) or an integer from **5 to 30**.
- `pointsToWin`: integer from **3 to 51**.
- Any manual change to either value sets `preset: 'custom'`, even if the
  resulting numbers happen to match a preset. Selecting a preset sets both
  values and the preset name atomically.
- Settings are immutable for a running match. A change made during a match
  applies to the **next** game/rematch only; it never rewrites the live clock,
  score target, or winner condition mid-possession.
- Sanitize on every boundary (UI, localStorage, network, replay import) with
  one shared `sanitizeSettings(input)`:
  - non-object / missing fields → defaults for those fields;
  - non-finite numbers → defaults;
  - floats → rounded to nearest integer;
  - out-of-range values → clamped to the ranges above;
  - unknown preset → `'custom'`;
  - unknown extra fields → dropped, never forwarded.
- The sanitized object, not raw UI/network input, is what enters the sim.

## 3. Presets

| Preset | Label shown | Points to win | Shot clock | Intent |
|---|---|---:|---:|---|
| `classic` | Classic | 11 | 12s | Current game, default everywhere |
| `quick` | Quick Game | 7 | 8s | Short rematch / warm-up |
| `street` | Street Rules | 15 | 14s | Longer runs, more room to cook |
| `marathon` | Marathon | 21 | 16s | Full session game |
| `custom` | Custom | user value | user value / off | Set by either stepper |

Preset chips are one-tap and show their numbers, e.g. `QUICK · 7 PTS · 8S`.
The active chip is cyan-filled; Custom activates automatically after a manual
stepper change. No preset may change scoring values, clear-the-arc, fouls, or
player count — presets are only these two numbers in v1.

## 4. Where settings live in the UI

### 4.1 Main menu / solo

- Add a **Settings** button to the main menu and to the solo pause modal.
- Solo settings card:

```text
        GAME SETTINGS
  [ CLASSIC 11·12s ] [ QUICK 7·8s ]
  [ STREET 15·14s  ] [ MARATHON 21·16s ]
  Points to win        [ − ]  11  [ + ]
  Shot clock           [ − ] 12s  [ + ]   [ OFF ]
  First to 11 · 12s shot clock · clear the arc
  [ Done ]              [ Reset to Classic ]
```

- Steppers: points step 1 (hold to repeat after 400 ms, then every 80 ms);
  shot clock step 1s. `OFF` is a toggle: turning it on stores the previous
  numeric value for the session so turning it off restores it instead of
  jumping to 12. Display `OFF`, never `0s`, in player-facing UI.
- Summary line updates live: `First to 15 · 14s shot clock · clear the arc`
  or `First to 11 · no shot clock · clear the arc`.
- Solo changes made from pause apply on the next new game; the card says
  `Applies next game` when a solo match is already in progress. Changing
  settings never silently restarts or discards a live game.
- Persist solo/host preference in `localStorage` under
  `rimrush.settings.v1`. Corrupt JSON falls back to Classic without an error
  modal.

### 4.2 Online lobby — host

- Host sees the same settings card embedded in the lobby, above Ready Up.
  Creating a room must stay instant: the room opens with the host's saved
  settings; there is no blocking pre-room settings screen.
- Host can change settings while waiting or after the guest joins, up until
  the countdown starts.
- Every host change:
  1. sanitizes locally;
  2. increments `settingsRev`;
  3. broadcasts `settings:update` to guest + spectators;
  4. clears **both** players' ready flags if either was ready;
  5. shows guest a brief `Host changed settings — First to 15 · 14s clock`
     notice with the changed values highlighted.
- Ready flags clearing is mandatory. Nobody may ready up under one ruleset
  and tip off under another.
- Once countdown starts, settings controls lock for both sides. Unlocking
  requires cancelling countdown by un-readying/returning to lobby, which also
  clears ready flags.

### 4.3 Online lobby — guest and spectators

- Guest sees the identical card in read-only form, labelled
  `Host settings`, with values updating live. Steppers/chips are visibly
  disabled, not hidden — the guest must be able to verify the rules before
  readying up.
- Guest cannot propose settings in v1 (no extra negotiation protocol). If the
  guest dislikes the rules, Leave remains prominent; host changes settings in
  response to out-of-game chat like friends already do.
- Spectators see the same read-only summary in the watching strip/lobby:
  `First to 15 · 14s clock`. Spectator arrival never changes settings.
- A guest joining mid-match (spectate/next-up) receives current match settings
  in the join snapshot; if promoted for the next game, lobby settings may then
  be changed by the host under the normal ready-reset rule.

### 4.4 Game-over / rematch

- Game-over card restates the rules just played:
  `First to 11 · 12s clock · Game 3`.
- Host may change settings on the game-over card before rematch. Doing so
  clears both rematch/ready taps and broadcasts the update; both players must
  tap rematch again under the new rules.
- If neither player changes anything, rematch reuses the exact previous
  settings object and revision. Series score and alternating first possession
  are unaffected by a settings change.

### 4.5 Input and accessibility

- Full keyboard/gamepad navigation consistent with existing menus: D-pad/stick
  moves focus, A/Enter activates, B/Esc backs out, left/right on a focused
  stepper changes its value. PS/Xbox glyphs follow the controller-support spec.
- Touch targets at least 44 px; steppers must not trigger ready-up or join
  actions underneath the card.
- Values are text, not color-only. Disabled guest controls expose
  `aria-disabled` and a text reason (`Host controls settings`).
- Respect reduced-motion for highlight pulses; a static outline is enough.

## 5. Host sync protocol

Settings travel on the existing reliable data channel. All messages are
small, versioned, and validated before use.

```js
// host -> guest + spectators, on room create, join, change, reconnect, rematch
{
  type: 'settings:update',
  settings: { version: 1, preset: 'street', shotClockSec: 14, pointsToWin: 15 },
  settingsRev: 7,
  settingsHash: '…'        // hash of canonical sanitized settings
}

// guest -> host, after applying
{ type: 'settings:ack', settingsRev: 7, settingsHash: '…' }

// host -> all, when countdown begins; freezes the rules for this match
{
  type: 'match:start',
  settings, settingsRev, settingsHash,
  seedCommitment, firstPossession, /* existing fields */
}
```

Protocol rules:

- Host is the only writer. A `settings:update` received from a guest or
  spectator is ignored and logged in diagnostics; it never mutates state.
- `settingsRev` is a host-local monotonically increasing integer starting at 1
  for each room. Clients ignore revisions older than the last applied one.
  Equal revision with a different hash is a protocol error: guest requests a
  fresh snapshot instead of guessing.
- `settingsHash` is computed over the canonical sanitized settings only
  (stable key order). It is included in `match:start`, periodic state hashes,
  shadow-sim verification, and the downloadable match log, so a host cannot
  quietly change the target score or clock after tip-off without divergence
  being detectable.
- Guest Ready Up is disabled until the guest has applied and acked the latest
  settings revision. Host Ready Up is likewise blocked while a settings ack
  is outstanding for more than a brief grace period; the lobby shows
  `Syncing settings…` rather than a dead button.
- Join, reconnect, spectator-join, and next-up promotion snapshots always
  include current `settings`, `settingsRev`, and `settingsHash`. A reconnecting
  guest must ack the current revision before resuming ready/play.
- Version skew: unknown `settings.version` greater than the client supports
  produces the existing version-skew card (`Update to play — host is on a
  newer build`), never a silent fallback to Classic. This rides the
  fix-version handshake; settings are part of protocol compatibility.
- Guest local preference is never overwritten by host sync. Host settings live
  in room state; the guest's saved solo settings remain untouched in
  localStorage.

## 6. Sim integration

Replace hard-coded constants with match config passed at creation:

```js
createMatch({ settings: sanitizeSettings(settings), seed, players })
```

Required changes in `sim.js` and callers:

1. Initial clock and every full reset use `settings.shotClockSec`.
2. Possession change resets to `settings.shotClockSec`.
3. Offensive-rebound floor becomes
   `Math.max(clock, Math.min(1.5, settings.shotClockSec))` so a 5s clock does
   not behave like a longer one and clock-off never invents a deadline.
4. Clock-off (`shotClockSec: 0`):
   - sim clock is represented as `null` internally (never `Infinity`, which
     breaks JSON snapshots/hashes);
   - no shot-clock violation can fire;
   - HUD centre shows `NO CLOCK` (or `—`) instead of counting;
   - snapshots serialize `clock: null`;
   - AI must not stall forever: CPU uses its normal shoot-at timing and a
     possession-length cap independent of the shot clock.
5. AI late-clock behaviour scales instead of using a fixed 2.15s:
   `lateClock = Math.min(2.15, shotClockSec * 0.18)`. With clock off, this
   branch is disabled. CPU difficulty/shot quality otherwise unchanged.
6. Game-over check uses `score >= settings.pointsToWin`. Score events and
   game-over events include `pointsToWin` so HUD, series, and match log agree.
7. HUD scoreboard centre label becomes dynamic: `TO 11`, `TO 15`, etc., with
   the live clock beneath it. Menu/lobby/join/game-over copy must derive from
   settings — grep for literal `11` / `12s` in UI strings and remove every
   rules reference that is not the Classic preset definition.
8. Determinism: settings are part of initial match state and the state hash.
   Host sim, guest shadow sim, prediction reconciliation, and replay all
   receive the identical sanitized object from `match:start`. A settings
   mismatch is a divergence, handled like any other shadow-sim mismatch.
9. Practice-vs-CPU while hosting uses the room's current settings, so waiting
   practice matches the rules the guest will join. Changing settings during
   practice updates the lobby immediately but applies to practice on its next
   restart, with the same `Applies next game` note.

## 7. Edge cases

- **Host changes settings repeatedly:** debounce broadcast to at most one
  update per 150 ms while holding a stepper, with a final update on release.
  Ready flags clear on the first change, not on every repeat.
- **Guest readies, then host changes:** both ready flags clear, countdown
  cannot start, guest sees the change notice. No exceptions.
- **Countdown race:** a settings update arriving after `match:start` for that
  match is stored as pending lobby settings for the next game and does not
  alter the live match. Host UI prevents this; protocol tolerates it.
- **Disconnect during settings sync:** reconnect snapshot carries latest
  revision; ack required before ready/resume. Settings alone never forfeit a
  match.
- **Host leaves:** room closes under existing rules. Guest creating their own
  court starts from their own saved settings, not the departed host's.
- **Spectator promoted to player:** receives current settings, must ack before
  Ready Up. Previous spectator read-only view does not count as consent to
  changed rules if the host edits after promotion.
- **Extreme values:** 3 points / 30s and 51 points / 5s / clock-off must all
  complete without HUD overflow, negative clock display, or AI deadlock.
- **Tampered guest settings:** ignored (host-only writer). Tampered host
  settings after tip-off diverge from `settingsHash`/shadow sim and surface
  through the existing fairness flag, not a silent correction.

## 8. Acceptance tests

Builder must demonstrate, with evidence, not assertion:

1. Solo: each preset starts a game with correct HUD target and clock; Custom
   3 pts / clock-off completes; Custom 51 pts / 5s runs without violation
   timing errors.
2. Solo persistence: reload restores last settings; corrupt localStorage falls
   back to Classic and the game still boots.
3. Online happy path: host sets Street, guest sees 15/14s read-only before
   readying, both ready, match tips off under Street rules on both screens.
4. Ready-reset: guest readies under Classic, host changes one stepper, both
   ready flags clear on both screens, guest sees change notice, countdown does
   not start until both re-ready.
5. Countdown lock: settings controls disabled during countdown and live match;
   attempted change applies next game only.
6. Rematch: change settings on game-over card, rematch taps clear, next game
   uses new rules, series score preserved. No-change rematch reuses rules.
7. Reconnect/spectator: guest reconnect and spectator join both receive current
   settings/revision; spectator summary matches players' HUD.
8. Protocol abuse: guest-sent `settings:update` ignored; stale revision
   ignored; equal-revision/different-hash triggers snapshot request;
   out-of-range host values sanitized identically on both clients.
9. Determinism: same seed + inputs + non-default settings produce identical
   host/guest shadow-sim hashes for a full match; changing only pointsToWin
   changes the initial hash.
10. Input: settings fully operable by keyboard, Xbox pad, DualSense, and
    touch; guest disabled state is understandable without color.
11. Copy sweep: no hard-coded `First to 11` / `12s clock` remains outside the
    Classic preset and defaults.

Sign-off remains Jonathan playtesting solo and with a friend joining from the
link: host changes settings in lobby, friend sees them, both ready, game plays
to the chosen target under the chosen clock.
