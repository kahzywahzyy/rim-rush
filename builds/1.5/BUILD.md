# Rim Rush build 1.5

- Version: 1.5
- Date: 2026-12-19
- Base commit: `41b3f8672af207cf9837d5ff3b8065d8246adcb0` (build 1.4; note VERSION still said 1.3, fixed here)
- File: `index.html`, 1009638 bytes
- SHA-256: `19cde96d08ceca277cc595654a6d0e71cdefc5ac2879aecdf42954f2cecf25e0`

## What changed (organization + safe optimization only, no gameplay change)

- Game script labeled with chunk banners: Config, Math, State, Sim,
  Animation, World, Render, Input, UI, Audio, Net, Boot. Banners mark the
  existing execution order; no block was moved across a declaration it
  depends on (single-file TDZ safety). Next pass can pure-move whole
  function blocks chunk by chunk.
- Cross-chunk tuning constants extracted to one frozen `CFG` table
  (gravity 14.6, walk/turbo speed, restricted-arc range, three-point
  distance, ball radius, rim height) with identical values.
- DOM lookups cached in `$` with an `isConnected` re-check, so per-frame
  tip/time/flash lookups stop hitting `getElementById` while dynamically
  recreated elements (settings/lobby) still resolve fresh.
- Removed proven-dead loft/merge/part helpers (zero references).

Preserved: gameplay, meter/grading, Juno shader (`playerVariants`,
`sunlit(ball)`), PeerJS room codes (`CREATE ROOM`), LB/L1 post,
right-stick standing dunk, fadeaway fall, ball weight, sounds (no squeak).
