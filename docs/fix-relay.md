# Rim Rush — Relay TURN Alternatives, Verified 2026-12-18

Worker 1. Context: friend can play solo, cannot join online. Shipped build
uses relay-only ICE (`iceTransportPolicy:'relay'`, fail-closed, opponent
must never see IP) through Metered Open Relay **static-auth**
(`staticauth.openrelay.metered.ca`, client-derived HMAC credentials).
That endpoint was documented but never real-browser verified. This file
verifies current free options against official pages (crawled
2026-12-19 03:03 UTC) and independent live-test reports.

## Verdict

1. **Static-auth is very likely dead in practice, despite still being
   printed on Metered's page.** Independent tests: 2026-08-08 forced-relay
   test — `staticauth` never responded on UDP/TCP 80/443 or TLS, no
   candidates, no errors, while STUN and Metered's other endpoint
   (`global.relay.metered.ca`) answered in the same harness. Oct 2026
   reports call it "the dead staticauth relay"; a Nextcloud user reports
   "Open Relay Project isn't open any longer." This matches the playtest
   symptom exactly: relay-only + dead relay = solo fine, join impossible,
   IP correctly not exposed. Stop treating static-auth as the fix.
2. **Fastest real fix, no backend: free Metered account + credential-
   scoped API key fetched from the browser.** Metered's current docs
   explicitly say this key "only gives access to this one credential, so
   it's safe to use in front-end code" (distinct from the account Secret
   key, which must never ship). 20 GB/mo free Open Relay, nearest-region
   `iceServers` returned by REST. Jonathan signs up free, creates one
   TURN credential, gives builder app name + credential API key. ~2 min
   of his time, zero servers to run. This is the recommended tonight fix.
3. **Best permanent fix: Cloudflare Realtime TURN + free Worker minter.**
   1,000 GB/mo free egress (shared SFU/TURN), then $0.05/GB, anycast,
   credential TTL up to 48 h minted server-side. Needs Jonathan's
   Cloudflare account + TURN key in Worker secrets; one Oct-2026
   walkthrough reports Cloudflare asks for a payment method to enable
   Realtime (free tier, $0 due), official docs don't publish the card
   requirement — unverified until he tries. More setup than Metered,
   50× the quota.
4. **No-account public TURN is dead as a category.** PeerJS TURN:
   NXDOMAIN since ~2026-07. freeturn.net: no DNS in Oct-2026 live test
   (successor fastTURN is paid, $9/mo). numb/anyfirewall: no DNS.
   rstream: free no-account credentials exist but expire in 1 hour and
   are labelled evaluation-only. There is no zero-signup relay left to
   ship on. Anyone proposing one is reading a stale list.

## Options table

| Option | Free quota | Account/card | Static-page safe? | Backend needed | Verdict |
|---|---|---|---|---|---|
| Metered Open Relay, account credential API key | 20 GB/mo | Free account; card not mentioned on official page | **Yes — credential-scoped key documented browser-safe** | No | **Ship tonight** |
| Cloudflare Realtime TURN + Worker minter | 1,000 GB/mo egress, then $0.05/GB | Account; payment method reportedly asked at enable (unverified officially) | Page yes; key stays in Worker secrets | Free Worker | Permanent upgrade |
| Turnix free plan | 10 GB/mo, trial regions, no card | Free account | No — project API token is secret, docs say backend only | Worker/backend minter | Backup if Cloudflare card blocks; same effort, 1% of quota |
| Xirsys Developer free | 500 MB/mo hard cap after 30-day trial, 1 region | Free account | Static creds exist but embed = quota theft; API creds need backend | Ideally | Emergency backup only (~5–16 match-hours/mo at 30–90 MB/hr) |
| Metered Realtime SDK (`pk_live_`) | 20 GB TURN + 100 conn/100k msgs signaling | Free account, publishable key, Send must be enabled | Yes, publishable by design | No | Viable but replaces PeerJS signaling — bigger surgery than needed |
| rstream free generator | 1-hour credentials, no account | None | n/a | No | Manual connectivity test only, never ship |
| Metered static-auth (current build) | Claimed 20 GB | None | Public secret | No | **Dead in live tests; remove as sole provider** |
| PeerJS / freeturn / numb public TURN | — | — | — | — | Dead (NXDOMAIN / no DNS) |
| Self-host coturn VPS | ~$5–10/mo + ops | VPS account | Needs mint endpoint | VPS | Only if provider-sees-IPs ever matters; overkill |

Quota sanity: Rim Rush relay traffic ~30–90 MB/match-hour, so even
Xirsys's 500 MB is hours of play and Metered's 20 GB is 200+ hours.
Quota is not the constraint; credential plumbing is.

## Recommended implementation (builder)

### Tonight: Metered account credential, fetched client-side

Jonathan steps (only he can do these):
1. Sign up free at Metered dashboard, choose free/Open Relay plan if asked.
2. TURN Server & SFU → Credentials → Create Credential (wait ≤2 min to propagate).
3. Get credential → Show API Key; copy it plus app domain
   (`<appname>.metered.live` under Developers).
4. Hand both to builder. **Never** the Developers Secret key.

Builder steps:
```js
const METERED_APP = '<appname>';            // from Jonathan
const METERED_CRED_KEY = '<credential apiKey>'; // credential-scoped, browser-safe per Metered docs
async function meteredIceServers() {
  const r = await fetch(
    `https://${METERED_APP}.metered.live/api/v1/turn/credentials?apiKey=${METERED_CRED_KEY}`,
    { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`metered credentials ${r.status}`);
  const servers = await r.json();
  // Relay-only privacy: keep TURN entries only, drop STUN.
  return servers.filter(s =>
    (Array.isArray(s.urls) ? s.urls : [s.urls]).some(u => u.startsWith('turn')));
}
// config: { iceServers: await meteredIceServers(), iceTransportPolicy: 'relay' }
```
- Fetch fresh per room create/join/ICE restart; cache ≤1 h in memory only.
- Keep static-auth entries **out** (dead weight slows gathering) or last
  in the same array as a lottery ticket — preference: out, clean signal.
- Fail closed unchanged: fetch/ICE failure → privacy-relay error card,
  Retry / vs CPU / explicit both-tap direct opt-in (bug-join.md flow).
  Never silent `iceTransportPolicy:'all'`, spectators never direct.
- 🔒 only after `getStats()` selected pair is relay/relay, both sides.
- Abuse bound: anyone can extract the credential key and burn the 20 GB.
  Damage = relay stops until reset/rotation, no bill (free tier).
  Mitigations: monitor usage in dashboard, rotate/delete credential if
  burned, ship Cloudflare path if it recurs. Do not embed the raw
  username/password instead — same exposure, harder to rotate.
- Diagnostics panel per bug-join.md (stage checklist, verbatim errors,
  copy-diagnostics without IPs/token) ships in the same edit.
- **Re-share after the edit** — shared link serves last-shared build;
  version skew alone can fake this bug. Embed build version in lobby +
  handshake, mismatch = clear "refresh" message.

### Permanent: Cloudflare TURN + Worker minter

When Jonathan is willing: Cloudflare account → Realtime → TURN Server →
create TURN key; ID + API token go **only** into Worker secrets; Worker
rate-limits (~10/min/IP), mints TTL 3600 via
`POST https://rtc.live.cloudflare.com/v1/turn/keys/<id>/credentials/generate-ice-servers`,
strips STUN, returns turn-only `iceServers`. Full Worker code already in
task7b-relay-solve.md §4. Then list Cloudflare + Metered entries together
in one `iceServers` array — two relay providers, ICE picks the working
one, privacy intact either way. Budget alert on; past 1,000 GB it's
$0.05/GB with no hard cap, theoretical at this scale.

### Verification gates (real browser, sign-off = Jonathan + friend)

1. DevTools gather test with fetched Metered creds: ≥1 `typ relay`
   candidate ≤10 s. (Sandbox UDP is blocked and its DNS is synthetic —
   198.18.x.x for every host — so no sandbox probe can substitute.)
2. Two-network match from the re-shared link; selected pair relay/relay
   both sides; no host/srflx in either SDP.
3. Block the credentials endpoint → fail-closed card, no direct connect.
4. Direct opt-in (if shipped) requires both taps, ⚠️ chip whole match.

## Sources (checked 2026-12-18/19)

- Metered Open Relay official page — 20 GB/mo, signup + API key flow,
  static-auth still printed, SDK/pk_live: https://www.metered.ca/tools/openrelay/
- Metered TURN quickstart — credential-scoped API key browser-safe,
  Secret key server-only, global.relay.metered.ca entries:
  https://www.metered.ca/docs/turn-server-service/quickstart/
- Cloudflare TURN FAQ — 1,000 GB free, $0.05/GB egress, TTL ≤48 h:
  https://developers.cloudflare.com/realtime/turn/faq
- Turnix official — 10 GB/mo free, no card, token backend-only:
  https://turnix.io/
- Xirsys pricing — 500 MB/mo free after 30-day trial, hard cap:
  https://xirsys.com/pricing
- Static-auth live-test failure 2026-08-08:
  https://github.com/velmyshanovnyi/spirit/blob/HEAD/specs/reviews/turn-preset-iter1.md
- PeerJS TURN NXDOMAIN, free public TURN rot:
  https://github.com/coutlike/meowjong/blob/HEAD/docs/PARTY_MODE_RCA.md
- Oct-2026 live test, no usable public TURN (freeturn/numb no DNS,
  openrelay parked): https://docs.rs/crate/rlx-web/latest
- rstream 1-hour evaluation credentials: https://rstream.io/tools/turn-server
- Cloudflare payment-method report (third-party, unverified officially):
  https://wifloshare.com/relay
