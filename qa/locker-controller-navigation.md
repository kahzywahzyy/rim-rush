# Locker-room controller navigation audit (Lane B)

Scope: read-only audit of `index.html` as checked out in
`~/workspace/rim-rush-controls/` (Juno's controller branch state). Muse's
footwear locker UI (model + upper + trim + sole = four fields) is on a separate
branch and is **not** in this file, so shoe-field findings are conditional on
how Muse builds those rows. No compatibility-code changes are proposed;
`standardize()` / `pickController()` / raw-Sony / custom-map code must not be
touched for this.

## How pad navigation works today

Two different models exist; do not mix them:

- **Home / locker / settings / device** (`homeOpen`): `pollPadInner` routes to
  `menuPad(b, prevB, lx, lz)` (index.html:799, 2040–2047). Selection is
  `rrIndex` over `[data-row]` elements (`rrRows()`/`rrSelect()`, 1987–1988),
  shown by the `.hot` class (CSS lines 20, 24). DOM focus is **not** moved;
  `onfocusin` only syncs `rrIndex` from mouse/keyboard focus (2017–2020).
- **Online lobby** (`lobbyOpen`): real DOM focus over `button,input`
  (789–798); all four directions just move focus linearly (left/up = previous
  item, right/down = next), confirm clicks the focused element, button 1
  clicks Back. There is no left/right value-cycling in the lobby.

`menuPad` bindings (standardized button indices from `standardize()`, 660–695):

| Input | PS5 | Xbox | Action |
|---|---|---|---|
| D-pad up/down (12/13) or LS vertical past 0.6 | D-pad / LS | D-pad / LS | Move row (`rrSelect(rrIndex±1)`, wraps modulo row count) |
| D-pad left/right (14/15) or LS horizontal past 0.6 | D-pad / LS | D-pad / LS | Cycle value (`rrAdjust(∓1)`) |
| Button 0 | ✕ | A | Confirm (`rrAct()`); on a value row this **advances the value by one** (2002) |
| Button 1 | ○ | B | Back (`rrBack()`) |
| Button 9 | Options | Menu | Also Back in menus (in game it pauses) |

Current locker rows (1981): `number, hair, skin, shoe` value rows, then
"Turn player", then Back = 6 rows. Entering the locker highlights row 0
(Jersey); Back returns to home with "Locker room" highlighted (`rrBack`,
1944–1947). `shoe` is one row of 6 color chips (`rrRow`, 1962–1968); pad
left/right cycles the chosen chip with wrap (`rrAdjust`, 1989–1999), and the
player redress is immediate (`dressPlayer(me, look)`, 1995).

## What already works for four shoe fields

**If** Muse implements model/upper/trim/sole as four ordinary `rrRow` value
rows (each a single `[data-row]` with `data-key`, an entry in `rrOptions`, a
label in `rrNames`, and a valid initial value in `look`), existing navigation
covers them with zero nav changes:

- Up/down traverses all rows including the four new ones (locker becomes
  number, hair, skin, shoe-model, shoe-upper, shoe-trim, shoe-sole, Turn,
  Back = 9 rows), wrapping from Back up to Jersey and vice versa.
- Left/right cycles each field independently, wrapping at both ends.
- ✕/A advances the highlighted field one step; ○/B and Options/Menu go Back.
- `rrSelect` scrolls the highlighted row into view (`scrollIntoView`
  block:'nearest', 1988), which matters once 9 rows exceed the viewport.
- Mouse/touch/keyboard paths (click chips/arrows, arrow keys, Enter/Space,
  2004–2039) keep working alongside pad, since they share `rrIndex`.

## What will break or be unreachable

1. **Sub-controls inside one row are pad-unreachable.** `menuPad` is strictly
   1-D: row index + `rrAdjust(dir)` on that row's `data-key`. If the four
   shoe fields are one "Sneakers" row containing four sub-selectors, tabs, or
   a chip grid, left/right can only cycle the row's single key and ✕/A only
   calls `rrAdjust(1)` — model/upper/trim/sole cannot be individually
   reached by pad. Same failure if fields are plain `rrAction` buttons with
   no `data-key`: left/right and confirm are dead (`rrAdjust` returns on
   `!k`, 1990; `rrAct` has no handler for them, 2002). **Requirement: four
   separate `[data-row][data-key]` rows.**
2. **Inputs/selects expecting DOM focus won't work.** Pad nav never focuses
   elements in the locker. A shoe field built as `<input>`/`<select>` (like
   the jersey-number input, which pad can only increment/decrement) cannot be
   typed in or opened by pad. Keep fields as cycle rows.
3. **Raw values will show unless Muse labels them.** Chip rendering is
   hard-coded to `k==='skin'||k==='shoe'` (1962); new keys fall through to
   prev/next arrows + raw value text (1970). A numeric model index would read
   "0/1/2…" and a hex color would read as a number. Muse must extend the
   description/chip rendering for the new keys (display only) or store
   human-readable option strings in `rrOptions`.
4. **Invalid initial value skips an option.** `rrAdjust` uses
   `a.indexOf(obj[k])`; if `look[key]` isn't in `rrOptions[key]`, indexOf is
   −1, so right selects option 0 but left selects `length−2`, silently
   skipping the last option. Initial values must be members of their option
   lists (also after any look-object migration from the old single `shoe`).
5. **No hold-to-repeat.** D-pad and buttons are edge-triggered; LS uses an
   axis latch (`rrAxis`, 2041) so holding the stick moves exactly one row /
   one value step until it recenters or changes axis. Cycling a long color
   palette is one press per color. Keep palettes modest (current shoe row:
   6) or accept slow cycling; do not add repeat inside compatibility code.
6. **Diagonal LS is vertical-first.** Axis decoding checks `|lz|>.6` before
   `|lx|>.6` (2041), so a down-right diagonal moves the row and ignores the
   horizontal component until the stick recenters/changes axis. Rolling from
   down to right without recentering will not cycle a value. This is existing
   behavior on all menu pages; acceptance tests must include diagonals so it
   isn't misreported as a shoe-field bug.
7. **Confirm only moves forward.** ✕/A on a value row = next option; there is
   no confirm-backward. Overshooting a color means cycling all the way
   around or using D-pad left. Fine if palettes stay small.
8. **Left/right on Turn/Back rows is dead** (no `data-key`). Harmless, but
   with 9 rows users will land on them often; highlight must stay obvious.
9. **No glyph prompts in the locker.** The only pad legend is in pause help
   ("D-pad selects, ✕/A confirms, ○/B resumes", 618) — it doesn't mention
   left/right changing values or ○/B going back in menus. If Muse adds a
   locker footer, glyphs must come from the same `pad.ps` family logic as
   `hints()` (613–618): ✕/○/Options vs A/B/Menu. Hard-coded Xbox letters
   would be wrong on DualSense and vice versa.
10. **DOM-focus loss on adjust.** `rrAdjust` replaces the row's `outerHTML`
    (1998); any mouse/keyboard focus inside it is dropped to `<body>`. Pad
    state (`rrIndex`) survives, so pad-only flow is fine, but mixed
    mouse+pad use can look like focus "jumped". Pre-existing; verify it
    doesn't strand keyboard users on the new rows.
11. **Panel height.** 9 locker rows at 3.3em (2.8em under 510px height, CSS
    line 48) plus heading/Turn/Back will overflow short viewports. The panel
    scrolls (`overflow:auto`, line 5) and `rrSelect` scrolls the hot row
    into view, but Back may start off-screen. Must be checked at small
    heights, not just desktop.

## Acceptance tests (physical pads; simulated input does not count)

Run the full list on **PS5 DualSense** (Chrome/Edge standard mapping **and**
Firefox, USB and Bluetooth where available) and on **Xbox/XInput** (USB and
Bluetooth; include a generic XInput pad if available). Record browser,
connection, and mapping shown in Settings → Controller for each run.

Entry/exit:
- [ ] From home, D-pad down ×3 to "Locker room", ✕/A enters; Jersey row is
      highlighted. Repeat entering with LS only.
- [ ] ○/B returns home with "Locker room" highlighted; re-enter and return
      with Options/Menu.
- [ ] Up from Jersey wraps to Back; down from Back wraps to Jersey.

Four shoe fields (model, upper, trim, sole):
- [ ] Each field is its own highlighted row reachable by up/down alone;
      highlight is visible on every row including Turn and Back.
- [ ] On each field, D-pad right cycles through **every** option and wraps
      to the first; D-pad left cycles backward and wraps to the last. No
      option is skipped in either direction.
- [ ] LS left/right cycles the same way; holding LS or D-pad does **not**
      auto-repeat (one step per press/deflection).
- [ ] ✕/A on each field advances one option; the shoe on the player model
      updates immediately for model, upper, trim, and sole independently
      (changing one does not reset the others).
- [ ] Field labels/values are human-readable (model names, color names or
      chips) — no raw indices/hex.
- [ ] Diagonal LS (down-right, up-left) moves rows only, never changes a
      value unexpectedly; rolling down→right without recentering does not
      double-step.
- [ ] "Turn player" rotates with ✕/A; left/right on Turn and Back does
      nothing and doesn't lose the highlight.

Glyphs/prompts:
- [ ] Any locker footer/help shows ✕/○/Options on DualSense and A/B/Menu on
      Xbox; glyphs flip correctly if the pad family changes mid-session.
- [ ] Pause help legend matches actual locker behavior.

Robustness:
- [ ] Disconnect the pad in the locker: no stuck highlight/input; reconnect
      (same pad) resumes navigation; a button held during reconnect does
      not fire confirm/back.
- [ ] Second pad connected idle/drifting does not steal locker navigation;
      deliberate input on it takes over cleanly (existing `pickController`
      behavior, unchanged).
- [ ] Custom mapping (Settings → Controller → Map inputs) completed, then
      locker navigation retested; Restore defaults retested.
- [ ] Small viewport / short window: all 9 rows reachable, highlighted row
      always scrolled into view, Back reachable.
- [ ] Mouse + pad mixed: click a shoe chip/arrow, then continue with pad;
      highlight and value stay consistent. Keyboard arrows/Enter likewise.
- [ ] Locker choices persist into a match (Play CPU) and the guest/host look
      still syncs online; changing shoes does not affect gameplay inputs.

Merge gate: four fields are separate cycle rows; both pads pass the lists
above on real hardware; no diff in `standardize()`, `pickController()`,
custom-mapping, or button-index code.
