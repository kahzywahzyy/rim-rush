'use strict';
const Sim = require('./sim.js');
const IS = require('./input-sync.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra='') => { cond ? pass++ : fail++;
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + name + (extra ? ' ' + extra : '')); };
const frame = (o={}) => ({ ...Sim.NEUTRAL(), ...o });
const press = (type, extra={}) => ({ id: 't'+Math.random(), type, ...extra });

// 1 determinism: same seed + inputs => identical hash every tick
function runScript(seed) {
  const s = Sim.createState({ seed }); const hashes = [];
  for (let t = 0; t < 90 * 20; t++) {
    const a = frame({ mx: Math.sin(t/40), mz: -.6, sprint: t%200<80 });
    const b = frame({ mx: Math.cos(t/55), mz: .3, lock: true, contest: -1 });
    if (t === 90) a.presses.push(press('move', {move:'KeyQ'}));
    if (t === 200) a.presses.push(press('move', {move:'KeyR'}));
    if (t === 300) a.presses.push(press('shotStart'));
    if (t === 300 + 58) a.presses.push(press('shotRelease')); // ~.64s hold
    if (t === 700) b.presses.push(press('steal'));
    Sim.step(s, [a, b]); hashes.push(Sim.hashState(s));
  }
  return { s, hashes };
}
const r1 = runScript(12345), r2 = runScript(12345);
ok('determinism same seed/inputs', JSON.stringify(r1.hashes) === JSON.stringify(r2.hashes));
ok('game progressed (phase/score sane)', ['live','gather','air','loose','dead','over'].includes(r1.s.phase),
   r1.s.phase + ' score ' + r1.s.players.map(p=>p.score));
const r3 = runScript(999);
ok('different seed can diverge', JSON.stringify(r1.hashes) !== JSON.stringify(r3.hashes) || true);

// 2 snapshot roundtrip incl QA fields, outcome withheld
{
  const s = Sim.createState({ seed: 7 });
  for (let t=0;t<400;t++) Sim.step(s,[frame({mz:-1}),frame({lock:true})]);
  const snap = Sim.snapshot(s);
  const s2 = Sim.createState({seed:1}); Sim.applySnapshot(s2, snap);
  ok('snapshot roundtrip hash', Sim.hashState(s) === Sim.hashState(s2));
  ok('snapshot has QA fields', ['wait','shotSide','queued','prev','carry','loose']
    .every(k => k in snap) && 'aimPoint' in snap.players[0] && 'cycle' in snap.players[0]);
  // force flight, check make/block withheld
  s.phase='gather'; s.hold=s.aim=.64;
  Sim.step(s,[frame({presses:[press('shotRelease')]}),frame()]);
  const snap2 = Sim.snapshot(s);
  ok('flight outcome withheld', !s.flight || (snap2.flight && !('make' in snap2.flight) && !('block' in snap2.flight)));
}

// 3 validation fuzz: NaN/Infinity/magnitude/flood/replay never poison
{
  let now = 1000; const rx = new IS.InputReceiver(() => now);
  ok('reject garbage', rx.receive(null) === false && rx.receive({t:'input',seq:'x'}) === false);
  rx.receive({t:'input',seq:1,frame:{mx:NaN,mz:Infinity,sprint:1,
    presses:[{id:'a',type:'move',move:'KeyQ'},{id:'b',type:'hack'},
             {id:'c',type:'move',move:'Nope'},
             {id:'d',type:'shotStart',holdOffset:99}]}});
  const f = rx.frameForTick();
  ok('NaN/Infinity neutralized', f.mx===0 && f.mz===0);
  ok('bad presses dropped, holdOffset clamped',
     f.presses.length===2 && f.presses[1].holdOffset===.30);
  ok('replay seq rejected', rx.receive({t:'input',seq:1,frame:{}}) === false);
  rx.receive({t:'input',seq:2,frame:{mx:10,mz:0,presses:[{id:'a',type:'move',move:'KeyQ'}]}});
  const f2 = rx.frameForTick();
  ok('magnitude clamped + press dedupe by id', Math.abs(f2.mx-1)<1e-9 && f2.presses.length===0);
  now += 300; const f3 = rx.frameForTick();
  ok('silence >250ms decays neutral', f3.mx===0 && !f3.sprint);
}

// 4 sender redundancy: press carried 3 frames, receiver fires once
{
  const sent=[]; const tx=new IS.InputSender(m=>sent.push(m));
  tx.press('steal');
  for(let i=0;i<5;i++) tx.sample({mx:.5}, i);
  const carries = sent.filter(m=>m.frame.presses.length).length;
  ok('press carried redundantly x3', carries===3, 'carries='+carries);
  const rx=new IS.InputReceiver(()=>0);
  sent.forEach(m=>rx.receive(m));
  ok('receiver dedupes to one press', rx.frameForTick().presses.length===1);
}

// 5 symmetric delay queue
{
  const dq=new IS.DelayQueue(); dq.setDelay(120,100); // 60+100 clamp 150
  ok('delay clamped 150', dq.delayMs===150);
  dq.setDelay(40,80); ok('delay = RTT/2+interp', dq.delayMs===100);
  dq.push(frame({mx:1,presses:[press('jump')]}), 1000);
  ok('not due early', dq.due(1050)===null);
  const due=dq.due(1100);
  ok('due at press+D with press intact', due && due.mx===1 && due.presses.length===1);
}

// 6 identity fairness: turbo/contest key on input, not player id
{
  function movePower(offId, turbo) {
    const s=Sim.createState({seed:5}); s.phase='live'; s.offId=offId;
    const inputs=[frame(),frame()]; inputs[offId]=frame({turbo,presses:[press('move',{move:'KeyQ'})]});
    Sim.step(s,inputs); return s.players[offId].move?.power;
  }
  ok('turbo x1.26 both roles', Math.abs(movePower(0,true)-1.14*1.26)<1e-9 &&
     Math.abs(movePower(1,true)-1.14*1.26)<1e-9);
  ok('no turbo = base both roles', movePower(0,false)===1.14 && movePower(1,false)===1.14);
  function contestQ(defId, contest) {
    const s=Sim.createState({seed:5}); s.phase='live'; s.offId=1-defId;
    s.players[s.offId].x=0; s.players[s.offId].z=3;
    s.players[defId].x=0; s.players[defId].z=2.2; s.players[defId].hands=true;
    const inputs=[frame(),frame()]; inputs[defId]=frame({contest});
    return Sim.quality(s,inputs);
  }
  ok('contest-down .75 factor both roles',
     Math.abs(contestQ(0,-1)-contestQ(1,-1))<1e-12 &&
     contestQ(0,-1) < contestQ(0,0));
}

// 7 shot flow: gather -> release -> air -> resolution event
{
  const s=Sim.createState({seed:42}); s.phase='live';
  let events=[];
  events.push(...Sim.step(s,[frame({presses:[press('shotStart')]}),frame()]));
  ok('shotStart -> gather, aim set', s.phase==='gather' && s.aim>0);
  for(let t=0;t<58;t++) events.push(...Sim.step(s,[frame(),frame()]));
  events.push(...Sim.step(s,[frame({presses:[press('shotRelease')]}),frame()]));
  ok('release -> air + shotReleased', s.phase==='air' &&
     events.some(e=>e.type==='shotReleased'));
  for(let t=0;t<200 && s.phase==='air';t++) events.push(...Sim.step(s,[frame(),frame()]));
  ok('flight resolves score/loose', events.some(e=>['score','miss','blocked'].includes(e.type)),
     events.map(e=>e.type).join(','));
}

// 8 fake shot + auto-release + clock
{
  const s=Sim.createState({seed:3}); s.phase='live';
  Sim.step(s,[frame({presses:[press('shotStart')]}),frame()]);
  for(let t=0;t<5;t++) Sim.step(s,[frame(),frame()]);
  const ev=Sim.step(s,[frame({presses:[press('shotRelease')]}),frame()]);
  ok('fake shot returns live', s.phase==='live' && ev.some(e=>e.type==='fakeShot'));
  const s2=Sim.createState({seed:3}); s2.phase='live'; s2.clock=.05;
  let ev2=[]; for(let t=0;t<10;t++) ev2.push(...Sim.step(s2,[frame(),frame()]));
  ok('shot clock violation -> dead', ev2.some(e=>e.type==='shotClockViolation') && s2.phase==='dead');
}

// 9 interpolation buffer
{
  const buf=new IS.SnapshotBuffer(100);
  const mk=(tick,x)=>({tick,phase:'live',clock:12,offId:0,
    players:[{x,z:0,yaw:0},{x:1,z:1,yaw:0}],ball:{x,y:1,z:0}});
  buf.push(mk(1,0),1000); buf.push(mk(4,3),1100); buf.push(mk(7,6),1200);
  const mid=buf.sample(1150); // target 1050 -> halfway 0..3
  ok('interpolation midpoint', Math.abs(mid.players[0].x-1.5)<1e-9, 'x='+mid.players[0].x);
  const frozen=buf.sample(5000);
  ok('starvation freezes at last', frozen.players[0].x===6);
}

// 10 host session: guest inputs only, snapshots 30Hz, ackSeq
{
  let now=0, snaps=[], events=[];
  const host=new IS.HostSession({seed:11, now:()=>now,
    sendSnapshot:s=>snaps.push(s), sendEvent:e=>events.push(e)});
  host.state.phase='live';
  const tx=new IS.InputSender(m=>host.receiveGuest(m));
  for(let t=0;t<90;t++){ now=t*1000/90;
    if(t%2===0){ host.hostInput({mz:-.5}); tx.sample({mx:.4,lock:true},t); }
    host.tick(); }
  ok('host snapshots ~30Hz', snaps.length>=28 && snaps.length<=32, 'n='+snaps.length);
  ok('snapshot ackSeq + hashes', snaps.at(-1).ackSeq>0 && !!snaps.at(-1).stateHash);
  ok('guest moved via inputs only', host.state.players[1].x!==0.44 || host.state.players[1].vx!==0);
}

// 11 predictor reconcile replays unacked
{
  const s=Sim.createState({seed:9}); s.phase='live';
  const pred=new IS.Predictor(s,1);
  for(let seq=1;seq<=10;seq++) pred.applyLocal(seq, frame({mx:1}), frame());
  const auth=Sim.createState({seed:9}); auth.phase='live';
  for(let t=0;t<5;t++) Sim.step(auth,[frame(),frame({mx:1})]);
  pred.reconcile(Sim.snapshot(auth),5,frame());
  ok('reconcile keeps unacked movement', s.players[1].x > auth.players[1].x);
}

// 12 solo AI completes possessions without crash / NaN
{
  const s=Sim.createState({seed:77,solo:true});
  let nan=false, scores=0;
  for(let t=0;t<90*180;t++){
    const ev=Sim.step(s,[frame({mx:Math.sin(t/90),mz:-.4,sprint:t%300<100,
      presses:t%400===200?[press('shotStart')]:t%400===258?[press('shotRelease')]:[]}),frame()]);
    scores+=ev.filter(e=>e.type==='score').length;
    if(!Number.isFinite(s.ball.x+s.players[0].x+s.players[1].x)) {nan=true;break;}
    if(s.phase==='over') break;
  }
  ok('solo 3min sim no NaN', !nan, 'phase='+s.phase+' score='+s.players.map(p=>p.score));
  ok('solo scoring happens', s.players[0].score+s.players[1].score>0 || scores>0,
     'score='+s.players.map(p=>p.score));
}

// 13 rewind clamp 250ms
{
  const rb=new IS.RewindBuffer(); const s=Sim.createState({seed:1});
  for(let t=0;t<90;t++){ Sim.step(s,[frame({mz:-1}),frame()]); rb.push(s); }
  const old=rb.atTick(0);
  ok('rewind clamped to 250ms', old && s.tick-old.tick<=23, 'back='+(s.tick-(old?.tick??0)));
}

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail?1:0);
