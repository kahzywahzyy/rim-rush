# Rim Rush — Connection Diagnostics Stage UI (Worker 3 code spec)

Status: builder-ready. Fixes the 2026-12-18 playtest failure mode where solo
worked, joining failed, and neither screen said *where* it failed. Companion
to `bug-join.md` (ranked causes) and `task7-p2p.md` (transport/handshake).
This spec owns only the diagnostics layer: stage model, event wiring, lobby
panel UI, error cards, and the copy-diagnostics block. It changes no netcode,
no privacy posture: relay-only stays default, fail-closed stays, direct mode
stays explicit both-sides opt-in (bug-join fallback section).

**Design rule: one screenshot names the failing stage.** Every connection
attempt, host and guest, renders a live stage checklist with timestamps.
No spinner without a stage label, no stage without a timeout, no failure
without stage + plain cause + next action.

---

## 1. Stage model

Seven stages, same list both roles; role-specific rows marked. A stage is
`pending | active | ok | warn | fail | skipped`. Exactly one `active` at a
time (except host `attempt`, which is event-driven, see below).

| # | id | Host label | Guest label | OK condition | Timeout |
|---|---|---|---|---|---|
| 1 | `signaling` | Signaling registered | Signaling connected | PeerJS `open` fired; peer ID assigned | 10 s |
| 2 | `room` | Room ready — code shown | Room link read | Host: code+token generated *after* stage 1 ok. Guest: hash parsed, code valid shape, token present Y/N recorded | 2 s (local, instant) |
| 3 | `attempt` | Join attempt seen | Dialing host | Host: inbound `connection` event. Guest: `peer.connect()` issued | Host: none (waiting state, elapsed counter). Guest: covered by stage 5 |
| 4 | `ice` | Private relay connected | Private relay connected | `iceconnectionstate` = `connected`/`completed` AND ≥1 local `typ relay` candidate gathered | 15 s from dial/attempt |
| 5 | `channel` | Data channel open | Data channel open | PeerJS DataConnection `open` | 15 s from dial (guest) / attempt (host) |
| 6 | `handshake` | Handshake accepted | Handshake accepted | Host: `hello` validated, `welcome` sent. Guest: `welcome` received | 5 s from channel open |
| 7 | `privacy` | IP hidden verified 🔒 | IP hidden verified 🔒 | `verifyRelay()` (task7 §7) returns `'relay'` | recheck 2 s ×3, then warn |

Notes:

- Stage 4 and 5 run concurrently in WebRTC; UI shows both, `ice` resolves
  first in practice. If `channel` opens but `ice` relay-count is 0, that is
  the direct-leak bug case: stage 4 = `fail`, tear down (task7 §7), never 🔒.
- Stage 7 `unknown` after 3 rechecks = `warn`, no lock shown, match may
  proceed only if stage 4 relay-count ≥1; copy: "Relay connected, privacy
  check inconclusive — no lock shown." `'direct'` in relay mode = `fail` +
  teardown + error card, always.
- Spectators get the same panel (role label "Spectating"), stages identical.
- Reconnect (guest grace rejoin, ICE restart) re-runs stages 3–7 as a new
  attempt block appended below the first, headed `Reconnect attempt 2`.
  Never overwrite the failed attempt — the history is the diagnostic.

## 2. Diagnostics state + event API

Single store, UI is a pure render of it. Transport code emits; UI never
polls PeerJS objects directly except `getStats()` in stage 7.

```js
// diag.js — no DOM, no PeerJS import; transport feeds it.
const Diag = (() => {
  const STAGES = ['signaling','room','attempt','ice','channel','handshake','privacy'];
  let attempt = null; const listeners = new Set();
  const now = () => performance.now();

  function startAttempt(role, meta) {           // role: 'host'|'guest'|'spectator'
    attempt = { role, n: (attempt?.n ?? 0) + 1, t0: now(),
      build: meta.build, code: meta.code ?? null,
      tokenPresent: !!meta.tokenPresent, mode: meta.mode ?? 'relay', // 'relay'|'direct'
      stages: Object.fromEntries(STAGES.map(id =>
        [id, { state:'pending', t:null, detail:'', error:null }])),
      events: [] };                              // {t, stage, msg} capped 100
    emit(); return attempt;
  }
  function set(id, state, detail = '', error = null) {
    const s = attempt.stages[id]; if (!s) return;
    s.state = state; s.t = now() - attempt.t0;
    if (detail) s.detail = detail; if (error) s.error = String(error).slice(0, 300);
    attempt.events.push({ t: s.t, stage: id, msg: `${state}${detail ? ' — ' + detail : ''}` });
    if (attempt.events.length > 100) attempt.events.shift();
    emit();
  }
  const on = fn => (listeners.add(fn), () => listeners.delete(fn));
  const emit = () => listeners.forEach(fn => fn(attempt));
  return { startAttempt, set, on, get: () => attempt, STAGES };
})();
```

Rules:

- `detail` strings are human facts, never secrets: peer ID suffix only
  (`…-K7QX2A`), candidate **counts by type** (`relay ×2, host ×0, srflx ×0`),
  selected pair types (`relay/relay`), reject reason, PeerJS error `type`.
  Never: IP addresses, full peer ID of the *other* side, token value,
  TURN credentials, SDP. Candidate IPs are not read at all — count
  `candidateType` only, from `icecandidate` events / `getStats()`.
- Timestamps render as elapsed `+3.2s` from attempt start, plus wall-clock
  start time in the panel header (screenshot correlation between two
  players: "started 22:04:11 ET").
- Stage timeouts are transport-owned timers calling `Diag.set(id,'fail',…)`
  then the existing error-card flow. UI adds no timers of its own except
  the 1 s elapsed-counter tick while panel is visible (single interval,
  cleared on hide — perf.md no-new-loops rule).

## 3. Transport wiring (where each stage is set)

Host, on Create room:

```js
Diag.startAttempt('host', { build: BUILD, code, tokenPresent: true, mode });
Diag.set('signaling', 'active', 'registering with signaling…');
peer.on('open', id => {
  Diag.set('signaling', 'ok', `registered …${id.slice(-6)}`);
  Diag.set('room', 'ok', `code ${code} · build ${BUILD} · invite link ready`);
  Diag.set('attempt', 'active', 'waiting for a player to join…'); // elapsed counter runs
});
peer.on('connection', conn => {
  Diag.set('attempt', 'ok', 'join attempt seen');
  wireConnDiag(conn);                       // stages 4–7 below
});
peer.on('error', e => diagPeerError(e));    // §5 mapping; stage depends on state
peer.on('disconnected', () => {
  Diag.set('signaling', 'warn', 'signaling dropped — match unaffected, rejoining…');
  peer.reconnect();                          // task7 §6; on 'open' again → ok + note
});
```

Guest, on Join (link or code):

```js
Diag.startAttempt('guest', { build: BUILD, code, tokenPresent: !!token, mode });
Diag.set('room', codeValid ? 'ok' : 'fail',
  `code ${code ?? '—'} · build ${BUILD} · invite token ${token ? 'present' : 'absent (host approval needed)'}`);
Diag.set('signaling', 'active', 'connecting to signaling…');
peer.on('open', () => {
  Diag.set('signaling', 'ok', 'connected');
  Diag.set('attempt', 'active', `dialing room ${code}…`);
  wireConnDiag(peer.connect(hostId, { reliable: true }));
});
```

Shared per-connection wiring (both roles):

```js
function wireConnDiag(conn) {
  const pc = conn.peerConnection;            // may be undefined until dial starts:
  Diag.set('ice', 'active', 'gathering private relay candidates…');
  Diag.set('channel', 'active', 'opening data channel…');
  const counts = { relay: 0, host: 0, srflx: 0, prflx: 0 };
  const arm = () => { const pc = conn.peerConnection; if (!pc || pc._diag) return;
    pc._diag = true;
    pc.addEventListener('icecandidate', e => {
      if (e.candidate) { counts[e.candidate.type] = (counts[e.candidate.type] ?? 0) + 1;
        Diag.set('ice', 'active', `candidates: relay ×${counts.relay}`); }
      else Diag.set('ice', counts.relay ? 'active' : 'fail',
        counts.relay ? `gathering done, relay ×${counts.relay}` :
          'gathering done, ZERO relay candidates — private relay unreachable');
    });
    pc.addEventListener('iceconnectionstatechange', () => {
      const s = pc.iceConnectionState;
      if (s === 'connected' || s === 'completed')
        Diag.set('ice', counts.relay ? 'ok' : 'fail',
          `ICE ${s} · relay ×${counts.relay} · host ×${counts.host} · srflx ×${counts.srflx}`);
      if (s === 'failed')
        Diag.set('ice', 'fail', `ICE failed · relay ×${counts.relay} gathered`, 'ice-failed');
      if (s === 'disconnected')
        Diag.set('ice', 'warn', 'ICE disconnected — 5s grace, then restart once');
    });
  };
  arm(); const armTimer = setInterval(() => { arm(); if (conn.peerConnection?._diag) clearInterval(armTimer); }, 100);
  setTimeout(() => clearInterval(armTimer), 16000);   // bounded, self-clearing

  conn.on('open', () => { clearInterval(armTimer);
    Diag.set('channel', 'ok', 'data channel open');
    Diag.set('handshake', 'active', role === 'host' ? 'waiting for hello…' : 'hello sent…');
    verifyPrivacy(conn);                              // stage 7, §4
  });
  conn.on('error', e => Diag.set('channel', 'fail', 'data channel error', e?.type ?? e));
  conn.on('close', () => { /* only a failure if handshake not ok */
    if (Diag.get().stages.handshake.state !== 'ok')
      Diag.set('handshake', 'fail', 'connection closed before handshake completed'); });
}
```

Handshake hooks (task7 §4 messages): host sets `handshake ok`
(`guest "Marcus" accepted · build match`) on sending `welcome`;
`fail` with reason on every `reject` (`rejected: bad-token` /
`version — guest build X, host build Y` / `locked` / `full` /
`pending-approval` = `warn`, detail "waiting for host to allow…", 30 s
timeout → `fail`). Guest mirrors on receiving `welcome`/`reject`/
`pending-approval`. Build mismatch detail must show **both** build hashes —
that one line kills the version-skew class (bug-join cause 4).

Timeout enforcement (transport, values from task7 §3 table): signaling
10 s, guest dial→channel 15 s, handshake 5 s, ICE disconnected grace 5 s
then one restart (new attempt block), approval 30 s. On expiry: set stage
`fail` with detail `timed out after Ns`, then existing error card. Host
`attempt` has no timeout but shows elapsed waiting time and, after 60 s,
a hint line: "No attempt seen yet — if your friend already tapped join,
the link or signaling is the problem, not the relay." That hint is the
host-side discriminator between bug-join causes 1 and 2/3.

## 4. Privacy stage

```js
async function verifyPrivacy(conn) {
  Diag.set('privacy', 'active', 'verifying relay/relay pair…');
  for (let i = 0; i < 3; i++) {
    const v = await verifyRelay(conn.peerConnection);   // task7 §7, unchanged
    if (v === 'relay')  return Diag.set('privacy', 'ok', 'relay/relay — opponent can\'t see your IP 🔒');
    if (v === 'direct') { Diag.set('privacy', 'fail', 'DIRECT pair in relay mode — tearing down');
                          return teardownPrivacyBreach(conn); }
    await sleep(2000);
  }
  Diag.set('privacy', 'warn', 'pair type inconclusive — no lock shown');
}
```

In explicit direct mode stage 7 is `skipped`, detail
`direct mode — IP visible to opponent ⚠️`, and the ⚠️ chip rule from
bug-join applies for the whole match. 🔒 renders **only** on stage 7 `ok`
(extends task9 `relayVerified` — set it from this stage, nowhere else).

## 5. Error mapping — verbatim type + plain cause + next action

PeerJS `peer.on('error')` / conn errors map to stage + copy. Raw `type`
always shown in mono next to the plain text (screenshot-searchable).

| Error `type` | Stage | Plain copy | Next action button |
|---|---|---|---|
| `network`, `server-error`, `socket-error`, `socket-closed` | signaling | "Couldn't reach the matchmaking server. Check connection / ad-blocker / VPN." | Retry |
| `unavailable-id` | signaling (host) | "Room code collided — generating a new code." (auto-regen once, then card) | — auto |
| `peer-unavailable` | attempt (guest) | "No court with that code. Host may have closed the tab, or the code/link is stale." | Check code / vs CPU |
| `invalid-id`, `invalid-key`, `browser-incompatible` | signaling | "Connection setup bug (`type`). Copy diagnostics and send them." | Copy diagnostics |
| ICE `failed`, zero relay | ice | "Private relay couldn't connect. Your IP was not exposed." | Retry relay / Direct connect (both tap) / vs CPU |
| `reject:version` | handshake | "Different game versions (you `A`, them `B`). Both refresh, host re-sends link." | Refresh |
| `reject:bad-token` | handshake | "Invite link didn't match this room. Host: send a fresh link." | Fresh link |
| `reject:locked` / `full` / `spectator-cap` | handshake | per lobby-ux copy | Watch instead / vs CPU |
| approval timeout | handshake | "Host didn't answer the join request." | Retry |

Every error card keeps the stage checklist visible above the buttons —
the card *is* the diagnostics, not a replacement for it. Buttons per
bug-join fallback: direct-connect appears only after an `ice` failure,
never pre-emptively, never persisted.

## 6. Panel UI

Placement: lobby card, below room code / join status, above ready-up.
Visible whenever an online attempt exists (create/join tapped) until
countdown starts; collapses to a one-line summary in-game
(`🔒 relay/relay · build A1B2 · diag ▸`, tap reopens). Solo vs CPU: hidden.

Layout (task9 module conventions: `createElement`/`textContent` only,
Astra-dashboard tokens from ui-tokens.md — dark indigo glass, lavender
accent, mono numerals):

```
┌ Connection ─────────────────────────── 22:04:11 ET · relay mode ┐
│ ✓ Signaling registered        +0.4s   …-K7QX2A                  │
│ ✓ Room ready                  +0.4s   code K7QX2A · build 9f3c  │
│ ◌ Join attempt seen           waiting 0:47                       │
│ · Private relay connected                                        │
│ · Data channel open                                              │
│ · Handshake accepted                                             │
│ · IP hidden verified                                             │
│                                          [Copy diagnostics]      │
└──────────────────────────────────────────────────────────────────┘
```

- Row: state glyph (`✓` ok mint, `◌` active pulsing lavender, `!` warn
  amber, `✕` fail red, `·` pending muted, `—` skipped), label, elapsed
  `+Ns` right-aligned mono, detail line under label in muted small text
  when present. Fail row detail + raw error type always expanded.
- Header: `Connection`, wall-clock start, mode chip (`relay` / `⚠️ direct`),
  role chip (`host`/`guest`/`spectating`).
- Footer: Copy diagnostics button (always, not only on failure);
  on failure also the §5 action buttons.
- Phone: single column, rows ≥44 px tap targets only where interactive
  (copy button, collapse toggle); checklist itself non-interactive.
  Panel must not push ready-up below the fold at 390×844 in lobby-2p —
  collapse to summary once stage 6 `ok`.
- Live region: `aria-live="polite"` on the fail/warn line only, so screen
  readers announce failure without narrating every stage.
- No new fonts/requests; glyphs are text, 🔒/⚠️ emoji per existing copy.

Render function signature for task9 integration:
`renderDiag(root, attempt)` called from `Diag.on(...)`; full re-render of
≤7 rows per event is fine (events are sparse, not per-frame).

## 7. Copy-diagnostics block

Plain text, paste-into-chat sized, **no IPs, no token, no TURN creds,
no full peer IDs**. Clipboard API with textarea fallback; button label
flips to `Copied ✓` for 2 s (task9 pattern).

```
Rim Rush connection diagnostics
role: guest · mode: relay · build: 9f3c1a · started: 2026-12-18 22:04:11 ET
room code: K7QX2A · invite token: present
browser: Firefox 162 · Windows · 952×956
✓ signaling    +0.4s  connected
✓ room         +0.4s  code K7QX2A · build 9f3c1a · invite token present
✓ attempt      +0.5s  dialing room K7QX2A
✕ ice          +15.0s gathering done, ZERO relay candidates — private relay unreachable [ice-failed]
· channel      —
· handshake    —
· privacy      —
last error: ice-failed
```

Browser line from `navigator.userAgent` parsed to family+major only
(no full UA string — fingerprinting hygiene, and family/major is the
diagnostically useful part, cf. Randle Firefox bug). Viewport included.
If multiple attempts: last attempt full, earlier attempts one line each
(`attempt 1: failed at ice (zero relay)`).

## 8. Acceptance gates

1. **Relay-dead simulation** (block TURN / bogus creds in dev build):
   guest panel fails at `ice` ≤15 s with zero-relay detail; host panel
   shows attempt seen + ICE fail; neither shows 🔒; error card offers
   Retry / Direct (both-tap) / vs CPU. One screenshot from either side
   identifies cause 1.
2. **Stale link**: guest joins with old code → guest `attempt` fail
   `peer-unavailable` with no-court copy; host panel still `waiting`
   with 60 s hint. Screenshot pair identifies cause 2/3.
3. **Version skew**: mismatched builds → `handshake` fail showing both
   build hashes, refresh action. Cause 4 identified without logs.
4. **Happy path**: two browsers, different networks — all 7 stages `ok`,
   relay counts ≥1 both sides, 🔒 only after stage 7, panel collapses
   at countdown, copy block matches §7 format with zero IPs/token
   (grep the pasted text for `\d+\.\d+\.\d+\.\d+` and the token value).
5. **No silent hang**: kill signaling (offline mode) → `signaling` fail
   ≤10 s with verbatim type. Background host tab 2 min → guest gets
   named failure, not eternal spinner.
6. **Privacy breach drill**: force direct pair in relay mode (dev flag)
   → stage 7 `fail`, teardown, card; 🔒 never rendered at any point.
7. **Phone**: 390 px lobby, panel + ready-up both reachable, copy button
   works, elapsed counter ticks, hidden tab pauses the 1 s tick.
8. CEO + friend real join from shared link remains sign-off; sandbox
   cannot verify relay gathering (UDP blocked) — builder must not claim
   online fixed from probe alone.

## 9. Out of scope

Fixing the relay itself (task7b / Cloudflare escalation), signaling
provider swap, in-match latency HUD (netcode-spec), spectator delay.
This spec makes the next failure self-naming; it does not by itself
make the join succeed.
