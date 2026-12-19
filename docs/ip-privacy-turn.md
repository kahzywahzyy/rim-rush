# Rim Rush — Hiding Player IPs in P2P (Relay-Only ICE + TURN)

Researched 2026-12-18. Context: Rim Rush online is peer-to-peer WebRTC (PeerJS-style signaling, host-authoritative, shareable static page). Jonathan asked: can we hide IPs even though it's P2P?

**Short answer: yes — from each other.** Force both browsers to relay-only ICE through a TURN server. Each player then only ever sees the TURN server's address, never the opponent's. The catch is not the mechanism, it's credentials and cost: a purely static page cannot safely hold a private TURN secret, so the design needs either a public/shared relay or one tiny credential-minting endpoint. Recommendation at the end.

---

## 1. How IP exposure normally happens

Default WebRTC (`iceTransportPolicy: 'all'`) gathers every candidate type and exchanges them in SDP/ICE signaling:

- **host** candidates — local LAN addresses (modern browsers usually mDNS-obfuscate these, so this is the smaller leak).
- **srflx** (server-reflexive) candidates — your **public IP:port**, discovered via STUN. This is the real leak: the opponent's browser receives it during signaling, before any game data flows, whether or not that candidate pair wins.
- **relay** candidates — an address on a TURN server that forwards packets.

So "direct P2P" inherently tells each player the other's public IP. Anyone who can open devtools / read the SDP can extract it. That's normal for P2P games, but it's exactly what Jonathan wants to avoid.

## 2. The fix: relay-only ICE

```js
const pc = new RTCPeerConnection({
  iceServers: [ /* TURN entries only, see §4 */ ],
  iceTransportPolicy: 'relay'
});
```

With `'relay'`, the ICE agent only considers relay candidates — host and srflx candidates are suppressed entirely, so the opponent never receives your IP in signaling and game traffic flows browser → TURN → browser. MDN documents this explicitly as the IP-hiding mechanism ("prevent the remote endpoint from receiving the user's IP addresses"). PeerJS passes its `config` object straight to `RTCPeerConnection`, so this works through PeerJS unchanged:

```js
const peer = new Peer(roomId, {
  config: { iceServers: [...turnOnly], iceTransportPolicy: 'relay' }
});
```

Rules that make it actually hold:

1. **Both sides must be relay-only.** If only the host relays, the guest's srflx candidate is still in their offer/answer, visible to the host. Hiding is per-direction; to hide both players from each other, both set `'relay'`.
2. **No STUN entries needed** in relay mode (STUN only produces srflx candidates, which are suppressed). TURN-only `iceServers` is cleaner and removes a third party who'd learn IPs for no benefit.
3. **Don't try SDP filtering as a substitute** (stripping candidate lines by hand). It's brittle, breaks ICE restarts, and a modified client ignores it. The browser-enforced policy is the real control — for your own IP. Note the asymmetry: relay-only protects *you* because *your* browser enforces it. A cheating opponent can't extract your IP if your browser never emits it.
4. **Verify in-game:** read the selected candidate pair via `pc.getStats()` and assert both local and remote candidate types are `relay`. Show a "🔒 IP hidden (relay)" indicator only when that check passes. Never claim privacy from config alone.

### What relay-only does NOT hide

Be precise in any UI copy — "your opponent can't see your IP," not "you're anonymous":

- **The TURN provider** sees both players' real IPs, timing, and byte volume (packets themselves stay DTLS-encrypted; the relay forwards ciphertext and cannot read game data).
- **The signaling server** (PeerJS cloud `0.peerjs.com` if used) sees each player's IP, room code, and connection timing. It never sees game data.
- **The static page host** sees IPs like any website.
- A player on a VPN hides their IP from all of the above regardless; relay mode is about opponent-to-opponent.

## 3. Latency and bandwidth impact

**Latency:** traffic detours through the relay instead of going direct. With both sides relay-only, the path is browser → TURN allocation A → TURN allocation B → browser (relay-to-relay). In practice:

- Same-region relay (both players US, relay US): typically **+5–25 ms RTT** vs direct. Fine for Rim Rush's host-authoritative model with interpolation.
- Cross-country players: the relay often sits near the path anyway; penalty shrinks relative to the already-large direct RTT.
- Bad case: relay region far from both players (e.g. EU-only relay for two US players) can add 80–150 ms. **Region choice matters more than relay-vs-direct.** Prefer anycast/multi-region providers (Cloudflare, Metered) so each allocation lands near its player.
- Prefer **TURN over UDP** (3478 or 443/udp). TURN over TLS/TCP (443/tcp) is the firewall-proof fallback but adds head-of-line blocking — a lost packet stalls everything behind it. List UDP first, TLS last; ICE will prefer UDP.

**Bandwidth:** Rim Rush state sync is tiny vs video. At 20–30 Hz with ~200–500 B snapshots/inputs, one match is roughly **30–90 MB per hour** of relayed traffic total. Against free tiers:

- Metered Open Relay 20 GB/mo ≈ **200+ hours of matches/month**.
- Cloudflare 1,000 GB/mo free ≈ effectively unlimited for a friends game.

Bandwidth cost is a non-issue at this scale. The constraints are credentials and reliability, not gigabytes.

## 4. TURN options usable from a static page

### A. Metered Open Relay (public shared relay) — zero-setup
- Free **20 GB/month**, no credit card; UDP/TCP/TLS on 80/443 (firewall-friendly). Managed, global.
- Ships with **public shared credentials** (`openrelayproject` / `openrelayproject`) intended to be embedded in client code — this is the one option designed for a static page with no backend.
- Downsides: shared quota/credentials can be rate-limited or revoked; no SLA; everyone on the internet can use the same creds, so abuse by strangers can degrade it. Fine for v1/friends, not a guarantee.
- Metered's own paid TURN (separate product) starts at 500 MB free trial, then $99/mo for 150 GB — priced for video, wildly oversized for Rim Rush. Their API-key flow (fetch dynamic `iceServers`) must NOT put the API key in client JS (see §5).

### B. Cloudflare Realtime TURN — best service, needs a minter
- **1,000 GB/month free** (shared with SFU), then **$0.05/GB** egress-only metering — cheapest managed rate found. Anycast global network, UDP 3478/443, TCP 3478/80, TLS 5349/443. STUN free/unlimited (not needed in relay mode).
- **Credentials are short-lived (TTL up to 48 h) and minted server-side** with a long-term TURN key secret that Cloudflare explicitly says must stay on your server. A static page cannot mint them safely by itself.
- Workaround: a **tiny Cloudflare Worker** (free tier) holding the key as a Worker secret, returning `{ iceServers }` with a 1–2 h TTL. ~20 lines. This is no longer "pure static," but it's one free serverless endpoint, no server to run, and the game page itself stays static/shareable.
- Unverified: whether a free-plan Cloudflare account can create a TURN key without a card on file. Test in dashboard before committing. Also note: past the free tier there's no hard spend cap ($0.05/GB, budget alerts only) — at Rim Rush volumes this is theoretical, but the minter should rate-limit.

### C. Self-hosted coturn — most control, most work
- Open-source TURN/STUN server on a small VPS: **~$5–10/mo** (1–2 vCPU / 1–2 GB is plenty for a handful of concurrent relays; Hetzner-class VPS includes ~20 TB traffic). You pick the region (put it US-central for Jonathan's players).
- Ephemeral credentials via TURN REST API scheme: username = `expiry:user`, password = HMAC-SHA1(username, shared secret). Still needs something server-side to mint — but the VPS itself can serve a tiny credential endpoint next to coturn.
- Downsides: you're the operator — TLS certs, updates (coturn ships security fixes regularly; run current 4.18+ line, not stale distro packages), monitoring, single region/single point of failure unless you run two boxes. Overkill unless the game grows or privacy-from-provider becomes a goal (self-hosting also means no third-party TURN provider sees player IPs — only Jonathan's server does).

### Comparison

| Option | Cost | Static-page safe? | Reliability | Latency | Effort |
|---|---|---|---|---|---|
| Metered Open Relay (public creds) | $0, 20 GB/mo | **Yes, by design** | Shared, no SLA, revocable | Global POPs, variable | None |
| Cloudflare TURN + Worker minter | $0 (1 TB free), then $0.05/GB | Page yes; needs free Worker | High, anycast | Best (anycast near each player) | Low (one Worker + account) |
| coturn on VPS | ~$5–10/mo | Needs mint endpoint on VPS | Yours to keep up | One region, your choice | Highest (ops) |

## 5. The credential exposure problem (the real design constraint)

Anything in static JS is public. Three tiers, in increasing danger:

1. **Public shared credentials** (Open Relay): safe to embed because they're already public; risk is only shared-quota abuse/rate-limiting. Acceptable.
2. **Your own static TURN username/password** (e.g. Metered dashboard creds): anyone can lift them from the page and burn your quota or use your relay for their own traffic until you rotate. With a hard-capped free tier the damage is "relay stops working," not a bill — but it still breaks the game for everyone.
3. **API keys / TURN key secrets** (Metered API key, Cloudflare TURN key, coturn shared secret): **never in client code.** These mint unlimited credentials; exposure = unlimited relay abuse on your account, potentially real money (Cloudflare past free tier). Cloudflare's docs are explicit: the key stays server-side, browsers only receive short-lived credentials.

Correct pattern for anything beyond public creds: **ephemeral credentials** (TTL 1–2 h, per-session) minted by a minimal backend that holds the secret, rate-limits per IP, and ideally checks a room code / lightweight token so the endpoint isn't an open credential faucet. Origin/Referer checks alone are not security (non-browser clients forge them); rate limiting + short TTL + free-tier caps are what bound the damage. For a friends game, that bound is plenty.

## 6. Fallback when TURN is down — fail closed, never silently

Relay-only has a hard edge: if TURN is unreachable, quota-exhausted, or credentials expired, ICE gathers **zero candidates and the connection simply fails**. There is no degraded direct path — that's the point of the privacy guarantee. So fallback design is a product decision, and the one unacceptable option is silently retrying with `iceTransportPolicy: 'all'`, which would expose IPs precisely when the user was promised hiding.

Recommended ladder:

1. **Multiple TURN entries in one config** (UDP 3478 → UDP 443 → TLS 443) so ICE itself routes around port blocking. Most "TURN down" cases are actually "UDP blocked here."
2. **Second provider as backup** (e.g. Cloudflare primary, Open Relay entries also in `iceServers`). ICE tries all relay candidates; one provider dying doesn't kill the match. Both are still relay — privacy intact.
3. **Credential refresh:** on ICE failure, re-fetch ephemeral credentials once (expired TTL is a common cause) and retry with ICE restart.
4. **Fail closed with a clear message:** "Couldn't reach the privacy relay. Your IP was not exposed." Offer explicit choices: **Retry**, **Play vs CPU**, or — only as a deliberate, labelled opt-in — **"Connect directly (opponent will see your IP)"**. That last option must be a conscious tap by both players, never automatic, and the in-game indicator must switch from 🔒 relay to ⚠️ direct.
5. **Mode toggle up front (optional but clean):** Lobby setting "Hide IPs (relay)" default **on**; turning it off warns once. Default-on + fail-closed is the privacy-respecting posture; the toggle exists for the day the relay is down and friends just want to play.

Also handle mid-match relay death: ICE `disconnected` → grace period + ICE restart with fresh credentials (relay again); if restart fails, pause/forfeit per lobby spec rather than renegotiating direct.

## 7. Recommendation for Rim Rush

**Ship v1 on Metered Open Relay public credentials, relay-only by default, fail-closed.** Zero accounts, zero backend, works from the static shareable page today, 20 GB/mo is 200+ match-hours. Add the `getStats()` relay verification + 🔒 indicator so the privacy claim is proven in-game, and the explicit direct-connect opt-in only as a labelled escape hatch.

**Upgrade path when/if it matters** (relay flakiness, quota abuse, or the game gets real traction): Cloudflare TURN + a free Worker credential minter (1–2 h TTL, rate-limited), keeping Open Relay entries in the config as backup provider. This is the best latency/reliability/cost point and still ~$0. Coturn only if Jonathan later wants no third-party provider seeing player IPs at all, accepting ~$5–10/mo and ops.

Do not: embed a Metered API key, Cloudflare TURN key, coturn secret, or personal static TURN password in the page; do not silently fall back to direct; do not claim "anonymous" — claim "your opponent can't see your IP," which relay-only actually delivers.

## Sources

- MDN, `RTCConfiguration.iceTransportPolicy` — relay value prevents remote endpoint receiving user's IP addresses: https://udn.realityripple.com/docs/Web/API/RTCConfiguration/iceTransportPolicy
- PeerJS API — `config` passed to RTCPeerConnection: https://peerjs.com/client/api/peer
- Metered TURN pricing (500 MB free trial; $99/mo 150 GB; overage $0.40/GB): https://www.metered.ca/stun-turn
- Metered Open Relay / Realtime — 20 GB/mo free TURN, no card: https://www.metered.ca/tools/openrelay/webrtc-signaling-server/
- Cloudflare Realtime TURN pricing — 1,000 GB free, $0.05/GB egress: https://developers.cloudflare.com/realtime/turn/faq
- Cloudflare TURN service — ports/transports, anycast, limits: https://developers.cloudflare.com/realtime/turn/?cf_page=webrtc-turn-using-anycast%2F
- Cloudflare generate credentials — key stays server-side, short-lived creds, TTL: https://developers.cloudflare.com/realtime/turn/generate-credentials/
- coturn self-hosting, REST ephemeral credentials, VPS sizing/cost: https://itnotes.dev/self-hosting-a-stun-turn-server-with-coturn-on-linux-solving-nat-traversal-for-webrtc-and-voip/ and https://team-blog-ten.vercel.app/blog/5254413
- Signaling/TURN metadata visibility (who sees IPs): https://transferfiles.net/guides/what-is-webrtc/ and https://www.volotransfer.online/p2p-file-transfer-browser
