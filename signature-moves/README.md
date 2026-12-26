# Rim Rush — signature moves, second pass (v2)

All optimized (second-pass) signature move trajectories, put here 2026-12-26 so Codex/Astra can work on them.

## What's here

- `moves/<player>/*.json` — 65 trajectory files, 30 players.
- `MANIFEST.json` — file list with sizes and sha256.

Each trajectory: `{scenario, dt (1/90), moveStart, heel_raise, events, samples[]}`.
Samples are per-tick pose channels (`root.x/z/yaw`, `hip.y`, `torso.*`, arms, legs, shoes, ball) in the in-game model's space, rendered/QA'd against the actual game model.

## Rules that produced these (do not break)

- Going forward every character gets the same two animations: **jumper + stepback**. Older varied second moves in here (fades, catch-hold, iso/jab, skyhook, crossover) are kept for later implementation, not thrown away.
- Feet clearly leave the ground; heel raise into toe-off on every jumper (9 ticks, shoe pitch 0→0.55 rad clamped).
- Shots must not read as a floater/toss: hand/wrist cranks back above the head at the set and flicks through release. The model has no real hands, so forearm/hand-end pitch and ball path are exaggerated.
- Recognizable form is the bar — equip Curry, it must read as Curry. Exaggeration is flagged readability, not measured data.
- No free-throw numbers in regular jumpers. Eras/strata never pooled.
- Generic in-game names only when shipping. Player folder names here are study labels, never shipped names/likenesses.
- Nothing here is shipped to the game/Pages. Local test builds first, ship only on CEO order.

## Status / gaps

- Second pass done through Harden in tier order. **Irving** trajectories are authored but render/QA was paused before completion — treat as unverified.
- Miller excluded: its `v2_curl` file is a first-pass variant, not a second pass.
- Remaining ~20 players not yet second-passed (paused 2026-12-22).
- Formal measurement bar not met for these (0 HIGH core, spatials LOW/null, estimates flagged in dossiers). CEO eye/playtest is sign-off, not probes.
- Known integration gaps: shot-family MoveDef precedent, params-to-trajectory sampler consolidation, dip/set/guide-off events, ball-release handoff, foot ownership. Locked trajectories must convert without losing heel raise, foot sequence, timing, jump height, or form distinctions.
