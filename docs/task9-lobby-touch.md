# Rim Rush — Task 9: Lobby / Touch / Spectator UI implementation

Status: **implementation-ready drop-in module** for the builder. It implements
`lobby-ux.md`, `touch-controls.md`, and the binding spectator deltas in
`spectator.md` (cap 8, relay-only copy, lock court, next-up queue, no mid-game
jump-in). It does **not** implement transport/netcode: the host-authoritative
P2P layer owns rooms, snapshots, ready/rematch state, disconnect grace, and
series accounting, and drives this UI through `render(state)`. User intent
leaves through `onAction(type, payload)`.

## Integration contract

```js
const ui = RimRushUI.mount(document.body, {
  codeLength: 4,                 // lobby-ux §3; set 6 here only if netcode wins that conflict
  onAction(type, payload) { /* playCpu|createRoom|joinRoom|watch|ready|leave|
                               queueNext|lockCourt|rematch|menu|practice */ }
});
ui.render({
  screen: 'menu',                // menu|join|lobby|countdown|game|spectator|gameover|disconnect
  role: 'host',                  // host|guest|spectator|null
  code: 'K7QX', inviteUrl: location.href.split('#')[0] + '#room=K7QX',
  players: [
    {name:'Jonathan', ready:true,  connected:true,  ping:42, score:7, series:2},
    {name:'Marcus',   ready:false, connected:true,  ping:88, score:5, series:1}
  ],
  firstPossession: 0, gameNumber: 3, locked: false,
  spectatorCount: 3, queue: ['Dana','Priya'], queued: false,
  possession: 'offense',         // offense|defense|loose|none (local player's phase)
  countdown: 3,                  // screen=countdown
  disconnect: {name:'Marcus', secondsLeft:42},
  rematch: {mine:false, theirs:true},
  error: '', message: '', relayVerified: true
});
const frame = ui.getTouchFrame(); // {mx,mz,sprint,hands,press:[...]}; press edges consumed
ui.setShotMeter(0.62, [0.72, 0.86]); // value 0..1, green zone; call from existing rAF only
ui.destroy();
```

Rules the builder must keep:

1. **Names are never interpolated into `innerHTML`.** This module builds DOM
   with `createElement`/`textContent` only (qa-netcode XSS finding).
2. Touch emits the same frame shape as keyboard/pad. Press tokens:
   `cross behind between stepback steal block shotStart shotRelease`.
   Map to legacy codes in the input adapter if needed
   (`cross=KeyQ, behind=KeyE, between=KeyF, stepback=KeyR, steal=KeyQ,
   block/shot=Space`); do not add touch-only assists.
3. Relay copy is exact: “Opponent can't see your IP” / spectator
   “Players can't see your IP”, shown only when `relayVerified` is true
   (selected ICE pair relay/relay). Never “anonymous”, never show it in a
   direct-connect opt-in.
4. Spectator screen exposes no touch cluster, no ready/rematch controls.
   Queue fills only from lobby state (netcode enforces; UI only offers it).
5. No new animation loops/timers in this module except the 2 s “Copied”
   label revert. Countdown/disconnect seconds arrive via `render(state)`;
   shot meter updates ride the game's existing rAF via `setShotMeter`.

## Drop-in code (HTML is created by JS; paste CSS + JS into the page)

```html
<style>
#rr-ui{position:fixed;inset:0;z-index:40;pointer-events:none;font-family:Arial,sans-serif;color:#fff}
#rr-ui button{pointer-events:auto;cursor:pointer;border:0;border-radius:10px;background:#101726;color:#fff;font:bold 16px Arial;min-height:48px;padding:10px 16px}
#rr-ui button:hover{background:#30415c}#rr-ui button:focus-visible,#rr-ui input:focus-visible{outline:3px solid #ffad53;outline-offset:2px}
#rr-ui button.primary{background:#57f4f1;color:#101726}#rr-ui button.primary:hover{background:#fff}
#rr-ui button[disabled]{opacity:.45;cursor:default}
.rr-cardwrap{position:absolute;inset:0;display:grid;place-items:center;background:#10162a99;backdrop-filter:blur(5px);pointer-events:auto;padding:12px}
.rr-card{background:#101726;border-radius:20px;width:min(480px,94vw);max-height:96dvh;overflow:auto;padding:28px 32px;box-shadow:0 15px 50px #0004}
.rr-card h1{font:italic 900 36px Impact,'Arial Black',Arial;margin:0 0 8px;letter-spacing:.5px}
.rr-sub{color:#c9d4ea;line-height:1.45;margin:6px 0 14px}.rr-error{color:#ff9a82;font-weight:bold;min-height:1.2em}
.rr-col{display:grid;gap:10px}.rr-row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.rr-name{width:100%;box-sizing:border-box;min-height:48px;border-radius:10px;border:2px solid #ffffff33;background:#0e1729;color:#fff;font:bold 17px Arial;padding:10px 12px}
.rr-slot{display:flex;justify-content:space-between;gap:12px;align-items:center;border:2px solid #ffffff26;border-radius:12px;padding:12px 14px;font-weight:bold}
.rr-slot.cyan{border-color:#57f4f1}.rr-slot.red{border-color:#ff7854}.rr-slot.waiting{opacity:.75}
.rr-dot{display:inline-block;width:11px;height:11px;border-radius:50%;margin-right:8px;background:#8b96aa}
.rr-dot.live{background:#47ff96}.rr-dot.lag{background:#ffb451}.rr-dot.gone{background:#ff7854}
.rr-code{font:900 30px 'Arial Black',Arial;letter-spacing:6px}.rr-link{word-break:break-all;color:#57f4f1;font-size:14px}
.rr-codeboxes{display:flex;gap:10px}.rr-codeboxes input{width:56px;height:64px;text-align:center;font:900 30px 'Arial Black',Arial;text-transform:uppercase;border-radius:12px;border:2px solid #ffffff33;background:#0e1729;color:#fff}
.rr-relay{color:#47ff96;font-weight:bold}.rr-muted{color:#aeb9cf;font-size:14px}
.rr-chip{position:absolute;top:calc(3% + 58px);left:50%;transform:translateX(-50%);background:#101726e8;border-radius:999px;padding:8px 16px;font-weight:900;letter-spacing:1px;pointer-events:none;white-space:nowrap}
.rr-strip{position:absolute;left:50%;bottom:calc(3% + env(safe-area-inset-bottom));transform:translateX(-50%);display:flex;gap:14px;align-items:center;background:#0e1729f5;border-radius:12px;padding:10px 16px;font-weight:bold;max-width:96vw;pointer-events:auto}
.rr-count{position:absolute;inset:0;display:grid;place-items:center;font:italic 900 clamp(90px,22vw,220px) Impact,'Arial Black',Arial;text-shadow:0 6px 24px #000a;pointer-events:none}
.rr-banner{position:absolute;top:16%;left:50%;transform:translateX(-50%);background:#101726ee;border-radius:14px;padding:16px 20px;text-align:center;pointer-events:auto;width:min(440px,92vw)}
/* touch */
#rr-touch{position:absolute;inset:0;pointer-events:none;touch-action:none;-webkit-touch-callout:none}
#rr-joyzone{position:absolute;left:0;bottom:0;width:45%;height:72%;pointer-events:auto;touch-action:none}
#rr-joy{position:absolute;width:120px;height:120px;border:3px solid #ffffff88;border-radius:50%;transform:translate(-50%,-50%);display:none;background:#10172655}
#rr-joy.sprint{border-color:#57f4f1;box-shadow:0 0 0 4px #57f4f155}
#rr-knob{position:absolute;left:50%;top:50%;width:56px;height:56px;border-radius:50%;background:#fff1d6;transform:translate(-50%,-50%)}
.rr-tbtn{position:absolute;pointer-events:auto;touch-action:none;border-radius:50%!important;background:#101726cc!important;border:2px solid #57f4f1!important;color:#fff;font:900 13px Arial!important;padding:0!important;display:grid;place-items:center;text-align:center;transition:transform .06s,opacity .12s}
.rr-tbtn.def{border-color:#ff7854!important}.rr-tbtn.held{transform:scale(.92);background:#30415ccc!important}
.rr-tbtn.off{opacity:.25;pointer-events:none}
#rr-btnP{width:88px;height:88px;right:calc(22px + env(safe-area-inset-right));bottom:calc(24px + env(safe-area-inset-bottom));font-size:16px!important}
#rr-btnA{width:60px;height:60px;right:calc(104px + env(safe-area-inset-right));bottom:calc(150px + env(safe-area-inset-bottom))}
#rr-btnB{width:60px;height:60px;right:calc(28px + env(safe-area-inset-right));bottom:calc(142px + env(safe-area-inset-bottom))}
#rr-btnC{width:60px;height:60px;right:calc(128px + env(safe-area-inset-right));bottom:calc(82px + env(safe-area-inset-bottom))}
#rr-btnD{width:60px;height:60px;right:calc(122px + env(safe-area-inset-right));bottom:calc(16px + env(safe-area-inset-bottom))}
#rr-arc{position:absolute;right:calc(104px + env(safe-area-inset-right));bottom:calc(24px + env(safe-area-inset-bottom));width:18px;height:88px;border-radius:9px;background:#141b2bcc;border:2px solid #fff;overflow:hidden;display:none}
#rr-arc i{position:absolute;left:0;right:0;bottom:0;height:100%;background:#ffb451;transform-origin:bottom;transform:scaleY(0)}
#rr-arc b{position:absolute;left:0;right:0;background:#47ff96;opacity:.85}
#rr-rotate{position:absolute;inset:0;display:none;place-items:center;background:#10162acc;pointer-events:auto;text-align:center;padding:24px;font:italic 900 30px Impact,'Arial Black',Arial}
body.rr-mirror #rr-joyzone{left:auto;right:0}
body.rr-mirror #rr-btnP{right:auto;left:calc(22px + env(safe-area-inset-left))}
body.rr-mirror #rr-btnA{right:auto;left:calc(104px + env(safe-area-inset-left))}
body.rr-mirror #rr-btnB{right:auto;left:calc(28px + env(safe-area-inset-left))}
body.rr-mirror #rr-btnC{right:auto;left:calc(128px + env(safe-area-inset-left))}
body.rr-mirror #rr-btnD{right:auto;left:calc(122px + env(safe-area-inset-left))}
body.rr-mirror #rr-arc{right:auto;left:calc(104px + env(safe-area-inset-left))}
@media (prefers-reduced-motion:reduce){.rr-tbtn{transition:none}}
@media (max-width:690px){.rr-card{padding:22px 18px}.rr-codeboxes input{width:48px;height:58px}}
</style>
<script>
'use strict';
const RimRushUI=(()=>{ 
const $=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e};
const cleanName=s=>String(s||'').replace(/[<>\u0000-\u001f]/g,'').trim().slice(0,12)||'Player';
function mount(root,opts={}){
  const codeLength=opts.codeLength||4, act=(t,p={})=>opts.onAction&&opts.onAction(t,p);
  const ui=$('div');ui.id='rr-ui';ui.setAttribute('aria-live','polite');root.appendChild(ui);
  let state={screen:'menu',players:[]}, name=localStorage.getItem('rr-name')||'';
  const touch={mx:0,mz:0,sprint:false,hands:false,press:[],joyId:null,ox:0,oy:0,
    rimSince:0,visible:false,mode:localStorage.getItem('rr-touch')||'auto'};
  document.body.classList.toggle('rr-mirror',localStorage.getItem('rr-mirror')==='1');
  const coarse=matchMedia('(pointer:coarse)').matches;
  if(coarse&&touch.mode!=='never')touch.visible=true;

  function button(label,fn,cls){const b=$('button',cls||'',label);b.type='button';b.onclick=fn;return b}
  function nameField(){const i=$('input','rr-name');i.maxLength=12;i.placeholder='Your name';
    i.value=name;i.setAttribute('aria-label','Your name');
    i.oninput=()=>{name=i.value;localStorage.setItem('rr-name',name)};return i}
  function slot(p,i){const d=$('div','rr-slot '+(i?'red':'cyan')+(p?'':' waiting'));
    const left=$('span');const dot=$('span','rr-dot '+(!p?'':!p.connected?'gone':p.ping>150?'lag':'live'));
    left.append(dot,document.createTextNode(p?cleanName(p.name):'Waiting for opponent…'));
    const right=$('span','rr-muted',p?(p.connected?(p.ready?'READY ✓':'…'):'reconnecting…'):'');
    d.append(left,right);return d}
  function relayLine(){if(!state.relayVerified)return null;
    return $('p','rr-relay','🔒 '+(state.role==='spectator'
      ?"Watching via relay — players can't see your IP."
      :"Opponent can't see your IP."))}
  function card(title,sub){const wrap=$('div','rr-cardwrap'),c=$('div','rr-card');
    c.append($('h1','',title));if(sub)c.append($('p','rr-sub',sub));wrap.append(c);ui.append(wrap);return c}

  function renderMenu(){const c=card('RIM RUSH','Sunset Park · First to 11 · 12s clock · clear the arc');
    const col=$('div','rr-col');
    col.append(button('▶ Play vs CPU',()=>act('playCpu',{name:cleanName(name)}),'primary'),
      button('👥 Create online game',()=>act('createRoom',{name:cleanName(name)})),
      button('🔗 Join with code',()=>{state={...state,screen:'join'};render(state)}),
      nameField());
    if(state.message)col.append($('p','rr-sub',state.message));
    c.append(col)}
  function renderJoin(){const c=card(state.code?'JOIN COURT':'JOIN WITH CODE',
      state.code?('Court '+state.code+' · first to 11'):'Enter the room code from your friend');
    const col=$('div','rr-col'),boxes=$('div','rr-codeboxes'),inputs=[];
    for(let i=0;i<codeLength;i++){const inp=$('input');inp.maxLength=1;
      inp.setAttribute('inputmode','text');inp.setAttribute('autocapitalize','characters');
      inp.setAttribute('aria-label','Room code character '+(i+1));
      inp.value=(state.code||'')[i]||'';
      inp.oninput=()=>{inp.value=inp.value.toUpperCase().replace(/[^A-Z0-9]/g,'');
        if(inp.value&&inputs[i+1])inputs[i+1].focus()};
      inp.onpaste=e=>{e.preventDefault();const t=(e.clipboardData.getData('text')||'')
        .toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,codeLength);
        inputs.forEach((x,j)=>x.value=t[j]||'');inputs[Math.min(t.length,codeLength-1)].focus()};
      inputs.push(inp);boxes.append(inp)}
    const code=()=>inputs.map(x=>x.value).join('');
    col.append(boxes,nameField());
    if(state.error)col.append($('p','rr-error',state.error));
    col.append(button('Join game',()=>act('joinRoom',{code:code(),name:cleanName(name)}),'primary'),
      button('Watch instead',()=>act('watch',{code:code(),name:cleanName(name)})),
      button('Play vs CPU',()=>act('playCpu',{name:cleanName(name)})),
      button('Back',()=>act('menu',{})));
    c.append(col);const r=relayLine();if(r)c.append(r)}
  function renderLobby(){const c=card('SUNSET PARK · '+(state.code||''),
      'First to 11 · 12s shot clock'+(state.gameNumber?' · Game '+state.gameNumber:''));
    const col=$('div','rr-col');
    col.append(slot(state.players[0],0),slot(state.players[1],1));
    const s=state.players;if(s[0]&&s[1]&&(s[0].series||s[1].series))
      col.append($('p','rr-muted','Series · '+cleanName(s[0].name)+' '+(s[0].series||0)+
        ' — '+(s[1].series||0)+' '+cleanName(s[1].name)));
    if(state.firstPossession!=null&&s[state.firstPossession])
      col.append($('p','rr-muted',cleanName(s[state.firstPossession].name)+' starts with ball'));
    if(state.inviteUrl){const row=$('div','rr-row');
      row.append($('span','rr-link',state.inviteUrl));
      const copy=button('Copy link',async()=>{try{await navigator.clipboard.writeText(state.inviteUrl);
        copy.textContent='Copied ✓';setTimeout(()=>copy.textContent='Copy link',2000)}catch{}});
      row.append(copy);
      if(navigator.share)row.append(button('Share…',()=>navigator.share(
        {title:'Rim Rush',text:'Join my court: '+(state.code||''),url:state.inviteUrl}).catch(()=>{})));
      col.append(row)}
    if(state.code){const rc=$('p','rr-muted');rc.append(document.createTextNode('Room code '),Object.assign($('span','rr-code'),{textContent:state.code}));col.append(rc)}
    const me=state.role==='guest'?s[1]:s[0];
    const ready=button(me&&me.ready?'READY ✓ (tap to un-ready)':'READY UP',
      ()=>act('ready',{ready:!(me&&me.ready)}),'primary');
    ready.disabled=!s[1]||state.locked&&state.role!=='host';
    col.append(ready);
    if(state.role==='host'){const lock=button(state.locked?'🔒 Court locked':'Lock court',
      ()=>act('lockCourt',{locked:!state.locked}));col.append(lock)}
    if(state.spectatorCount)col.append($('p','rr-muted','👁 '+state.spectatorCount+' watching'+
      (state.queue&&state.queue.length?' · Next up: '+state.queue.map(cleanName).join(', '):'')));
    if(state.error)col.append($('p','rr-error',state.error));
    col.append(button('Leave',()=>act('leave',{})));
    c.append(col);const r=relayLine();if(r)c.append(r)}
  function renderGameOver(){const s=state.players,w=s[0]&&s[1]?(s[0].score>s[1].score?0:1):0;
    const c=card(state.forfeit?'FORFEIT':(cleanName(s[w]&&s[w].name)+' WINS!'),
      'Final · '+s.map(p=>cleanName(p.name)+' '+p.score).join(' — ')+
      ' · Series '+s.map(p=>p.series||0).join(' — '));
    const col=$('div','rr-col'),rm=state.rematch||{};
    col.append(button(rm.mine?'Waiting for rematch… (tap to withdraw)':'Rematch',
      ()=>act('rematch',{want:!rm.mine})),'primary');
    if(rm.theirs)col.append($('p','rr-sub','Opponent wants a rematch! 🔥'));
    if(state.spectatorCount)col.append($('p','rr-muted','👁 '+state.spectatorCount+' watching'+
      (state.queue&&state.queue.length?' · Next up: '+state.queue.map(cleanName).join(', '):'')));
    col.append(button('Lobby',()=>act('lobby',{})),button('Menu',()=>act('menu',{})));
    c.append(col)}
  function renderSpectator(){ui.append($('div','rr-chip','SPECTATING'));
    const s=state.players,strip=$('div','rr-strip');
    strip.append($('span','',s.length===2?
      'Watching '+cleanName(s[0].name)+' vs '+cleanName(s[1].name):'Waiting for players…'));
    if(state.spectatorCount)strip.append($('span','','👁 '+state.spectatorCount));
    if(state.queue&&state.queue.length)
      strip.append($('span','rr-muted','Next up: '+state.queue.map(cleanName).join(', ')));
    strip.append(button(state.queued?'Queued ✓':'Queue for next game',
      ()=>act('queueNext',{queued:!state.queued})));
    strip.append(button('Leave',()=>act('leave',{})));
    ui.append(strip);const r=relayLine();
    if(r){r.className='rr-chip';r.style.top='calc(3% + 108px)';ui.append(r)}}
  function renderDisconnect(){const d=state.disconnect||{},b=$('div','rr-banner');
    b.append($('h2','',cleanName(d.name)+' disconnected'),
      $('p','rr-sub','Waiting to reconnect… 0:'+String(Math.max(0,d.secondsLeft||0)).padStart(2,'0')));
    const row=$('div','rr-row');
    row.append(button('Keep waiting',()=>act('keepWaiting',{})),
      button('Claim win',()=>act('claimWin',{})));
    b.append(row);ui.append(b)}

  /* ---- touch layer (built once, relabelled by possession) ---- */
  const touchEl=$('div');touchEl.id='rr-touch';
  const zone=$('div');zone.id='rr-joyzone';
  const joy=$('div');joy.id='rr-joy';const knob=$('div');knob.id='rr-knob';joy.append(knob);
  zone.append(joy);touchEl.append(zone);
  const arc=$('div');arc.id='rr-arc';const arcFill=$('i'),arcGreen=$('b');
  arc.append(arcGreen,arcFill);touchEl.append(arc);
  const slots={};
  for(const id of ['P','A','B','C','D']){const b=$('button','rr-tbtn');b.id='rr-btn'+id;
    b.type='button';slots[id]=b;touchEl.append(b)}
  const rotate=$('div');rotate.id='rr-rotate';rotate.textContent='Turn your phone sideways to play';
  touchEl.append(rotate);ui.append(touchEl);
  const LABELS={offense:{P:['SHOOT','shot'],A:['BEHIND','behind'],B:['CROSS','cross'],
      C:['BETWEEN','between'],D:['STEPBACK','stepback']},
    defense:{P:['BLOCK','block'],A:['HANDS','hands'],B:['STEAL','steal'],C:null,D:null},
    loose:{P:null,A:null,B:null,C:null,D:null},none:{P:null,A:null,B:null,C:null,D:null}};
  function relabel(){const map=LABELS[state.possession]||LABELS.none;
    for(const id of Object.keys(slots)){const b=slots[id],m=map[id];
      b.textContent=m?m[0]:'';b.dataset.action=m?m[1]:'';
      b.classList.toggle('off',!m);b.classList.toggle('def',state.possession==='defense');
      b.setAttribute('aria-label',m?m[0]:'inactive')}}
  for(const b of Object.values(slots)){
    b.addEventListener('pointerdown',e=>{e.preventDefault();showTouch();
      b.setPointerCapture(e.pointerId);b.classList.add('held');
      const a=b.dataset.action;if(!a)return;
      if(a==='hands')touch.hands=true;
      else if(a==='shot')touch.press.push('shotStart');
      else touch.press.push(a);
      if(navigator.vibrate&&localStorage.getItem('rr-haptics')!=='0')navigator.vibrate(8)});
    const release=e=>{b.classList.remove('held');const a=b.dataset.action;
      if(a==='hands')touch.hands=false;
      if(a==='shot')touch.press.push('shotRelease')};
    b.addEventListener('pointerup',release);b.addEventListener('pointercancel',release)}
  zone.addEventListener('pointerdown',e=>{if(touch.joyId!=null)return;showTouch();
    touch.joyId=e.pointerId;touch.ox=e.clientX;touch.oy=e.clientY;
    joy.style.display='block';joy.style.left=e.clientX+'px';joy.style.top=e.clientY+'px';
    zone.setPointerCapture(e.pointerId)});
  zone.addEventListener('pointermove',e=>{if(e.pointerId!==touch.joyId)return;
    const evs=e.getCoalescedEvents?e.getCoalescedEvents():[e],last=evs[evs.length-1];
    let dx=(last.clientX-touch.ox)/52,dy=(last.clientY-touch.oy)/52;
    const mag=Math.hypot(dx,dy);if(mag>1){dx/=mag;dy/=mag}
    const m=Math.min(1,mag),dead=.12,scaled=m<dead?0:(m-dead)/(1-dead);
    touch.mx=m?dx/m*scaled:0;touch.mz=m?dy/m*scaled:0;
    knob.style.transform='translate(calc(-50% + '+(dx*40)+'px),calc(-50% + '+(dy*40)+'px))';
    const now=performance.now();
    if(m>.92){if(!touch.rimSince)touch.rimSince=now;
      if(now-touch.rimSince>=60&&!touch.sprint){touch.sprint=true;joy.classList.add('sprint');
        if(navigator.vibrate&&localStorage.getItem('rr-haptics')!=='0')navigator.vibrate(10)}}
    else{touch.rimSince=0;if(m<.80){touch.sprint=false;joy.classList.remove('sprint')}}});
  const joyEnd=e=>{if(e.pointerId!==touch.joyId)return;touch.joyId=null;
    touch.mx=touch.mz=0;touch.sprint=false;touch.rimSince=0;
    joy.style.display='none';joy.classList.remove('sprint');
    knob.style.transform='translate(-50%,-50%)'};
  zone.addEventListener('pointerup',joyEnd);zone.addEventListener('pointercancel',joyEnd);
  function showTouch(){if(touch.mode!=='never'){touch.visible=true;syncTouch()}}
  function syncTouch(){const playing=['game','countdown'].includes(state.screen)&&state.role!=='spectator';
    touchEl.style.display=touch.visible&&playing?'block':'none';
    const portrait=innerHeight>innerWidth;
    rotate.style.display=touch.visible&&playing&&portrait?'grid':'none';
    arc.style.display=state.possession==='offense'?'block':'none';relabel()}
  addEventListener('touchstart',showTouch,{passive:true});
  addEventListener('keydown',()=>{if(touch.mode==='auto'){touch.visible=false;syncTouch()}});
  addEventListener('resize',syncTouch);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){
    touch.mx=touch.mz=0;touch.sprint=false;touch.hands=false;touch.press.length=0;
    touch.joyId=null;joy.style.display='none';
    for(const b of Object.values(slots))b.classList.remove('held')}});

  function render(next){state={...state,...next};
    for(const e of [...ui.children])if(e!==touchEl)e.remove();
    ({menu:renderMenu,join:renderJoin,lobby:renderLobby,gameover:renderGameOver,
      spectator:renderSpectator,disconnect:renderDisconnect,
      countdown:()=>ui.append($('div','rr-count',String(state.countdown||''))),
      game:()=>{}}[state.screen]||renderMenu)();
    if(state.screen==='game'&&state.spectatorCount)
      ui.append($('div','rr-chip','👁 '+state.spectatorCount));
    syncTouch()}
  render(state);
  return{render,
    getTouchFrame(){const f={mx:touch.mx,mz:touch.mz,sprint:touch.sprint,
      hands:touch.hands,press:touch.press.slice()};touch.press.length=0;return f},
    setShotMeter(v,green){arcFill.style.transform='scaleY('+Math.max(0,Math.min(1,v))+')';
      if(green){arcGreen.style.bottom=(green[0]*100)+'%';
        arcGreen.style.height=((green[1]-green[0])*100)+'%'}},
    setTouchMode(m){touch.mode=m;localStorage.setItem('rr-touch',m);
      touch.visible=m==='always'||(m==='auto'&&coarse);syncTouch()},
    destroy(){ui.remove()}};
}
return{mount,cleanName};
})();
</script>
```

## Acceptance checklist for builder/QA

- [ ] Menu → CPU in one tap; create → code + copy/share link; invite link
      (`#room=CODE` or `?room=CODE`, builder picks one and parses it before
      first render) lands on join card with zero typing required.
- [ ] Wrong/full/locked/started room each render a distinct inline error with
      a next action (retry / watch / CPU); never a dead end.
- [ ] Both-ready starts countdown; un-ready during countdown cancels
      (netcode state drives `screen` back to `lobby`).
- [ ] Online Esc/menu copy states the game keeps running (builder wires the
      existing `#modal`; this module does not pause anything).
- [ ] Disconnect banner counts from netcode state; claim-win/forfeit/series
      labelling owned by netcode, rendered here only.
- [ ] Spectator: cap 8 enforced host-side, 15 Hz snapshots, relay-only,
      lock-court refusal, next-up queue, no jump-in, no emotes.
- [ ] Touch: every keyboard action reachable; joystick + SHOOT hold +
      release-in-green registers 10/10; possession flip mid-press leaves no
      stuck/phantom press; `pointercancel` + backgrounding zero all inputs;
      667×375 and 932×430 landscape keep cluster in safe areas; portrait
      players get rotate prompt, portrait spectators do not.
- [ ] Name `<img onerror>` renders as inert text everywhere (scoreboard,
      slots, strip, queue).
- [ ] Real-device sign-off: Jonathan's phone + a friend joining from the
      shared link. Probe-only is not proof.
