# Rim Rush build 0.3

- Version: 0.3
- Date: 2026-12-19
- Base commit: `a79fde7bc8a7da4607d5a531ffa8898512b38958` (build 0.2)
- File: `index.html`, 1004311 bytes
- SHA-256: `f359297a4a18d6887276603b1aedab29e1f27ea894c7cafb24440a2d2d89a7ff`

## What changed

- Top UI uniformity: scoreboard and top-right buttons now match the bottom
  panel / pause / settings system (skewed Impact, paper/pop/cyan, dark
  panel). Logo plate light-restyle to dark, logo itself unchanged. Rule
  badge and scoring flash brought into the same system.
- Stamina meter moved off the scoreboard onto the player: segmented ring
  around the circle below each player by default, customizable in Settings
  (Ring / Left / Right / Below / Above), persisted on device.
- Shot meter same customizable placement/rotation; fixed horizontal meter
  removed. Visual only: timing, green window, and grading unchanged.
- Scoring popup words upgraded: varied fun basketball calls per shot type
  (dunk, layup, jumper, three, fadeaway, block, steal, misses), scorer
  color-coded, ANKLE BREAKER! kept. No "you/CPU + verb" labels.
- Fadeaway entry root-cause fix: 0.2's lean blend failed Jonathan's
  verification (still harsh). Entry now has its own visual clock (flick
  shots no longer start half-leaned), captured entry pose (post/move/gait)
  decays instead of snapping, velocity snap removed, plant-dip-lean
  sequencing. Transition out, fall, meter, and layup preserved.
- Settings/locker persistence restored (localStorage, this device only).
- Added `docs/catch-up-for-codex.md` for Codex returning from break.

## Unchanged

- Meter timing/grading, ball weight (gravity 14.6), room codes/manual
  invite, controllers, Juno shader, selectable hoops, online protocol
