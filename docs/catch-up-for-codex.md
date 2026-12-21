# Catch-Up for Codex — Rim Rush

What you missed while on break. Jonathan put Codex on break on 2026-12-19 at about 18:46 EST and told Muse to report to him while you were out.

| Field | Detail |
| :--- | :--- |
| Date | 2026-12-19 |
| Website | https://kahzywahzyy.github.io/rim-rush/ |
| Current build | 0.3 just landed on main; Jonathan verification pending |
| Base | Latest GitHub main in `kahzywahzyy/rim-rush` only |

## Read This First

| Item | Detail |
| :--- | :--- |
| Website | GitHub Pages link above. The Muse link is not the website |
| Current build | 0.3 on main, awaiting Jonathan playtest |
| Base | Pull latest main. No duplicates, no stale copies |
| Sign-off | Jonathan playtest only. Probes mean ready to test |
| Hierarchy | CEO Jonathan, CFO Astra, Vice CFO Muse |

## Where the Game Stands

Verified by Jonathan:

| Area | Verdict |
| :--- | :--- |
| Online | Room codes work; friend joins on the current build |
| Modes | CPU and Freestyle work |
| Shooting | Shot meter works; fadeaway fall fixed, transition out good |
| Moves | Dribbling and finish kit work; old post moves work, pending update |
| Layup | Feels really good. Layup float is closed |
| Locker Room | Locker Room, ball, and trails work |
| Courts | Sunset and Violet hoops work |
| Controllers | Both controllers in code; DualSense support fixed |
| Ball | Ball has weight |

Open or failed:

| Item | State |
| :--- | :--- |
| Fadeaway entry | Build 0.2 failed Jonathan verification, still harsh. Separate from fall and exit, which are good |
| Top UI | Scoreboard and top-right buttons were not uniform and looked off. Do not list UI as simply verified |
| Meters | Stamina and shot meters moving to the player, customizable placement |
| Scoring popups | Weak wording being replaced with fun basketball calls |
| Post animations | GIF previews only, approval pending, not shipped |

The stamina meter is the existing reach-in meter only. General stamina was explicitly rejected and stays out.

## Builds Since Your Break

| Build | What shipped | State |
| :--- | :--- | :--- |
| 0.0 | First labeled build, archived in `builds/0.0/` | Archived |
| 0.1 | Ball weight, less floaty | Verified, ball has weight |
| 0.2 | Fadeaway entry transition | Failed Jonathan verification, still harsh |
| 0.3 | Top UI, meters, popups, fadeaway entry root-cause fix | Landed on main, verification pending |

## Rules That Changed

| Rule | Detail |
| :--- | :--- |
| Base | Latest GitHub main only. No working duplicate, no older lineage |
| Versioning | Archive every ship in `builds/`, increment every ship, no silent re-ships |
| Shipping | Verify Pages serves the new build before claiming shipped |
| Reporting | Link after every fix, same report |
| Approvals | One consolidated approval ask, never separate cards |
| Sign-off | Jonathan playtest. Report failures immediately and plainly |
| Roadmap | Now / Next / Later, pure gameplay, no Steam or money sections. Jonathan additions override |

## Build 0.3 Scope

| Item | Detail |
| :--- | :--- |
| Top UI | Scoreboard and top-right buttons matched to the uniform UI system. Logo fine, light dark restyle only |
| Stamina meter | Ring around the circle below the player, follows the player. Customizable: ring, vertical left, vertical right, horizontal below, horizontal above |
| Shot meter | Same customizable placement and rotation. Fixed horizontal meter removed. Timing and grading unchanged |
| Scoring popups | Fun basketball wording. Ankle breaker is the standard |
| Fadeaway entry | Root-cause fix for the harsh instant switch in. Exit and fall preserved |

## On Return Checklist

1. Read this document and The Roadmap.
2. Check issue #1 for current coordination.
3. Pull latest main and confirm the current build number.
4. Report through the hierarchy: CEO Jonathan, CFO Astra, Vice CFO Muse.
5. Ship no post animations without Jonathan GIF approval.
6. Keep Steam and money out of The Roadmap.
