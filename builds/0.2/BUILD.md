# Rim Rush build 0.2

- Version: 0.2
- Date: 2026-12-19
- Base commit: `f29d4d6277910a5bc571aa5d4ed65ac5effe6bee` (build 0.1)
- File: `index.html`, 994056 bytes
- SHA-256: `e2b35832a60cd01fe54563942738ed0b21d70e2e16cadd9b9a512f1c4d06eca5`

## What changed

Fadeaway entry transition added (visual only). The fadeaway used to snap
into its lean instantly while the exit/fall transition was smooth; entry
now eases in, matched across body, ball, and arms:

- Body lean (`fadeAmt`) entry eases over 0.30s instead of 0.16s, in both
  the gather and the cancelled-gather (gather-out) branches, so a cancelled
  fade stays continuous with the gather it came from.
- Release seeds the exit from the entry amount actually reached
  (`fadeAmt0`), easing to full lean over 0.12s before the existing
  out/fall curve. At a normal green release the entry is already complete
  (`fadeAmt0` = 1), so the approved out-transition and fall are identical.
- Ball pocket blend for fades eases over 0.20s instead of 0.13s (including
  gather-out); non-fade shots keep 0.19s.
- Shooting-arm weight and hand-contact blend for fades ease over 0.22s
  instead of 0.17s (including gather-out); non-fade shots keep 0.17s.
- Leg launch-point blend lasts 0.22s instead of 0.125s, only during a
  fadeaway gather; all other states keep 0.125s.
- A fadeaway started without a dribble move now captures the ball's actual
  starting position (`gatherBall`), so the ball eases from where it really
  was instead of snapping to the gather path.

## Unchanged

- Aim, hold timing, green zone/meter, release timing and grading
- Shooter movement lock and fadeaway drift velocity
- Fadeaway out-transition, fall, and follow-through
- Layup, dunk, and all other finishes
- Ball weight from 0.1 (gravity 14.6, bounces, dribble)
- Room codes / manual invite, controllers, Juno shader, selectable hoops
