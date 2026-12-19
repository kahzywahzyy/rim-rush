# Rim Rush — Join Fix QA Test Matrix (Two Browsers / Two Networks)

Worker 6 deliverable. Regression under test (2026-12-18 playtest): friend opens
shared link, solo vs CPU works in his tab, **joining the host online fails**.
Solo working proves page/game/sim load; the defect is in signaling, room
identity, ICE/TURN relay, or handshake (`bug-join.md` ranked causes).
This matrix proves the fix on **real browsers on real networks** — sandbox
UDP is blocked, so no sandbox pass counts. Sign-off is CEO + friend joining
from the link on separate networks and finishing a playable match.

## 0. Entry criteria (all must hold before testing)

| # | Criterion | Why |
|---|---|---|
| E1 | Rim Rush **re-shared after the join fix**; host and guest open the *same* shared URL | Shared link serves last-shared build; unshared edit = version skew (cause #4) |
| E2 | Lobby shows **build version/hash** on both screens, identical | Skew must be visible, not guessed |
| E3 | Diagnostics panel present both sides: signaling → room/code/token-present → attempt seen → ICE relay candidates → selected pair → channel → handshake, verbatim errors, copy-diagnostics (no IPs, no token) | One screenshot must name the failing stage |
| E4 | Every stage has a **15 s timeout → error card** (stage + plain cause + next action); no infinite spinner anywhere | Failures must be legible to a non-technical friend |
| E5 | Relay-only is default; direct connect exists only as explicit both-players opt-in with IP warning; spectators never direct | CEO IP-hiding requirement, fail closed |
| E6 | Fresh room + fresh invite link per test run; old links recorded as dead | Regenerated room invalidates old code/token |

**Evidence per run (attach to every result):** date/time ET, host device +
browser + version, guest device + browser + version, network each side
(home Wi-Fi / hotspot / cellular / school-work), build hash both sides,
room code, join method (link vs code), stage reached, verbatim error,
diagnostics copy block, screenshot both screens, time-to-lobby, selected
candidate pair type (relay/relay or direct), result PASS/FAIL + defect ID.
Never record IPs or the link token in evidence.

## 1. Environment matrix (priority order)

Run P0 rows first; a P0 failure blocks sign-off. P1 rows are ship-quality.

| ID | Host | Guest | Networks | Pri |
|---|---|---|---|---|
| ENV-1 | PC Chrome/Edge | PC Chrome/Edge | **Different homes** (the original failing setup) | P0 |
| ENV-2 | PC Firefox (CEO's browser) | Friend's usual browser | Different homes | P0 |
| ENV-3 | PC Chrome | Phone Safari (iOS) | Home Wi-Fi vs cellular | P0 |
| ENV-4 | PC Chrome | Phone Chrome (Android) | Home Wi-Fi vs cellular | P0 |
| ENV-5 | Two tabs / two browsers, same PC | — | Same network | P0 smoke only* |
| ENV-6 | Phone (host) | PC (guest) — role swap of ENV-3/4 | Cellular vs home Wi-Fi | P1 |
| ENV-7 | PC Chrome | PC Safari (macOS) if available | Different homes | P1 |
| ENV-8 | Any | Any behind VPN | VPN on guest, then VPN on host | P1 |
| ENV-9 | Any | School/work/corporate network guest | UDP-restricted network | P1 |
| ENV-10 | Any | Any, one side phone hotspot | Hotspot vs home Wi-Fi | P1 |

\* Same-PC/same-network passing proves almost nothing about NAT/TURN —
it is a smoke test, never sign-off evidence.

## 2. Happy-path join (core regression)

| ID | Test | Steps | Pass |
|---|---|---|---|
| J-01 | Link join, ENV-1 | Host creates room → sends invite link → guest opens it → join card → join | Guest in lobby ≤15 s, host sees guest name, both see same code + build, 🔒 shown only after relay/relay verified |
| J-02 | Link join, ENV-2 (Firefox host) | As J-01 | As J-01; no Firefox-specific error |
| J-03 | Link join, ENV-3 (iOS guest) | As J-01 | Lobby usable on phone; landscape rotate gate before ready-up |
| J-04 | Link join, ENV-4 (Android guest) | As J-01 | As J-03 |
| J-05 | Code-only join | Guest opens bare page, types room code manually | Host gets approval prompt naming guest; approve → lobby; guest sees "waiting for host" meanwhile, not a spinner-forever |
| J-06 | Code-only join rejected | As J-05, host declines | Guest gets clear declined card + retry/CPU options; host lobby unaffected |
| J-07 | Ready-up → countdown → tip-off | Both ready | 3-2-1 both screens in sync, first possession as stated in lobby, names replace YOU/CPU |
| J-08 | Playable match | Play ≥2 minutes, score both sides, steal/block/shot | Guest input responsive, score/clock agree both screens, no desync flag, no rubber-banding beyond normal interpolation |
| J-09 | Full match + rematch | Play to 11, both tap rematch | Game-over card both sides, series score increments, possession alternates, second match starts without rejoining |
| J-10 | Repeatability | J-01 five consecutive fresh rooms | 5/5 join ≤15 s; record median + worst join time. Any failure = defect with stage evidence, not "flaky, retry" |

## 3. Invite link / room identity negatives

| ID | Test | Pass |
|---|---|---|
| R-01 | Link with fragment stripped (`#room=…&k=…` removed by messenger) | Guest lands on join-with-code screen, not a dead end; code entry + host approval works |
| R-02 | Old link after host regenerated room | Clear "court not found / link expired" card; host's new room unaffected |
| R-03 | Wrong code typed (valid format, no such room) | "No court with that code" inline, stays on screen, can retype |
| R-04 | Code length/format: host-generated code typed exactly as shown | Accepted — host generation and guest validation agree on length/alphabet (4 vs 6-char spec conflict must be resolved in build, verified here) |
| R-05 | Lowercase / mixed-case code entry | Normalized and accepted, or explicit format hint — never silent fail |
| R-06 | Token tampered (one char changed in `k=`) | Reject with reason shown guest-side; host sees attempt logged; no lobby entry |
| R-07 | Third person opens link while match lobby full (2 players) | Offered spectate, not error; players undisturbed |
| R-08 | Host creates room, waits 5 min idle, then guest joins | Join still works (signaling registration alive) or host UI warned room expired before guest tried |
| R-09 | Guest opens link before host finished creating room | Guest sees waiting/retry state and joins once host ready, or clear retry card — no silent hang |
| R-10 | Rapid code guessing (10 wrong codes in a minute) | Rate-limit/lockout message; host not spammed with approval prompts |

## 4. Relay / IP-privacy verification (CEO requirement)

| ID | Test | Pass |
|---|---|---|
| P-01 | Relay candidate gathering, each browser in §1 | Diagnostics show ≥1 `typ relay` candidate gathered per side before join completes |
| P-02 | Selected pair check, J-01..J-04 | `getStats()` selected pair = relay/relay both sides; 🔒 "Opponent can't see your IP" shown only then, never before, never worded "anonymous" |
| P-03 | Candidate leakage inspection | Signaling/SDP contains no host/srflx candidates in relay mode (DevTools check by tester); diagnostics copy block contains no IPs/token |
| P-04 | Relay failure fail-closed | Block TURN (firewall/VPN config or test flag): join fails with "Couldn't reach the privacy relay. Your IP was not exposed." + [Retry] [Play vs CPU] [Direct connect…]. **Never** auto-retries direct |
| P-05 | Direct opt-in, one side only | Host enables direct, guest declines (and vice versa): no connection, both told why |
| P-06 | Direct opt-in, both sides | Connects; ⚠️ "Direct — opponent can see your IP" chip visible whole match both screens; 🔒 never shown |
| P-07 | Direct preference not persisted | New room after a direct match defaults back to relay-only |
| P-08 | Spectator privacy | Spectator joins relay-only; no direct option offered to spectator even if players went direct — spectator refused or relayed, host IP never exposed to link-forwarders |
| P-09 | Mid-match relay death | Kill relay path mid-match (network switch): auto-pause + reconnect attempt still relay-only; never renegotiates direct mid-match |

## 5. Signaling / network adversity

| ID | Test | Pass |
|---|---|---|
| N-01 | Guest network blocks PeerJS cloud (adblock/firewall/VPN, ENV-8) | Named signaling error card + retry/CPU; host sees no phantom guest |
| N-02 | Host tab backgrounded 2 min before guest joins | Join works on return, or host UI shows room paused/expired honestly; guest not hung |
| N-03 | Host machine sleeps / tab closed, guest tries link | Guest gets court-not-found/host-gone card ≤15 s |
| N-04 | Guest on UDP-blocked network (ENV-9) | Connects via TCP/TLS TURN ladder, or fail-closed card naming relay stage — either is a pass; silent hang is a fail |
| N-05 | Role swap on failure | If any ENV row fails, swap host/guest and rerun: result recorded; asymmetry = defect note (browser/NAT-specific) |
| N-06 | Hotspot guest (ENV-10) | Join + 2-min play pass, or stage-named failure |
| N-07 | Double-join same guest (two tabs, same link) | Second tab spectates or is refused with reason; first guest slot not hijacked/duplicated |
| N-08 | Host refreshes page mid-lobby | Room dies honestly; guest told host left; no zombie lobby either side |

## 6. Version skew

| ID | Test | Pass |
|---|---|---|
| V-01 | Host on newest build, guest on previous shared build (simulate: guest opens pre-fix link) | Handshake rejects with "different version — reopen the latest link" message both sides; no silent close |
| V-02 | After re-share, guest reopens link | Build hashes match; J-01 passes |
| V-03 | Build hash visible pre-join | Guest join card and host lobby both display build; mismatch obvious before connecting |

## 7. Disconnect / reconnect / lifecycle

| ID | Test | Pass |
|---|---|---|
| D-01 | Guest Wi-Fi off 10 s mid-match, back on | Auto-pause banner both sides, reconnect within grace, 3-2-1 resume, score/clock preserved |
| D-02 | Guest gone >60 s grace | Host offered claim-win/forfeit; honest game-over card; series updated |
| D-03 | Host leaves mid-match | Guest told court closed (no host migration v1), result/series preserved on card |
| D-04 | Guest closes tab in lobby, rejoins via same link | Re-enters lobby (or approval again for code-only); no duplicate guest |
| D-05 | Spectator joins/leaves mid-match (cap 8) | Players unaffected; 👁 count updates; 9th spectator refused with reason |
| D-06 | Lock Court on, new link-opener tries spectate | Refused with locked message; existing players/spectators unaffected |
| D-07 | Next-up queue | Spectator queues, player leaves at lobby state, queued spectator promoted into fresh game — never inherits a live score |

## 8. Failure-stage triage (map evidence → cause)

| Stage where it dies | Likely cause | Next action |
|---|---|---|
| Signaling never registers | PeerJS cloud blocked / vendored lib issue | N-01 evidence; check adblock/VPN; signaling fallback decision |
| Guest: peer-unavailable | Wrong/old code, host gone, host not yet registered | R-02/R-09; compare codes on both screens |
| Host never sees attempt | Link fragment stripped, code mismatch, version skew pre-handshake | R-01, V-01; compare build hashes |
| ICE: zero relay candidates | TURN dead / credential format / client clock skew | P-01/P-04; verify derived-credential expiry vs system clock; escalate Cloudflare TURN + Worker minter |
| ICE failed after candidates | NAT/firewall, UDP blocked, no TCP/TLS ladder | N-04/N-06; confirm TURN ladder in config actually shipped |
| Channel opens, handshake rejects | Token, version, approval, name validation | R-06, V-01; reject reason must be surfaced verbatim |
| Lobby OK, match desyncs | Netcode, not join | Out of scope here → qa-netcode.md; record tick/hash evidence |

## 9. Exit criteria / sign-off gates

All must hold; partial credit is a fail with named defects:

1. **J-01, J-02, J-03 or J-04 pass on two different networks** (ENV-1 + one phone row), 5/5 repeatability (J-10).
2. **P-02 relay/relay verified** in those runs; 🔒 never shown unverified; P-04 fail-closed proven; direct only via P-06 both-tap.
3. Every failure injected in §3/§5/§6 produced a **stage-named error card ≤15 s** — zero infinite spinners, zero silent closes.
4. J-08/J-09: a full match to 11 + rematch completed cross-network with agreeing score/clock.
5. Evidence blocks (§0) attached for every P0 row; no IPs/tokens in any evidence.
6. **CEO + friend sign-off:** CEO hosts, friend joins from the link from his own network, they finish a match. Until then status is "probe/QA-verified, friend-join unverified" — never "online fixed."

## 10. Run record (copy per session)

| Date/time ET | Tester pair | ENV row | Test IDs | Build host/guest | Networks | Join time | Pair type | Result | Defect/evidence link |
|---|---|---|---|---|---|---|---|---|---|
| | | | | | | | | | |
