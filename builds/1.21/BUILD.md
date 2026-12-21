# Rim Rush build 1.21

- Version: 1.21
- Date: 2026-12-20
- Source commit: `d5d32e373ffe02c709b5192edd94313ddfa7147a` (build 1.20 live main)
- File size: 1278484 bytes
- SHA-256: `36a63fae8537507884fe191fbb8d0c5e8ff1e20433f13922dbd980132c281383`
- Audio: `audio/` 5 music tracks at repo root (menu + rotation), credits in README.

## Changes

- Starlight Court Vintage Star Court skybox (plum-navy, cream moon) + harmonized court/skyline/palms; animated galaxy shader removed.
- Clean UI: level arrows cycling 3 courts, locker hover zoom, ball color, fixed-set shot meter/stamina placement, Calm UI toggle (default OFF).
- Animation Phase 0+1 transition engine; green spot exact vs 1.20.
- Dunk variants: base, windmill, power, standing, self-lob, standing lob + lob-cancel; ball-wedge (rim/backboard) fix.
- Music A-E (Joth CC0, Kevin MacLeod CC BY 4.0 x3, Ketsa CC BY 4.0, edited for looping) in `audio/`; all shoe squeak + ref whistle SFX removed, no replacement cue.
- Sunset Court third court (Sunset team, Violet Motel + Sunset Strip hoops, train).
- Optimization measured wins (paint/DOM caches, static freeze, FX early-out).
- Bug Fixing Squad final pass: court/team names, pause label, online version guard + stale-connection detection, Vipers stamp once, shot clock default 12 ON with OFF option.
