# Rim Rush build 0.1

- Version: 0.1
- Date: 2026-12-19
- Base commit: `21319d04e0c439ef88efe89f520166c15f77c266` (build 0.0 labeling)
- File: `index.html`, 993779 bytes
- SHA-256: `dcaf19db70efa8e534af1ef708103c4f4e713b3029692117795292463f9b0fd6`

## What changed

Ball less floaty, real weight kept:

- Free-flight gravity 12.8 -> 14.6 (shots, finishes, loose balls, lob cancel).
- Shot/finish flight times shortened ~7% so arc apex stays the same but the
  ball arrives sooner and drops steeper into the rim.
- Deader collisions: rim restitution .42 -> .36, glass .55 -> .48, floor
  rebound ~.52 -> ~.45 with more friction bite, walls .59 -> .5, body
  deflection softened.
- Less air drag on loose balls (momentum carries), faster roll-out friction.
- Dribble: quicker cadence, slightly lower, bounce curve drops off the apex
  instead of hanging; dribble spring stiffer/less laggy, still whips on cuts.
- Scripted post-score drop falls harder; dunk-miss pop lower.
- Meter, grading, Juno shader, selectable hoops, PeerJS room codes unchanged.
