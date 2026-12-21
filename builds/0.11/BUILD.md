# Rim Rush build 0.11

- Version: 0.11
- Date: 2026-12-19
- Base commit: `72493187cdfccb49b8a284b340f7247015e592d9` (build 0.10)
- File size: 1019627 bytes
- SHA-256: `2d40ccbc6cff666c8f2b82791e24be4cc559d65f35592144fb3d154a9b8ff9b4`

## Changes

- High top reworked: fade base that meets the skull plus a Subway
  Surfers-style shaved slit cut into the right side, tinted to the
  chosen skin tone.
- New locker option: Headband On/Off (default On). Saved on device and
  synced online through the look; old saves and old clients without the
  field keep the headband on.
- Hairlines cleaned up on every style: cap front edges sit above the
  brows and bases meet the skull, so hair reads clean with the
  headband on or off. Quiff, Curls, Fade, Top knot and Shaved kept.
- Mohawk touched up: narrow shaved-sides base and a faceted low-poly
  fin of elongated orbs instead of blocky boxes.
- Cornrows touched up: segmented rows following the scalp curve from a
  clean front hairline over the crown to tapered nape ends.
- Afro raised and Dreads cap adjusted for the same clean hairline.

Strict low-tri budget: detail-0 hair caps, 5-sided cornrow rows and
dread locks, fewer afro puffs/mohawk segments. Approx hair tris:
Fade 36, High top 92, Top knot 100, Quiff 72, Mohawk 252,
Cornrows 316, Dreads ~256, Afro 324. Shapes previewed in Blender
(headless Cycles) and matched with single-HTML primitives.

Shader, PeerJS room codes, meter and gameplay untouched.
