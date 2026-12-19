# Rim Rush — Direct-Connect Opt-In Fallback (Both Tap, IP Warning)

Worker 4 deliverable, 2026-12-18. Context: playtest — friend can play solo in his tab, online join fails. Ranked cause #1 (`bug-join.md`): relay TURN (Metered static-auth, task7b) dead/not gathering in a real browser, and relay-only + fail-closed correctly refuses the connection. This spec is the escape hatch so a trusted friend can play tonight **without weakening the privacy default**: direct mode exists only as an explicit, both-players-tap opt-in with IP-exposure warning. Permanent fix remains a working relay (Cloudflare TURN + Worker minter, task7b §4 — CEO account decision).

Binding constraints inherited: relay-only default every room; fail closed, never silently direct (`ip-privacy-turn.md` §6); 🔒 only after `getStats()` relay/relay verification; copy claims "opponent can't see your IP," never "anonymous"; spectators relay-only always (`spectator.md`); no API keys/secrets in static page.

---

## 1. When direct is offered (gating)

Direct is an **escape hatch after diagnosed relay failure**, not a lobby toggle players casually flip.

Offer direct only when ALL of:
1. A relay-mode connection attempt was made this room session and failed at the ICE stage (zero relay candidates gathered, or ICE `failed` after gathering, or relay stage timeout 15s per `bug-join.md` diagnostics).
2. At least one automatic relay retry already happened (credential re-derive + ICE restart, still relay-only — `ip-privacy-turn.md` §6 ladder steps 1–3 exhausted: multiple transports, backup provider if configured, one credential refresh).
3. Failure is ICE-stage, not signaling/room/handshake. If peer-unavailable / code mismatch / version skew, direct will not help — do not offer it; show that stage's fix instead. Offering direct for a signaling bug trains players to expose IPs for nothing.

Not offered: on first lobby load, in settings as a persistent preference, to spectators (ever), mid-match as renegotiation (see §7).

## 2. Consent flow — both tap, independently

State machine per room: `relay → relay-failed → direct-proposed → direct-consented(both) → direct-connecting → direct-live`. Any decline/timeout → back to `relay-failed` card. No partial state connects.

### 2.1 Host side
On relay failure, host error card:
> **Private relay couldn't connect.**
> Your IP was not exposed.
> [Retry private relay] [Play vs CPU] [Direct connect — exposes your IP]

Tapping Direct opens a confirmation sheet (not immediate enable):
> **Connect directly?**
> Your opponent will be able to see your IP address. Only do this with someone you trust.
> This applies to this room only. Next room starts private again.
> [Cancel] [Yes, allow direct for this room]

Host confirm → room flag `directAllowedByHost = true`, lobby shows ⚠️ DIRECT ALLOWED BY HOST chip, host waits. Host can revoke before guest consents (chip tap → back to relay-failed). Revocation after guest consent but before channel open aborts attempt.

### 2.2 Guest side
Guest joining a room where host has allowed direct sees, **before any direct ICE gathering**:
> **Host couldn't connect privately and allowed direct.**
> If you join directly, the host will be able to see your IP address, and you'll see theirs. Only continue if you trust them.
> [Leave] [Join directly — expose my IP]

Guest confirm is the second tap. Guest decline → no connection, guest returns to menu with "Declined direct connection. Your IP was not exposed." Host sees "Guest declined direct." — factual, no retry nag, no re-prompt loop (guest would have to rejoin to see it again).

If guest arrives before host allows direct: guest sees normal relay attempt; on relay failure guest card mirrors host's ("Ask host to allow direct, or retry") — guest cannot unilaterally force direct. Host enabling while guest waits pushes the guest consent sheet live over the existing signaling channel.

### 2.3 Consent is per-room, per-pairing, non-persisted
- Stored in memory only. Never localStorage, never URL, never account/profile.
- New room = relay-only default, consent reset. Rematch in same room/pairing: consent carries (same opponent, same exposure already happened) but ⚠️ chip remains; if a queued spectator takes a player slot (new pairing), consent resets and both must tap again.
- Host swap on rematch: same pairing, consent carries.
- Disconnect/reconnect within grace (same pairing, token resume): consent carries. New guest = new consent.

## 3. Technical switch

Only after both consents, both sides rebuild peer connection with:

```js
config: {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    ...turnEntries // keep TURN in list; ICE may still pick relay pair if it works
  ],
  iceTransportPolicy: 'all'
}
```

Rules:
- **Both sides switch.** One side relay-only + other direct = guest srflx still leaks to host while host stays hidden — asymmetric exposure is the worst outcome. Consent handshake over signaling must confirm both have switched config before either gathers: host sends `direct-consent`, guest replies `direct-consent-ack`, then both create new Peer/connection. If ack times out (10s), abort to relay-failed card, nobody gathered direct candidates.
- Keep TURN entries in direct config: if relay pair actually works on retry, ICE may select it and exposure never happens — then verify via getStats (§4) and show 🔒 if relay/relay, ⚠️ only if pair is actually direct. Consent was to *allow* direct, not to force it.
- Fresh PeerJS connection (new DataConnection), same room code/token, handshake carries `mode: 'direct-consented'` + build version (version-skew check from `bug-join.md` cause #4 applies in both modes).
- Direct attempt timeout 20s → error card naming stage ("Direct connection also failed — likely NAT/firewall on one side. Try swapping host, or phone hotspot for one player.") Options: Retry direct / Retry private relay / vs CPU. No infinite retry loop; each retry is a tap.
- Symmetric NAT both sides can still fail direct (that's what TURN exists for). Copy must not promise direct always works.

## 4. In-match indication — never ambiguous

- Selected pair verified via `getStats()` on channel open and after any ICE restart:
  - relay/relay → 🔒 "Opponent can't see your IP" (even in direct-allowed room).
  - any host/srflx in selected pair → ⚠️ **DIRECT — IP VISIBLE** chip, persistent whole match, both screens, lobby + scoreboard + pause/esc menu + game-over card.
- Chip is text + icon, not color-only. Tap chip → one-line explainer: "Direct connection. Your opponent can see your IP address. Next room starts private."
- Never show 🔒 in a direct-consented room unless getStats proves relay/relay for the current pair. Config intent is not proof (`ip-privacy-turn.md` §2 rule 4).
- Match log download records mode + selected pair types (no IP addresses in log).

## 5. Spectators — never direct

- Spectator connections stay relay-only, fail-closed, even in a direct-consented room. A direct spectator↔host channel hands host IP to anyone with a forwarded link — defeats the entire requirement (`spectator.md`).
- If relay is down, spectators simply can't join that room; lobby shows "Spectating unavailable — private relay down" instead of offering direct. Players' direct consent does not extend to spectators.
- Next-up queue: spectator promoted to player = new pairing = fresh both-tap consent (§2.3), and their prior spectator connection closes first.

## 6. Copy deck (exact strings, no drift)

| Surface | Copy |
|---|---|
| Relay fail card | "Private relay couldn't connect. Your IP was not exposed." |
| Direct button | "Direct connect — exposes your IP" |
| Host confirm title | "Connect directly?" |
| Host confirm body | "Your opponent will be able to see your IP address. Only do this with someone you trust. This applies to this room only. Next room starts private again." |
| Host confirm CTA | "Yes, allow direct for this room" |
| Guest consent title | "Host allowed direct connection" |
| Guest consent body | "If you join directly, the host will be able to see your IP address, and you'll see theirs. Only continue if you trust them." |
| Guest CTA | "Join directly — expose my IP" |
| Guest decline result | "Declined direct connection. Your IP was not exposed." |
| In-match chip | "⚠️ DIRECT — IP VISIBLE" |
| Chip explainer | "Direct connection. Your opponent can see your IP address. Next room starts private." |
| Direct fail card | "Direct connection also failed — likely NAT/firewall on one side. Try swapping host, or a phone hotspot for one player." |
| Spectator relay-down | "Spectating unavailable — private relay down." |

Forbidden copy: "anonymous," "safe mode" for direct, "temporary privacy issue," any wording minimizing exposure. Warning is plain because consent must be informed.

## 7. Mid-match and edge cases

- **Relay dies mid-match:** ICE disconnected → grace + ICE restart relay-only with fresh credentials. Restart fails → pause/forfeit per lobby spec. **Never renegotiate to direct mid-match** — consent under time pressure mid-game is not informed, and exposure already-protected match must not retroactively leak. Direct is a lobby decision for the next room.
- **Host tab sleep / signaling death:** unchanged from task7; direct consent state survives signaling reconnect within room session, channel is what matters.
- **Either player leaves to menu:** consent void. Rejoining same room code as new guest = new consent.
- **Code-only join (no token):** host approval step and direct consent are separate taps — approval admits them, consent exposes IP. Never bundle into one button.
- **Both decline/timeout:** room stays relay-failed; host can retry relay (maybe TURN recovered) — retry relay is always first option on the card, direct second. Order on card: Retry private relay / Direct / vs CPU. Privacy is the default path even in failure UI.
- **Abuse:** a griefer host could fake relay failure to trick guests into direct. Mitigations: guest consent sheet is guest-side UI with fixed copy host cannot alter; guest sees relay attempt actually happen first (stage checklist, `bug-join.md` diagnostics) before direct is offered; decline costs nothing. Accept residual risk for friends-game scope, note in fairness copy if needed.
- **Diagnostics:** copy-diagnostics block includes mode, consent state, ICE stage reached, selected pair types — never IP addresses, never token.

## 8. Builder acceptance gates

1. Relay forced-dead (bad TURN creds in test build): join fails closed, error card exact copy, zero host/srflx candidates in either SDP (inspect), direct offered only after retry exhausted.
2. Host allows, guest declines → no connection, no direct candidates gathered guest-side, both screens factual copy.
3. Both tap → connection opens; getStats pair shown; if direct pair, ⚠️ chip on lobby/scoreboard/pause/game-over both screens; if relay pair somehow selected, 🔒.
4. New room after direct match → relay-only default, consent reset, no persisted preference anywhere (check localStorage/URL).
5. Spectator join during direct room with relay dead → refused with spectator copy, no direct spectator channel.
6. Signaling-stage failure (wrong code) → direct NOT offered.
7. Mid-match relay kill → restart relay-only or pause/forfeit, never direct renegotiation, no srflx in restart SDP.
8. Rematch same pairing keeps ⚠️; next-up spectator promotion resets consent, both tap again.
9. Copy deck verbatim; no "anonymous" anywhere; chip text+icon not color-only; phone layout consent sheets reachable one-thumb, decline as easy as accept (same size targets — dark-pattern check).
10. CEO + friend real-network sign-off: relay fail → both tap → match plays; screenshot ⚠️ chip both sides. Sandbox cannot verify UDP paths — probe-verified only until then.

## 9. What this does not fix

Direct opt-in unblocks trusted-friend playtests; it is not the privacy product. Permanent fix stays: working relay (Cloudflare TURN + Worker minter per task7b §4, CEO free-account decision; or verified Metered static-auth if real-browser test proves it). Until relay is proven, every online session starts with a relay attempt that may fail — diagnostics stage checklist (`bug-join.md`) ships alongside this so failure keeps naming itself.
