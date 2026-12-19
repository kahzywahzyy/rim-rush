# Rim Rush — Task 7: P2P Connection Layer, Relay-Only (IP-Hidden)

Agent 7 deliverable. Builder-ready implementation for the connection layer only:
signaling, room codes, relay-only ICE, handshake, channels, heartbeat,
disconnect/reconnect, fail-closed fallback, privacy verification.
Gameplay sync (inputs/snapshots) is netcode-spec/fairness; lobby screens are
lobby-ux; this file is the transport those sit on.

Binding inputs: `ip-privacy-turn.md` (relay-only, fail closed, honest copy),
`fairness.md` (host-authoritative, ≥128-bit link token in fragment, code-only
join rate-limited), `lobby-ux.md` (4-char code, 60 s reconnect grace),
`spectator.md` (star topology, cap 8, spectators relay-only too, lock court).

---

## 0. Decisions (locked for v1)

| Question | Decision | Why |
|---|---|---|
| Signaling | **PeerJS cloud** (`0.peerjs.com`), PeerJS lib **vendored/bundled into the page**, no CDN | Static shareable page, zero backend. Bundling keeps the game's zero-external-requests property except signaling+TURN, and avoids CDN version drift. |
| Topology | Host = player 0 + sim authority + broadcast source. Guest = 1 connection. Spectators connect **only to host** (star), cap 8, 15 Hz snapshots. | spectator.md §1. Guest connection count stays 1. |
| ICE | `iceTransportPolicy:'relay'`, TURN-only `iceServers` (no STUN), **both sides, every role** | ip-privacy-turn §2. Hiding is per-direction; one direct side leaks that side. |
| TURN v1 | Metered Open Relay public creds, UDP→TCP→TLS ladder in one config | Zero setup, designed for static embedding. **See §2.1 credential risk — verify before ship.** |
| Fallback | **Fail closed.** Never silently retry direct. Direct only via explicit both-players opt-in with IP-exposure label. | Jonathan's requirement. |
| Room identity | 4-char human code → host PeerJS id `rimrush-v1-<CODE>`. Real join secret = 128-bit token in URL **fragment** `#room=K7QX&k=<token>`. | Code is guessable (32^4 ≈ 1M); token is the lock. Fragment never hits servers/logs. |
| Code-only join | Allowed but **host must approve** the join request in lobby UI; rate-limited host-side. | fairness §5.5 + lobby-ux code entry. Link join = pre-approved by token. |
| Channels | One PeerJS DataConnection per peer (reliable, ordered), JSON messages, app-level latest-wins for inputs/snapshots + `bufferedAmount` backpressure guard. | See §5. Two-channel unreliable split is v2 only if jitter measured. |
| Reconnect | Guest: 60 s slot hold + reconnect token. Host drop = court closes (10 s same-room rejoin window, no migration v1). | lobby-ux §7, fairness §4.4. |

Non-goals v1: host migration, matchmaking, accounts, chat, >2 players,
broadcast delay, Cloudflare/coturn (upgrade path §10).

---

## 1. Signaling & room codes

### 1.1 Code generation

```js
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 31 chars, no 0/O/1/I/L
function makeRoomCode() {
  const b = crypto.getRandomValues(new Uint8Array(4));
  return [...b].map(x => CODE_ALPHABET[x % CODE_ALPHABET.length]).join('');
}
const hostPeerId = code => `rimrush-v1-${code.toLowerCase()}`;
```

31^4 ≈ 923k codes. Collision with a live room → PeerJS emits
`unavailable-id`; host regenerates code and retries (max 5, then error UI).
Codes are only unique among live rooms; reuse after host leaves is fine.

### 1.2 Join token

```js
function makeToken() { // 128-bit, base64url, 22 chars
  const b = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
// Invite link:  https://<page>/#room=K7QX&k=<token>
// Parse on load: new URLSearchParams(location.hash.slice(1))
```

- Token lives **only** in the fragment and in host/guest memory + guest
  `sessionStorage` (reconnect). Never in query string, never sent anywhere
  except inside the DTLS-encrypted data channel handshake (§4).
- Host stores token; guest proves it in `hello`. Constant-time compare.
- Spectator link = same link; role chosen on join card (lobby-ux §4).
  Spectators also present token — forwarded link = watch access, mitigated
  by Lock Court (spectator.md §2), stated honestly in UI.

### 1.3 PeerJS setup (both roles identical ICE config)

```js
const peer = new Peer(role === 'host' ? hostPeerId(code) : undefined, {
  debug: 0,
  config: relayOnlyConfig(),        // §2 — the whole privacy guarantee
});
```

Guest/spectator get random PeerJS ids; they dial `hostPeerId(code)`.
Signaling server sees: IPs, peer ids (room code), timing. It never sees
game data or the token. UI copy must not claim otherwise (§7).

PeerJS error mapping (surface, never swallow):

| PeerJS error type | Meaning | UI |
|---|---|---|
| `unavailable-id` | code collision (host) | auto-regenerate code, retry |
| `peer-unavailable` | no host with that code | "No court with that code — check it and try again" (stay on screen) |
| `network` / `server-error` / `socket-error` | signaling unreachable | "Couldn't reach the matchmaking relay. Your IP was not exposed." [Retry] [Play vs CPU] |
| `browser-incompatible` | no WebRTC | "This browser can't do online play." [Play vs CPU] |
| `invalid-id` / `invalid-key` | bug | log + generic error card |

---

## 2. Relay-only ICE config

```js
// Public shared credentials — the ONLY credential class safe in static JS
// (ip-privacy-turn §5). Never embed an API key, TURN key secret, coturn
// secret, or a personal static TURN password in this page.
const TURN = {
  urls: [
    'turn:openrelay.metered.ca:80',                    // UDP first
    'turn:openrelay.metered.ca:443',                   // UDP, firewall-friendly port
    'turn:openrelay.metered.ca:80?transport=tcp',
    'turn:openrelay.metered.ca:443?transport=tcp',
    'turns:openrelay.metered.ca:443?transport=tcp',    // TLS last (head-of-line blocking)
  ],
  username: 'openrelayproject',
  credential: 'openrelayproject',
};

function relayOnlyConfig() {
  return {
    iceServers: [TURN],              // TURN only — no STUN (srflx suppressed anyway)
    iceTransportPolicy: 'relay',     // host/srflx candidates never emitted
    iceCandidatePoolSize: 0,         // no pre-gathering before user intent
    bundlePolicy: 'max-bundle',
    rtcpMuxPolicy: 'require',
  };
}
```

Rules:

1. **Every** `RTCPeerConnection` in the app uses this config — host, guest,
   spectators, reconnects, ICE restarts. One direct connection anywhere
   (e.g. a spectator shortcut) hands that peer's IP to the other side.
2. No SDP candidate filtering as a substitute; browser policy is the control.
3. Direct mode (§6.3) is a separate, explicit config — never a retry path
   of this one.

### 2.1 ⚠️ Credential verification gate (ship blocker)

Research conflict found while writing this: `ip-privacy-turn.md` (2026-12-18)
says Open Relay public creds work embedded; Metered's current Open Relay page
says signup + API key to fetch `iceServers`, with public creds described in
older third-party write-ups. A raw TURN Allocate probe from the build sandbox
was blocked (no outbound UDP), so **public-cred validity is UNVERIFIED**.

Builder must, before calling online done:

1. In a real browser, create a relay-only `RTCPeerConnection` with the
   config above, gather candidates, confirm ≥1 `relay` candidate appears.
2. Two-browser test (§9) confirms selected pair relay/relay.
3. If public creds are dead: do **not** embed an API key. Escalate to the
   upgrade path (§10): Cloudflare TURN + free Worker credential minter
   (1–2 h TTL, rate-limited), or Metered account creds fetched via a minter.
   That is a Jonathan decision (account creation), not a builder workaround.

---

## 3. Connection lifecycle (state machine)

```
                 ┌──────────── host ────────────┐
 menu ─create─▶ signaling ─▶ lobby-waiting ─guest hello ok─▶ lobby-2p
                  │                ▲                            │ both ready
                  │                └── guest leaves ────────────┤
                  ▼                                             ▼
              error card                                   countdown ─▶ game
                                                                │  ▲
                 guest drop ─▶ grace(60s) ─rejoin ok────────────┘  │
                                   └─expiry─▶ forfeit ─▶ game-over ─rematch─▶ countdown

 guest: menu/link ─▶ signaling ─▶ dialing ─▶ hello ─▶ lobby-2p ─▶ countdown ─▶ game
                                   │           │
                                   │           └─ reject(full/locked/bad token) ─▶ join card w/ reason
                                   └─ peer-unavailable ─▶ "no court" inline error
 any state: ICE failed ─▶ §6 fail-closed card (never direct retry)
```

Timeouts (all surface UI, none hang silently):

| Stage | Timeout | On expiry |
|---|---|---|
| Signaling connect (`peer.on('open')`) | 10 s | error card + Retry |
| Guest dial → data channel open | 15 s | "Couldn't reach the court" + Retry / vs CPU |
| Hello handshake (§4) after channel open | 5 s | host closes conn; guest sees reject reason `timeout` |
| ICE `disconnected` | 5 s grace | attempt ICE restart once (§6.2), then disconnect flow |
| Guest reconnect slot hold | 60 s | forfeit (lobby-ux §7) |
| Host-drop rejoin window | 10 s | court closes, series preserved locally |

---

## 4. Handshake protocol (first messages on the channel)

All messages JSON, `{t: <type>, ...}`. Max message size **16 KB** enforced
both sides (snapshots ~300 B; anything bigger is abuse/bug → drop conn after
3 violations). Names sanitized + capped 12 chars, rendered via `textContent`
only (name-field XSS is the classic lobby hole — qa-netcode).

```js
// guest/spectator → host, immediately on channel open
{ t:'hello', v:1, build:'<buildHash>', role:'guest'|'spectator',
  name:'Marcus', token:'<link token|null>',   // null = code-only join
  reconnect:'<reconnect token|null>' }        // set only on rejoin

// host → guest
{ t:'welcome', v:1, build:'<buildHash>', role:'guest'|'spectator',
  hostName:'Jonathan', guestName:'Marcus'|null,
  reconnectToken:'<128-bit>',                 // guest stores in sessionStorage
  series:[0,0], locked:false, spectatorCount:0 }
{ t:'reject', reason:'full'|'locked'|'bad-token'|'version'|'spectator-cap'|'busy' }
{ t:'pending-approval' }                      // code-only join: host UI prompts
```

Host validation order on `hello`:

1. `v`/`build` mismatch → `reject:version` ("refresh to update").
2. Court locked and not a reconnect → `reject:locked`.
3. Token present: constant-time compare → mismatch `reject:bad-token`
   (count failures; ≥5 bad hellos/min from all sources → 60 s join lockout,
   protects code enumeration).
4. Token absent (code-only): `pending-approval`, host sees
   "Marcus wants to join [Allow] [Deny]"; 30 s no answer → close.
   Spectators code-only: same approval (link forwarding control).
5. Role slot: guest slot free (or reconnect token matches held slot) →
   accept; guest slot taken → offer spectator via `reject:full` + guest UI
   [Watch instead]; spectator count ≥8 → `reject:spectator-cap`.
6. Issue/rotate reconnect token on every accept; old token invalidated.

Seed commit-reveal (fairness §3) runs **after** welcome, in lobby, before
ready-up completes — transport only guarantees the ordered reliable channel
it rides on; message types `seed-commit` / `seed-reveal` reserved here.

---

## 5. Data channel usage

One reliable ordered channel per peer. Message classes:

| Type | Direction | Rate | Loss policy |
|---|---|---|---|
| `hello/welcome/reject/ready/rematch/leave/lock` | both | rare | reliable, must arrive |
| `input` (guest frame) | guest→host | 60 Hz | latest-wins: host drops `seq ≤ lastSeq`; press edges redundantly carried in next 2 frames (netcode §4) |
| `snap` (snapshot) | host→guest 30 Hz, host→spectator 15 Hz | latest-wins: receiver drops `tick ≤ lastTick` |
| `event` (score/steal/flash/…) | host→all | on occurrence | reliable, ordered vs snaps by host tick stamp |
| `ping`/`pong` | both | 1 Hz | RTT + liveness (§5.1) |
| `seed-commit/reveal`, `hash` (fairness) | both | lobby / batched | reliable |

Backpressure: before sending `snap`/`input`, check
`conn.dataChannel.bufferedAmount`; if > 64 KB, **skip this snapshot**
(next one supersedes it) — never queue stale state behind a relay stall.
Events/control always send. This is what makes one reliable channel safe:
head-of-line blocking can delay, but stale frames are discarded on arrival
by seq/tick, and we stop feeding the queue when it's backed up.

Input validation at transport edge (host): parse guard, numeric fields
finite (NaN poisoning — qa-netcode), analog magnitude clamp ≤1, press rate
≤20/s, unknown `t` ignored + counted. Sim-level phase gating is fairness §5.

### 5.1 Heartbeat & liveness

- `ping {ts}` every 1 s both directions; `pong {ts}` echoes. RTT = EMA,
  feeds fairness symmetric-delay + connection dots (green <150 ms, amber
  ≥150 ms, red = dropped — lobby-ux §6).
- Silence >3 s → opponent "disconnected — waiting…" banner + auto-pause
  (lobby-ux §7). Silence >10 s on host→guest direction → host-drop path.
- `visibilitychange`: hidden guest → host decays guest input to neutral
  after 250 ms silence (netcode §9); hidden host → guest sees
  "waiting for host…" after 1 s snapshot silence (fairness §6).
  No auto-pause exists online except reconnect grace.

---

## 6. Failure handling — fail closed

### 6.1 ICE failure ladder (in order, all relay)

1. Config already carries UDP/TCP/TLS ladder (§2) — ICE routes around
   port blocking itself. Most "TURN down" is "UDP blocked here."
2. One **ICE restart** with same relay-only config (PeerJS:
   `conn.peerConnection.restartIce()` + renegotiation via PeerJS internals;
   if PeerJS restart proves unreliable in testing, tear down and redial —
   reconnect-token flow makes redial equivalent). Fresh TURN allocation,
   still relay.
3. Fail closed card: **"Couldn't reach the privacy relay. Your IP was not
   exposed."** [Retry] [Play vs CPU] [Connect directly — opponent will see
   your IP] (§6.3). Retry = full redial, relay-only again.

### 6.2 Mid-match relay death

ICE `disconnected` → 5 s grace (game auto-pauses per §5.1 banner) → ICE
restart/redial with reconnect token → resume 3-2-1 countdown both sides.
Failure → forfeit/host-left flow. **Never** renegotiate direct mid-match.

### 6.3 Direct-connect opt-in (escape hatch, both-tap)

Only from the fail-closed card or a lobby toggle defaulted **on** for
"Hide IPs (relay)". Turning it off: warning once, and **both** players must
confirm (host setting alone doesn't expose guest — guest config is guest's
browser). Direct config = STUN + TURN, `iceTransportPolicy:'all'`.
Indicator switches 🔒→⚠️ "Direct — opponent can see your IP" for the whole
match. Spectators have **no** direct option (forwarded-link risk).

### 6.4 Signaling death mid-match

PeerJS cloud socket dropping does not kill established data channels.
On `peer.on('disconnected')`: `peer.reconnect()` (same id) so new joins/
reconnects still work; existing match continues untouched. Host id lost
(`unavailable-id` on reconnect) → existing match continues, new joins
disabled, banner "court closed to new joiners."

---

## 7. Privacy verification & UI copy

Never claim privacy from config. After channel open and on ICE restart:

```js
async function verifyRelay(pc) {
  const stats = await pc.getStats();
  let pair = null;
  stats.forEach(r => { if (r.type === 'transport' && r.selectedCandidatePairId)
                         pair = stats.get(r.selectedCandidatePairId); });
  if (!pair) stats.forEach(r => { if (r.type === 'candidate-pair' &&
      (r.selected || r.nominated) && r.state === 'succeeded') pair = r; });
  if (!pair) return 'unknown';
  const local  = stats.get(pair.localCandidateId);
  const remote = stats.get(pair.remoteCandidateId);
  return (local?.candidateType === 'relay' &&
          remote?.candidateType === 'relay') ? 'relay' : 'direct';
}
```

- `'relay'` → 🔒 "IP hidden — opponent can't see your IP"
- `'direct'` in relay mode → **bug**: tear down connection, error card.
  (Should be impossible; if it happens the guarantee is broken, fail loud.)
- `'unknown'` → no lock shown, re-check in 2 s. No lock = no claim.

Honest copy (ip-privacy-turn §2): claim **"your opponent can't see your
IP"**, never "anonymous". Relay + signaling providers see IPs/timing;
game data stays DTLS-encrypted end to end. One line in lobby:
"Host runs the game. Fair-play checks on. 🔒 Relay hides your IP from
your opponent." (fairness copy + privacy copy, no overclaim.)

Also verify no candidate leakage in signaling: relay-only suppresses
host/srflx at the browser; builder test §9 inspects SDP/ICE messages for
absence of `typ host` / `typ srflx` lines.

---

## 8. Disconnect / reconnect specifics

**Guest drop:** channel close or 3 s silence → host holds slot 60 s, game
paused, banner + countdown, [Claim win] available (lobby-ux §7). Guest
reopens link (or same tab redials): `hello` with `reconnect` token →
host matches held slot → full snapshot + series + 3-2-1 resume. Token
single-use, rotated on rejoin, stored `sessionStorage` keyed by room code.
Grace expiry → forfeit, slot frees, room/link stay valid for a new guest.

**Host drop:** no migration v1. Guest: "Host left the court" after 10 s
rejoin window (host tab refresh → same code+token re-hosts, guest redials
automatically once). Series score preserved locally both sides; match log
downloadable (fairness §4.4). Spectators get same card + [Create your own
court] [Menu].

**Leave (explicit):** `{t:'leave'}` then close channel + `peer.destroy()`.
Host leaving lobby closes room; guest sees "Host left — [Create your own
court]". Cleanup: remove all listeners, clear timers (heartbeat, grace,
approval), zero input state. No leaked intervals — optimization rule.

**Rematch:** same connections, no redial. New seed handshake, alternate
first possession, optional host swap = new room code/link generated by new
host, one tap (fairness §2.5) — transport treats swap as fresh §1–§4 flow.

---

## 9. Verification checklist (builder, before "done")

- [ ] **TURN cred gate (§2.1):** relay candidate gathers in real browser;
      if dead creds, escalate — do not embed API key.
- [ ] Two browsers (one incognito), link join → lobby → full game to 11 →
      rematch. `getStats()` relay/relay **both** sides, 🔒 shown.
- [ ] SDP/ICE inspection: zero `typ host` / `typ srflx` candidates in
      signaling either direction; opponent IP absent from
      `chrome://webrtc-internals`.
- [ ] Code-only join → host approval prompt; deny + timeout paths.
- [ ] Bad token, locked court, full room→spectate, spectator cap 8,
      version mismatch rejects — each lands on a card with a next action.
- [ ] TURN blocked (firewall/devtools block `openrelay.metered.ca`):
      fail-closed card, **no direct connection**, IP not exposed;
      direct opt-in requires both taps and shows ⚠️.
- [ ] Guest tab close mid-game → 60 s grace → rejoin via link → resume
      countdown, score/possession intact. Grace expiry → forfeit.
- [ ] Host tab close → guest court-closes card ≤10 s, series preserved.
- [ ] Spectator join mid-game: 15 Hz snaps, relay/relay, no input path,
      👁 count updates, host RTT degradation stops new admissions.
- [ ] Abuse probes: oversized message, NaN input fields, press flood,
      hello flood (lockout), name with HTML (renders as text).
- [ ] Latency sanity: relay RTT displayed in pause menu; playable feel at
      measured RTT (fairness symmetric delay consumes this number).
- [ ] Solo vs CPU regression: connection layer inert when offline mode.

Sign-off is Jonathan + a friend on real devices/networks — sandbox probes
don't prove TURN reachability through real NATs/firewalls.

---

## 10. Upgrade path (not v1, do not build preemptively)

1. **Cloudflare Realtime TURN + Worker minter** — 1,000 GB/mo free,
   anycast (best latency), ephemeral 1–2 h creds minted server-side,
   rate-limited. Keep Open Relay entries as second provider in same
   `iceServers` (ICE tries all; privacy intact). Trigger: public creds
   dead/flaky, quota abuse, or game gets traction. Needs Jonathan's
   Cloudflare account; verify free-plan TURN key without card first.
2. **coturn on VPS (~$5–10/mo)** — only if no-third-party-sees-IPs becomes
   a goal; ops burden accepted explicitly.
3. **Unreliable input channel** (second data channel, `maxRetransmits:0`)
   if measured jitter/head-of-line stalls hurt steal/block timing.
4. **Host migration** via guest shadow sim (fairness §4.4) — v2.

Credential rule at every tier: public shared creds may ship in static JS;
API keys / TURN secrets / personal static passwords never do.
