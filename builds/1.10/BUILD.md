# Rim Rush build 1.10

- Version: 1.10
- Date: 2026-12-19
- Base commit: `251b1adeca0767d246fb498993b143ae8eb2fa62` (build 1.9)
- File size: 1018570 bytes
- SHA-256: `2a355a2f2e0751c8321087c826f7ba22637a05f20e709c8e3c79cd77d326d139`

## Changes

- Ball trail Length and Width options removed from the locker. Length is
  fixed at Medium (life .28) and width at Slim (.55) everywhere trails
  render; old saved/online trailLength/trailWidth values are ignored and
  normalized to Medium/Slim.
- Five new hairstyles in the existing system, locker-selectable and synced
  online through the look: Mohawk, Afro, Cornrows, Dreads, Quiff
  (appended after Curls/Fade/High top/Top knot/Shaved, so old saves keep
  their style).
- More fill colors (append-only): meter fill adds Green, Blue, Orange,
  Red, Teal, Lime; ball panels add Green and Pink; trail colors add
  Green and Blue. Existing indices unchanged, so saves/sync stay valid.

Shader, PeerJS room codes, meter and gameplay untouched.
