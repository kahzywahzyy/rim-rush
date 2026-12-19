# Rim Rush — Online Multiplayer Lobby UX Spec

Source analyzed: `~/workspace/user/files/Rim_Rush.html` (712KB, single file, Three.js r160 embedded).
Mode chosen by Jonathan: **online multiplayer, friends join from a link.**

## 1. What exists today (grounding)

- 1v1 streetball vs CPU at "Sunset Park". First to **11**, 1 pt inside arc / 2 outside,
  **12-second shot clock**, clear-the-arc after possession change, loose balls/rebounds.
- HUD: `#brand` (RIM RUSH / SUNSET PARK, cream `#fff1d6`), `#score` (YOU cyan `--blue:#57f4f1`
  vs CPU red `--red:#ff7854`, clock centre "TO 11"), `#tools` (halftone H, sound M, help ?, pause Esc),
  `#strip` bottom controls bar (OFFENSE cyan / DEFENSE red + kbd hints), `#tip`, `#flash`, `#combo`, `#meter`.
- Controls: WASD + Shift sprint, Q/E/F/R dribble moves, Space shoot/fake, defense E hands-up / Q steal /
  Space block. Full Xbox/PlayStation gamepad support incl. menu navigation.
- **No main menu, no name entry, no lobby.** Game boots straight into `phase='ready'`
  ("Move to start"). The only overlay is `#modal` (blur backdrop, ink card `#101726`, Impact italic
  headings, cyan primary button): TIME OUT (pause/help) and YOU WIN! / CPU WINS (game over,
  Resume hidden, "Play again").
- Phases: `ready → live/gather → loose → over`. Pause is local and instant (Esc).

Design rule: multiplayer UI must feel native — same ink cards, Impact italic, cyan/red player
identity, cream brand chip. No new visual language. Reuse `#modal` pattern for every lobby screen;
the court stays visible (attract mode / warm-up dribble) behind the blur.

## 2. Entry flow (new main menu)

Boot no longer drops straight into a CPU game. On load, court renders in attract mode
(empty court, sunset, slow camera drift — cheap, no players needed) and the menu card appears:

```
        RIM RUSH            (brand chip, existing)
        SUNSET PARK
  [ ▶  Play vs CPU ]        ← existing game, unchanged, zero friction
  [ 👥 Create online game ]
  [ 🔗 Join with code ]     (only if not arriving via invite link)
  Your name: [________]     (persisted localStorage, default "Player")
  First to 11 · 12s clock · clear the arc
```

- Name field: 1–12 chars, trimmed, profanity-filtered lightly, saved locally, used everywhere
  (scoreboard replaces YOU/CPU, flash text, lobby slots). Never required — blank = "Player".
- Keyboard/gamepad navigable exactly like the existing modal (focus outline `#ffad53`,
  stick/D-pad move, A/Enter select, B/Esc back).
- "Play vs CPU" must remain one click from boot — multiplayer never gates the existing game.

## 3. Create room

Tap **Create online game** → room created instantly (no settings screen in v1; rules fixed
first-to-11 to match CPU mode) → lobby screen:

```
        YOUR COURT
  ┌─────────────────────────────┐
  │ ● Jonathan        (host)    │  cyan slot
  │ ○ Waiting for opponent…     │  red slot, pulsing
  └─────────────────────────────┘
  Invite link:  [ rimrush…/r/K7QX ] [ Copy link ]
  Room code:    K7QX
  [ Share… ]  (Web Share API on mobile; hidden on desktop if unsupported)
  [ Practice vs CPU while you wait ]   ← optional, see §9
  [ Cancel room ]
```

- **Room code:** 4 chars, unambiguous alphabet (no 0/O, 1/I/L), e.g. `K7QX`. Short enough to
  read aloud / type on a phone. Code is the room's identity; link is just code in URL.
- **Invite link:** `…/?room=K7QX` (or `/r/K7QX`). Copy button gives instant feedback
  ("Copied ✓" for 2s, no toast library). Also offer native share sheet where available.
- Host slot cyan, guest slot red — matches scoreboard colors so identity carries into the game
  with zero relearning. Host is always cyan/left; guest red/right. (v2: swap sides.)
- Room lives as long as host is connected + grace period (§7). Empty/abandoned rooms expire
  server-side after ~10 min idle; code then returns "room not found" (§4).

## 4. Join room

Three entry paths, all landing in the same place:

1. **Invite link** — opening `?room=K7QX` skips menu, goes straight to join card:
   "Jonathan's court — first to 11" + name field (prefilled from localStorage) +
   **[ Join game ]** / [ Watch instead ] / [ Play vs CPU ].
   One tap to play; name never blocks.
2. **Join with code** — 4 big character boxes, auto-advance, paste-friendly, uppercase forced.
   Wrong/expired code: inline error in the card ("No court with that code — check it and try
   again"), shake animation, **stay on screen**, never a dead end. Full room (2 players):
   offer **[ Watch as spectator ]** instead of an error (§8).
3. **Rematch / rejoin** — same room, §7/§10.

Join errors must distinguish: not found / room full / game already started (→ spectate) /
connection failed (→ retry button). Each with a next action, none modal-blocking the CPU game.

## 5. Lobby & ready-up

When guest joins, both screens show both names; a soft chime + slot fills red.

```
        SUNSET PARK · K7QX
  ● Jonathan      READY ✓      (cyan)
  ● Marcus        …            (red)
  First to 11 · 12s shot clock
  [ READY UP ]        [ Leave ]
```

- Each player taps **READY UP** (toggle; can un-ready). Button turns green/check when ready;
  opponent sees it live. No host "start" button — **both ready = 3-2-1 countdown → tip-off.**
  Removes host-power friction and AFK-host deadlocks.
- Countdown: big Impact numerals centre-screen over court, players placed, controls strip
  visible; input locked until GO. Either player un-readying during countdown cancels it
  (back to lobby, no penalty).
- **Ready timeout:** if one is ready and the other idles 60s, show nudge text
  ("Waiting on Marcus…") and enable host/guest **Leave** prominently; no auto-kick in v1
  (friends playing friends). AFK disconnect handled by §7 grace.
- First possession: host ball in game 1; rematch alternates (§10). State it in lobby
  ("Jonathan starts with ball") so it's never a surprise.
- Chat: **not in v1.** Optional quick-emotes (👍 🔥 😤 🏀) as floating bubbles — cheap,
  no moderation surface. Spec as v1.1 stretch, not a launch blocker.

## 6. In-game multiplayer HUD changes (minimal)

- Scoreboard: `YOU/CPU` → player names (truncate 8 chars), colors unchanged, own name
  underlined/bolded so you always know which side is you. Clock unchanged.
- Connection dot next to each name: green = live, amber = lagging (>150ms), red/grey = dropped.
  Small, in scoreboard, no extra chrome. Ping number only in pause menu (avoid anxiety UI).
- Pause (Esc) in multiplayer **does not pause the game** — modal becomes
  "TIME OUT" → renamed **MENU** online: Resume (=close), How to play, Leave game (confirm),
  ping + room code shown. Explicit line: "The game keeps running while you're in here."
  This is the single most important expectation to set vs CPU mode.
- `#tip`/`#flash` copy swaps CPU→opponent name ("Marcus steals it!", "Clear the arc").
- Shot clock / phases identical. Desync guard: if state diverges, brief "Resyncing…" tip,
  snap to host/server state — never freeze or modal.

## 7. Disconnect / reconnect

Friends-on-phones reality: tabs background, Wi-Fi drops, calls come in. Design for it.

- **Opponent drops:** game auto-pauses for the remaining player after 3s of silence
  (freeze players/ball/clock — fair, it's 1v1), banner over court:
  "Marcus disconnected — waiting to reconnect… 0:42" with countdown from **60s**.
  Options appear: [ Keep waiting ] [ End game — you win ] (enabled after 15s to prevent
  rage-quit farming... actually simpler: enabled immediately, labelled "Claim win").
- **You drop / tab closes:** reconnect token in localStorage (room + player slot + secret).
  Reopening the link (or the site) within 60s → "Rejoin your game vs Marcus? [ Rejoin ]"
  banner on menu; rejoin restores exact score/possession/clock from server snapshot,
  3-2-1 resume countdown for both so nobody is caught mid-dribble.
- **Grace expires (60s):** remaining player wins by forfeit — game-over card reads
  "YOU WIN — Marcus disconnected", final score shown, [ Rematch ] disabled until opponent
  returns, [ Back to menu ]. Forfeit recorded as a win, labelled honestly.
- **Lobby disconnect:** slot greys with "reconnecting…", ready state cleared, room held 60s;
  host leaving lobby for good closes room (guest gets "Host left — [ Create your own court ]").
- Never punish the player who stayed; never leave either player on a frozen screen with no
  buttons. Every disconnect state has a visible exit.

## 8. Spectator

- Join a full/started room → **Watch** option. Spectators: free camera is v2; v1 = same
  broadcast camera as players, full HUD, names/score/clock, "SPECTATING" chip top-centre,
  controls strip replaced with "Watching Jonathan vs Marcus · [ Leave ]".
- Spectator count shown to players as small 👁 n in scoreboard corner (social proof, no names
  needed v1; names list in pause menu if cheap).
- Spectators cannot affect game, ready-up, or rematch. If a player leaves mid-game and a
  spectator is waiting, offer the slot: "A spot opened — [ Jump in ]" (score carries over,
  stated plainly) — stretch goal, cut if it complicates state.
- Cap spectators ~20/room v1 (bandwidth); beyond that, "court's packed" message + CPU game offer.

## 9. Waiting-room practice (stretch)

Host waiting alone can **[ Practice vs CPU ]**: CPU game runs locally, lobby stays live in
background; when guest joins, chime + banner "Marcus joined!" and practice auto-exits to lobby.
Kills the dead waiting screen — the #1 reason invite links die. Mark stretch; ship lobby without
it if needed, but design the lobby card so the button slot exists.

## 10. Rematch

Game-over card online (replaces YOU WIN!/CPU WINS + Play again):

```
        YOU WIN!            (or MARCUS WINS / FORFEIT)
        Final · Jonathan 11 — 7 Marcus
        Series: Jonathan 2 — 1 Marcus
  [ Rematch ]   [ Back to menu ]
  Marcus wants a rematch! 🔥     ← appears live when opponent taps
```

- **Both tap Rematch → countdown → new game**, same room, sides/colors kept,
  first possession alternates, series score persists across rematches (session only).
- One taps, other doesn't: button shows "Waiting for Marcus…", 30s, then quietly reverts;
  other player sees the prompt above with their own Rematch button highlighted. No nagging loops.
- Either leaves → other sees "Marcus left the court" + [ Create new court ] [ Menu ].
  Room code stays valid while one player remains, so a third friend can be invited into the
  empty slot via the same link.
- Series score also shown in lobby between games ("Series 2–1") — gives rematches stakes.

## 11. Mobile / input / accessibility notes

- Existing responsive breakpoints (950/690px, brand hides) apply to lobby cards: full-width
  card, 48px+ tap targets, code boxes thumb-sized. Copy-link + share sheet are the primary
  mobile invite path; typing codes is the fallback.
- Gamepad: full lobby navigation (stick/D-pad + A/B), ready-up on A, matching existing menu code.
- Focus states, aria-labels on icon buttons (existing pattern), color + text/icon for ready
  and connection states (never color alone), reduced-motion: disable slot pulse/countdown zoom.
- Names sanitized before render everywhere (XSS via name field is the classic lobby hole).

## 12. State machine (UX-level)

```
menu ──create──▶ lobby(host, waiting) ──guest joins──▶ lobby(2p) ──both ready──▶ countdown ──▶ game
menu ──link/code──▶ join card ──▶ lobby(2p)                                   │
game ──disconnect──▶ paused-waiting(60s) ──rejoin──▶ countdown ──▶ game       │
game ──first to 11 / forfeit──▶ game over ──both rematch──▶ countdown ────────┘
any ──leave──▶ menu        full room ──▶ spectator ──leave──▶ menu
```

## 13. V1 cut line

**Ship:** menu, name, create + code + copy/share link, join (link + code), lobby ready-up,
countdown, names/colors/connection dots in HUD, non-pausing menu, disconnect pause + 60s
reconnect + forfeit, spectator (broadcast cam), rematch + series score.
**Stretch:** practice-while-waiting, emotes, spectator jump-in, side swap, free spectator cam.
**Not v1:** accounts, matchmaking/public lobbies, chat, rankings, >2 players, rule options.
Friends-with-a-link only — exactly what was asked.
