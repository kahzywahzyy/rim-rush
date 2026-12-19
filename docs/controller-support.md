# Rim Rush — Native PS5 DualSense + Xbox Controller Support

Status: builder-ready spec. CEO ask (2026-12-18): "implement native PS5 and Xbox
controller support my controller's X input so it works but I need native PS5
controller and Xbox."

Meaning: his current pad works because it presents as XInput (Xbox layout).
Native support = a real DualSense and a real Xbox pad both work first-class:
detected by identity, correct glyphs everywhere (HUD strip, help, lobby, menus),
analog triggers, rumble where the browser allows it, and no remapping software
(DS4Windows etc.) required. Gamepad API only — no WebHID in v1 (see §9).

Existing code already has a partial pad layer (`pad.ps` glyph swap, RS flick
dribble moves, RT dash). This spec hardens it: identity detection, glyph
correctness, trigger handling, rumble, lobby/menu navigation, fairness parity
with keyboard/touch in online play, and browser differences. Preserve the
existing control scheme — do not redesign bindings.

---

## 1. Detection: identity from `Gamepad.id`

`Gamepad.id` is free-form and browser-shaped. Parse vendor/product hex from
either form, then fall back to name matching:

- Chromium: `"DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)"`
- Firefox: `"054c-0ce6-Sony Interactive Entertainment DualSense Wireless Controller"`
  (Firefox may drop leading zeros: `54c-ce6-...` — pad hex to 4 chars)
- XInput (Chrome/Edge on Windows, Xbox pads): `"Xbox 360 Controller (XInput STANDARD GAMEPAD)"`
  — **no vendor/product exposed**; every XInput pad looks identical. Name-match
  `xinput|xbox` → Xbox glyphs. This is also how his current pad arrives.
- Safari: product name only, no IDs. Name-match only.

### Known IDs

| Vendor | Product | Device | Glyph family |
|---|---|---|---|
| `054c` Sony | `0ce6` | DualSense (PS5) | PlayStation |
| `054c` Sony | `0df2` | DualSense Edge | PlayStation |
| `054c` Sony | `05c4`, `09cc` | DualShock 4 | PlayStation |
| `045e` Microsoft | `0b12` | Xbox Series X\|S, USB | Xbox |
| `045e` Microsoft | `0b13` | Xbox Series X\|S, Bluetooth LE | Xbox |
| `045e` Microsoft | `02ea` / `02fd` / `0b20` | Xbox One S USB / BT / BT-LE | Xbox |
| `045e` Microsoft | `02d1`, `02dd` | Xbox One (original) | Xbox |
| `045e` Microsoft | `0b00` / `0b05` / `0b22` | Elite Series 2 USB / BT / BT-LE | Xbox |
| `045e` Microsoft | `028e` | Xbox 360 (also generic XInput) | Xbox |

### Detection rules (in order)

1. Parse vendor/product. `054c` → PlayStation; `045e` → Xbox. Product refines
   the display name ("DualSense", "DualSense Edge", "Xbox Series", "Elite").
2. No IDs: name match `/dualsense|dualshock|playstation/i` → PlayStation;
   `/xbox|xinput/i` → Xbox.
3. **Fix the current bug:** existing regex treats bare `wireless controller`
   as PlayStation. That mislabels Xbox pads whose id is "Xbox Wireless
   Controller" only saved by the `!/xbox/` guard, and any generic pad named
   "Wireless Controller" gets PS glyphs wrongly. Bare "Wireless Controller"
   with no vendor and no brand word → **unknown family**, default Xbox glyphs
   (standard-mapping letters), and offer the glyph override in settings (§4).
4. Unknown/other vendors (8BitDo `2dc8`, Nintendo `057e`, etc.): standard
   mapping still applies; Xbox-letter glyphs by default, override available.
   Never block play on identity.

### Standard mapping is the contract

Only trust positional indices when `gamepad.mapping === "standard"`. Both
DualSense and Xbox pads report standard mapping in Chrome/Edge/Firefox.
If `mapping === ""` (unrecognized pad): still attempt standard indices
(best effort), show "controller not recognized — buttons may differ" in the
lobby chip, never crash. Bindings are by **position**, never by letter:
button 0 is always bottom face (✕ / A), button 2 always left face (□ / X).
Only labels change per family.

### Connection lifecycle

- `getGamepads()` returns empty until a button press (fingerprinting guard).
  Lobby/menu shows "Press any button on your controller" hint when no pad seen.
- Listen `gamepadconnected`/`gamepaddisconnected` for toasts + glyph family
  switch; poll in the existing rAF (no new timers/loops).
- Multiple pads: first pad with activity owns the player slot; a second pad
  does not steal mid-match. Disconnect mid-match: existing pause flow
  (solo) / online disconnect grace (never instant forfeit for pad loss alone —
  keyboard/touch remain live). Reconnect same index resumes.
- Input-style switching (pad ↔ keyboard ↔ touch) follows last-used device,
  as today; glyphs re-render on switch, including mid-lobby.

## 2. Button mapping (preserve existing scheme)

Standard indices → action. Glyphs: PlayStation / Xbox.

| Idx | PS | Xbox | Offense | Defense | Menu/Lobby |
|---|---|---|---|---|---|
| axes 0/1 | LS | LS | Move (analog) | Move | Navigate |
| axes 2/3 | RS | RS | Flick = dribble move; flick down-hold = shot | RS up/down = contest/hands | — |
| 0 | ✕ | A | Drive (tap w/ direction; tap again chains) | Steal/swipe | Confirm |
| 1 | ○ | B | Drive alt / back | — | Back / resume |
| 2 | □ | X | **Shoot** (hold, release in green) | **Block** | — |
| 3 | △ | Y | — | Block alt | — |
| 4 | L1 | LB | — | — | Tab left |
| 5 | R1 | RB | — | Face up / lock-on assist | Tab right |
| 6 | L2 | LT | — (analog, §3) | Lock-on (analog, §3) | — |
| 7 | R2 | RT | Dash/sprint (analog, §3) | Dash | — |
| 8 | Create | View | Toggle print/halftone | same | — |
| 9 | Options | Menu | Pause/help | same | Pause |
| 10 | L3 | LS click | — | — | — |
| 11 | R3 | RS click | — | — | — |
| 12–15 | D-pad | D-pad | — | — | Navigate |
| 16 | PS | Xbox | (system; ignore) | | |
| 17 | Touchpad click / Share | Share | ignore in v1 | | |

Notes:
- Existing code: `pad.lock = b[5]||b[6]`, `pad.turbo = b[7]`, shoot = button 2,
  steal = 0, block = 2/3, pause = 9, print = 8. Keep exactly.
- **Fairness fix (online):** current code gives pad-turbo move power ×1.26
  (`if(off===me&&pad.turbo)power*=1.26`) and identity-coupled odds — already
  flagged P0 in `qa-netcode.md`/`task10-fairness-perf.md`. Controller support
  must not ship a pad-only advantage online: dash is dash, same sim input
  frame as keyboard Shift / touch rim-push. Solo feel may keep turbo only if
  sim keys it on replicated input state, identical for host/guest.
- RS flick dribble (Hesi/InOut pad-only moves): keep, but online the flick
  resolves to the same press events keyboard sends (Q/E/F/R + Hesi/InOut press
  ids in the input frame) so guest shadow-sim matches. No pad-only sim paths.

## 3. Analog triggers (L2/R2, LT/RT)

Buttons 6/7 report `value` 0..1 (and `pressed`). Current code thresholds at
`.35` into booleans. Spec:

- **Dash (R2/RT):** engage at value ≥ 0.35, release at ≤ 0.20 (hysteresis,
  no chatter at threshold). Analog magnitude may scale dash blend visually
  but sim input is boolean `sprint` — parity with Shift/touch.
- **Lock-on (L2/LT or R1/RB):** same thresholds. Either input sets `lock`.
- **DualSense adaptive triggers:** not available via Gamepad API (WebHID
  only, §9). Triggers behave as plain analog. Do not promise resistance.
- **Trigger stops (DualSense Edge / Elite):** short-throw stops mean value
  may top out < 1.0; thresholds above already tolerate that. Never require
  value > 0.9 for anything.
- Firefox: DualSense triggers report analog values; Xbox via XInput analog.
  Some Firefox/Linux combos report triggers as buttons only — boolean
  fallback (`pressed`) must work with value ignored.

## 4. Glyphs & UI

- One glyph table keyed by family; every prompt renders from it: HUD command
  strip, help modal, ready tip ("Hold □ / X, release in green"), lobby,
  pause menu, disconnect toast, settings.
- PlayStation: ✕ ○ □ △ (use text glyphs, not images — zero external assets),
  L1/R1/L2/R2/L3/R3, Create, Options, D-pad arrows.
- Xbox: A B X Y, LB/RB/LT/RT, LS/RS, View, Menu. Letter colors optional;
  keep ink-card style, color is decoration never the only distinguisher.
- **Lobby controller chip:** shows detected pad: "🎮 DualSense connected" /
  "🎮 Xbox controller connected" / "🎮 Controller connected (unrecognized)".
  Updates live on connect/disconnect/family change.
- **Glyph override setting:** Auto / PlayStation / Xbox, persisted
  (localStorage). Covers misdetection, XInput-mode DualSense (DS4Windows),
  and preference. Auto is default.
- Menu/lobby fully pad-navigable: D-pad + LS navigate, ✕/A confirm, ○/B back,
  L1/R1 (LB/RB) switch tabs, Options/Menu pause. Focus ring always visible
  when pad is last-used input. Ready-up, rematch, join-code entry reachable
  by pad (code entry: D-pad/LS cycles characters or falls back to keyboard —
  never a dead end).
- Deadzone: radial LS deadzone 0.17 with rescale (existing), RS flick
  threshold 0.63 / neutral reset 0.32 (existing). Add settings sliders?
  No — fixed, tuned; drift guard: if LS rests > 0.25 at connect, raise
  deadzone to rest+0.05 for that session and note it in diagnostics.

## 5. Rumble

`gamepad.vibrationActuator.playEffect('dual-rumble', {duration, strongMagnitude, weakMagnitude})`.

- **Chrome/Edge:** works for Xbox (XInput) and DualSense. Xbox trigger
  motors via `'trigger-rumble'` where `actuator.effects` lists it
  (Chrome/Edge Windows) — optional garnish, dual-rumble is the baseline.
- **Firefox:** no `playEffect` (legacy `hapticActuators[0].pulse()` in old
  builds, often absent). Feature-detect; absent = silent no-op. **Never**
  error, never block. CEO plays on Firefox — rumble simply won't fire there;
  UI copy must not promise it ("Rumble: on (where supported)").
- **Safari macOS 16.4+:** dual-rumble yes; iOS no.
- Events (short, tasteful, settings toggle default on):
  - Shot release in green: weak 0.35, 60ms. Brick/airball: strong 0.5, 120ms.
  - Block/steal success: strong 0.7 weak 0.4, 100ms. Ankle-breaker suffered:
    strong 0.9, 200ms. Score conceded: strong 0.4, 150ms.
  - Countdown beeps: weak 0.25, 50ms each; tip-off strong 0.6, 120ms.
  - UI confirm: weak 0.15, 30ms. No rumble on hover/navigation.
- Cap: max one effect per 80ms, cancel on disconnect/pause. Rumble is local
  presentation only — never in sim, never sent over network, opponent's pad
  rumbles from their own client's events.

## 6. Browser differences (test matrix core)

| | Chrome/Edge Win | Firefox Win | Chrome Mac | Safari Mac |
|---|---|---|---|---|
| DualSense USB/BT | standard, glyphs PS, rumble ✓ | standard, glyphs PS, rumble ✗ | standard, rumble ✓ | standard, rumble 16.4+ |
| Xbox USB/BT/dongle | XInput generic id, glyphs Xbox, rumble ✓ + trigger-rumble | standard, ids visible, rumble ✗ | standard, rumble ✓ | standard |
| XInput pad (his current) | generic id, Xbox glyphs | ids or generic | — | — |

- Firefox requires the page focused + button press before pad appears;
  same fingerprinting guard everywhere.
- Bluetooth vs USB: identical mapping; BT DualSense may report extra axes
  (gyro) in some stacks — read axes 0–3 only, ignore the rest. Touchpad,
  gyro, lightbar, adaptive triggers: not in Gamepad API, out of scope v1.
- Polling: read pad once per rAF, emit the standard 60Hz input frame
  (`{mx,mz,sprint,hands,press[]}`) identical to keyboard/touch producers.
  Press edges carry press IDs (netcode dedupe). Hold duration for shots
  measured host-side from press/release edges — pad shoot button and RS
  stick-shot both emit clean edges (fix known `hold=f.dt` retroactive
  offset per qa-netcode: clamped timestamp offset in frame).

## 7. Settings

- Controller section: detected pad name + family, glyph override
  (Auto/PS/Xbox), rumble on/off, test-rumble button (fires dual-rumble;
  if no actuator, button disabled with "not supported in this browser").
- Persist override + rumble pref only. No persisted pad index.

## 8. Acceptance gates

1. DualSense USB + BT, Chrome and Firefox: detected "DualSense", PS glyphs
   in strip/help/lobby, full solo game playable, shoot/steal/block/dash/
   lock-on all fire, pause menu pad-navigable.
2. Xbox Series USB + BT, Chrome and Firefox: detected Xbox, Xbox glyphs,
   same full-game pass. XInput generic pad: Xbox glyphs, no regression
   (CEO's current controller keeps working).
3. Glyph override flips all prompts instantly; Auto restores detection.
4. Trigger thresholds: slow squeeze engages dash once (no chatter),
   short-throw trigger stop still dashes/locks.
5. Rumble fires on Chrome (both pads), silently absent on Firefox,
   toggle kills it, test button honest about support.
6. Online: pad guest vs keyboard host full match; input frames identical
   shape; no pad-only sim advantage (turbo parity); disconnect pad
   mid-match → grace flow, keyboard takeover works.
7. Lobby: ready-up, rematch, pause, join flow reachable by pad alone.
8. Sign-off: CEO playtest with real DualSense + real Xbox pad (his PC,
   Firefox + Chrome). Sandbox has no physical pads — probe can only verify
   detection/glyph logic against synthetic ids; never claim "native support
   verified" from sandbox.

## 9. Out of scope v1 (named, not silent)

- WebHID DualSense extras: adaptive trigger resistance, lightbar, touchpad,
  gyro, battery. Chrome/Edge only, needs user chooser gesture. Possible v2
  "DualSense extras" toggle; game must remain fully playable without it.
- Remapping UI (bindings fixed; glyph override only).
- Multiple local pads / local 2P (online is the multiplayer; one pad = player).
