/* Rim Rush — input sync layer (Task 8).
 * Guest sends INPUTS ONLY. Host validates everything (QA §4 fuzz P0),
 * applies symmetric delay to its own inputs (fairness §2.2), snapshots
 * 30 Hz, guest predicts + reconciles, remote interpolated ~100 ms,
 * rewind ring 1 s for contested actions (fairness §2.4).
 * Transport-agnostic: caller wires send(obj) to the WebRTC data channels
 * (reliable events + unreliable snapshots; presses redundantly carried).
 */
'use strict';
const Sim = (typeof require !== 'undefined') ? require('./sim.js') : window.RimSim;
const cl = (x, l = 0, h = 1) => Math.min(h, Math.max(l, x));
const PRESS_TYPES = ['move', 'steal', 'jump', 'shotStart', 'shotRelease'];
const finite = n => typeof n === 'number' && Number.isFinite(n);

/* Normalize any producer (keyboard/pad/touch/AI) to the wire frame.
 * Keyboard+pad summation clamped here so prediction == host clamp. */
function normalizeInput(raw = {}) {
  let mx = finite(raw.mx) ? raw.mx : 0, mz = finite(raw.mz) ? raw.mz : 0;
  const l = Math.hypot(mx, mz);
  if (l > 1) { mx /= l; mz /= l; }
  return { mx, mz, sprint: !!raw.sprint, lock: !!raw.lock,
    hands: !!raw.hands, turbo: !!raw.turbo,
    contest: raw.contest > 0 ? 1 : raw.contest < 0 ? -1 : 0,
    presses: Array.isArray(raw.presses) ? raw.presses : [] };
}

/* Host-side validation of an untrusted guest frame. Never throws,
 * never lets NaN/Infinity reach the sim. Returns frame or null (drop). */
function validateFrame(msg, state) {
  if (!msg || typeof msg !== 'object' || msg.t !== 'input') return null;
  if (!Number.isInteger(msg.seq) || msg.seq < 0) return null;
  if (state && msg.seq <= state.lastSeq) return null; // replay / reorder
  const f = normalizeInput(msg.frame || {});
  const presses = [];
  for (const p of f.presses.slice(0, 8)) {
    if (!p || typeof p.id !== 'string' || p.id.length > 40) continue;
    if (!PRESS_TYPES.includes(p.type)) continue;
    if (p.type === 'move' && !Sim.MOVE_IDS.includes(p.move)) continue;
    const press = { id: p.id, type: p.type };
    if (p.move) press.move = p.move;
    if (p.type === 'shotStart')
      press.holdOffset = cl(finite(p.holdOffset) ? p.holdOffset : 0, 0, .30);
    presses.push(press);
  }
  f.presses = presses;
  if (state) {
    // press flood: >20/s sustained -> drop presses, keep movement
    const now = state.now();
    state.pressTimes = state.pressTimes.filter(t => now - t < 1000);
    if (state.pressTimes.length + presses.length > 20) f.presses = [];
    else state.pressTimes.push(...presses.map(() => now));
    state.lastSeq = msg.seq;
    state.lastSeen = now;
  }
  return { seq: msg.seq, clientTick: finite(msg.clientTick) ? msg.clientTick : 0, frame: f };
}

/* Rolling hash chain over input frames (fairness §2.3 commitment). */
function hashFrame(prevHash, frame) {
  const r = n => Math.round(n * 1000);
  const str = prevHash + '|' + [r(frame.mx), r(frame.mz),
    frame.sprint|0, frame.lock|0, frame.hands|0, frame.turbo|0,
    frame.contest, frame.presses.map(p => p.id + ':' + p.type +
      (p.move || '')).join(',')].join('|');
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/* Sender: sample local input at 60 Hz, stamp seq + clientTick,
 * carry each press redundantly in the next 3 frames (dedupe by press id
 * on receiver — frame seq alone cannot dedupe, QA §1.8). */
class InputSender {
  constructor(send) { this.send = send; this.seq = 0; this.pressSeq = 0;
    this.recentPresses = []; this.hash = '00000000'; this.log = []; }
  press(type, extra = {}) {
    const p = { id: 'p' + (++this.pressSeq), type, ...extra };
    this.recentPresses.push({ press: p, carries: 3 });
    return p;
  }
  sample(raw, clientTick) {
    const frame = normalizeInput(raw);
    frame.presses = this.recentPresses.map(r => r.press);
    this.recentPresses = this.recentPresses
      .map(r => ({ ...r, carries: r.carries - 1 })).filter(r => r.carries > 0);
    this.hash = hashFrame(this.hash, frame);
    const msg = { t: 'input', seq: ++this.seq, clientTick, frame, hash: this.hash };
    this.log.push(msg);
    this.send(msg);
    return msg;
  }
}

/* Receiver (host side for guest inputs; guest side for host input log):
 * dedupes presses by id, holds latest frame, decays to neutral after
 * 250 ms silence (blur/tab-hidden — QA §4 stuck keys). */
class InputReceiver {
  constructor(now = () => performance.now()) {
    this.now = now; this.state = { lastSeq: -1, pressTimes: [],
      lastSeen: 0, now };
    this.latest = Sim.NEUTRAL(); this.pendingPresses = [];
    this.seenPressIds = new Set(); this.ackSeq = 0; this.hash = '00000000';
    this.appliedAgeMs = []; // lag-switch audit (fairness §4.3)
  }
  receive(msg) {
    const v = validateFrame(msg, this.state);
    if (!v) return false;
    this.hash = hashFrame(this.hash, v.frame);
    this.latest = v.frame; this.ackSeq = v.seq;
    for (const p of v.frame.presses)
      if (!this.seenPressIds.has(p.id)) {
        this.seenPressIds.add(p.id); this.pendingPresses.push(p);
      }
    if (this.seenPressIds.size > 4096) // bound memory, ids are monotonic
      this.seenPressIds = new Set([...this.seenPressIds].slice(-1024));
    return true;
  }
  /* Frame to apply this sim tick: latest analog + presses queued since
   * last tick. Silence >250 ms -> neutral (sprint/hands decay too). */
  frameForTick() {
    const silent = this.now() - this.state.lastSeen > 250 &&
      this.state.lastSeen !== 0;
    const base = silent ? Sim.NEUTRAL() : this.latest;
    const frame = { ...base, presses: this.pendingPresses };
    this.pendingPresses = [];
    return frame;
  }
}

/* Symmetric host delay (fairness §2.2): host inputs applied D ms after
 * press, D = clamp(RTT/2 + interp, 30, 150), updated between possessions. */
class DelayQueue {
  constructor() { this.queue = []; this.delayMs = 30; }
  setDelay(rttMs, interpMs) {
    this.delayMs = cl(rttMs / 2 + interpMs, 30, 150);
    return this.delayMs;
  }
  push(frame, nowMs) { this.queue.push({ frame, applyAt: nowMs + this.delayMs }); }
  /* Latest due frame with all due presses merged, or null if none due. */
  due(nowMs) {
    let out = null;
    while (this.queue.length && this.queue[0].applyAt <= nowMs) {
      const { frame } = this.queue.shift();
      if (!out) out = { ...frame, presses: [...frame.presses] };
      else { const presses = out.presses; out = { ...frame, presses: [...presses, ...frame.presses] }; }
    }
    return out;
  }
}

/* Rewind ring: 1 s of snapshots at 90 Hz for contested-action evaluation
 * as the acting player saw it; clamp 250 ms (fairness §2.4). */
class RewindBuffer {
  constructor(capacity = 90) { this.buf = []; this.capacity = capacity; }
  push(state) {
    this.buf.push(Sim.snapshot(state, { revealOutcome: true, includeRng: true }));
    if (this.buf.length > this.capacity) this.buf.shift();
  }
  atTick(tick) {
    if (!this.buf.length) return null;
    const latest = this.buf[this.buf.length - 1].tick;
    const want = Math.max(tick, latest - Math.round(.250 / Sim.DT));
    let best = this.buf[0];
    for (const s of this.buf) if (s.tick <= want) best = s;
    return best;
  }
}

/* Guest interpolation buffer: render remote ~100 ms in past,
 * extrapolate max 150 ms on starvation, then freeze (netcode §4/§6). */
class SnapshotBuffer {
  constructor(interpMs = 100) { this.snaps = []; this.interpMs = interpMs; }
  push(snap, arrivalMs) {
    if (this.snaps.length && snap.tick <= this.snaps[this.snaps.length - 1].snap.tick)
      return; // stale / reordered
    this.snaps.push({ snap, arrivalMs });
    if (this.snaps.length > 30) this.snaps.shift();
  }
  /* Interpolated player/ball positions for render time renderMs
   * (same clock as arrivalMs). Returns null before first snapshot. */
  sample(renderMs) {
    if (!this.snaps.length) return null;
    const target = renderMs - this.interpMs;
    const snaps = this.snaps;
    if (target <= snaps[0].arrivalMs) return view(snaps[0].snap, snaps[0].snap, 0);
    for (let i = 1; i < snaps.length; i++) {
      if (target <= snaps[i].arrivalMs) {
        const a = snaps[i - 1], b = snaps[i];
        const t = (target - a.arrivalMs) / Math.max(1, b.arrivalMs - a.arrivalMs);
        return view(a.snap, b.snap, cl(t));
      }
    }
    const last = snaps[snaps.length - 1];
    const over = target - last.arrivalMs;
    if (over <= 150 && snaps.length > 1) { // extrapolate, capped
      const prev = snaps[snaps.length - 2];
      const span = Math.max(1, last.arrivalMs - prev.arrivalMs);
      return view(prev.snap, last.snap, 1 + Math.min(over, 150) / span);
    }
    return view(last.snap, last.snap, 0); // freeze
  }
}
function view(a, b, t) {
  const lerpP = (pa, pb) => ({ ...pb,
    x: pa.x + (pb.x - pa.x) * t, z: pa.z + (pb.z - pa.z) * t,
    yaw: pa.yaw + Math.atan2(Math.sin(pb.yaw - pa.yaw),
      Math.cos(pb.yaw - pa.yaw)) * t });
  return { tick: b.tick, phase: b.phase, clock: b.clock, offId: b.offId,
    players: b.players.map((pb, i) => lerpP(a.players[i], pb)),
    ball: { x: a.ball.x + (b.ball.x - a.ball.x) * t,
            y: a.ball.y + (b.ball.y - a.ball.y) * t,
            z: a.ball.z + (b.ball.z - a.ball.z) * t },
    snap: b };
}

/* Guest prediction: run shared sim on local inputs immediately;
 * reconcile on snapshot by replaying unacked inputs (netcode §4).
 * Predicted state never rolls outcomes — rng seeded identically and
 * outcome events from host override via snapshot. */
class Predictor {
  constructor(state, localId) {
    this.state = state; this.localId = localId;
    this.unacked = []; // {seq, frame}
  }
  applyLocal(seq, frame, remoteFrame) {
    this.unacked.push({ seq, frame });
    const inputs = this.localId === 0
      ? [frame, remoteFrame || Sim.NEUTRAL()]
      : [remoteFrame || Sim.NEUTRAL(), frame];
    return Sim.step(this.state, inputs);
  }
  reconcile(snap, ackSeq, remoteFrame) {
    Sim.applySnapshot(this.state, snap);
    this.unacked = this.unacked.filter(u => u.seq > ackSeq);
    for (const u of this.unacked) {
      const inputs = this.localId === 0
        ? [u.frame, remoteFrame || Sim.NEUTRAL()]
        : [remoteFrame || Sim.NEUTRAL(), u.frame];
      Sim.step(this.state, inputs);
    }
    return this.state;
  }
}

/* Host session glue: owns authoritative state, guest receiver, host
 * delay queue, rewind ring; emits snapshot every 3rd tick (30 Hz) +
 * events immediately. Caller supplies sendSnapshot/sendEvent + clock. */
class HostSession {
  constructor({ seed, sendSnapshot, sendEvent, now }) {
    this.state = Sim.createState({ seed, firstPossession: 0 });
    this.now = now || (() => performance.now());
    this.guest = new InputReceiver(this.now);
    this.hostDelay = new DelayQueue();
    this.hostLatest = Sim.NEUTRAL(); this.hostPresses = [];
    this.rewind = new RewindBuffer();
    this.sendSnapshot = sendSnapshot; this.sendEvent = sendEvent;
    this.hostHash = '00000000';
  }
  receiveGuest(msg) { return this.guest.receive(msg); }
  hostInput(rawFrame) { // sampled 60 Hz like guest, then delayed
    const frame = normalizeInput(rawFrame);
    this.hostHash = hashFrame(this.hostHash, frame);
    this.hostDelay.push(frame, this.now());
  }
  tick() {
    const due = this.hostDelay.due(this.now());
    if (due) { this.hostLatest = due; this.hostPresses.push(...due.presses); }
    const hostFrame = { ...this.hostLatest, presses: this.hostPresses };
    this.hostPresses = [];
    const guestFrame = this.guest.frameForTick();
    const events = Sim.step(this.state, [hostFrame, guestFrame]);
    this.rewind.push(this.state);
    for (const e of events) this.sendEvent(e);
    if (this.state.tick % 3 === 0)
      this.sendSnapshot({ ...Sim.snapshot(this.state),
        ackSeq: this.guest.ackSeq, hostHash: this.hostHash,
        stateHash: Sim.hashState(this.state) });
    return events;
  }
}

const InputSync = { normalizeInput, validateFrame, hashFrame,
  InputSender, InputReceiver, DelayQueue, RewindBuffer,
  SnapshotBuffer, Predictor, HostSession, PRESS_TYPES };
if (typeof module !== 'undefined') module.exports = InputSync;
if (typeof window !== 'undefined') window.RimInputSync = InputSync;
