// Usage: node duotest.js
'use strict';
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm'), assert=require('node:assert/strict');
const game=fs.readFileSync(path.join(__dirname,'RimRush-2v2.html'),'utf8');
const simulation=game.slice(game.indexOf('function duoClaim('),game.indexOf('// @RR/DUO'));
let fixed=0,seed=123;
const rng=()=>fixed===null?((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296):fixed;
const globals={console,Math:Object.assign(Object.create(Math),{random:rng}),cl:(v,l=0,h=1)=>Math.min(h,Math.max(l,v)),mix:(x,y,t)=>x+(y-x)*t};
const sandbox=vm.createContext(globals);
vm.runInContext(simulation,sandbox);
const {duoPass,duoShoot,duoPutback,duoBall,duoMove}=vm.runInContext('({duoPass,duoShoot,duoPutback,duoBall,duoMove})',sandbox);
const player=(x,z)=>({x,z,vx:0,vz:0,yaw:0,jump:0});
function setup(owner=0){
 const players=[player(-2.3,5.7),player(2.3,5.7),player(-5.9,1.5),player(5.9,1.5)];
 const d={players,owner,control:0,ball:{x:players[owner].x,y:1,z:players[owner].z},score:[0,0],air:null,msg:'',t:0};
 return d;
}
const dt=1/90;
function step(d,move=false){
 d.t+=dt;
 if(move)duoMove(d,dt,0,0,false);
 duoBall(d,dt);
 assert.ok(d.owner>=-1&&d.owner<=3,'owner outside player range');
 for(const p of d.players)assert.ok([p.x,p.z,p.vx,p.vz,p.yaw,p.jump].every(Number.isFinite),'invalid player state');
 assert.ok([d.ball.x,d.ball.y,d.ball.z,...d.score].every(Number.isFinite),'invalid ball or score');
}
function until(d,predicate,reason,limit=270,move=false){
 for(let i=0;i<limit&&!predicate(d);i++)step(d,move);
 assert.ok(predicate(d),reason+' '+JSON.stringify({owner:d.owner,control:d.control,air:d.air,msg:d.msg,score:d.score}));
}
let count=0;
function test(name,fn){
 fixed=.01;seed=123;
 try{const detail=fn();console.log('OK',name,detail??'');count++}catch(e){console.error('FAIL',name,e.stack);process.exitCode=1}
}
for(const kind of ['chest','bounce','lob']){
 test(kind+' pass',()=>{
  const d=setup();step(d);duoPass(d,kind);
  assert.equal(d.air?.kind,'pass');assert.equal(d.air.type,kind);assert.equal(d.air.to,1);
  let lo=Infinity,hi=-Infinity;
  for(let i=0;i<180&&d.air;i++){step(d);lo=Math.min(lo,d.ball.y);hi=Math.max(hi,d.ball.y)}
  assert.equal(d.owner,1);assert.equal(d.control,1);
  assert.equal(d.score[0]+d.score[1],0);
  if(kind==='bounce')assert.ok(lo<.35,'bounce pass did not reach floor');
  if(kind==='lob')assert.ok(hi>2.1,'lob trajectory too low');
  return [lo.toFixed(2),hi.toFixed(2)]
 })
}
test('lob to alley-oop',()=>{
 const d=setup();d.players[1]=player(.35,.8);step(d);duoPass(d,'lob');
 assert.equal(d.air?.kind,'pass');step(d);duoShoot(d);
 until(d,()=>d.air?.kind==='dunk','never transitioned to alley-oop');
 until(d,()=>d.score[0]===2,'dunk did not score');
 assert.equal(d.score[1],0);
});
test('contested miss and putback',()=>{
 const d=setup();d.players[0]=player(0,4);d.players[1]=player(0,.95);d.players[2]=player(-.1,3.4);fixed=.999;
 step(d);duoShoot(d);assert.equal(d.air?.kind,'shot');fixed=.5;
 until(d,()=>d.air?.kind==='rebound','no live rebound');
 assert.equal(d.score[0],0);fixed=.01;duoPutback(d,1);
 until(d,()=>d.air?.kind==='putback','missed putback transition');
 until(d,()=>d.score[0]===2,'putback did not score');
});
for(const z of [4.8,7.6]){
 test('field goal at z='+z,()=>{
  const d=setup();d.players[0]=player(0,z);step(d);duoShoot(d);assert.equal(d.air?.kind,'shot');fixed=.5;
  until(d,()=>d.score[0]>0,'score missing');
  for(let i=0;i<90;i++)step(d);
  assert.equal(d.score[0],z<6.75?2:3);assert.equal(d.score[1],0);
 })
}
function live(){
 const d=setup();d.players=[[-1,7],[3,4],[-1,5],[3,2]].map(([x,z])=>player(x,z));d.ball={x:-1,y:1,z:7};
 return d;
}
test('moving receiver',()=>{
 const d=live();for(let i=0;i<35;i++)step(d,true);
 duoPass(d,'chest');until(d,()=>!d.air,'no catch',120,true);assert.equal(d.owner,1);
});
test('bot offense',()=>{
 const d=live();d.owner=2;d.ball={x:-1,y:1,z:5};
 until(d,()=>d.score[1]>0,'no CPU basket',900,true);
 return [d.t.toFixed(2),d.score]
});
test('seeded two minute run',()=>{
 fixed=null;
 const d=live(),kinds={},touch=new Set();
 let last='',same=0;
 for(let tick=0;tick<90*120;tick++){
  if(!d.air&&d.owner===d.control&&tick%45===0){
   if(rng()<.33)duoPass(d,'chest');else duoShoot(d);
  }
  step(d,true);
  if(d.owner>=0)touch.add(d.owner);
  const phase=d.air?.kind??('held_'+d.owner);
  if(phase!==last){kinds[phase]=(kinds[phase]||0)+1;same=0}
  else if(++same>90*9)throw Error('stalled '+phase+' at '+d.t);
  last=phase;
 }
 assert.ok(d.score[0]>0&&d.score[1]>0,'one side failed to progress');
 assert.equal(touch.size,4);
 return {score:d.score,kinds};
});
test('long lob is caught without a dunk',()=>{
 const d=live();step(d);duoPass(d,'lob');duoShoot(d);
 until(d,()=>d.owner===1,'missed long lob');
 assert.equal(d.score[0],0);assert.equal(d.control,1);
});
test('distant putback rejected and nearest player recovers',()=>{
 const d=setup();d.players[0]=player(0,4);d.players[1]=player(0,1.1);fixed=.999;
 step(d);duoShoot(d);fixed=.5;until(d,()=>d.air?.kind==='rebound','missing rebound');
 assert.equal(duoPutback(d,0),false);until(d,()=>d.owner===1,'missing nearest recovery');
 assert.equal(d.score[0],0);
});
console.log(count,'cases passed');
