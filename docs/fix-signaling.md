# Rim Rush — Worker 2 Audit: PeerJS Signaling / Room Code / Token

Date: 2026-12-18 (playtest: friend opens shared link, solo works, online join fails)
Scope: signaling + room identity + invite token only. TURN/relay is Worker 1's lane;
this audit assumes relay may also be dead (bug-join.md cause #1) and makes signaling
provably innocent or guilty on its own, so the two failures stop masking each other.

Sources audited: task7-p2p.md, task7b-relay-solve.md, lobby-ux.md,
task9-lobby-touch.md, netcode-spec.md, spectator.md, fairness.md, bug-join.md,
builder ship report (6-char code, `#room=CODE` invite, relay-only fail-closed).
Shipped artifact source was not read directly; every "check in code" item below is a
builder verification gate, not an assertion about the current bundle.

---

## 0. Verdict up front

Signaling design is sound; the **specs contradict each other in three places that
each independently break joining**, and the shipped build had to silently pick a
side in each. Until the builder confirms which side shipped, join failure is
over-determined:

| # | Contradiction | Spec A | Spec B | Symptom if mismatched |
|---|---|---|---|---|
| C1 | Code length | 4 chars (task7 §1.1, lobby-ux §3, task9 `codeLength:4`) | 6 chars (netcode-spec §rooms, **shipped per builder report**) | Host generates 6, guest boxes accept 4 (or validate 4) → code join impossible; link join may still work |
| C2 | Invite URL form | `?room=K7QX` query (lobby-ux §3–4) | `#room=K7QX&k=<token>` fragment (task7 §1.2, task9 example, shipped) | Guest parser reads one form, host link emits the other → guest lands on menu, no join card, looks like "online isn't working" |
| C3 | Token in link | No token at all (lobby-ux: "link is just code in URL") | 128-bit `k=` token, code-only join needs host approval (task7, fairness) | Link without `k=` → guest treated as code-only → stuck in pending-approval host never sees; or token present but host compare rejects silently |

**Canonical protocol (lock this, delete the losers from every spec):**

- Code: **6 chars**, alphabet `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (31, no 0/O/1/I/L),
  uppercase display, PeerJS id `rimrush-v1-<code-lowercase>`. 31^6 ≈ 887M — collision
  and enumeration both negligible; keep `unavailable-id` regeneration anyway.
  (6 wins because it already shipped; changing length now breaks muscle memory and
  any link already sent. Lobby UI boxes = 6.)
- Invite link: **fragment only**, `#room=<CODE>&k=<22-char base64url token>`.
  Fragment never reaches servers/logs; query form is dead — but guest parser should
  still *accept* `?room=` defensively (old links, messenger rewrites) and normalize.
- Token: link join = pre-approved; code-only join = host approval prompt, visibly
  surfaced, 30 s timeout, reject reason shown to guest. No silent pending state.
- Build version in handshake `hello`/`welcome`; mismatch = explicit
  "different version — refresh / re-open the invite link" reject, never silent close.
  (Shared static link serves last-shared build; host in Muse may be newer. This
  alone can produce tonight's symptom and must be diagnosable from the lobby UI:
  show build hash on both screens.)

---

## 1. Invite-link construction — highest-risk signaling-adjacent bug

Host creates the room inside Muse (iframe / webview); friend opens the public
shared page. Any invite URL built from the host's own `location.href` is suspect:

- In an iframe with opaque/`srcdoc`/`blob:` base (exactly the environment that
  broke Randle's GLB loading in Firefox), `location.href.split('#')[0]` yields an
  internal, unshareable, or wrong-origin URL. Friend opens it → solo page or
  nothing → "online isn't working" while solo works. **Check first.**
- Even on the public page, `location.href` may already carry a stale `#room=OLD&k=OLD`
  from a previous room; naive concatenation produces `#room=OLD&k=OLD#room=NEW…`,
  parser reads the first (dead) room.
- Share-sheet / messenger copy can truncate at `#` or strip the fragment on
  redirect through the share wrapper. Fragment loss = token loss = C3 pending-approval
  trap.

Fix requirements:

1. Invite base = **canonical public share URL constant** for the Space, never
   derived from host `location` when host origin differs from the public origin.
   If builder cannot know the public URL at build time, host UI must say
   "send your friend the game link + this code" and make code-join first-class
   (approval prompt guaranteed visible), rather than emitting a broken link.
2. Build invite with `new URL(base)`, set `url.hash = 'room=…&k=…'`, never string
   concatenation. Regenerating a room replaces code+token+link atomically and
   warns "old link no longer works" if a link was already copied.
3. Guest parser: read fragment first, fall back to query; handle `hashchange`
   (friend pastes link into already-open tab); parse once per change, not only on
   load. Paste-a-full-link into the code boxes must extract code+token.
4. Lobby shows, on both sides: room code, build hash, token present Y/N (never
   the value), signaling state. One screenshot comparison kills C1–C3.

## 2. Host registration race

- Host must not display code/link or enable Copy until `peer.on('open')` fires
  with the requested id. Showing the code while signaling is still connecting
  (or after `unavailable-id` forced a regeneration the UI didn't reflect) sends
  the friend to a room that doesn't exist → guest `peer-unavailable`.
- On `unavailable-id`: regenerate code **and** token, update every UI surface
  (code display, boxes, invite link, QR/share payload) in the same render, max
  5 attempts then error card. A regenerated code with a stale copied link is a
  silent dead room.
- Create-room spam / re-click: destroy previous `Peer` before creating a new one;
  two live host peers with different codes = friend joins the abandoned one.
- Host tab sleep/background: PeerJS cloud drops the socket; on
  `peer.on('disconnected')` call `peer.reconnect()` (same id) and show
  "reconnecting — court may be unreachable" until `open` refires. Established
  data channels survive signaling death; new joins don't. UI must distinguish.
  `visibilitychange` return → verify `peer.disconnected/destroyed`, reconnect
  proactively. This is a prime suspect if host created the room, then tabbed
  away to message the friend.

## 3. Guest dial race + error mapping

- Guest creates its own `Peer` (random id) and must wait for its `open` before
  `peer.connect(hostId)`. Dialing early or on a destroyed peer fails opaquely.
- `peer-unavailable` is ambiguous: wrong code, host not yet registered, host
  gone, host id regenerated. Guest UI: "No court with that code yet — if your
  friend just created it, retrying…" with **auto-retry 3× over ~10 s** (covers
  registration propagation + host reconnect), then inline error staying on the
  join card with code preserved. Never bounce to menu, never clear the code.
- Surface every PeerJS error type verbatim in diagnostics + mapped plain copy:
  `network`/`server-error`/`socket-error` (signaling unreachable — adblock,
  firewall, Firefox tracking protection blocking `0.peerjs.com` are real),
  `browser-incompatible`, `invalid-id`/`invalid-key` (bug; log it),
  `unavailable-id` (host collision), `peer-unavailable` (above).
  Swallowing any of these converts a diagnosable failure into tonight's report.
- PeerJS constructor: cloud defaults (`0.peerjs.com`, port 443, secure, path `/`)
  unless deliberately overridden; vendored lib version must match cloud protocol.
  Verify no stray `host`/`port`/`key` options from a self-hosted example survived
  into the bundle — a wrong `key` or `path` fails signaling while solo works.
  Also verify `config:` ICE passthrough didn't clobber PeerJS's own defaults in
  a way that breaks the signaling socket (it shouldn't; prove it).
- DataConnection options: `{ reliable: true, serialization: 'json', metadata:
  { role, build } }`. Role in metadata lets host route guest vs spectator before
  `hello`; build in metadata lets host reject version skew immediately.
- `conn.on('open')` ≠ joined. Joined = `hello`→`welcome` handshake complete.
  Every stage has a 15 s timeout → named error card (bug-join diagnostics spec).
  Spinner-forever at any stage is a bug by itself.

## 4. Code entry normalization

- Trim, uppercase, strip spaces/hyphens; validate against the 31-char alphabet
  and length 6; ambiguous input (`0/O`, `1/I/L`) gets a hint ("codes never
  contain O or 0 — check that character"), not a silent failed dial to a
  nonexistent peer id. Lowercase only at peer-id construction, one place,
  shared host/guest function — divergent normalization = permanent
  `peer-unavailable` with visually identical codes.
- Host peer id prefix `rimrush-v1-` versioned: if protocol changes, bump to
  `v2` so old-build guests get `peer-unavailable` + version copy instead of
  half-connecting to an incompatible host. (Build-hash handshake still required;
  prefix is belt, handshake is suspenders.)

## 5. Token + approval path

- Constant-time compare; mismatch → `reject:bad-token` shown to guest
  ("that invite link is old — ask for a fresh one"), counted host-side;
  ≥5 bad hellos/min → 60 s join lockout (enumeration guard, task7 §4).
- Code-only (no token): host approval prompt must be impossible to miss
  (banner + sound-free visual pulse + guest name), 30 s expiry → guest sees
  "host didn't answer", host sees expired request in log. **Audit question for
  builder: does the shipped host UI actually render pending-approval?** If the
  approval UI was cut but the gate kept, every fragment-stripped link dead-ends
  here — fully consistent with tonight's symptom.
- Reconnect token: issued in `welcome`, rotated on accept, guest stores in
  `sessionStorage` keyed by room code; 60 s slot hold. Rejoin with stale
  reconnect token → treated as new join (approval/token rules apply), not error.
- Lock Court: host toggle rejects new hellos with `reject:locked` shown to
  guest; spectators included. Default off.

## 6. Signaling resilience / fallback

PeerJS cloud is a single point of failure outside our control (outage, adblock,
school/corporate firewall, tracking protection). Options in order:

1. **Now:** diagnostics + mapped errors + retry (above). Most "signaling" reports
   turn out to be C1–C3 or the registration race.
2. **Next:** second signaling transport behind the same room identity —
   e.g. Trystero (MQTT/Nostr trackers) or a tiny Cloudflare Worker WebSocket
   relay — attempted only if PeerJS cloud errors `network`/`server-error`,
   with UI copy naming which transport connected. Host registers on both if
   feasible; guest tries PeerJS first, fallback second. Do not build this
   until diagnostics prove cloud reachability is the actual failure.
3. **Never:** silent fallback that changes privacy properties. Signaling sees
   IPs + room code + timing on any transport; copy stays "opponent can't see
   your IP", never "anonymous" (ip-privacy-turn §7).

## 7. Diagnostics (signaling slice of bug-join panel)

Both sides, timestamps, copy-diagnostics button (no IPs, no token value):

```
build <hash> · role host/guest · code K7QX2M · token present Y/N
signaling: connecting → open (peer id rimrush-v1-k7qx2m) | error <type verbatim>
host: room ready at <t> · join attempts seen: n · last hello <t> result <welcome/reject:reason>
guest: dialing <hostId> attempt n/3 · peer-unavailable count · conn open Y/N · handshake stage
```

Acceptance: from one screenshot pair, CFO can name the failing stage without
asking the friend follow-up questions.

## 8. Builder verification gates (all must pass, evidence reported)

1. Code length/alphabet/id-prefix identical in host gen, guest boxes, parser,
   validation — grep-level proof, one shared constants module.
2. Invite link built from canonical public base; host-in-iframe copy tested;
   fragment survives copy → messenger → open; stale-hash concatenation test.
3. Host code/link not shown before `open`; `unavailable-id` regeneration
   updates all surfaces; double-create destroys old peer.
4. Guest auto-retry on `peer-unavailable`; wrong code / old link / locked /
   full / bad-token / version-skew each show distinct guest copy.
5. Code-only join: approval prompt renders host-side, allow/deny/expire all
   resolve guest-side with named outcome.
6. Host tab background 2 min → return → room reachable again or UI says
   reconnecting; guest join during that window gets retry, not dead end.
7. Two-browser, two-network join via link and via code-only; Firefox guest +
   Chrome host and swapped. (Relay/relay pair proof remains Worker 1's gate;
   signaling gates pass/fail independently via diagnostics stages 1–3.)
8. Re-share after fix; build hash visible in lobby both sides; old-build guest
   vs new-build host produces version reject, not hang.

## 9. Immediate playtest unblock (before rebuild lands)

1. Re-share Rim Rush (kill version skew), host creates **fresh** room, keeps
   host tab foregrounded, sends fresh link + reads code aloud.
2. Friend opens link; compare code + build on both screens; host watches for
   join attempt / approval prompt.
3. If guest lands on menu: fragment lost → manual code entry + host approval.
4. If `peer-unavailable`: host registration/code mismatch — recreate room.
5. If signaling open + attempt seen + conn never opens: that's ICE/relay
   (Worker 1), not signaling — direct opt-in fallback per bug-join.md.
