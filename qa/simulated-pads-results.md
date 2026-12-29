# Rim Rush — Simulated DualSense/Xbox pad verification (Lane D)

**SIMULATED ONLY.** Synthetic Gamepad objects in Node. No physical DualSense,
Xbox, XInput, or friend's controller was tested; nothing here proves real
hardware, browser, USB/Bluetooth, or online-guest behavior.

- Date: 2026-12-19
- Script: `qa/simulated-pads.mjs` — run with `node qa/simulated-pads.mjs`
- Method: the script extracts `padSlot`, `gamepads`, `pressed`,
  `standardize`, `pickController`, and the pad state declarations **verbatim
  from `../index.html` at runtime** and evals them with stubbed
  `cl`/`abs`/`navigator`/`performance`/`pad`. No hand-copied replica, and
  `index.html` / compatibility code was not modified.
- Result: **31 passed, 0 failed** (exit 0).

## Coverage

| Case | Asserted |
|---|---|
| DualSense standard mapping | Name `DualSense`, PlayStation glyph family (`ps=true`), axes passthrough, cross/square/R2 standardized buttons, circle off, dead-zone cfg default 17 |
| DualSense raw Sony/Firefox (`mapping=""`) | RY read from axis 5 (not trigger axis 3); raw square→b[2], raw cross→b[0]; L2 from trigger axis 3; D-pad hat axis 9 up/right; R2 axis-4 hysteresis sequence off→on→hold→off (engage ≥.35 travel, hold >.20) |
| Xbox standard | Name `Xbox`, Xbox glyphs, axes, A/B/X/Y/RB/RT |
| Generic XInput (`Xbox 360 Controller (XInput STANDARD GAMEPAD)`) | Name `Xbox 360`, Xbox glyphs, A works |
| Custom-mapped pad | Inverted/rebased axis, RS-y remap, axis-as-button, raw-button remap; slot mismatch does not apply |
| Second idle/drifting pad | Drift 0.45 doesn't steal from current pad; active current pad beats deflecting second pad; 1500 ms takeover guard blocks then allows deliberate takeover; mapping scan pins scanned pad; disconnected pad filtered |
| Thresholds/robustness | `pressed()` 0.35 off / 0.36 on; axes clamped to [-1,1]; NaN axis → 0 |
| Layout override (standard mapping) | Xbox override gives DualSense Xbox glyphs (name kept); Symbols override gives Xbox pad PS glyphs |

## Flags / findings

1. **No-current-pad fallback picks a drifting pad**: with `pad.index=-1`, a
   second pad resting at axis 0.45 is selected by the `>0.4` fallback in
   `pickController()`. Characterized, not changed — compatibility code is
   off-limits in this lane. Worth Astra's awareness for the friend-controller
   scenario: drift only matters before any pad becomes current; once a pad
   is current, the 0.45 drift did not steal.
2. Symbols layout override renames an Xbox pad to `PlayStation` in the
   device panel (glyph family follows the override). Cosmetic, pre-existing.

## Coverage gaps (need real hardware / other lanes)

- Physical DualSense + Xbox/XInput pads, USB and Bluetooth, Chrome/Edge,
  Firefox, Safari: real `Gamepad.id` strings, axis counts/order, hat values,
  trigger rest values, and drift differ from these synthetic objects.
- Raw Sony path with fewer than 10 axes (D-pad button fallback 14–17) and
  with axes length < 6 (RY stays axis 3) — not exercised.
- Symbols override forced on a non-standard non-Sony pad, which enters the
  raw-Sony branch — known fragile, not exercised here.
- `mappingStep()` capture flow (base capture, `.6` detection, completion),
  device panel, lobby/locker-room navigation, pause/menu pad handling.
- `pollPadInner()` integration: flick classification, shot stick, posting,
  defense contest, disconnect/reconnect mid-match, controller switching.
- Online guest input from a real pad, two identical-model pads (slot is
  id+mapping, no serial), rumble, adaptive triggers (out of scope).
- Timing is stubbed (`performance.now`); no frame-rate, jitter, or
  spring-rebound behavior is modeled.
