# Rim Rush builds

Every shipped build is saved here, labeled, and never overwritten.

## Current build

**0.34** — see [`0.34/`](0.34/) and [`../VERSION`](../VERSION).

The live game is always the root [`index.html`](../index.html) on `main`,
served at https://kahzywahzyy.github.io/rim-rush/

## How versioning works

- The build live on 2026-12-19 is **0.0** (renumbered from 1.0 on 2026-12-20; Rim Rush is pre-1.0).
- Every build shipped after that increments the minor number:
  **0.1, 0.2, 0.3, ...** (after 0.9 comes 0.10, 0.11, ...)
- The 1.0 release only happens when Jonathan (CEO) calls it.
- One version = one shipped build. No silent re-ships under the same number:
  if the live game changes, the version goes up.

## Shipping checklist (every build, no exceptions)

1. Pull the latest `main`. Never edit a stale local copy or an old build folder.
2. Make the change in the root `index.html`, verify it, push to `main`.
3. Copy that exact shipped `index.html` to `builds/<version>/index.html`
   (e.g. `builds/0.1/index.html`). Byte-identical to what shipped.
4. Add `builds/<version>/BUILD.md` with: version, date, source commit SHA,
   file size, SHA-256, and a short list of what changed.
5. Update `VERSION` at the repo root and the table below.
6. Send Jonathan the link: https://kahzywahzyy.github.io/rim-rush/

Old build folders are read-only history. To roll back, copy that build's
`index.html` over the root `index.html`, ship it as a new version number,
and note the rollback in its `BUILD.md`.

## Build index

| Version | Date | Source commit | Notes |
| --- | --- | --- | --- |
| [0.0](0.0/) | 2026-12-19 | `4303956` | First labeled build. Everything shipped through settings-UI uniformity and credits moved to README. See [0.0/BUILD.md](0.0/BUILD.md). |
| [0.1](0.1/) | 2026-12-19 | base `21319d0` | Ball less floaty: heavier gravity, shorter flight, deader rim/glass/floor bounces, snappier dribble. See [0.1/BUILD.md](0.1/BUILD.md). |
| [0.2](0.2/) | 2026-12-19 | base `f29d4d6` | Fadeaway entry transition: body/ball/arm ease-in matched to the exit, ball start captured; visual only, meter/physics untouched. See [0.2/BUILD.md](0.2/BUILD.md). |
| [0.3](0.3/) | 2026-12-19 | base `a79fde7` | Top UI uniformity, stamina ring on player + customizable meter placements, popup words, fadeaway entry root-cause fix. See [0.3/BUILD.md](0.3/BUILD.md). |
| [0.4](0.4/) | 2026-12-19 | base `f4c653d` | Fadeaway transitions, driving windmill and two-hand power dunk. See [0.4/BUILD.md](0.4/BUILD.md). |
| [0.5](0.5/) | 2026-12-19 | base `41b3f86` | Code organization: chunk banners, CFG tuning table, cached DOM lookups, dead helpers removed. No gameplay change. See [0.5/BUILD.md](0.5/BUILD.md). |
| [0.6](0.6/) | 2026-12-19 | base `28e1876` | Fadeaway momentum through landing. See [0.6/BUILD.md](0.6/BUILD.md). |
| [0.7](0.7/) | 2026-12-19 | base `e8fe02e` | Pull-up momentum, post footwork and guard arm. See [0.7/BUILD.md](0.7/BUILD.md). |
| [0.8](0.8/) | 2026-12-19 | base `933e101` | Narrower greens and faster set shots. See [0.8/BUILD.md](0.8/BUILD.md). |
| [0.9](0.9/) | 2026-12-19 | base `9600361` | Post transitions and depth-tested meters. See [0.9/BUILD.md](0.9/BUILD.md). |
| [0.10](0.10/) | 2026-12-19 | base `251b1ad` | Trail length/width fixed Medium/Slim (options removed, old values normalized), five new hairstyles (Mohawk, Afro, Cornrows, Dreads, Quiff), more fill colors incl. Green, ball panels +Green/Pink, trail colors +Green/Blue. See [0.10/BUILD.md](0.10/BUILD.md). |
| [0.11](0.11/) | 2026-12-19 | base `7249318` | High top side slit, headband on/off locker option, hairlines cleaned on all styles, Mohawk less blocky, Cornrows cleaner. See [0.11/BUILD.md](0.11/BUILD.md). |
| [0.12](0.12/) | 2026-12-19 | base `d991e9a` | High top and Afro reverted to build 0.10 originals; headband on/off kept. See [0.12/BUILD.md](0.12/BUILD.md). |
| [0.13](0.13/) | 2026-12-20 | base `11615f3` | Hair clipping fixes, slim headband, Thick dreads, shoe Default swatches. See [0.13/BUILD.md](0.13/BUILD.md). |
| [0.14](0.14/) | 2026-12-20 | base `967973b` | Flare and Fins uniforms, shorts options and shared dread geometry. See [0.14/BUILD.md](0.14/BUILD.md). |
| [0.15](0.15/) | 2026-12-20 | base `7809441` | Away jerseys removed; Alternate renamed Away (Home/Away only). See [0.15/BUILD.md](0.15/BUILD.md). |
| [0.16](0.16/) | 2026-12-20 | base `7f40c7a` | Seven new clubs and team locations. See [0.16/BUILD.md](0.16/BUILD.md). |
| [0.17](0.17/) | 2026-12-20 | base `701bf25` | Sunset Park Rays. See [0.17/BUILD.md](0.17/BUILD.md). |
| [0.18](0.18/) | 2026-12-20 | base `63065ff` | Delta map and level selection, unique shot clocks, glossy Sunset reflections, comic shader restored, dev tools removed. See [0.18/BUILD.md](0.18/BUILD.md). |
| [0.19](0.19/) | 2026-12-20 | base `82a2c3a` | Sunset Park court renamed Starlight Court (court paint + map selection), Orbit City Comets center-court logo, teams unchanged, old map saves migrate. See [0.19/BUILD.md](0.19/BUILD.md). |
| [0.20](0.20/) | 2026-12-20 | base `3e33e3e` | Starlight Court park overhaul: animated night sky, skyline, court and hoop recolors. Delta map and level selection (live since 0.18) preserved; Miami Sunset overhaul excluded. See [0.20/BUILD.md](0.20/BUILD.md). |
| [0.21](0.21/) | 2026-12-20 | base `d5d32e3` | Big update: Vintage Star Court skybox, clean UI + Calm UI, animation transition engine, 6 dunk variants, music A–E, squeak/whistle removed, Sunset Court third court, optimization, Bug Squad pass. See [0.21/BUILD.md](0.21/BUILD.md). |
| [0.22](0.22/) | 2026-12-20 | base 6bc37fe | Transition engine, lobs, spins, dives, rare finishes, close shots and contest feedback. See [0.22/BUILD.md](0.22/BUILD.md). |
| [0.23](0.23/) | 2026-12-20 | `6386113` | Astra multiplayer parity (protocol 6) + 300ms static pull-up jumper window. See [0.23/BUILD.md](0.23/BUILD.md). |
| [0.24](0.24/) | 2026-12-20 | base `0798777` | Turbo-only fast pull-up jumper (RT+RS-up, 300ms window removed), court ambience layers (no reverb). See [0.24/BUILD.md](0.24/BUILD.md). |
| [0.25](0.25/) | 2026-12-20 | base `547b38e` | Post fade only (LB+turbo+shot; post no-turbo static), combo stepback/pull-up fix on canonical, ambience removed entirely (CEO-scrapped), music untouched. See [0.25/BUILD.md](0.25/BUILD.md). |
| [0.26](0.26/) | 2026-12-20 | base `4a27bac` | Lob timer backboard circle uniform UI, timing unchanged; bug-fix regression pass. See [0.26/BUILD.md](0.26/BUILD.md). |
| [0.27](0.27/) | 2026-12-21 | 61510dd | Momentum-based ankle breakers, missed steals, self-lob timing and live rebounds. See [0.27/BUILD.md](0.27/BUILD.md). |
| [0.28](0.28/) | 2026-12-21 | 9faf45e | Online ankle-breaker animation and self-lob timing sync (protocol 8). See [0.28/BUILD.md](0.28/BUILD.md). |
| [0.29](0.29/) | 2026-12-21 | 6652361 | Sunset Court concrete, Horizon Glass and Mesa Steel backboards with amber shot clocks. See [0.29/BUILD.md](0.29/BUILD.md). |
| [0.30](0.30/) | 2026-12-21 | merge | White mesh net all courts, Sunset clocks themed, Join Room split, version UI, bug/animation/review merge. See [0.30/BUILD.md](0.30/BUILD.md). |
| [0.31](0.31/) | 2026-12-21 | merge | Overhaul: UI fixes, court fixes, reflection off Sunset/Delta, Starlight ground removed, code cleanup, optimization. See [0.31/BUILD.md](0.31/BUILD.md). |
| [0.34](0.34/) | 2026-12-28 | 5418aa4d90d1076531b5cc05e310150460cfbdb6 | Signature forms, Euro cuts and meter tracking |
