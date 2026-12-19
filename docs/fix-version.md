# Rim Rush — Version Handshake / Build-Skew Join Guard

Worker 5 deliverable, 2026-12-18. Context: friend opened the shared link, solo
worked, online join failed. One ranked cause (bug-join.md #4) is build skew:
the public share link serves the **last-shared** build, while the host playing
inside Muse may run a newer unshared build. Specs already require a version
check (task7-p2p §4 `reject:version`, netcode §9), but a bare reject is not
enough — it must be impossible to fail silently, and both players must be able
to see *which* builds collided and *what to do*. This file is the binding
implementation spec for that guard.

---

## 1. Three versions, three jobs — never conflate them

| Field | Meaning | Bump when | Compatibility rule |
|---|---|---|---|
| `protocol` (int) | Wire message shapes (`hello`, `input`, `snap`, …) | Any message field added/removed/retyped | Host accepts `guest.protocol === host.protocol` only in v1. Range support is a later decision, not a silent default. |
| `sim` (int or hash) | Deterministic simulation rules in `sim.js` (physics, odds, phases, RNG consumption order) | Any change that can make two sims diverge from same inputs+seed | **Strict equality, no exceptions.** Shadow-sim fairness (fairness.md) is meaningless across sim versions. |
| `build` (short hash/string) | Exact shipped bundle identity | Every build, automatically | Equality required for online play in v1 (see §3 for why not looser). Displayed everywhere; this is the human-comparable value. |

Rationale for strict `build` equality in v1: the audience is friends joining
from one link, not a public matchmaking pool. Strict equality converts every
skew into one clear, fixable message instead of a class of "works mostly,
desyncs weirdly" bugs. Loosening to protocol+sim-only equality is allowed
later only with a recorded decision and a test proving UI-only builds
interoperate.

## 2. Build identity: injected, never hand-typed

- Builder stamps `build` at bundle time from content hash of the shipped
  page (or VCS/build id if available): e.g. `build: "2026-12-18-a3f9c1"`.
  Date prefix for humans, hash suffix for uniqueness. A hand-edited version
  string that someone forgets to bump is worse than none — it lies.
- Single source of truth in code:
  ```js
  const RIM_VERSION = { protocol: 1, sim: 1, build: "<injected>" };
  ```
  Lobby UI, diagnostics, invite link, and handshake all read this object.
  No second copy of the string anywhere.
- `sim` value derives from `sim.js` content (hash) or a manual int bumped in
  the same commit as any sim change — builder chooses, but the acceptance
  test in §7 must prove a sim edit changes the reported value or the manual
  bump is on the release checklist. Hash preferred: humans forget.

## 3. Where the version appears (before anyone connects)

1. **Lobby/menu footer chip, both host and guest:** `Build 2026-12-18-a3f9c1`
   small, monospace, always visible on menu + lobby + diagnostics panel.
   Two players comparing screens can spot skew in one glance — this alone
   would have diagnosed tonight faster.
2. **Invite link carries build:** `#room=CODE&k=<token>&b=<build>`.
   Guest page parses `b` on load; if `b !== own build`, show the skew card
   (§5) *before* attempting connection, with the host build named. This
   catches skew pre-signaling, pre-ICE — no relay burn, no spinner.
   - `b` absent (old link / manual code entry): proceed; handshake (§4) is
     the backstop. Absence is never itself a rejection.
   - `b` is advisory only — it is not authentication and must not be trusted
     for anything except the early warning. Handshake values decide.
3. **Room creation:** host lobby shows build next to room code, so a
   screenshot of the lobby contains code + build together.

## 4. Handshake enforcement (backstop, authoritative)

Extends task7-p2p §4. `hello`/`welcome` carry all three fields:

```js
{ t:'hello', protocol:1, sim:1, build:'2026-12-18-a3f9c1',
  role:'guest'|'spectator', name:'Marcus', token:'<...|null>',
  reconnect:'<...|null>' }

{ t:'welcome', protocol:1, sim:1, build:'2026-12-18-a3f9c1', ... }

{ t:'reject', reason:'version',
  host:{ protocol:1, sim:1, build:'2026-12-18-b7e204' },
  guest:{ protocol:1, sim:1, build:'2026-12-18-a3f9c1' } }
```

Rules:

1. **Version check is first** in host validation order (before locked,
   token, approval, slot) — a skewed guest must never consume host
   attention (approval prompt) or leak room state. Existing order in
   task7-p2p §4 already puts it first; keep it.
2. Compare in order `protocol` → `sim` → `build`; reject on first mismatch,
   but include **both full version objects** in the reject so the guest card
   can name exactly what differs. Cap/sanitize received strings (≤32 chars,
   printable ASCII) before rendering — peer-supplied text, `textContent`
   only, same rule as names.
3. Guest validates `welcome` symmetrically: if host's fields mismatch its
   own (host older, guest newer — happens when host is the stale one),
   guest disconnects itself and shows the same skew card from its side.
   Never play a match either side knows is skewed.
4. Spectators: same guard, same reject. A skewed spectator shadow-rendering
   snapshots is a desync report waiting to happen.
5. Reconnect: version check runs again on rejoin. A player who refreshed
   mid-match into a new build gets the skew card, not a corrupted resume;
   reconnect slot hold (60 s) still applies so they can return on the
   correct build.
6. Rematch: no re-handshake needed (same connections, same builds by
   construction). New room = new handshake.
7. Version reject does **not** count toward the bad-token join lockout
   (task7-p2p §4.3) — skew is an accident, not enumeration. It does get
   logged in diagnostics with both builds.

## 5. Skew card UX (both sides, no dead ends)

Guest sees (pre-connect from link `b`, or post-reject from handshake):

> **Different game versions**
> You: `2026-12-18-a3f9c1` · Host: `2026-12-18-b7e204`
> Online play needs both players on the same build.
> [Refresh to update] [Play vs CPU] [Copy diagnostics]

- **Refresh to update** = cache-busted reload preserving the invite hash:
  `location.replace(location.pathname + '?v=' + Date.now() + location.hash)`.
  Preserving `#room=…&k=…` is mandatory — a refresh that eats the invite
  converts a version fix into a lost-room bug (bug-join #2).
- If refresh lands on the *same* build (share link itself is stale — host
  running unshared build), card must say so honestly instead of looping:
  after one refresh attempt with unchanged build, copy changes to
  "You're on the latest shared build. The host needs to re-share / update
  their link." Track attempt in `sessionStorage` keyed by host build.
  Never offer infinite refresh.
- Host side: when a version reject fires, host lobby shows a transient
  notice: "Marcus tried to join on an older build (`…a3f9c1`) and was told
  to update." Host is never left wondering if the attempt arrived — this
  also feeds the diagnostics stage checklist (bug-join: "guest attempt seen
  by host Y/N").
- Solo vs CPU is never blocked by skew. Version guard gates online only.

## 6. Release / re-share discipline (the process half)

The guard detects skew; process prevents it. Standing rules:

1. **Every online-affecting edit → re-share before playtest.** The share
   link serves the last-shared build; an unshared edit means host and
   friend are on different builds by definition. CFO/builder checklist item,
   not memory.
2. Host creating a room from inside Muse while friends use the public link
   is the skew factory. Preferred playtest flow: host also opens the
   **public shared link** to host, so host build == guest build by
   construction. Lobby build chip makes violations visible.
3. Diagnostics copy-block (bug-join) includes own build + peer build +
   protocol/sim both sides. One paste answers "were they even on the same
   version?"

## 7. Acceptance tests (builder, before "done")

1. Same build both sides → join succeeds (regression: guard doesn't break
   the happy path).
2. Guest build ≠ host build (test override) → pre-connect skew card from
   link `b`; no signaling/ICE attempt made.
3. Link without `b`, mismatched builds → handshake `reject:version`, card
   names both builds, host lobby shows attempt notice.
4. Host older than guest → guest self-disconnects on `welcome`, same card.
5. Refresh-to-update preserves `#room` + token; after refresh on matching
   build, join completes without re-entering code.
6. Refresh landing on same stale build → card switches to host-must-reshare
   copy; no refresh loop.
7. Sim-only mismatch (same protocol/build string forced) → rejected.
   Protocol-only mismatch → rejected.
8. Spectator skew → rejected with card; solo vs CPU unaffected in all
   skew states.
9. Malicious version strings (oversized, HTML) in `hello` → sanitized,
   rendered as text, connection rejected/closed cleanly.
10. Build chip visible menu + lobby both viewports; invite link contains
    `b=`; diagnostics block contains both builds.

Sign-off remains CEO + friend joining from the link on real devices;
sandbox two-tab test is necessary, not sufficient.

## 8. Non-goals

- No auto-update service worker / forced reload mid-match. Skew is handled
  at join boundaries only.
- No cross-version compatibility shims in v1. Strict equality + clear card
  beats partial interop.
- Version fields are not identity/auth; token rules unchanged.
