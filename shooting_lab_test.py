"""Headless shooting package tests. Pass an optional HTML file, or use --baseline with unmodified remaster.html."""
import os,sys,json,pathlib
from playwright.sync_api import sync_playwright
base='--baseline' in sys.argv
path=pathlib.Path(next((x for x in sys.argv[1:] if x.endswith('.html')), 'remaster.html' if base else 'RimRush-Lab.html')).resolve()
assert path.is_file(),path
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROME'),args=['--enable-unsafe-swiftshader','--use-angle=swiftshader','--no-sandbox'])
 p=b.new_page(viewport={'width':640,'height':360})
 errors=[]
 p.on("pageerror",lambda e:errors.append(str(e)))
 p.on("console",lambda m:errors.append(m.text[:350]) if m.type=="error" and 'audio/' not in m.text else None)
 p.route('http://**/*',lambda r:r.abort())
 p.route('https://**/*',lambda r:r.abort())
 p.add_init_script("window.requestAnimationFrame=()=>0")
 p.goto(path.as_uri(),timeout=120000)
 print('Loaded',path,errors,flush=True)
 if base:
  p.evaluate('window.equipShotStyle=i=>0; window.selectedShotStyle=()=>0;window.shotStyleNames=()=>["Original"]')
 results=p.evaluate("""base=>{
 const names=shotStyleNames(), rows=[],fail=[];
 function expect(cond,msg){if(!cond)fail.push(msg)}
 expect(names.length===(base?1:26)&&names.length===new Set(names).size,'Expected unique names');
 config.music=config.sfx=0; closeHome();startFreestyle(false);
 const dt=1/90;
 function advance(n){for(let j=0;j<n;j++){oldBall.copy(ball.position);tick+=dt;simulation(dt);if(phase!=='live'&&phase!=='gather')pose(off,0,tick)}}
 const fix=n=>Math.round(n*1000)/1000;
 function finger(objects){return objects.flatMap(o=>[...o.position.toArray(),...o.quaternion.toArray()]).map(fix)}
 const feet=()=>finger(me.legs.map(l=>l.shoe)), hands=()=>finger([me.torso,...me.arms.flatMap(a=>[a.elbow,a.hand])]);
 for(const [kind,start,points] of [['stand',5.3,2],['midi',3.7,2],['deep',6.13,3]]){
 for(let style=base?0:1;style<=(base?0:25);style++){
 const id=style+'-'+kind; equipShotStyle(style); expect(selectedShotStyle()===style,id+' failed equip');
 tick=5;check(me); Object.assign(me,{x:0,z:start,yaw:0,vx:0,vz:0});carry=null;me.drib=.5;pad.turbo=kind!=='stand';
 advance(19);shotStart(pad.turbo?BACK_STEP:0);
 expect(phase==='gather'&&!!me.entry?.sidestep===pad.turbo,id+' incorrect gather');
 let frames=0,foot=[],upper=[];
 while(phase==='gather'&&hold<aim-.005&&frames++<120){
 advance(1);if(frames%8===0){foot.push(...feet());upper.push(...hands())}
 }
 const dist=range(me),releasePose=hands(),releaseBall=ball.position.clone();
 const contact=Math.min(...me.arms.map(a=>a.hand.getWorldPosition(V()).distanceTo(ball.position)));
 const rand=Math.random;
 try{Math.random=()=>.01;release()}finally{Math.random=rand}
 const ctx=flight?.ctx;
 expect(phase==='air'&&flight?.points===points,id+' wrong points '+flight?.points);
 expect(flight?.perfect===true,id+' missed timing');
 expect(packTransforms(objects).every(Number.isFinite)&&foot.every(Number.isFinite)&&upper.every(Number.isFinite),id+' invalid pose');
 expect(flight?.start.distanceTo(releaseBall)<.02,id+' position pop');
 expect(contact<.27,id+' contact '+contact);
 advance(12);const follow=hands();advance(48);const landing=feet();
 for(let i=0;i<100&&phase==='air';i++)advance(1);
 expect(ctx?.scored,id+' missed forced make');
 rows.push({style,kind,dist:fix(dist),points:ctx?.points,scored:ctx?.scored,frames,contact:fix(contact),foot,upper,releasePose,follow,landing});
 }}
 pad.turbo=false;equipShotStyle(0);expect(selectedShotStyle()===0,'failed reset');
 const summary={};
 for(const k of ['stand','midi','deep']){
 const a=rows.filter(r=>r.kind===k),d=a.map(r=>r.dist),contact=a.map(r=>r.contact);
 const distinct=key=>new Set(a.map(r=>JSON.stringify(r[key]))).size;
 summary[k]={count:a.length,scored:a.filter(r=>r.scored).length,distance:[Math.min(...d),Math.max(...d)],contact:[Math.min(...contact),Math.max(...contact)],frames:distinct('frames'),upper:distinct('upper'),feet:distinct('foot'),release:distinct('releasePose'),follow:distinct('follow'),landing:distinct('landing')};
 expect(distinct('upper')===a.length,k+' duplicate upper poses');
 expect(k==='stand'||distinct('foot')===a.length,k+' duplicate footwork');
 expect(distinct('frames')===1&&distinct('dist')===1,k+' fairness');
 }
 return {names,summary,fail};
}""",base)
 print(json.dumps(results,indent=2),errors,flush=True)
 b.close()
 assert not errors and not results['fail']
