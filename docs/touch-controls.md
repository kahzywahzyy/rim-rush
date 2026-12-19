# Rim Rush — Touch Controls Design (phone joiners)

Status: design spec for builder. Grounded in `Rim_Rush.html` as built and
`netcode-spec.md` input frame. Touch is a third **input producer** beside
keyboard/gamepad: it emits the exact same frame
`{mx, mz, sprint, hands, press[]}` at 60 Hz. No sim changes, no touch-only
mechanics, no extra aim assist. If a move can't be done on touch, that's a
bug in this layer, not a balance decision.

## 1. The input set touch must cover (parity checklist)

From the game as built:

| Action | Keyboard | Phase |
|---|---|---|
| Move (analog) | WASD | all |
| Sprint | Shift (hold) | offense / loose |
| Lock-on slide | Shift (hold) | defense |
| Crossover | Q | offense |
| Behind the back | E | offense |
| Between the legs | F | offense |
| Stepback | R | offense |
| Shoot (hold, release in green; quick tap = fake) | Space | offense |
| Steal (tap, on exposed bounce) | Q | defense |
| Hands up (hold) | E | defense |
| Block jump | Space | defense |
| Pause / menu | Esc/P | — (online: does not pause, see lobby-ux) |

Pad-only Hesi/InOut stay pad-only; touch gets the keyboard set. That is the
fairness line: phone = keyboard, neither above the other.

## 2. Layout — landscape, two thumbs, fixed slots

Matches are **landscape only**. Portrait shows the lobby fine; tapping
Ready in portrait shows a rotate prompt ("Turn your phone sideways to
play") over a dimmed court, and the match does not start for that player
until landscape (ready-up waits; the lobby spec's countdown only runs when
both are ready *and* landscape). Spectating in portrait is allowed.

```
┌──────────────────────────────────────────────────────┐
│ [brand]        [score · clock]            [≡ menu]   │
│                                                      │
│                                          ( BEHIND )  │
│   ◯ floating joystick            (BETWEEN) ( CROSS ) │
│        (left 45%)                     ( STEP )       │
│                                        ⬤ SHOOT       │
│ [hint chip, fades]                                   │
└──────────────────────────────────────────────────────┘
```

- **Left thumb: floating joystick.** Touch anywhere in the left 45% of the
  screen (below the scoreboard) and the stick base appears under the thumb;
  drag to steer. Release = neutral. Floating origin matters: fixed sticks
  force thumb-hunting on different phone sizes and grip shifts mid-match.
- **Right thumb: button cluster, fixed positions.** One big primary button
  bottom-right, four smaller buttons arced up-left of it. Positions never
  move between phases — only labels/colors change (§4). Muscle memory is
  the whole point; a button that teleports when possession flips will get
  mis-tapped at the worst moment.
- Buttons are DOM elements over the canvas, `transform`/`opacity` only for
  press feedback, no layout thrash. Translucent ink fill (`#101726cc`),
  2px rim in phase color (cyan offense / red defense, matching the
  scoreboard identity), white Impact/Arial Black labels — same visual
  language as the existing HUD, no new style.

### Sizes (CSS px, minimums — do not shrink to fit art)

- Primary (SHOOT/BLOCK): **88px** diameter.
- Move buttons: **60px** diameter, ≥10px gaps between hit areas.
- Joystick: 120px base ring, 56px knob, 52px max throw.
- Menu button: 44px, top-right, clear of the cluster.
- All targets respect `env(safe-area-inset-*)` — cluster sits inside the
  right/bottom insets so the home indicator and notch never eat a button.
  On very small landscape heights (<380px), scale the cluster to 0.85 but
  never below the 60/88 minimums; steal the space from the hint chip and
  brand instead (brand already hides ≤760px wide).

## 3. Joystick behavior

- Analog: `mx, mz` = drag vector / 52px, clamped to magnitude 1. Camera-
  relative, same mapping as WASD/pad stick.
- Deadzone 0.12 with rescaling (so 0.12→0, 1→1, no jump).
- **Sprint / lock-on = push to the rim.** Magnitude > 0.92 sets
  `sprint=true` (the sim already interprets it as sprint on offense/loose
  and lock-on slide on defense). The base ring lights cyan/red and the
  knob gets a rim highlight when engaged; one short haptic tick
  (`navigator.vibrate(10)`, where supported) on engage, none on release.
  This removes a whole hold-button from a two-thumb layout — the left thumb
  is already there.
  - Risk: accidental sprint when slamming the stick to change direction.
    Mitigate with hysteresis: engage at 0.92, disengage below 0.80, and
    require 60ms above threshold before engaging. Direction changes pass
    through the middle anyway, so this mostly self-corrects.
  - Accessibility fallback (§7): a SPRINT/LOCK toggle button above the
    joystick zone for players who can't reliably hit the rim. Off by
    default, setting persists.
- The stick tracks its `pointerId`; a second left-side touch is ignored
  (no stick stealing). `pointercancel` (call, notification shade, OS
  gesture) = release to neutral and clear all held buttons — never leave
  a phantom sprint/shoot held.

## 4. Button cluster by phase (same slots, relabelled)

Slots: **P** = primary big, **A** = upper, **B** = mid-right, **C** =
mid-left, **D** = lower-left of arc.

| Slot | Offense | Defense | Loose ball |
|---|---|---|---|
| P (88px) | **SHOOT** hold-release | **BLOCK** tap | — (dimmed) |
| A | BEHIND | HANDS (hold) | — |
| B | CROSS | STEAL | — |
| C | BETWEEN | — | — |
| D | STEPBACK | — | — |

- Relabel happens on possession change with a 120ms crossfade; slots that
  go inactive dim to 25% and stop accepting touches (taps fall through to
  nothing — never to the joystick zone, which is left-side only anyway).
- **SHOOT is hold-release, exactly like Space:** press → `shotStart`,
  release → `shotRelease`; quick tap = fake, same timing as keyboard.
  The shot meter moves next to the button: a vertical arc hugging the
  left edge of P, filling toward the green zone, so the player's eyes
  stay on the thumb/court instead of hunting the current center meter.
  Keep the existing meter for keyboard/pad; touch gets the arc version of
  the same data.
- **HANDS is a true hold** (`hands=true` while touched), STEAL/BLOCK/moves
  are press edges into `press[]` with the netcode spec's redundant carry
  (next 2 frames) so a dropped packet can't eat a steal.
- Move buttons fire on **touch-down, not touch-up** (latency), and each
  press gives instant visual squash + optional 8ms haptic. Chaining works
  as built: one queued move while a move animates, chain window 1.16s —
  four thumb taps in an arc is the intended rhythm, buttons sized/placed
  so a rolling thumb can hit B→C→A without lifting.
- Multi-touch is mandatory: joystick + SHOOT hold + (rarely) a move tap
  must all register simultaneously. Track every button by `pointerId`
  with `setPointerCapture`; a finger sliding off a button still counts as
  held until lift (for SHOOT/HANDS), but sliding *onto* a neighboring
  button does not trigger it (no rollover activation — prevents fat-thumb
  crossovers).

## 5. When touch UI appears

- Show when `matchMedia('(pointer: coarse)')` matches **or** on first
  `touchstart`, whichever first. Hide the keyboard hint strip (`#strip`)
  and show a touch hint chip instead.
- If a keyboard/gamepad input arrives, fade touch UI out; next touch
  brings it back. Last-input-wins, same as the pad/keyboard swap today.
- Settings toggle: Touch controls Auto / Always / Never, persisted in
  `localStorage`. "Always" covers touchscreen laptops; "Never" covers
  phone-with-controller players.
- Lobby/menu/rematch screens are plain tappable DOM already (lobby-ux);
  ensure every lobby target is ≥44px and the room-code field uses
  `inputmode="text" autocapitalize="characters"` so phones don't fight
  the code entry. Invite-link join must land playable with zero typing.

## 6. Browser/OS friction to kill

- `touch-action: none` on canvas + control layer; `preventDefault` on
  `touchmove` in the game surface — no pull-to-refresh, no scroll, no
  double-tap zoom mid-possession. Pinch zoom disabled in-match via
  viewport meta (already `initial-scale=1`; add `maximum-scale=1,
  user-scalable=no` for the game page).
- Long-press callout / text selection off (`-webkit-touch-callout: none`,
  `user-select: none` — body already has the latter).
- iOS Safari: no `vibrate` (fine, visual feedback carries it); audio
  unlocks on first tap (lobby Ready tap counts); 100dvh sizing so the
  collapsing URL bar doesn't resize the court mid-match — lock canvas
  size at match start, re-fit only on orientation change.
- Fullscreen: offer "⛶" in the menu on Android Chrome (`requestFullscreen`
  on user tap); iOS has no element fullscreen for this — don't fake it,
  safe-area layout is the answer there.
- Backgrounding (call, app switch): release all inputs immediately, then
  the lobby spec's disconnect/reconnect flow owns it. On return, controls
  re-arm only on fresh touches — no stuck states.

## 7. Accessibility & options (persisted, in pause menu)

- **Left-handed mirror:** joystick right, cluster left. One toggle,
  layout mirrors exactly.
- **Button size:** Standard / Large (×1.2, cluster grows up-left, P stays
  anchored bottom-right).
- **Sprint:** Stick-rim (default) / Toggle button / Hold button.
- **Haptics:** on/off (Android only; hide the toggle where unsupported).
- Labels are text, not icons-only, and phase is never color-alone
  (SHOOT vs BLOCK text changes too).

## 8. Teaching it

- First touch match: 20-second practice vs CPU prompt before first online
  ready-up is *offered* (skippable, never blocking the invite flow):
  "Drag to move · push far to sprint · hold SHOOT, release in green."
- In-match hint chip bottom-left, contextual like today's strip
  ("OFFENSE — tap moves to shake him · hold SHOOT"), shown for the first
  3 possessions of each phase, then gone for good (persisted flag).
- Pause menu help swaps keyboard text for touch text when touch was last
  input, mirroring the existing pad-help swap.

## 9. Fairness / netcode notes

- Touch emits the identical input frame; host authority, shot-hold
  measured host-side from `shotStart`→`shotRelease` arrival, steal/block
  rewind — all unchanged from netcode-spec. Touch adds ~1 frame of
  browser input latency vs keyboard; prediction covers movement, and the
  green-release window is a hold-duration, so no compensation hack needed
  or wanted.
- No touch-only assists. Lock-on slide assist is sim-side and identical
  for everyone; the stick-rim sprint is an input mapping, not an assist.
- Sample touch state into the 60 Hz input frame; use
  `getCoalescedEvents()` where available for the joystick so fast drags
  don't stair-step.

## 10. Build order & acceptance

1. Input producer: joystick + cluster emitting the standard frame; solo
   vs CPU fully playable on a phone. **Gate: beat the CPU on touch.**
2. Phase relabelling, shot arc meter, hint chip, help swap.
3. Landscape gate, safe areas, dvh lock, backgrounding release.
4. Options (mirror, size, sprint mode, haptics), practice prompt.
5. Online: phone guest vs desktop host and phone-vs-phone, relay mode.

Acceptance tests:
- Every §1 action reachable on touch; chain of 4 varied moves inside the
  1.16s window doable by thumb (test with a real thumb, not a mouse).
- Hold SHOOT + steer with joystick + release in green, 10/10 attempts
  register; quick-tap fake never becomes a shot.
- Defense: lock-on slide via rim-push tracks the handler; STEAL tap on
  exposed bounce registers; HANDS hold + move simultaneously.
- Possession flip mid-thumb-press: no stuck button, no phantom press from
  the relabel.
- Incoming-call simulation (`pointercancel` + visibilitychange): inputs
  zeroed, reconnect flow clean, no stuck sprint on return.
- Small phone landscape (e.g. 667×375) and large (932×430): cluster
  inside safe areas, court center unobstructed, scoreboard readable.
- iOS Safari + Android Chrome, real devices. Emulator-only sign-off is
  how phone bugs ship; Jonathan's phone is the verdict.
