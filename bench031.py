from playwright.sync_api import sync_playwright
import pathlib,sys,os
with sync_playwright() as w:
 b=w.chromium.launch(executable_path=os.getenv('CHROME'),args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader'])
 for file in sys.argv[1:]:
  p=b.new_page(viewport=dict(width=800,height=450))
  errors=[]
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.on('console',lambda m:errors.append(m.text[:300]) if m.type=='error' else None)
  p.add_init_script("window.requestAnimationFrame=()=>0")
  p.goto(pathlib.Path(file).resolve().as_uri(),timeout=90000)
  E=p.evaluate
  print(file,E("""()=>{config.music=0; closeHome();startSolo();render(performance.now());return [activeMap,phase,printing]}"""))
  for q in (['Low','High','Ultra'] if E("!!config.graphics") else ['Original']):
   print(q,E("""q=>{
   config.graphics=q;const g=gl.getContext(),xs=[],buf=new Uint8Array(4);
   for(let i=0;i<7;i++){
     const start=performance.now();drawScene();g.readPixels(400,225,1,1,g.RGBA,g.UNSIGNED_BYTE,buf);
     if(i>1)xs.push(Math.round(performance.now()-start));
   }
   return [paper.width,paper.height,xs,g.getError()]}""",q))
  if E('typeof visual031!=="undefined"'):
   print('guest, contacts, menu',E("""()=>{
    const a=packTransforms(objects);frameData={precise:true,transforms:a};
    me.root.position.x+=20;guestDraw(.016);visual031.update();
    const aligned=Math.abs(me.root.position.x-a[10]*.001)<.001;
    const h=visual031.capsules[0];ball.position.copy(h.line.start);visual031.update();
    const touch=h.touch;showHome();openSettings();rrSelect(rrRows().findIndex(o=>o.dataset.key==='graphics'));
    menuPad({15:true},{},0,0);
    return [aligned,touch,config.graphics,rrRows().length,gl.info.programs.filter(p=>p.diagnostics&&!p.diagnostics.runnable).length]}"""))
   assert E('config.graphics==="Low"')
  print('errors',errors[:4]);p.close()
