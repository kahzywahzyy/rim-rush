// SIMULATED pad verification for Rim Rush — synthetic Gamepad objects only.
// This is NOT physical DualSense/Xbox testing and proves nothing about real
// hardware, browsers, Bluetooth/USB, or a friend's controller.
//
// Method: extract padSlot/gamepads/pressed/standardize/pickController and the
// pad state declarations VERBATIM from ../index.html at runtime and eval them
// with stubbed cl/abs/navigator/performance/pad. If index.html changes the
// compatibility logic, this script tests the new code (and may fail loudly),
// it never carries a stale hand-copied replica.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, '..', 'index.html'), 'utf8');

function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`function ${name} not found in index.html`);
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`unterminated function ${name}`);
}

const stateDecl = html.match(/let padScan=null[^\n]*\nconst padTrig=\{\};/);
if (!stateDecl) throw new Error('pad state declarations not found in index.html');
const extracted = [
  stateDecl[0],
  extractFunction(html, 'padSlot'),
  extractFunction(html, 'gamepads'),
  extractFunction(html, 'pressed'),
  extractFunction(html, 'standardize'),
  extractFunction(html, 'pickController'),
].join('\n');
for (const marker of ['ry=5', 'axes[9]', 'padCustomMap', '1500'])
  if (!extracted.includes(marker)) throw new Error(`extraction missing marker: ${marker}`);

// Fresh sandbox per case so padTrig hysteresis / padActiveAt never leak.
function sandbox() {
  const env = {
    now: 100000,
    pads: [],
    pad: { index: -1 },
  };
  const factory = new Function(
    'cl', 'abs', 'navigator', 'performance', 'pad',
    `${extracted}
     return {
       standardize, pickController, gamepads, pressed, padSlot,
       setState(s) {
         if ('padScan' in s) padScan = s.padScan;
         if ('padLayout' in s) padLayout = s.padLayout;
         if ('padDead' in s) padDead = s.padDead;
         if ('padCustomMap' in s) padCustomMap = s.padCustomMap;
         if ('padActiveAt' in s) padActiveAt = s.padActiveAt;
       },
       getState: () => ({ padScan, padLayout, padDead, padCustomMap, padActiveAt, padBlocked }),
     };`,
  );
  const api = factory(
    (x, l = 0, h = 1) => Math.min(h, Math.max(l, x)),
    Math.abs,
    { getGamepads: () => env.pads },
    { now: () => env.now },
    env.pad,
  );
  return { env, api };
}

// Synthetic gamepad. pressedIdx: button indices held; values: {idx: analog}.
function makePad({ id, mapping = 'standard', index = 0, axes = [0, 0, 0, 0], pressedIdx = [], values = {}, buttonCount = 17, connected = true }) {
  const buttons = Array.from({ length: buttonCount }, (_, i) => ({
    pressed: pressedIdx.includes(i),
    value: values[i] ?? (pressedIdx.includes(i) ? 1 : 0),
  }));
  return { id, mapping, index, axes, buttons, connected };
}

let pass = 0, fail = 0;
const lines = [];
function check(label, cond, detail = '') {
  if (cond) { pass++; lines.push(`PASS  ${label}`); }
  else { fail++; lines.push(`FAIL  ${label}${detail ? ' — ' + detail : ''}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const glyph = (o) => (o.ps ? 'PlayStation' : 'Xbox');

// 1. DualSense, standard mapping (Chrome/Edge shape).
{
  const { api } = sandbox();
  const o = api.standardize(makePad({
    id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
    axes: [0.1, -0.2, 0.3, -0.4], pressedIdx: [0, 2], values: { 7: 0.8 },
  }));
  check('DualSense standard: name/glyph', o.name === 'DualSense' && glyph(o) === 'PlayStation', `${o.name}/${glyph(o)}`);
  check('DualSense standard: axes passthrough', eq(o.a, [0.1, -0.2, 0.3, -0.4]), JSON.stringify(o.a));
  check('DualSense standard: cross/square/R2, circle off', o.b[0] && o.b[2] && o.b[7] && !o.b[1]);
  check('DualSense standard: cfg dead default 17', o.cfg.dead === 17 && o.cfg.layout === 'Auto');
}

// 2. DualSense raw Sony / Firefox shape: RY axis 5, triggers axes 3/4,
//    face order square/cross/circle, D-pad hat axis 9.
{
  const { api } = sandbox();
  const base = {
    id: '054c-0ce6-Sony Interactive Entertainment DualSense Wireless Controller',
    mapping: '', index: 3,
    // lx, ly, rx, L2axis, R2axis, RY, -, -, -, hat(up=-1)
    axes: [0.11, -0.22, 0.33, 0, -1, -0.55, 0, 0, 0, -1],
  };
  let o = api.standardize(makePad({ ...base, pressedIdx: [0] })); // raw square
  check('DualSense raw: name/glyph', o.name === 'DualSense' && glyph(o) === 'PlayStation');
  check('DualSense raw: RY from axis 5, not trigger axis 3', o.a[3] === -0.55 && eq(o.a.slice(0, 3), [0.11, -0.22, 0.33]), JSON.stringify(o.a));
  check('DualSense raw: raw square -> standardized b[2] only', o.b[2] && !o.b[0] && !o.b[1]);
  check('DualSense raw: L2 axis 3 at 0 engages b[6], R2 at -1 off', o.b[6] && !o.b[7]);
  check('DualSense raw: hat -1 -> D-pad up b[12]', o.b[12] && !o.b[13] && !o.b[14] && !o.b[15]);

  o = api.standardize(makePad({ ...base, pressedIdx: [1], axes: [...base.axes.slice(0, 9), -0.4286] }));
  check('DualSense raw: raw cross -> standardized b[0]', o.b[0] && !o.b[2]);
  check('DualSense raw: hat -0.4286 -> D-pad right b[15]', o.b[15] && !o.b[12]);

  // R2 analog-trigger hysteresis on axis 4: engage >=.35 of travel,
  // hold while >.20, release below. Same index so padTrig state persists.
  const seq = [-1, -0.2, -0.5, -0.7].map((v) => {
    const axes = [...base.axes]; axes[4] = v;
    return api.standardize(makePad({ ...base, axes })).b[7];
  });
  check('DualSense raw: R2 hysteresis off/on/hold/off', eq(seq, [false, true, true, false]), JSON.stringify(seq));
}

// 3. Xbox standard + 4. generic XInput.
{
  const { api } = sandbox();
  let o = api.standardize(makePad({
    id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
    axes: [-0.5, 0.6, -0.7, 0.8], pressedIdx: [0, 1, 2, 3, 5], values: { 7: 0.9 },
  }));
  check('Xbox standard: name/glyph', o.name === 'Xbox' && glyph(o) === 'Xbox', `${o.name}/${glyph(o)}`);
  check('Xbox standard: axes + A/B/X/Y/RB/RT', eq(o.a, [-0.5, 0.6, -0.7, 0.8]) && [0, 1, 2, 3, 5, 7].every((i) => o.b[i]));

  o = api.standardize(makePad({ id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', pressedIdx: [0] }));
  check('Generic XInput: name Xbox 360, Xbox glyphs, A works', o.name === 'Xbox 360' && glyph(o) === 'Xbox' && o.b[0]);
}

// 5. Custom-mapped pad (Map Inputs result applied after standardization).
{
  const { api } = sandbox();
  const g = makePad({
    id: 'Generic USB Gamepad', mapping: '', index: 1,
    axes: [0, 0, 0, 0, -0.4, 0.77, 0.2], pressedIdx: [9],
  });
  api.setState({
    padCustomMap: {
      slot: api.padSlot(g),
      map: {
        a0: { i: 4, base: 0.1, sign: -1 },  // inverted LS-x from axis 4
        a3: { i: 5, base: 0, sign: 1 },     // RS-y from axis 5
        0: { i: 6, base: -1, sign: 1 },     // bottom face from axis 6
        2: { i: 9 },                        // left face from raw button 9
      },
    },
  });
  const o = api.standardize(g);
  check('Custom map: a0 inverted/rebased to 0.5', Math.abs(o.a[0] - 0.5) < 1e-9, String(o.a[0]));
  check('Custom map: a3 from axis 5', o.a[3] === 0.77);
  check('Custom map: axis-button b[0] and raw-button b[2]', o.b[0] && o.b[2]);

  api.setState({ padCustomMap: { slot: 'someone-else|standard', map: { a0: { i: 4, base: 0, sign: 1 } } } });
  check('Custom map: slot mismatch does not apply', api.standardize(g).a[0] === 0);
}

// 6. Second idle / drifting pad: ownership in pickController().
{
  const { env, api } = sandbox();
  const cur = () => makePad({ id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', index: 0, axes: [0.1, 0, 0, 0] });
  const drift = (v, idx = 1) => makePad({ id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', index: idx, axes: [v, 0, 0, 0] });

  env.pad.index = 0; env.pads = [cur(), drift(0.45)];
  api.setState({ padActiveAt: env.now });
  check('Ownership: drifting second pad (0.45) does not steal', api.pickController().g.index === 0);

  env.pads = [makePad({ id: cur().id, index: 0, pressedIdx: [0] }), drift(0.9)];
  check('Ownership: active current pad beats deflecting second pad', api.pickController().g.index === 0);

  env.pads = [cur(), drift(0.9)];
  api.setState({ padActiveAt: env.now - 1000 });
  check('Ownership: second pad blocked inside 1500ms guard', api.pickController().g.index === 0);
  api.setState({ padActiveAt: env.now - 2000 });
  check('Ownership: deliberate second pad takes over after guard', api.pickController().g.index === 1);

  env.pad.index = -1; env.pads = [cur(), drift(0.45)];
  check('Ownership: no current pad -> >0.4 fallback picks drifting pad (flagged)', api.pickController().g.index === 1);
  env.pads = [cur(), drift(0.35)];
  check('Ownership: no current pad, mild drift -> first pad', api.pickController().g.index === 0);

  env.pad.index = 0; env.pads = [cur(), drift(0.9)];
  api.setState({ padScan: { index: 1 } });
  check('Ownership: mapping scan pins scanned pad', api.pickController().g.index === 1);
  api.setState({ padScan: null });

  env.pads = [makePad({ id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', index: 0, connected: false }), drift(0.1)];
  check('Ownership: disconnected pad filtered out', api.gamepads().length === 1 && api.pickController().g.index === 1);
}

// 7. Thresholds, clamping, layout override (standard mapping only).
{
  const { api } = sandbox();
  check('pressed(): 0.35 off, 0.36 on, pressed flag on',
    !api.pressed({ pressed: false, value: 0.35 }) && api.pressed({ pressed: false, value: 0.36 }) && api.pressed({ pressed: true, value: 0 }));
  const o = api.standardize(makePad({ id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', axes: [1.4, -1.4, NaN, 0.2] }));
  check('Axes clamped to [-1,1], NaN -> 0', eq(o.a, [1, -1, 0, 0.2]), JSON.stringify(o.a));

  api.setState({ padLayout: 'Xbox' });
  const ds = api.standardize(makePad({ id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)' }));
  check('Layout override Xbox: DualSense gets Xbox glyphs, name kept', glyph(ds) === 'Xbox' && ds.name === 'DualSense');
  api.setState({ padLayout: 'Symbols' });
  const xb = api.standardize(makePad({ id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)' }));
  check('Layout override Symbols: Xbox pad gets PS glyphs (name PlayStation)', glyph(xb) === 'PlayStation' && xb.name === 'PlayStation');
}

console.log('SIMULATED pads only — synthetic objects, no physical device tested.');
console.log(lines.join('\n'));
console.log(`\n${pass} passed, ${fail} failed, ${pass + fail} total`);
process.exit(fail ? 1 : 0);
