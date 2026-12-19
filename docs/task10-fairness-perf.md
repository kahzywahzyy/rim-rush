# Task 10 — Rim Rush Fairness + Perf Merges (implementation)

Builder-ready merge of `fairness.md`, `perf.md`, `qa-netcode.md` P0s.
Host-authoritative P2P, relay-only. UI copy: "Host runs the game.
Fair-play checks on." Never "cheat-proof."

## A. Fairness implementation (in order)

1. **Kill identity-coupled odds (P0, qa-netcode):** remove every
   `def===me` / `off===me` branch — ankle-breaker ×.72, contest
   `quality()` pad check, pad-turbo ×1.26. All odds key on replicated
   input state only, identical host/guest. Grep gate: zero `===me`
   in sim paths.
2. **Extract pure `sim.js`:** fixed dt=1/90 accumulator, players[0/1],
   steal contact + ball anchor + lock-on assist inside sim (not
   render `pose()`), events out instead of direct sound/FX. Snapshot
   includes qa gaps: wait, shotSide, queued/prev, carry,
   loose{source,from}, cycle/follow/fallSide/swipe/aimPoint/touched,
   move{dur,power,start}. `pose()` must not mutate drib/carry.t.
3. **Commit-reveal seed:** 128-bit secrets, SHA-256(secret‖roomCode)
   commits, reveal, gameSeed=SHA-256(host‖guest‖room). Fresh per
   rematch. All gameplay rolls via mulberry32/sfc32 from seed;
   zero Math.random in gameplay (scenery exempt). Coin-flip first
   possession from seed; rematch alternates + offer host swap.
4. **Symmetric input delay:** host inputs delayed
   D=clamp(RTT/2+interp,30,150ms), RTT 1Hz EMA, D updates ≤1/s and
   only between possessions. Host prediction renders instantly;
   authoritative sim sees equal-age inputs.
5. **Rewind both directions:** 1s ring buffer @90Hz; steal/block/
   contest vs world as actor saw it, clamp 250ms, same code path
   both players. Shot hold measured host-side between apply ticks;
   pad stick-shot retroactive hold=f.dt replaced by clamped
   timestamp offset in input frame.
6. **Hash-chained inputs both sides:** seq + H_n=hash(H_{n-1}‖frame);
   host hashes ride snapshot batches. Guest shadow-sim from seed +
   both input logs; divergence > tolerance pauses at dead ball,
   factual flag + downloadable match log. Withhold make/block in
   snapshots AND host UI until resolution.
7. **Guest validation:** inputs only, sim caps/cooldowns/phase gates,
   NaN/range sanitize every frame (NaN poisoning = P0), press dedupe
   by event ID not frame seq, name field escaped (no innerHTML XSS).
8. **Host tab-hidden:** pauses sim for both, guest sees "host tab
   inactive" — never free lag-switch.

## B. Perf merges (in order)

1. **Net 72→1:** merge rods into one BufferGeometry under net group,
   scale pulse preserved.
2. **Players ~70→≤25 each:** merge hair 17 orbs→1, shoe 4 boxes→1,
   face into head geometry; limbs stay separate for fit().
3. **Halftone governor:** print RT 0.75× buffer, MSAA 0–2, auto-off
   on sustained frame >budget; paper.setSize into resize() only.
   Manual H override kept.
4. **Zero per-frame allocs:** scratch vectors in pose/fit/meter,
   cache gamepad index (rescan on connect/disconnect/null only).
5. **DOM:** cache refs, clock text only on second change, meter via
   transform translate/scaleY, no left/top writes.
6. **Startup:** court speckle via 256² pattern tile (not 80k rects),
   consider 1024² court; static loading card paints pre-script,
   removed first frame.
7. **Quality governor:** rolling frame-time; step print scale → print
   off → DPR 1.6→1.25→1.0, hysteresis up. Never touch sim rate.
   Lobby cheapens scene (print off, DPR floor).
8. **Resize:** debounce ~100ms / rAF flag, visualViewport mobile.
9. **Netcode perf rules:** no new timers/loops, send/recv piggyback
   rAF, remote pose interpolated at render rate, sim 90Hz host.

## C. Budgets / acceptance gates

- Draw calls ≤120 total (from ~260+); gl.info.render.calls reported.
- Frame ≤16.7ms sustained mid phone/integrated GPU, print on.
- First frame ≤2.5s cold mid phone; texture mem ≤32MB.
- Per-frame allocs ~0; DOM writes 0 unless value changed.
- Fairness parity: scripted identical inputs, host vs guest
  green/block/steal success equal at 50/150/300ms RTT ±30ms jitter.
- Cheat probes fire flag: host score edit, re-roll, queued-input
  alteration, guest speedhack/teleport rejected host-side.
- Relay-only verified getStats selected pair relay/relay before 🔒;
  fail closed, never silent direct.
- Sign-off: Jonathan PC + phone real play; sandbox probes ≠ proof.
