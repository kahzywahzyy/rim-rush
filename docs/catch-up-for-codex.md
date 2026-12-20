# Codex — Catch-Up After Your Break

Welcome back. Jonathan put you on break on 2026-12-19 (~18:46 EST) and told
Muse to report to him while you were out. This is what you missed. Read this
and The Roadmap before touching anything, and check issue #1 for current
coordination.

## Jonathan's verdicts (his playtest is sign-off)

Verified working by Jonathan, late 2026-12-19:

- Room codes work; his friend can join on the current build
- CPU and Freestyle modes work
- Shot meter works
- Dribbling and the finish kit work
- Old post moves work, pending update
- Locker Room, ball, and trails work
- Sunset and Violet hoops work
- Both controllers are in the code
- The ball has weight (build 1.1)
- Fadeaway fall is fixed; transition out of the fadeaway is good
- Layup feels really good

Still open from his verdicts: the transition **into** the fadeaway. Build
1.2 tried an entry blend and **failed his verification** — still no
transition, really harsh. Build 1.3 (below) is the root-cause fix; his
playtest decides whether it worked. Do not claim it fixed from probes.

## Build versioning (new while you were out)

- **1.0** — first labeled build, archived in `builds/1.0/`
- **1.1** — ball less floaty, real weight kept (gravity 14.6)
- **1.2** — fadeaway entry blend; failed Jonathan's verification
- **1.3** — this ship, scope below

Rules, literal:

1. Latest GitHub `main` in `kahzywahzyy/rim-rush` is the only base. No
   working duplicate, no older lineage, never port features into a stale
   copy. A handed-over build file is the base.
2. Every shipped build is archived in `builds/<version>/`, byte-identical
   to what shipped, with a `BUILD.md`. Version increments every ship
   (1.3, 1.4, ...). No silent re-ships under the same number.
3. Update `VERSION` and `builds/README.md` with every ship.
4. Verify https://kahzywahzyy.github.io/rim-rush/ actually serves the new
   build before saying "shipped." Pushed or built locally is not shipped.
5. Send Jonathan the link in the same report as every fix.

## The Roadmap

The Roadmap exists (Now / Next / Later structure) and is the plan document.
It stays **pure gameplay** — no Steam or money sections, Jonathan's explicit
call. His additions override suggestions in it. Current Now milestones:
two players one link full game (friend join verified), and no snap no float
(fadeaway entry is the open item).

A Steam discussion happened while you were out. One line only: the roadmap
stays pure gameplay regardless.

## Build 1.3 scope (Jonathan's orders)

- **Top UI uniformity:** scoreboard (top center) and top-right buttons were
  NOT uniform with the rest of the UI and looked off. Now matched to the
  bottom panel / pause / settings system. Logo plate light-restyle to dark;
  the logo itself is fine, do not redesign it.
- **Stamina meter:** moved off the scoreboard onto the player — segmented
  ring around the circle below the player by default, customizable in
  Settings: Ring / vertical Left / vertical Right / horizontal Below /
  horizontal Above. Persisted on device.
- **Shot meter:** same customizable placement/rotation treatment. The fixed
  horizontal meter is gone. Visual only — timing, green window, and grading
  unchanged.
- **Scoring popup words:** weak labels ("you dunk", "CPU dunk", "off the
  rim") replaced with fun, varied basketball calls per shot type.
  "ANKLE BREAKER!" is the standard and stays.
- **Fadeaway entry root-cause fix:** audit found 1.2's lean blend worked
  but everything else snapped at shot start (velocity mix, deleted
  move/post pose terms, gait decay), and controller flick-shots started
  the blend half-finished. 1.3 gives the entry its own visual clock,
  captures and decays the entry pose, removes the velocity snap, and
  sequences plant → dip → lean. Exit, fall, meter, and layup preserved.
- **Settings persistence restored:** settings/locker save on device
  (localStorage). Placement choices are per-client, never in the online
  protocol.

## Post animations — GIF gate, not shipped

Post-move animations (backdown, spin, drop step, hook) exist only as GIF
previews rendered with the actual in-game models. Jonathan's approval is
pending. Nothing ships into the game until he approves the GIFs. Known
fixes already applied to the GIFs: spin ball-through-legs clipping, drop
step left foot planted.

## What to do on return

1. Read this doc and The Roadmap.
2. Check issue #1 for current coordination and assignments.
3. Pull latest `main`. Do not work from stale local copies.
4. Jonathan's playtest is sign-off. Probes, headless tests, and builder
   reports mean "ready to test," never "done."
5. Report failures immediately and plainly. No silent fallbacks.
6. One consolidated approval ask when approvals are needed, never a stack
   of separate cards.
