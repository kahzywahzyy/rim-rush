# Rim Rush build 0.21

- Version: 0.21
- Date: 2026-12-20
- Source commit: `d5d32e373ffe02c709b5192edd94313ddfa7147a` (build 0.20 live main)
- File size: 1278657 bytes
- SHA-256: `257e4416e68d4846b5bbdc4fbabf8bd31ee11ca523c13f8d334eab7fb7e09024`
- Audio: `audio/` 5 music tracks at repo root as base64 text (`.mp3.b64`, GitHub connector is UTF-8 only; game decodes at load), credits in README.

## Changes

- Starlight Court Vintage Star Court skybox (plum-navy, cream moon) + harmonized court/skyline/palms; animated galaxy shader removed.
- Clean UI: level arrows cycling 3 courts, locker hover zoom, ball color, fixed-set shot meter/stamina placement, Calm UI toggle (default OFF).
- Animation Phase 0+1 transition engine; green spot exact vs 0.20.
- Dunk variants: base, windmill, power, standing, self-lob, standing lob + lob-cancel; ball-wedge (rim/backboard) fix.
- Music A-E (Joth CC0, Kevin MacLeod CC BY 4.0 x3, Ketsa CC BY 4.0, edited for looping) in `audio/`; all shoe squeak + ref whistle SFX removed, no replacement cue.
- Sunset Court third court (Sunset team, Violet Motel + Sunset Strip hoops, train).
- Optimization measured wins (paint/DOM caches, static freeze, FX early-out).
- Bug Fixing Squad final pass: court/team names, pause label, online version guard + stale-connection detection, Vipers stamp once, shot clock default 12 ON with OFF option.
