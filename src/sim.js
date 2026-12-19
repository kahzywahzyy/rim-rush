/* Rim Rush — pure deterministic simulation (Task 8: sim extraction).
 * No DOM, no Three.js, no audio/FX/HUD. Host, guest shadow-sim, guest
 * prediction and solo mode all run THIS code verbatim.
 * Fixed dt = 1/90. step(state, inputs[2]) -> events[].
 * Ported from Rim_Rush.html simulation()/pose()/swipeContact() with the
 * QA P0 fixes: identity-coupled odds (def===me .72, pad contest .75,
 * pad-turbo x1.26) now key on the acting player's replicated input;
 * drib/carry/ball-anchor/hand math live in sim, pose() becomes pure render.
 */
'use strict';
const DT = 1 / 90;
const PI = Math.PI;
const cl = (x, l = 0, h = 1) => Math.min(h, Math.max(l, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = x => { x = cl(x); return x * x * (3 - 2 * x); };
const hypot = Math.hypot;
const dist = (a, b) => hypot(a.x - b.x, a.z - b.z);
const range = p => hypot(p.x, p.z);
const outside = p => hypot(p.x, Math.max(0, p.z)) >= 6.75;

const MOVES = { // title, dur, power — verbatim from source
  Hesi: ['HESITATION', .39, .53], InOut: ['IN AND OUT', .45, .72],
  KeyQ: ['CROSSOVER', .39, 1.14], KeyE: ['BEHIND BACK', .49, 1.28],
  KeyF: ['BETWEEN LEGS', .43, .84], KeyR: ['STEPBACK', .42, 1.31],
};
const MOVE_IDS = Object.keys(MOVES);

/* Deterministic PRNG (mulberry32). State lives in state.rngState so
 * snapshots/replay/shadow-sim reproduce every roll. Seed comes from the
 * commit-reveal handshake online (fairness.md §3), crypto solo. */
function rngNext(s) {
  s.rngState = (s.rngState + 0x6D2B79F5) >>> 0;
  let t = s.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function blankPlayer(id) {
  return { id, score: 0, x: 0, z: 0, yaw: 0, side: 1, vx: 0, vz: 0,
    cycle: 0, drib: .21, jump: 0, reaching: 0, cd: 0, stun: 0, hands: false,
    move: null, follow: 0, fall: 0, grace: 0, fallSide: 1, swipe: 1,
    aimPoint: null, prevPalm: null, touched: false };
}
const NEUTRAL = () => ({ mx: 0, mz: 0, sprint: false, lock: false,
  hands: false, turbo: false, contest: 0, presses: [] });

function createState(opts = {}) {
  const s = {
    tick: 0, phase: 'ready', clock: 12, elapsed: 0, hold: 0, aim: 0,
    shotSide: 1, wait: 0, chain: 0, chainTime: 0, prev: '', queued: '',
    offId: 0, clearNeeded: false, flight: null, loose: null, carry: null,
    ball: { x: 0, y: .9, z: 7 }, prevBall: { x: 0, y: .9, z: 7 },
    players: [blankPlayer(0), blankPlayer(1)],
    rngState: (opts.seed ?? 1) >>> 0,
    solo: !!opts.solo, // solo: player1 is AI; preserves CPU break-odds feel
    ai: null, winnerId: null,
  };
  check(s, opts.firstPossession ?? 0, true, []);
  return s;
}
const off = s => s.players[s.offId];
const def = s => s.players[1 - s.offId];

function check(s, offId, first, ev) {
  s.loose = s.carry = null; s.clearNeeded = false; s.offId = offId;
  s.phase = first ? 'ready' : 'live'; s.clock = 12;
  s.elapsed = s.hold = s.chain = s.chainTime = 0;
  s.queued = s.prev = ''; s.flight = null; s.winnerId = null;
  const side = offId === 0 ? 1 : -1; // source: side = p===me ? 1 : -1
  for (const a of s.players) Object.assign(a, { vx: 0, vz: 0, move: null,
    jump: 0, reaching: 0, cd: 0, stun: 0, follow: 0, fall: 0, grace: 0,
    fallSide: 1, hands: false, side: 1, drib: .21, cycle: 0,
    prevPalm: null, touched: false, aimPoint: null });
  Object.assign(off(s), { x: -.95 * side, z: 7.45, yaw: -.13 * side });
  Object.assign(def(s), { x: .44 * side, z: 5.45, yaw: PI - .6 * side });
  s.ai = { next: .7, dir: rngNext(s) < .5 ? -1 : 1, think: .58,
    shootAt: 3 + rngNext(s) * 4, commit: 0, react: 0, attempt: 0,
    dx: 0, dz: 0, read: 0, target: 0 };
  updateBall(s, 0);
  ev.push({ type: 'check', offId, first: !!first });
}

/* ---- coordinate helpers (THREE rotation.y = yaw) ---- */
function localToWorld(p, lx, ly, lz) {
  const c = Math.cos(p.yaw), sn = Math.sin(p.yaw);
  return { x: p.x + lx * c + lz * sn, y: ly, z: p.z - lx * sn + lz * c };
}
function worldToLocal(p, w) {
  const dx = w.x - p.x, dz = w.z - p.z, c = Math.cos(p.yaw), sn = Math.sin(p.yaw);
  return { x: dx * c - dz * sn, y: w.y, z: dx * sn + dz * c };
}

/* Held-ball anchor: ported from pose() basket path. Pure function of
 * handler state; drib advance happens in step(), never in render. */
function ballAnchorLocal(s) {
  const p = off(s), m = p.move, gather = s.phase === 'gather';
  const speed = cl(hypot(p.vx, p.vz) / 4);
  let hand = p.side, path;
  const bounce = 1 - (2 * p.drib - 1) ** 2;
  path = { x: hand * (.545 + speed * .05 + .055 * Math.sin(2 * PI * p.drib)),
    y: .155 + bounce * (.85 - .19 * speed), z: -.234 - speed * .21 };
  if (m) {
    const u = m.u, step = Math.sin(PI * u), k = m.k;
    const bb = 1 - (1 - 2 * Math.abs(u - .5)) ** 2;
    path = { x: m.s * (k === 'Hesi' ? .55 + .18 * step : k === 'InOut' ? .55 - .51 * step
        : k === 'KeyR' ? .56 + .12 * step : .55 * Math.cos(PI * u)),
      y: .156 + bb * .785,
      z: k === 'KeyE' ? -.19 + .69 * step : k === 'KeyF' ? -.22 + .34 * step
        : k === 'KeyR' ? -.19 : -.23 - .44 * step };
    if (u < .24 && m.start) { const t = 1 - smooth(u / .24);
      path = { x: mix(path.x, m.start.x, t), y: mix(path.y, m.start.y, t),
               z: mix(path.z, m.start.z, t) }; }
  }
  if (gather) {
    const upshot = smooth(s.hold / Math.max(.01, s.aim));
    const h = .93, t = smooth(s.hold / .19);
    path = { x: mix(path.x, .118 * s.shotSide, t),
             y: mix(path.y, h + .475 + .68 * upshot, t),
             z: mix(path.z, -.46, t) };
  }
  return path;
}
function updateBall(s, dt) {
  s.prevBall = { ...s.ball };
  if (s.phase === 'air' && s.flight) {
    const f = s.flight, a = cl(f.t / f.dur);
    s.ball = { x: mix(f.start.x, f.goal.x, a),
      y: mix(f.start.y, f.goal.y, a) + 4 * f.high * a * (1 - a),
      z: mix(f.start.z, f.goal.z, a) };
  } else if (s.phase === 'dead' && s.flight) {
    const f = s.flight, u = 1.22 - s.wait;
    s.ball = { x: f.goal.x + (f.make ? 0 : u * 1.8),
      y: Math.max(.155, f.goal.y + (f.make ? -3 : 1.36) * u - 7 * u * u),
      z: f.goal.z + (f.make ? 0 : u * 1.5) };
  } else if (s.phase !== 'loose') {
    const p = off(s), local = ballAnchorLocal(s);
    s.ball = localToWorld(p, local.x, local.y, local.z);
    if (s.carry) { const t = 1 - smooth(s.carry.t / .28);
      s.ball = { x: mix(s.ball.x, s.carry.at.x, t),
                 y: mix(s.ball.y, s.carry.at.y, t),
                 z: mix(s.ball.z, s.carry.at.z, t) }; }
  } // loose: integrated in chase()
}

/* Defender swipe hand: deterministic port of pose() reaching arm.
 * aimPoint is defender-local ball position captured at steal(). */
function palmWorld(s) {
  const p = def(s), q = cl(1 - p.reaching / .51);
  const env = smooth(q / .39) * (1 - smooth((q - .47) / .53)); // swipePose
  const h = .845;
  let b = { x: p.swipe * .82, y: h + .436, z: -.42 }; // idle arm
  if (p.aimPoint) {
    const t = { x: p.aimPoint.x + p.swipe * (.33 - .76 * smooth((q - .18) / .47)),
      y: cl(p.aimPoint.y - .12, .3, 1.05), z: p.aimPoint.z - .08 };
    b = { x: mix(b.x, t.x, env), y: mix(b.y, t.y, env), z: mix(b.z, t.z, env) };
  }
  return localToWorld(p, b.x, b.y, b.z);
}

function velocity(p, vx, vz, dt) {
  let k = 1 - Math.exp(-dt * (p.jump > 0 ? 3 : 13));
  if (p.stun > 0) { p.vx *= Math.exp(-dt * 4); p.vz *= Math.exp(-dt * 4); return; }
  if (p.reaching > .1) k *= .22;
  p.vx = mix(p.vx, vx, k); p.vz = mix(p.vz, vz, k);
}
function toward(p, x, z, sp, dt) {
  const a = x - p.x, b = z - p.z, d = Math.max(.46, hypot(a, b));
  velocity(p, a / d * sp, b / d * sp, dt);
}

/* Movement + lock-on assist (was human(); now identical for both players). */
function applyMovement(s, id, inp, dt) {
  const p = s.players[id], o = off(s), d = def(s);
  let x = inp.mx, z = inp.mz;
  const l = Math.max(1, hypot(x, z));
  const speed = (inp.sprint || inp.turbo) ? 5.6 : 4.08;
  p.hands = p === d && s.phase !== 'loose' && (inp.hands || inp.contest !== 0);
  if (p === d && s.phase !== 'loose' && (inp.sprint || inp.lock)) {
    const dd = Math.max(range(o), 1.1);
    x = x / l * 3.25 + cl((o.x * (1 - 1 / dd) - p.x) * 5, -3.4, 3.4);
    z = z / l * 3.25 + cl((o.z * (1 - 1 / dd) - p.z) * 5, -3.4, 3.4);
    const k = Math.max(1, hypot(x, z) / 4.95);
    velocity(p, x / k, z / k, dt);
  } else velocity(p, x / l * speed, z / l * speed, dt);
}

function tryBreak(s, k, dir, inputs, ev) {
  const d = def(s), o = off(s), gap = dist(d, o);
  if (s.chain < 2 || gap > 2.16 || gap < .72 || d.jump || d.fall ||
      d.grace > 0 || d.reaching || d.stun > 0) return;
  const wrong = cl((k === 'KeyR' ? d.vz : -d.vx * dir) / 3.5);
  const dInp = inputs[d.id];
  const balanced = !!(dInp.lock || dInp.sprint); // was: def===me && keys
  let chance = cl(.07 + .074 * (s.chain - 2) + wrong * .23 +
    (s.chain >= 3 && k === 'KeyR' ? .07 : 0), 0, .48) * (balanced ? .48 : 1);
  if (s.solo && d.id === 1) chance *= .72; // solo CPU feel only; online equal
  if (rngNext(s) >= chance) return;
  d.fall = .89; d.stun = .83; d.grace = 3.2;
  d.fallSide = Math.sign(-dir * Math.cos(d.yaw)) || 1;
  d.vx = -dir * 3.3; d.vz = k === 'KeyR' ? 2.8 : -1.6; d.hands = false;
  ev.push({ type: 'ankleBreaker', playerId: d.id });
}

function dribbleMove(s, id, k, inputs, ev) {
  const o = off(s);
  if (id !== s.offId || s.phase !== 'live' || o.jump > 0 || s.carry) return;
  if (!MOVES[k]) return;
  if (o.move) { s.queued = k; return; }
  let [, dur, power] = MOVES[k];
  const side = o.side, t = ['KeyR', 'InOut', 'Hesi'].includes(k) ? side : -side;
  if (inputs[id].turbo) power *= 1.26; // was: off===me && pad.turbo
  s.chain = s.chainTime > 0 && s.prev !== k ? Math.min(4, s.chain + 1) : 1;
  s.chainTime = 1.16; s.prev = k;
  o.move = { start: ballAnchorLocal(s), k, dur, u: 0, s: side, t, power,
    dir: k === 'KeyR' ? Math.sign(o.vx || side) : t };
  ev.push({ type: 'moveStart', playerId: id, moveId: k, chain: s.chain,
            title: MOVES[k][0] });
  tryBreak(s, k, o.move.dir, inputs, ev);
  if (s.solo && id === 0) { // CPU reaction, solo only (was ai.react poke)
    const cpu = s.players[1];
    if (dist(o, cpu) < 2.45 && cpu.jump <= 0) {
      s.ai.react = .085 + s.chain * .045;
      if (s.chain > 1 && k !== 'KeyR' && !cpu.fall)
        cpu.vx = mix(cpu.vx, -t * 1.45, .55);
    }
  }
}

function steal(s, id, ev) {
  const p = s.players[id];
  if (id === s.offId || p.cd > 0 || p.jump > 0 || p.stun > 0 ||
      s.phase !== 'live' || s.carry) return;
  const target = worldToLocal(p, s.ball);
  p.swipe = Math.sign(target.x) || 1; p.aimPoint = target;
  p.prevPalm = null; p.cd = 1.06; p.reaching = .51; p.touched = false;
  ev.push({ type: 'stealStart', playerId: id });
}
function jump(s, id, ev) {
  const p = s.players[id];
  if (p.jump > 0 || p.stun > 0 || p.reaching > 0) return;
  p.jump = .69; ev.push({ type: 'jump', playerId: id });
}
function looseStart(s, v, source, ev) {
  const from = s.offId;
  off(s).move = null; s.queued = ''; s.chain = s.chainTime = s.hold = 0;
  s.clearNeeded = false; s.carry = null; s.phase = 'loose'; s.flight = null;
  s.loose = { from, v, t: 0, source, enterTick: [null, null] };
  ev.push({ type: 'loose', source, fromId: from });
}
function swipeContact(s, dt, ev) {
  const p = def(s);
  if (!p.reaching || p.touched || s.phase !== 'live') return;
  const palm = palmWorld(s);
  const rel = { x: palm.x - s.ball.x, y: palm.y - s.ball.y, z: palm.z - s.ball.z };
  const before = p.prevPalm
    ? { x: p.prevPalm.x - s.prevBall.x, y: p.prevPalm.y - s.prevBall.y,
        z: p.prevPalm.z - s.prevBall.z } : { ...rel };
  const d = { x: rel.x - before.x, y: rel.y - before.y, z: rel.z - before.z };
  const dd = d.x * d.x + d.y * d.y + d.z * d.z;
  const tt = cl(-(before.x * d.x + before.y * d.y + before.z * d.z) / Math.max(.00001, dd));
  const cx = before.x + d.x * tt, cy = before.y + d.y * tt, cz = before.z + d.z * tt;
  if (p.prevPalm && hypot(cx, cy, cz) <= .232) {
    let fx = (palm.x - p.prevPalm.x) / Math.max(dt, .001);
    let fy = (palm.y - p.prevPalm.y) / Math.max(dt, .001);
    let fz = (palm.z - p.prevPalm.z) / Math.max(dt, .001);
    const fl = hypot(fx, fy, fz); if (fl > 6) { fx *= 6 / fl; fy *= 6 / fl; fz *= 6 / fl; }
    const c = Math.cos(p.yaw), sn = Math.sin(p.yaw);
    // sideways = V(-swipe,0,-.42) rotated by yaw
    const sx = -p.swipe * c + -.42 * sn, sz = p.swipe * sn + -.42 * c;
    let v = { x: fx * .54 + sx * 2.25 + (s.ball.x - s.prevBall.x) / Math.max(.001, dt) * .20,
              y: 0,
              z: fz * .54 + sz * 2.25 + (s.ball.z - s.prevBall.z) / Math.max(.001, dt) * .20 };
    const vl = hypot(v.x, v.z), target = cl(vl, 2.8, 5.7);
    if (vl > 0) { v.x *= target / vl; v.z *= target / vl; }
    v.y = s.ball.y < .4 ? 2.25 : -1.55;
    p.touched = true; off(s).stun = .17;
    ev.push({ type: 'stealContact', playerId: p.id });
    looseStart(s, v, 'swipe', ev);
    return;
  }
  p.prevPalm = palm;
}

function recovered(s, winnerId, ev) {
  const changed = s.loose.from !== winnerId, source = s.loose.source;
  s.offId = winnerId;
  const o = off(s), d = def(s);
  s.clearNeeded = changed && !outside(o);
  if (changed) { s.clock = 12; s.elapsed = 0; }
  else s.clock = Math.max(s.clock, 1.5);
  o.side = Math.sign(worldToLocal(o, s.ball).x) || 1;
  s.carry = { at: { ...s.ball }, t: 0 };
  o.drib = .5; o.move = null; o.reaching = 0; o.follow = 0; o.stun = 0;
  d.stun = .18; s.phase = 'live';
  s.ai.next = .7; s.ai.think = s.ai.react = 0;
  s.ai.shootAt = s.elapsed + 2.6 + rngNext(s) * 2; s.ai.attempt = 0;
  s.loose = null;
  ev.push({ type: 'recovered', playerId: winnerId, changed, source });
}
function chase(s, inputs, dt, ev) {
  const f = s.loose; f.t += dt;
  const b = s.ball, v = f.v;
  s.prevBall = { ...b };
  v.y -= 12.8 * dt;
  b.x += v.x * dt; b.y += v.y * dt; b.z += v.z * dt;
  for (const [key, lo, hi] of [['x', -7.22, 7.22], ['z', -1.21, 10.04]])
    if (b[key] < lo || b[key] > hi) { b[key] = cl(b[key], lo, hi); v[key] *= -.59; }
  if (b.y < .155) { b.y = .155;
    if (v.y < -.95) ev.push({ type: 'bounce' });
    v.y = v.y < -.88 ? -v.y * .52 : 0; v.x *= .91; v.z *= .91; }
  const drag = Math.exp(-dt * (b.y <= .156 ? 2.9 : .36));
  v.x *= drag; v.z *= drag;
  for (const p of s.players) {
    const target = Math.atan2(p.x - b.x, p.z - b.z);
    p.yaw += Math.atan2(Math.sin(target - p.yaw), Math.cos(target - p.yaw)) *
      Math.min(1, 12 * dt);
    if (dist(p, b) < .76 && f.enterTick[p.id] === null) f.enterTick[p.id] = s.tick;
    if (dist(p, b) >= .76) f.enterTick[p.id] = null;
  }
  if (f.t > .25 && b.y < 1.29) {
    let best = null, bestD = .76;
    for (const p of s.players) {
      const dd = dist(p, b);
      if (dd < bestD - 1e-9 && p.jump < .15 && p.reaching < .17 && p.stun <= 0)
        { bestD = dd; best = p; }
      else if (best && Math.abs(dd - bestD) <= 1e-9 &&
               p.jump < .15 && p.reaching < .17 && p.stun <= 0 &&
               (f.enterTick[p.id] ?? 1e9) < (f.enterTick[best.id] ?? 1e9))
        best = p; // exact tie: earlier entry, not player-0/host order
    }
    if (best) recovered(s, best.id, ev);
  }
}

function endPoss(s, label, point, ev) {
  off(s).score += point; s.phase = 'dead'; s.wait = 1.22; s.queued = '';
  ev.push({ type: 'endPossession', label, points: point, offId: s.offId,
            scores: s.players.map(p => p.score) });
}
function shotStart(s, id, press, ev) {
  const o = off(s);
  if (id !== s.offId || s.phase !== 'live' || o.jump > 0 ||
      s.clearNeeded || s.carry) return;
  if (o.move) { o.side = o.move.t; o.move = null; }
  s.phase = 'gather';
  // Pad stick-shot: flick duration claimed by input, clamped (QA P0).
  s.hold = cl(press?.holdOffset ?? 0, 0, .30);
  s.queued = ''; s.ai.attempt = 0; s.ai.read = .18 + rngNext(s) * .19;
  s.shotSide = o.side; s.aim = range(o) < 2.12 ? .46 : .64;
  ev.push({ type: 'shotStart', playerId: id, aim: s.aim });
}
function quality(s, inputs) {
  const o = off(s), d = def(s), dd = dist(o, d);
  const between = (o.x * (o.x - d.x) + o.z * (o.z - d.z)) / Math.max(.1, range(o));
  const front = cl(.59 + between * .65);
  // was: def===me && pad.up<0 ? .75 : .96  -> defender's contest input
  const handsFactor = inputs[d.id].contest < 0 ? .75 : .96;
  return cl((2.05 - dd) / 1.49) * front *
    (d.stun > 0 || d.reaching > 0 ? .14 : d.jump > .1 ? 1
     : d.hands ? handsFactor : .58);
}
const zone = (s, inputs) =>
  (s.aim < .5 ? .135 : .095) * (1 - quality(s, inputs) * .55) *
  (range(off(s)) > 6.75 ? .83 : 1);

function release(s, id, inputs, ev) {
  if (id !== s.offId || s.phase !== 'gather') return;
  const o = off(s), d = def(s);
  if (s.hold < .14 && s.clock > .1) { // fake
    s.phase = 'live'; o.drib = .5;
    ev.push({ type: 'fakeShot', playerId: id });
    if (s.solo && d.id === 1 && dist(o, d) < 2 && rngNext(s) < .64) jump(s, d.id, ev);
    return;
  }
  updateBall(s, 0); // flight origin from sim anchor (was pose(off,0,tick))
  const dd = range(o), contest = quality(s, inputs),
    err = Math.abs(s.hold - s.aim), perfect = err <= zone(s, inputs),
    points = outside(o) ? 2 : 1,
    block = d.jump > .09 && d.jump < .64 && dist(o, d) < 1.26 && contest > .48;
  const chance = cl((dd < 2.12 ? 1.12 : dd > 6.75 ? .73 : .89) -
    err * 1.93 - contest * .81, .015, .97);
  const make = !block && (perfect && contest < .76 || rngNext(s) < chance);
  const start = { ...s.ball }, miss = rngNext(s) * PI * 2;
  const goal = make ? { x: 0, y: 3.055, z: 0 }
    : { x: Math.cos(miss) * .31, y: 3.055, z: Math.sin(miss) * .31 };
  if (block) { goal.x = o.x + (rngNext(s) - .5) * 3; goal.y = .16; goal.z = o.z + 1.6; }
  s.flight = { start, goal, t: 0, dur: block ? .47 : .45 + dd * .067,
    high: block ? .45 : .64 + dd * .155, make, block, points };
  s.phase = 'air'; o.follow = .48; o.jump = .39;
  ev.push({ type: 'shotReleased', playerId: id, perfect, block, contest,
    quality: perfect ? 'green' : s.hold < s.aim ? 'early' : 'late',
    points }); // make withheld from guest snapshot, revealed at resolution
}
function airStep(s, dt, ev) {
  const f = s.flight; f.t += dt;
  if (cl(f.t / f.dur) >= 1) {
    if (f.make) {
      ev.push({ type: 'score', playerId: s.offId, points: f.points });
      endPoss(s, 'score', f.points, ev);
    } else {
      let dir = f.block
        ? norm2(f.goal.x - f.start.x, 1) : norm2(f.goal.x, Math.abs(f.goal.z) + .06);
      const sp = f.block ? 3.5 : 3.05;
      looseStart(s, { x: dir.x * sp, y: f.block ? 2.6 : 1.6, z: dir.z * sp },
        f.block ? 'block' : 'miss', ev);
      ev.push({ type: f.block ? 'blocked' : 'miss', playerId: s.offId });
    }
  }
}
function norm2(x, z) { const l = hypot(x, z) || 1; return { x: x / l, z: z / l }; }

/* Solo AI as an input producer (port of defendAI/attackAI/clearBall/chase
 * CPU branches). Returns an input frame; sim treats it like any player.
 * Presses are applied by step() through the same press path. */
function aiInput(s, dt) {
  const inp = NEUTRAL(), cpu = s.players[1], me = s.players[0], ai = s.ai;
  const press = (type, move) => inp.presses.push({ id: 'ai' + s.tick + type, type, move });
  const steer = (x, z, sp) => { // convert toward() target to analog frame
    const a = x - cpu.x, b = z - cpu.z, d = Math.max(.46, hypot(a, b));
    const want = { x: a / d * sp, z: b / d * sp };
    // invert velocity() smoothing approximately: frame = desired / speed cap
    const cap = 5.6; inp.mx = cl(want.x / cap, -1, 1); inp.mz = cl(want.z / cap, -1, 1);
    inp.sprint = sp > 4.08; inp._direct = want; // exact velocity, solo only
  };
  if (s.phase === 'loose') {
    if (s.loose.t > .24) steer(s.ball.x + s.loose.v.x * .16,
      s.ball.z + s.loose.v.z * .16, 3.68);
    else inp._direct = { x: 0, z: 0 };
    return inp;
  }
  if (s.offId === 0) { // defend
    const d = range(me), gap = dist(me, cpu);
    ai.react -= dt; ai.think -= dt;
    if (ai.think <= 0 && ai.react <= 0) { ai.think = .095;
      const offset = cl(d - .45, .2, 1.1);
      ai.dx = me.x * (1 - offset / Math.max(d, .15)) + me.vx * .095;
      ai.dz = me.z * (1 - offset / Math.max(d, .15)) + me.vz * .065; }
    inp.hands = gap < 1.52 && cpu.reaching <= 0;
    if (s.phase === 'gather' && s.hold > ai.read && gap < 2.1 && !ai.attempt) {
      ai.attempt = 1; if (rngNext(s) < .71) press('jump'); }
    if (s.phase === 'live' && s.elapsed > 1.45 && gap < 1.18 &&
        cpu.cd <= 0 && rngNext(s) < dt * .72) press('steal');
    steer(ai.dx, ai.dz, ai.react > 0 ? 1.55 : 4.14);
  } else { // attack
    if (s.clearNeeded) {
      const dir = cpu.x >= 0 ? 1 : -1;
      let gx = cpu.x + dir * .45, gz = Math.max(cpu.z, 1.55);
      const gl = hypot(gx, gz) || 1; gx = gx / gl * 7.35; gz = gz / gl * 7.35;
      if (dist(cpu, me) < 1.6 && me.z > cpu.z) gx += dir * 3.2;
      steer(cl(gx, -6.96, 6.96), Math.max(gz, 2.6), 4.12);
      return inp;
    }
    ai.next -= dt;
    const gap = dist(cpu, me), d = range(cpu);
    if (s.phase === 'gather') { if (s.hold >= ai.target) press('shotRelease'); return inp; }
    if (s.elapsed < .62) { inp._direct = { x: 0, z: 0 }; return inp; }
    if (!cpu.move && cpu.jump <= 0 && (d < 1.66 ||
        s.elapsed > ai.shootAt && gap > 1.38 || s.clock < 2.15 ||
        s.elapsed > 8.2 || me.jump > .15 && s.elapsed > 2.6)) {
      press('shotStart'); ai.target = s.aim + (rngNext(s) - .47) * .35;
      // aim is set by shotStart in step; approximate with range rule
      ai.target = (d < 2.12 ? .46 : .64) + (rngNext(s) - .47) * .35;
      return inp;
    }
    if (ai.next < 0 && !cpu.move) { ai.next = .78 + rngNext(s) * .92; ai.dir = -ai.dir;
      if (gap < 2.5 || rngNext(s) < .55) {
        const k = s.elapsed > 3 && gap < 1.28 && rngNext(s) < .4 ? 'KeyR'
          : ['KeyQ', 'KeyE', 'KeyF'][Math.floor(rngNext(s) * 3)];
        press('move', k); } }
    const lane = gap < 2.2 && me.z < cpu.z ? ai.dir * 2.3 : 0;
    steer(lane + .36 * Math.sin(s.elapsed * 3), .62, 3.23);
  }
  return inp;
}

function applyPress(s, id, press, inputs, ev) {
  switch (press.type) {
    case 'move': dribbleMove(s, id, press.move, inputs, ev); break;
    case 'steal': steal(s, id, ev); break;
    case 'jump': jump(s, id, ev); break;
    case 'shotStart': shotStart(s, id, press, ev); break;
    case 'shotRelease': release(s, id, inputs, ev); break;
  }
}

/* One fixed 90 Hz tick. inputs: [frame0, frame1] (see input-sync.js).
 * Press order: player 0 then 1, frame order — deterministic. */
function step(s, inputs) {
  const ev = [], dt = DT;
  inputs = [inputs[0] || NEUTRAL(), inputs[1] || NEUTRAL()];
  if (s.solo && !inputs[1]._human) inputs[1] = aiInput(s, dt);
  s.tick++;
  if (s.phase === 'ready') {
    const any = inputs.some(i => hypot(i.mx, i.mz) > .1 || i.presses.length);
    if (any) { s.phase = 'live'; ev.push({ type: 'start' }); }
    else return ev;
  }
  if (s.phase === 'over') return ev;
  if (s.phase === 'dead') {
    s.wait -= dt; updateBall(s, dt);
    if (s.wait <= 0) {
      if (off(s).score >= 11) { s.phase = 'over'; s.winnerId = s.offId;
        ev.push({ type: 'gameOver', winnerId: s.winnerId,
                  scores: s.players.map(p => p.score) }); }
      else check(s, 1 - s.offId, false, ev);
    }
    return ev;
  }
  // presses first (edges at tick boundary), then movement/sim
  for (let id = 0; id < 2; id++)
    for (const press of inputs[id].presses) applyPress(s, id, press, inputs, ev);

  if (s.phase === 'loose') {
    for (let id = 0; id < 2; id++) {
      if (inputs[id]._direct) velocity(s.players[id],
        inputs[id]._direct.x, inputs[id]._direct.z, dt);
      else applyMovement(s, id, inputs[id], dt);
    }
    chase(s, inputs, dt, ev);
  }
  const active = s.phase === 'live' || s.phase === 'gather';
  if (active) {
    s.clock -= dt; s.elapsed += dt;
    if (s.clock <= 0) { ev.push({ type: 'shotClockViolation' });
      endPoss(s, 'shotClock', 0, ev); return ev; }
    for (let id = 0; id < 2; id++) {
      if (inputs[id]._direct) velocity(s.players[id],
        inputs[id]._direct.x, inputs[id]._direct.z, dt);
      else applyMovement(s, id, inputs[id], dt);
    }
    if (s.clearNeeded && outside(off(s))) { s.clearNeeded = false;
      s.ai.shootAt = s.elapsed + 2.7; ev.push({ type: 'cleared' }); }
    if (s.phase === 'gather') {
      s.hold += dt;
      off(s).vx *= Math.exp(-14 * dt); off(s).vz *= Math.exp(-14 * dt);
      if (s.hold > .99) release(s, s.offId, inputs, ev);
    }
  }
  s.chainTime -= dt;
  // dribble phase + carry advance in sim (was pose())
  const o = off(s);
  if ((s.phase === 'live' || s.phase === 'ready') && !o.move) {
    const speed = cl(hypot(o.vx, o.vz) / 4), old = o.drib;
    o.drib = (old + dt * (1.55 + .56 * speed)) % 1;
    if (o.drib < old && s.phase === 'live') ev.push({ type: 'bounce' });
  }
  if (s.carry) { s.carry.t += dt; if (s.carry.t >= .28) s.carry = null; }

  for (const p of s.players) {
    p.fall = Math.max(0, p.fall - dt); p.grace = Math.max(0, p.grace - dt);
    p.jump = Math.max(0, p.jump - dt); p.cd = Math.max(0, p.cd - dt);
    p.stun = Math.max(0, p.stun - dt); p.follow = Math.max(0, p.follow - dt);
    const pre = p.reaching; p.reaching = Math.max(0, pre - dt);
    if (pre > 0 && p.reaching === 0 && !p.touched) p.stun = .18;
    if (!active && s.phase !== 'loose') { p.vx *= .92; p.vz *= .92; }
    let dx = p.vx * dt, dz = p.vz * dt; const m = p.move;
    if (m) {
      const last = m.u; m.u = Math.min(1, last + dt / m.dur);
      const delta = (smooth(m.u) - smooth(last)) * m.power;
      if (m.k === 'KeyR') { const r = Math.max(.4, range(p));
        dx = dx * .14 + delta * (p.x / r + .13 * m.dir);
        dz = dz * .14 + delta * p.z / r;
      } else { dx = dx * .35 + m.t * delta; dz = dz * .64 - delta * .19; }
      if (last < .5 && m.u >= .5) ev.push({ type: 'bounce' });
      if (m.u >= 1) { p.side = m.t; p.move = null; p.drib = .5;
        if (s.queued && p === off(s)) { const k = s.queued; s.queued = '';
          dribbleMove(s, p.id, k, inputs, ev); } }
    }
    p.x = cl(p.x + dx, -7.08, 7.08); p.z = cl(p.z + dz, -1.06, 9.88);
    p.cycle += hypot(dx, dz) * 4.7;
    if (s.phase !== 'loose') {
      const target = p === off(s) ? Math.atan2(p.x, p.z)
        : Math.atan2(p.x - o.x, p.z - o.z);
      p.yaw += Math.atan2(Math.sin(target - p.yaw), Math.cos(target - p.yaw)) *
        (1 - Math.exp(-16 * dt));
    }
  }
  const gap = dist(off(s), def(s));
  if (gap < .81) {
    const nx = (o.x - def(s).x) / (gap || 1),
          nz = gap ? (o.z - def(s).z) / gap : 1,
          force = .81 - gap, amount = def(s).stun > 0 ? .24 : .81;
    o.x += nx * force * amount; o.z += nz * force * amount;
    def(s).x -= nx * force * (1 - amount); def(s).z -= nz * force * (1 - amount);
    for (const p of s.players) { p.x = cl(p.x, -7.08, 7.08); p.z = cl(p.z, -1.06, 9.88); }
  }
  if (s.phase === 'air') airStep(s, dt, ev);
  if (s.phase !== 'loose') updateBall(s, dt);
  swipeContact(s, dt, ev);
  return ev;
}

/* Snapshot: full replicated state (QA inventory incl. wait/shotSide/
 * queued/prev/carry/loose/cycle/follow/fallSide/swipe/aimPoint/touched/
 * move{dur,power,start}). flight.make/block withheld unless reveal. */
function snapshot(s, opts = {}) {
  const snap = JSON.parse(JSON.stringify({
    tick: s.tick, phase: s.phase, clock: s.clock, elapsed: s.elapsed,
    hold: s.hold, aim: s.aim, shotSide: s.shotSide, wait: s.wait,
    chain: s.chain, chainTime: s.chainTime, prev: s.prev, queued: s.queued,
    offId: s.offId, clearNeeded: s.clearNeeded, winnerId: s.winnerId,
    ball: s.ball, prevBall: s.prevBall, carry: s.carry, loose: s.loose,
    flight: s.flight, players: s.players,
    rngState: opts.includeRng ? s.rngState : undefined,
    ai: opts.includeAi ? s.ai : undefined, solo: s.solo,
  }));
  if (snap.flight && !opts.revealOutcome) {
    delete snap.flight.make; delete snap.flight.block;
  }
  return snap;
}
function applySnapshot(s, snap) {
  const keep = { rngState: s.rngState, ai: s.ai };
  Object.assign(s, JSON.parse(JSON.stringify(snap)));
  if (snap.rngState === undefined) s.rngState = keep.rngState;
  if (snap.ai === undefined) s.ai = keep.ai;
  if (s.flight && s.flight.make === undefined) { s.flight.make = false; s.flight.block = false; }
  return s;
}
const cloneState = s => applySnapshot(createState({ seed: 1 }),
  snapshot(s, { revealOutcome: true, includeRng: true, includeAi: true }));

/* Canonical hash for shadow-sim comparison / match log (fairness §4). */
function hashState(s) {
  const r = n => Math.round(n * 1000);
  const parts = [s.tick, s.phase, s.offId, r(s.clock),
    ...s.players.flatMap(p => [p.score, r(p.x), r(p.z), r(p.vx), r(p.vz),
      r(p.jump), r(p.stun), r(p.reaching), p.move ? p.move.k : '-']),
    r(s.ball.x), r(s.ball.y), r(s.ball.z)];
  let h = 0x811c9dc5; const str = parts.join('|');
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

const Sim = { DT, MOVES, MOVE_IDS, NEUTRAL, createState, step, check,
  snapshot, applySnapshot, cloneState, hashState, quality, zone, outside,
  ballAnchorLocal, palmWorld, aiInput, rngNext };
if (typeof module !== 'undefined') module.exports = Sim;
if (typeof window !== 'undefined') window.RimSim = Sim;
