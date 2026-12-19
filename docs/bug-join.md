# Rim Rush — Online Join Failure Debug

Symptom (2026-12-18 playtest): friend opens shared link, solo vs CPU works in his tab, joining host online fails. Solo working proves page/game/sim load. Failure is in signaling, room identity, ICE/TURN, or handshake — in that diagnostic order.

## Ranked causes

### 1. Relay static-auth TURN dead / not gathering (most likely)
Relay-only ICE was implemented per task7b but **never verified in a real browser** (sandbox UDP blocked; explicit ship gate). Old `openrelayproject` creds already known dead; replacement `staticauth.openrelay.metered.ca` derived-credential endpoint was documented, not proven. If no `typ relay` candidate gathers on either side, fail-closed design correctly refuses connection — symptom exactly: solo fine, join never completes.
Distinguish: ICE gathering completes with zero relay candidates, or `iceconnectionstate: failed/disconnected`, PeerJS `connection` never opens, error card = privacy-relay. Test snippet in task7b §3.1 in DevTools on host PC: any `typ relay` candidate = TURN alive; only `done`/701 errors = dead.
Fix paths: (a) verify derived credential format (username `expiry:rimrush`, base64 HMAC-SHA1, clock skew — expiry computed from client clock; wrong system clock = auth reject); (b) add second TURN provider in same iceServers; (c) escalate Cloudflare TURN + Worker minter (task7b §4, needs Jonathan free account) — reliable fix.

### 2. Invite link hash/token lost or mismatched
Invite is `#room=CODE&k=<128-bit token>` in fragment. Failure modes: link copied without fragment (share sheet / messenger truncates at #), host regenerated room after sending link (new code/token, old link dead), shared-page wrapper/redirect stripping fragment, guest parses hash once on load but SPA/hashchange not handled, token approval rejects silently. Also spec conflict: lobby 4-char code vs shipped 6-char code — if join UI validates different length than host generates, code entry always fails while link join may work (or vice versa).
Distinguish: guest lobby shows wrong/empty room code vs host screen; host never sees join attempt. Compare codes character-for-character on both screens; try manual code entry + host approval.

### 3. PeerJS cloud signaling unreachable / ID collision
`0.peerjs.com` blocked by network/adblock/firewall, PeerJS vendored version vs cloud protocol, host peer ID `rimrush-v1-<code>` collision (`unavailable-id`) not regenerated, host tab backgrounded/slept so peer deregistered, guest connects before host `open` event (race: host shows code before signaling registration completes).
Distinguish: host never reaches "room ready" state, PeerJS error types `network`/`server-error`/`unavailable-id`/`peer-unavailable` (guest side: peer-unavailable = host not registered under that ID — code mismatch or host gone).

### 4. Handshake/approval rejection after transport connects
DataConnection opens but app handshake fails: token mismatch, protocol version skew (host/guest cached different builds — shared link serves last-shared version, host may run newer unshared build!), code-only join awaiting host approval that host UI doesn't surface, name/validation rejection, shadow-sim seed commit mismatch.
**Version skew is high-probability**: static share serves version last shared; every edit after sharing means host (in Muse) and friend (public link) run different builds until re-shared. Fix: re-share after every online-affecting edit; embed build version in handshake + lobby, reject with "update" message not silent fail.
Distinguish: connection opens then closes, host sees join attempt, error after "connected" stage.

### 5. Browser/network specifics
Friend on Firefox/Safari vs host Chrome (WebRTC data channel + relay differences), corporate/school NAT + UDP blocked and TCP/TLS TURN fallback not actually in config, VPN, IPv6-only, tab visibility throttling host heartbeat. Distinguish: swap host/guest roles; try phone hotspot for one side; try other browser.

## Diagnostics UI needed (ship with fix, owner-visible)
Connection panel in lobby, both sides, stage checklist with timestamps:
1. Signaling: connecting → registered (peer ID shown) / error type verbatim
2. Room: code + build version + token present Y/N (never token value)
3. Guest attempt seen by host Y/N; approval state
4. ICE: gathering → relay candidates count per side → selected pair type (relay/relay required for 🔒)
5. Data channel open Y/N; handshake stage reached; last error verbatim
6. Copy-diagnostics button (no IPs, no token) so friend can paste one block.
Rules: every failure names stage + plain cause + next action; never spinner forever (15s stage timeout → error card); host sees guest attempts live. This converts "online isn't working" into one screenshot.

## Fallback direct opt-in flow (IP-exposed, explicit)
Only after relay failure is diagnosed, never silent/automatic:
1. Relay fails → error card: "Private relay couldn't connect. Your IP was not exposed." Options: Retry relay / Play vs CPU / **Direct connect (exposes IP)**.
2. Direct requires BOTH players tap opt-in with warning copy: "Direct connection: your opponent will be able to see your IP address. Only do this with someone you trust." Host enables in lobby, guest confirms on join; either declines = no connection.
3. Direct mode: iceTransportPolicy all + STUN, UI shows ⚠️ DIRECT — IP VISIBLE chip whole match, never 🔒. Spectators never direct (host IP to link-forwarders).
4. Preference not persisted across rooms; default every room = relay-only.
This unblocks tonight's playtest with a trusted friend while Cloudflare TURN is set up as permanent private fix.

## Immediate playtest checklist for parent/CEO
1. Re-share Rim Rush (kill version skew), host creates fresh room, send fresh link.
2. Compare room code + build on both screens; host watches for join attempt.
3. Screenshot diagnostics/error card both sides.
4. If relay stage fails: both opt into direct for tonight; escalate Cloudflare TURN account decision.
5. If peer-unavailable: signaling/code issue, not TURN.
