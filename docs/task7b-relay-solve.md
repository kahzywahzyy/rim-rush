# Rim Rush Task 7B — TURN Relay Blocker: Solved (Agent 7 replacement)

Date: 2026-12-18. Supersedes the credential gate in `task7-p2p.md` §2.1.
Requirement unchanged: relay-only ICE both sides, fail closed, opponent
never sees your IP, **no private API key / TURN secret embedded in page**.

## Verdict up front

1. **Old public creds `openrelayproject`/`openrelayproject` on
   `openrelay.metered.ca`: treat as DEAD / unsupported.** Metered's current
   official Open Relay page (checked 2026-12-18) no longer lists them.
   It says: sign up free, get an `API_KEY`, call
   `https://yourappname.metered.live/api/v1/turn/credentials?apiKey=...`
   to fetch `iceServers`, 20 GB/mo free. The `openrelayproject` pair only
   survives in old third-party write-ups, which themselves now say
   "sample credentials — create an account to get your own."
   Do not ship relying on them; they may still answer, but that's luck,
   not a service.
2. **Working free TURN for a static page, no signup, no private key:
   Metered Open Relay static-auth endpoint.** The same official page
   publishes, for Nextcloud Talk / Matrix-style static auth:
   - host `staticauth.openrelay.metered.ca`, ports 80 and 443, `turn:only`
   - shared secret `openrelayprojectsecret` (published by Metered itself)
   Static auth = coturn TURN REST scheme: client derives ephemeral
   username/password from the shared secret. Because Metered publishes
   this secret to the world, deriving credentials in browser JS exposes
   nothing private — it is a public shared credential, same trust class
   as the old public pair, but on the endpoint Metered currently
   documents. This is the v1 solve.
3. **Fallback / upgrade: Cloudflare Realtime TURN + free Worker minter**
   (§4). 1,000 GB/mo free, then $0.05/GB egress. Needs Jonathan to create
   a free Cloudflare account + TURN key once; key lives only as Worker
   secrets. Use if static-auth relay dies, is rate-limited, or latency
   is bad.
4. Sandbox could not live-probe TURN (outbound UDP blocked:
   `Operation not permitted`; DNS is synthetic). So §3 real-browser test
   is a hard ship gate, same as before — but now there is a documented
   endpoint to test, not a maybe-dead sample credential.

## 1. Primary: Open Relay static-auth, derived ephemeral creds

coturn REST credential scheme (what `staticauth` expects):

- `username = "<expiryUnixSeconds>:rimrush"`
- `credential = base64( HMAC-SHA1(sharedSecret, username) )`
- Expiry ~1 hour ahead; regenerate per room creation / join / ICE restart.

Browser derivation with WebCrypto (no library, ~15 lines):

```js
const OPENRELAY_STATIC_SECRET = 'openrelayprojectsecret'; // published by Metered
async function openRelayIceServers(ttlSec = 3600) {
  const username = `${Math.floor(Date.now()/1000) + ttlSec}:rimrush`;
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(OPENRELAY_STATIC_SECRET),
    { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const sig = await crypto.subtle.sign(
    'HMAC', key, new TextEncoder().encode(username));
  const credential = btoa(String.fromCharCode(...new Uint8Array(sig)));
  return [{
    urls: [
      'turn:staticauth.openrelay.metered.ca:80',                    // UDP
      'turn:staticauth.openrelay.metered.ca:443',                   // UDP, fw-friendly
      'turn:staticauth.openrelay.metered.ca:80?transport=tcp',
      'turn:staticauth.openrelay.metered.ca:443?transport=tcp',
      'turns:staticauth.openrelay.metered.ca:443?transport=tcp',    // TLS last
    ],
    username, credential,
  }];
}
async function relayOnlyConfig() {
  return {
    iceServers: await openRelayIceServers(), // TURN only, no STUN
    iceTransportPolicy: 'relay',             // host/srflx never emitted
    iceCandidatePoolSize: 0,
    bundlePolicy: 'max-bundle',
    rtcpMuxPolicy: 'require',
  };
}
```

Notes / honesty:

- This secret is **not** a private API key. Metered prints it on their
  public docs page for anyone configuring Nextcloud/Matrix. Embedding it
  grants exactly what Metered already grants the public. If Jonathan is
  uncomfortable shipping any shared secret string, skip to §4 — but then
  online needs his Cloudflare account first; there is no third zero-setup
  option (see §5).
- Shared/public relay risks remain: no SLA, shared quota (20 GB/mo class),
  possible rate-limit/revocation, provider sees IPs + timing (packets
  DTLS-encrypted). UI copy stays "Opponent can't see your IP", never
  "anonymous". At Rim Rush volumes (~30–90 MB/match-hour) quota is ample.
- Derive fresh creds on ICE restart / reconnect; never cache past expiry.
- Every RTCPeerConnection (host/guest/spectator/reconnect) uses this
  config. One direct connection anywhere leaks that side.

## 2. Fail-closed behavior (unchanged, restated for builder)

- Relay gather fails / ICE fails → one ICE restart with fresh derived
  creds (still relay-only) → error card: "Couldn't reach the privacy
  relay. Your IP was not exposed." [Retry] [Play vs CPU].
- Direct connect only as explicit both-players opt-in, labelled
  "opponent will see your IP", indicator switches 🔒→⚠️. Spectators
  never direct. Never silent fallback to `iceTransportPolicy:'all'`.
- Show 🔒 only after `getStats()` selected pair is relay/relay.
  Relay mode + non-relay selected pair = tear down, treat as bug.

## 3. Test instructions (ship gate, real browser)

Sandbox UDP is blocked, so builder/Jonathan must verify in a real browser:

1. **Candidate gather test** — paste in DevTools console on any https page:
   ```js
   const username = `${Math.floor(Date.now()/1000)+3600}:rimrush`;
   const k = await crypto.subtle.importKey('raw',
     new TextEncoder().encode('openrelayprojectsecret'),
     {name:'HMAC',hash:'SHA-1'},false,['sign']);
   const credential = btoa(String.fromCharCode(...new Uint8Array(
     await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(username)))));
   const pc = new RTCPeerConnection({iceTransportPolicy:'relay',iceServers:[{
     urls:['turn:staticauth.openrelay.metered.ca:80',
           'turn:staticauth.openrelay.metered.ca:443',
           'turn:staticauth.openrelay.metered.ca:443?transport=tcp',
           'turns:staticauth.openrelay.metered.ca:443?transport=tcp'],
     username, credential}]});
   pc.onicecandidate = e => console.log(e.candidate?.candidate ?? 'done');
   pc.createDataChannel('t'); await pc.setLocalDescription(await pc.createOffer());
   ```
   Pass = ≥1 candidate line containing `typ relay` within ~10 s.
   Fail = only `done` / errors → go §4, do not ship online as working.
   (Metered's own tester: https://www.metered.ca/turn-server-testing —
   enter the derived username/credential + staticauth host.)
2. **Two-browser match test** — host + guest on different networks
   (phone on cellular counts), create room, join via link, play a
   possession. In console / debug overlay confirm selected pair
   relay/relay both sides; confirm no host/srflx candidate in either SDP.
3. **Firewall-ish test** — repeat on a network blocking UDP if available;
   TCP/TLS 443 entries should still gather relay (higher latency OK).
4. **Fail-closed test** — block `staticauth.openrelay.metered.ca` (devtools
   request blocking / hosts) → must show privacy-relay error card, must
   NOT connect direct, IP not exposed.
5. Sign-off = Jonathan + a friend joining from the shareable link.
   Probe/console pass alone is not "online done."

## 4. Fallback: Cloudflare TURN + Worker minter (no key in page)

Use if §3 fails or relay quality is poor. One-time Jonathan step:
free Cloudflare account → Dashboard → Realtime → TURN Server → create
TURN key (ID + secret shown once). Secret goes only into Worker secrets:

```bash
npx wrangler secret put TURN_KEY_ID
npx wrangler secret put TURN_KEY_API_TOKEN
```

Worker (free tier; rate-limit + origin allowlist + short TTL bound abuse;
origin check alone is not security, TTL/rate-limit/free cap are):

```js
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname !== '/turn-credentials') return new Response('nf',{status:404});
    const origin = req.headers.get('Origin') || '';
    if (!env.ALLOWED_ORIGINS.split(',').includes(origin))
      return new Response('forbidden',{status:403});
    // Add Cloudflare rate-limiting rule on this route: ~10 req/min/IP.
    const r = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`,
      { method:'POST',
        headers:{ Authorization:`Bearer ${env.TURN_KEY_API_TOKEN}`,
                  'Content-Type':'application/json' },
        body: JSON.stringify({ ttl: 3600 }) });   // 1 h, not 24 h
    if (!r.ok) return new Response('mint failed',{status:502});
    const { iceServers } = await r.json();
    // Strip STUN entries: relay-only needs TURN only.
    const turnOnly = iceServers.filter(s =>
      (Array.isArray(s.urls)?s.urls:[s.urls]).some(u=>u.startsWith('turn')));
    return Response.json({ iceServers: turnOnly },
      { headers:{ 'Access-Control-Allow-Origin': origin,
                  'Cache-Control':'no-store' } });
  }
};
```

Client: fetch minter → same `iceTransportPolicy:'relay'` config.
Can also list Cloudflare + Open Relay static-auth entries together in
one `iceServers` array (two relay providers, ICE picks working one;
privacy intact either way). Kill switch: env flag returning 503 →
client fails closed with §2 card. Past 1,000 GB free it's $0.05/GB
egress with no hard spend cap — rate limit + 1 h TTL + budget alert;
at Rim Rush scale this is theoretical. Unverified: whether free-plan
account can create TURN key without card — Jonathan checks in dashboard
only if this path is needed.

Metered-account variant: same minter shape, Worker holds Metered
`API_KEY`, calls `yourappname.metered.live/api/v1/turn/credentials`.
Never put that API key in page JS (their docs example does; don't copy).

## 5. Options checked and rejected for v1

- **Metered `openrelayproject` public pair** — undocumented now, sample
  creds per current write-ups. Dead-man walking. (§Verdict 1)
- **Metered Realtime SDK (`@metered-ca/realtime`)** — auto-injects TURN,
  but needs free account + publishable `pk_live_` key (Send enabled),
  replaces PeerJS signaling. Publishable key is designed for client use,
  so it's viable, but it's an account + stack swap to solve what
  static-auth solves with zero signup. Revisit only if PeerJS signaling
  becomes the problem.
- **TurnRelay / rstream free tiers** — signup/dashboard creds or 1-hour
  evaluation creds; static page would embed personal creds (quota-burn
  risk) or expire hourly. Not a v1 foundation.
- **Self-host coturn** — $5–10/mo VPS + ops + still needs mint endpoint.
  Only if provider-sees-IPs ever matters. Overkill now.

## 6. Builder checklist

- [ ] Replace task7 §2 TURN constant with §1 derived-cred config (async).
- [ ] No `openrelayproject` pair, no API key, no private secret in page.
- [ ] Relay-only every connection/role/restart; fail closed; 🔒 gated on
      getStats relay/relay.
- [ ] §3 tests 1–4 pass in real browser; report candidate + pair evidence.
- [ ] If §3.1 fails: stop, escalate §4 to Jonathan (account decision),
      ship vs-CPU + honest "online relay down" card meanwhile. Never
      silently direct, never embed a key to make it "work."

## Sources (checked 2026-12-18)

- Metered Open Relay official page — 20 GB/mo, signup+API_KEY flow,
  static-auth host/secret, testing tool:
  https://www.metered.ca/tools/openrelay/
- Old public pair as sample creds: https://dev.to/aprogrammer22/list-of-free-stun-and-turn-servers-open-relay-project-3a70
- Cloudflare generate credentials (key server-side, Worker example,
  TTL 60–172800 s): https://developers.cloudflare.com/realtime/turn/generate-credentials/
- Cloudflare TURN pricing/free tier via prior research `ip-privacy-turn.md`
  (1,000 GB free, $0.05/GB egress).
