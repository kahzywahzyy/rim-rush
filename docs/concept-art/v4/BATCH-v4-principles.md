# Rim Rush Concept Art — Batch v4 Principles (QA worker)

For Overseer registry harvest: **RR-SK-038 Concept Art lane principles**.
Sources: CEO verdicts 2026-12-20 on concept-art v3, Overseer charter
(`rim-rush-overseer/OVERSEER.md`), playbook concept-art QA gate
(`OVERSEER-PLAYBOOK.md` §5: labelled vs existing in-game side-by-side; set
coherence in established style; buildability-at-budget honesty; gameplay
readability), and `rim-rush-concept-art-v3/TEAMS-v3.md` statuses.
No images, HTML, game code, or shop in this batch.

## 1. Shared report schema (every worker, this batch)

```yaml
total:     # items assigned to this worker
success:   # items completed AND verified (visual/file check, not claimed)
failure:   # items failed, blocked, or unverified
results:   # list: file paths / deliverables produced
failures:  # list: what failed, why, what happens next (empty if none)
notes:     # verdicts awaited, caveats, landed-vs-approved state
```

Rule: `success + failure = total`. Unverified work counts as failure,
never success. Failures reported immediately and plainly, not silently fixed.

## 2. Principles — each mapped to a batch decision

| # | Principle | Applied / Rejected | Decision in this batch |
|---|---|---|---|
| 1 | Pinned identity/style: established style is 60s–70s muted-warm / Miami-coastal, dark-navy uniform UI; concept art matches existing teams/courts, evolution not teardown (charter) | Applied | v3/v4 sheets judged against current Miami/coastal game vibe; Metro City Stompers flagged "losing the vibe" and sent to Atlanta/coastal rework instead of forcing a new direction |
| 2 | Build only what was asked; no scope expansion (charter stay-on-task) | Applied | Future shop/streetwear kept as roadmap/plan only — explicitly not built; this batch is principles/QA paper only |
| 3 | Cut teams stay cut | Applied | Canyon City Coyotes, Redwood Timber, Ember Isle Magma, Prairie Harvesters: CUT, art archived as reference, excluded from keep/redo work, not quietly resurrected in dev lineup as live teams (dimmed/archive only) |
| 4 | Keepers untouched | Applied | Sunset Park Rays (logo saved, CEO cooking Sunset Park himself), Royal Coast Crown, Sol City Flare, Bay City Fins, Iron Point Rooks: no redesign, no retouch; Delta Vipers logo kept as-is even though its map eventually moves |
| 5 | Name options presented, not decided | Applied | Wolves (Aurora/Northstar/Frostline/Midnight/Starlight), Keepers (Beacon/Point/Harbor/Lighthouse Keepers/The Keepers), Stompers (Peachtree/Peach City/Biscayne/Palm City/Coral City) listed as options; no name locked without CEO pick |
| 6 | Differentiation by palette + court + logo, not name alone | Applied | Bayou Gators vs Delta Vipers kept as competing teams only with separation on all three axes: moss/gold vs brick/river-teal, swamp-deck court vs bridge/industrial, gator-head-low-in-water vs coiled snake |
| 7 | Spelling/style visual QA before showing | Applied | Every sheet visually read back before delivery: all 8 new + 9 existing team names spelled correctly, style checked against v2 contact sheet; minor garbled small labels on customization sheet noted, not claimed perfect |
| 8 | Buildability honesty: concept advanced ≠ current game (playbook gate) | Applied | Stated plainly to CEO: art is a target to grow into, "really advanced" vs today's build; focus stays on what exists now, branch-out teams/customization phased Later |
| 9 | Gameplay readability of logos at center-court size (playbook gate) | Applied | Existing-9 sheet judged as court paint + center-court logo + home/away swatches, not just badge art; logo archive cropped and contact-sheeted so badges can be checked at small size before any court use |
| 10 | Labelled vs existing in-game, side-by-side (playbook gate) | Applied | Sheets labelled by team/status (keep/redo/cut/future) against the existing 9 teams; dev-area lineup carries the same status tags so concept vs in-game is never blurred |
| 11 | Set coherence over individual hero pieces | Applied | New teams evaluated as a set against existing palette/biomes; duplicates/conflicts (Gators/Vipers, Stompers vs coastal vibe) flagged at set level, not per-image |
| 12 | Landed ≠ CEO-approved; CEO eye is sign-off (charter) | Applied | v3 sheets, logo archive, overhaul plan, dev area all reported as landed/awaiting verdict; no sheet called approved, no name/map switch treated as decided |
| 13 | Preview gate: Concept Art = photos/GIFs only in-chat; HTML to HTMLS only | Applied | Sheets and logo contact sheet shown as photos in Concept Art chat; dev-area HTML routed to HTMLS, model photos to Modeling; no links/HTML in this chat |
| 14 | Local-first, no ship without CEO order | Applied | Logo folder staged GitHub-ready only, not pushed to `main`; Delta→Bay City Fins map switch recorded as eventual, not executed |
| 15 | Trails: do not re-push what CEO says is already good | Applied (rejected: trails concept row) | Trails removed from concept push and dev lineup; current trails good, overhaul later/Astra — recorded in TEAMS-v3 and roadmap |
| 16 | Swarm but cook perfect: take time, optimize, verify before calling done (CEO 2026-12-20) | Applied | Parallel workers, but each deliverable visually/file verified before reporting; speed never substituted for the QA pass in §3 |

Rejected in this batch (do not re-hunt): Miami Vice neon as the target
style (corrected by CEO to 60s–70s), building the shop now, deciding team
names for the CEO, pushing concept assets to `main` unasked, presenting
advanced concept art as if it were current in-game quality.

## 3. QA checklist used

- [ ] Spelling: every team name on every sheet read letter-by-letter
      against TEAMS-v3 (8 new + 9 existing); small-print labels checked,
      garble noted honestly rather than passed.
- [ ] Style match: muted-warm 60s–70s / Miami-coastal, film grain,
      low-poly painterly; no Miami Vice neon drift, no modern-esports gloss.
- [ ] Verdict fidelity: keep/redo/cut/future status per team matches CEO
      words exactly (TEAMS-v3 lines 13–21, 26–75); Delta logo keep +
      map-to-Fins kept as two separate facts.
- [ ] No cut/keeper drift: cut teams absent from live lineups/plans except
      marked archive; keepers not redesigned or retouched.
- [ ] Differentiation check: similar teams separated by palette, court,
      and logo (Gators/Vipers test case).
- [ ] Readability check: logos legible as center-court marks and at
      contact-sheet small size, home/away swatches present.
- [ ] Buildability note attached: concept-vs-current gap stated wherever
      advanced art is shown.
- [ ] Routing check: photos only in Concept Art chat; HTML to HTMLS;
      nothing pushed to `main`; shop not built.
- [ ] Report schema complete: total/success/failure/results/failures/notes,
      success only where verified.

## 4. Open CEO decisions

1. **Wolves name** — Northlight Wolves liked, name redo: Aurora /
   Northstar / Frostline / Midnight / Starlight Wolves, or his own.
2. **Keepers name** — Lighthouse Point Keepers liked, name a bit much:
   Beacon / Point / Harbor / Lighthouse Keepers / The Keepers.
3. **Stompers direction + name** — Atlanta vibe vs coastal-city vibe;
   Peachtree / Peach City / Biscayne / Palm City / Coral City Stompers.
4. **Neon Bay Pulse + Summit Peaks redo verdict** — redo the art only, or
   redo the entire teams (CEO leaned entire-team; unconfirmed). Orbit City
   Comets redo direction likewise open (doesn't fit his map's vibe).
5. **Bayou Gators differentiation verdict** — moss/gold + swamp deck +
   gator-head logo vs Vipers: enough separation to run both, or push further?

Until these land: names stay options, redo teams stay marked redo, and
nothing in this batch is CEO-approved.

## 5. V5 addendum — CEO verdicts on v4 batch (2026-12-20)

Supersedes §4 open decisions where noted; landed ≠ approved still applies
to everything not explicitly locked below.

- **Wolves — might have to go.** Tentative, not a final cut. Rename
  variants (Aurora/Northstar/Frostline/Midnight/Starlight) stay on file
  only if he keeps the team; no new Wolves work until keep/cut confirms.
- **Point Keepers — IN.** Locked name, replacing Lighthouse Point
  Keepers. Beacon/Harbor/Lighthouse Keepers/The Keepers options closed.
- **Peachtree — direction IN, rename.** Atlanta/Peachtree chosen;
  Biscayne coastal direction not chosen. "Stompers" is corny — rename
  options Monarchs / Aces / Flyers / Kings / Soul, CEO call, not decided.
- **Summit Peaks — might have to go too.** Tentative, not a final cut,
  despite the v4 redo sheet; await confirm before further work.
- **Neon Bay — liked; "Pulse" might change.** V4 redo direction lands;
  name options Sirens / Current / Echo / Glow / Noir, CEO call.

Updated open decisions: Wolves keep/cut, Peachtree name, Neon Bay name,
Summit Peaks keep/cut, Orbit City redo direction, Bayou Gators
differentiation verdict. Closed: Keepers name (Point Keepers),
Stompers direction (Peachtree).

## 6. V6 addendum — name locks (2026-12-20)

Supersedes §5 open name decisions where noted.

- **Peachtree Monarchs — IN, locked name.** "Stompers" out;
  Monarchs chosen over Aces/Flyers/Kings/Soul.
- **Neon Bay Glow — IN, locked name.** "Pulse" out;
  Glow chosen over Sirens/Current/Echo/Noir.
- **Wolves / Summit Peaks — still might-go, tentative.** Not final cuts;
  no new work on either until keep/cut confirms.

Updated open decisions: Wolves keep/cut, Summit Peaks keep/cut,
Orbit City redo direction, Bayou Gators differentiation verdict.
Closed: Peachtree name (Monarchs), Neon Bay name (Glow),
Keepers name (Point Keepers), Stompers direction (Peachtree).
