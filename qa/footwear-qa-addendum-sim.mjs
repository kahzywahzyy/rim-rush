// SIMULATED arithmetic checks for footwear QA addendum vs main 3495639.
// Mirrors formulas extracted from index.html (strideStep roll, rrAdjust
// index math, menuPad axis decode). NOT physical-controller testing.
let pass = 0, fail = 0;
const check = (name, cond, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${detail}`);
  cond ? pass++ : fail++;
};

// 1. Planted roll residue: a.roll = arc*(.43-.85*cos(pi*u))*.66, arc=sin(pi*u)
const roll = u => Math.sin(Math.PI * u) * (.43 - .85 * Math.cos(Math.PI * u)) * .66;
check('roll at touchdown u=1 is ~0 rad', Math.abs(roll(1)) < 1e-9, `roll(1)=${roll(1).toExponential(2)}`);
check('roll at u=0 is 0', roll(0) === 0);
let maxR = 0, maxU = 0;
for (let u = 0; u <= 1; u += .001) if (Math.abs(roll(u)) > Math.abs(maxR)) { maxR = roll(u); maxU = u; }
console.log(`  max |roll| during swing = ${maxR.toFixed(3)} rad (${(maxR * 180 / Math.PI).toFixed(1)} deg) at u=${maxU.toFixed(3)}`);
console.log(`  roll(u=.9)=${roll(.9).toFixed(3)} rad (${(roll(.9)*180/Math.PI).toFixed(1)} deg, late swing, decays to 0 at u=1)`);
check('roll near touchdown (u=.95) < 10 deg', Math.abs(roll(.95)) < .175, `roll(.95)=${roll(.95).toFixed(3)} rad`);

// 2. rrAdjust cycling: a[(a.indexOf(v)+dir+a.length)%a.length]
const adj = (a, v, dir) => a[(a.indexOf(v) + dir + a.length) % a.length];
for (const [name, a] of [['shoe', [0,1,2,3]], ['upper/trim/sole', [0,1,2,3,4,5,6,7]]]) {
  let v = a[0], seen = [v];
  for (let i = 0; i < a.length; i++) { v = adj(a, v, 1); seen.push(v); }
  check(`${name} right-cycle visits all + wraps`, seen.join() === [...a, a[0]].join(), seen.join('>'));
  check(`${name} left from first wraps to last`, adj(a, a[0], -1) === a[a.length - 1]);
}
// Invalid initial value (latent): indexOf=-1
check('invalid value + right -> option 0', adj([0,1,2,3], 99, 1) === 0);
check('invalid value + left -> length-2 (skips last)', adj([0,1,2,3], 99, -1) === 2);

// 3. menuPad axis decode: axis=|lz|>.6?sign(lz):|lx|>.6?2*sign(lx):0; a=axis===rrAxis?0:axis
function menuSim(frames) {
  let rrAxis = 0; const out = [];
  for (const [lx, lz] of frames) {
    const axis = Math.abs(lz) > .6 ? Math.sign(lz) : Math.abs(lx) > .6 ? 2 * Math.sign(lx) : 0;
    out.push(axis === rrAxis ? 0 : axis); rrAxis = axis;
  }
  return out;
}
check('diagonal down-right = vertical only', menuSim([[.9, .9]])[0] === 1);
check('hold LS down 5 frames = one step (no repeat)', menuSim(Array(5).fill([0, .9])).join() === '1,0,0,0,0');
check('roll down->right without recenter fires right', menuSim([[0,.9],[.9,0]]).join() === '1,2');
check('recenter then down again fires', menuSim([[0,.9],[0,0],[0,.9]]).join() === '1,0,1');

// 4. Model-change preset reset (rrAdjust shoe branch)
const presets = [[0,2,0],[1,5,0],[6,4,0],[0,2,0]];
check('shoe 0 and 3 presets identical', presets[0].join() === presets[3].join());
check('all preset values in 0..7', presets.flat().every(v => v >= 0 && v <= 7));

console.log(`\n${pass} passed, ${fail} failed (SIMULATED)`);
process.exit(fail ? 1 : 0);
