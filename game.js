import * as T from './assets/vendor/three.module.js';
import {lounge,objects,seats} from './assets/game/lounge.js';
import {loadActor} from './assets/game/actor.js';
import {souvenirs} from './assets/game/souvenirs.js';
import * as G from './assets/game/tasting.js';
import * as Q from './assets/game/graphics.js';
const $=s=>document.querySelector(s),root=document.body,world=$('#world'),touch=matchMedia('(pointer:coarse)').matches||innerWidth<760;
let renderer,scene,camera,room,actor,last=performance.now(),yaw=0,pitch=0,started=false,joystick=null,lookPointer=null,lastLook=null,axis={x:0,y:0},keys=new Set(),seen=new Set(),target=null,game=null,phase='intro',audio=null,timer=0,endingTrack='',matchTrack='WELCOME SHOT';
const audioKey='samlamp.night.audio.v1';
const matchTrackKey='samlamp.night.match-track.v1';
const matchTracks=['WELCOME SHOT','VICE','BLACK MASS','DELIRIUM','BACCHANAL','RECKONING'];
const battleTrackSets=[
 ['WELCOME SHOT','VELVET WAKE','GRIM WAKE'],
 ['VICE','DELIRIUM','MAD WAKE'],
 ['BLACK MASS','BACCHANAL','LAST WAKE'],
 ['DELIRIUM','OMEN','BAD TRIP'],
 ['BACCHANAL','RECKONING','GRIM WAKE'],
 ['RECKONING','VELVET WAKE','MAD WAKE']
];
function nextMatchTrack(){
 let saved=0;try{const n=Number(localStorage.getItem(matchTrackKey));if(Number.isFinite(n))saved=Math.trunc(n)}catch{}
 const index=((saved%matchTracks.length)+matchTracks.length)%matchTracks.length;
 try{localStorage.setItem(matchTrackKey,String(index+1))}catch{}
 return matchTracks[index];
}
let audioPrefs={musicOn:true,sfxOn:true,music:.38,sfx:.55};
try{audioPrefs={...audioPrefs,...JSON.parse(localStorage.getItem(audioKey)||'{}')}}catch{}
audioPrefs.music=Math.max(0,Math.min(1,Number(audioPrefs.music)||0));
audioPrefs.sfx=Math.max(0,Math.min(1,Number(audioPrefs.sfx)||0));
audioPrefs.musicOn=audioPrefs.musicOn!==false;audioPrefs.sfxOn=audioPrefs.sfxOn===true;
const bgmDecks=[new Audio(),new Audio()];
bgmDecks.forEach(a=>{a.preload='none';a.loop=true;a.volume=0});
let bgmIndex=-1,bgmName='',desiredBgm='',bgmUnlocked=false,bgmFadeToken=0;
function saveAudioPrefs(){try{localStorage.setItem(audioKey,JSON.stringify(audioPrefs))}catch{}}
function audioSource(name){return window.musicTracks?.[name]||'assets/game/music/'+encodeURIComponent(name)+'.mp3'}
function playBgm(name){
 desiredBgm=name;
 if(!name||!bgmUnlocked||!audioPrefs.musicOn||document.hidden)return;
 if(bgmIndex>=0&&bgmName===name&&!bgmDecks[bgmIndex].paused)return;
 const token=++bgmFadeToken,oldIndex=bgmIndex,nextIndex=oldIndex===0?1:0;
 const next=bgmDecks[nextIndex],old=oldIndex>=0?bgmDecks[oldIndex]:null,oldVolume=old?.volume||0;
 next.pause();next.src=audioSource(name);next.loop=true;next.currentTime=0;next.volume=0;next.load();
 bgmIndex=nextIndex;bgmName=name;
 const begin=()=>{
   const started=performance.now(),duration=1050;
   const fade=now=>{
     if(token!==bgmFadeToken)return;
     const x=Math.min(1,(now-started)/duration),e=x*x*(3-2*x);
     next.volume=audioPrefs.music*e;
     if(old)old.volume=oldVolume*(1-e);
     if(x<1)requestAnimationFrame(fade);else if(old){old.pause();old.currentTime=0;old.volume=0}
   };
   requestAnimationFrame(fade);
 };
 const result=next.play();
 if(result?.then)result.then(begin).catch(()=>{if(token===bgmFadeToken){next.pause();next.volume=0;bgmIndex=-1;bgmName=''}});else begin();
}
function stopBgm(){
 ++bgmFadeToken;bgmDecks.forEach(a=>{a.pause();a.volume=0});bgmIndex=-1;bgmName='';
}
function unlockBgm(){bgmUnlocked=true;playBgm(desiredBgm||trackForPhase())}
function trackForPhase(){
 if(phase==='intro')return 'PANDEMONIUM';
 if(phase==='explore')return 'LOUNGE';
 if(phase==='welcome'||phase==='opening')return 'DAYDREAM';
 if(phase==='ending')return endingTrack||'GRACE';
 if(phase!=='table'||!game)return 'IDLE';
 const g=game;
 if(g.result?.end==='draw')return 'CONFESSION';
 if(g.result?.end==='win')return g.route===G.lastStop&&g.act?(save.items.length===3?'REVELATION':'ABSOLUTION'):'GRACE';
 if(g.result?.end==='loss')return 'DAMNATION';
 const variants=battleTrackSets[Math.max(0,matchTracks.indexOf(matchTrack))]||battleTrackSets[0];
 return variants[G.musicTier(g)];
}
function syncBgm(){playBgm(trackForPhase())}
function changeBgmVolume(){if(bgmIndex>=0)bgmDecks[bgmIndex].volume=audioPrefs.music}
function setPhase(p){
 phase=p;root.dataset.phase=p;
 mail=false;delete root.dataset.mail;
 $('#end-copy').removeAttribute('aria-label');
 if(p!=='opening')room.door(0,0);
 if(p==='intro')$('#prologue-button').hidden=!G.promised(save);
 for(const id of ['intro','opening','explore','ending'])$('#'+id).hidden=id!==p;
 $('#table').hidden=p!=='table';
 $('#conversation').hidden=p!=='welcome';
 $('#touch-controls').hidden=!touch||p!=='explore';
 syncBgm();
}
function toast(s){const e=$('#toast');e.textContent=s;e.classList.add('show');clearTimeout(timer);timer=setTimeout(()=>e.classList.remove('show'),2100)}
function blip(ok=true){
 if($('#sound').getAttribute('aria-pressed')!=='true')return;
 try{audio??=new AudioContext();const o=audio.createOscillator(),g=audio.createGain();o.type='sine';o.frequency.value=ok?630:255;g.gain.setValueAtTime(.024*audioPrefs.sfx,audio.currentTime);g.gain.exponentialRampToValueAtTime(.0001,audio.currentTime+.14);o.connect(g).connect(audio.destination);o.start();o.stop(audio.currentTime+.15)}catch{}
}
let props,graphics=Q.loadGraphics(),limits,qualityEditor,nextRender=0,frames=0,sampleTime=0;
function makeRenderer(antialias){
 const r=new T.WebGLRenderer({antialias,powerPreference:'high-performance'});
 r.outputColorSpace=T.SRGBColorSpace;r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.08;
 r.domElement.addEventListener('webglcontextrestored',()=>{
   if(r===renderer&&room)applyGraphics(graphics);
 });
 return r;
}
function viewport(){
 return {width:Math.max(1,innerWidth),height:Math.max(1,innerHeight),dpr:devicePixelRatio,touch,maxSide:limits.maxSide};
}
function resizeWorld(){
 const v=viewport(),{ratio,w,h}=Q.resolution(graphics,v);
 const canvas=renderer.domElement;
 if(canvas.width!==w||canvas.height!==h||renderer.getPixelRatio()!==ratio){
   renderer.setDrawingBufferSize(v.width,v.height,ratio);
 }
 nextRender=frames=sampleTime=0;
 qualityEditor?.summary();
}
function releaseRenderer(previous){
 // The WebGL antialias flag is immutable. Drop the old context's GPU
 // allocations and disposal listeners, not the scene or the CPU images.
 // Include temporarily detached portrait and panorama textures too.
 const disposable=new Set([...room.textures,...actor.textures]);
 scene.traverse(node=>{
   if(node.geometry)disposable.add(node.geometry);
   if(node.material){
     disposable.add(node.material);
     if(node.material.map)disposable.add(node.material.map);
   }
   if(node.shadow?.map){node.shadow.dispose();node.shadow.map=null}
 });
 for(const item of disposable)item.dispose();
 previous.dispose();previous.forceContextLoss();
}
function applyGraphics(next){
 if(next.aa!==graphics.aa){
   const previous=renderer;
   renderer=makeRenderer(next.aa);
   world.replaceChildren(renderer.domElement);
   releaseRenderer(previous);
 }
 graphics=next;limits=Q.deviceLimits(renderer);
 resizeWorld();
 room.quality(Q.effective(graphics,limits),renderer);
 const monitor=$('#performance');
 monitor.hidden=!graphics.monitor;monitor.textContent='';
 $('#graphics').title='画质设置 · '+Q.names[Q.presetId(graphics)]+' · G';
}
function graphicsMenu(){
 modal('画质设置','',[]);
 const body=$('#content');
 body.append($('#graphics-template').content.cloneNode(true));
 qualityEditor=Q.editor(body,graphics,viewport,limits);
 const cancel=()=>{$('#panel').close();lock()};
 const apply=button('应用设置',()=>{
   const draft=qualityEditor.read();
   try{applyGraphics(draft)}catch(error){
     console.error(error);
     $('#quality-note').textContent='当前设备无法应用该配置，请降低画质后重试。';return;
   }
   cancel();
   const label=Q.names[Q.presetId(graphics)];
   try{
     localStorage.setItem(Q.storageKey,JSON.stringify(graphics));
     const {width,height}=renderer.domElement;
     toast('画质 · '+label+'　'+width+' × '+height+(graphics.aa&&!limits.aa?'　设备未开启 MSAA':''));
   }catch{toast('画质已应用，但无法保存到本机。')}
 });
 apply.id='apply-graphics';
 $('#options').replaceChildren(apply,button('恢复默认',()=>qualityEditor.reset()),button('取消',cancel));
 $('#graphics-form').onsubmit=e=>e.preventDefault();
 $('#panel').scrollTop=0;
}
async function init(){
 $('#loading').hidden=false;
 renderer=makeRenderer(graphics.aa);world.append(renderer.domElement);
 scene=new T.Scene();scene.background=new T.Color(0x111024);scene.fog=new T.FogExp2(0x101022,.009);
 camera=new T.PerspectiveCamera(touch?53:51,innerWidth/innerHeight,.06,110);camera.rotation.order='YXZ';
 [room,actor]=await Promise.all([lounge(scene),loadActor(scene)]);
 applyGraphics(graphics);
 scene.add(camera);
 props=souvenirs(camera,actor.portrait,G.stops.map(s=>s.name));
 props.stamp(G.stamps(save));
 $('#prologue-button').hidden=!G.promised(save);
 camera.position.set(0,1.62,5.52);camera.rotation.set(-.015,0,0);
 compose();actor.update(camera,0,0,true);room.update(0,seen,true);renderer.render(scene,camera);$('#loading').remove();
 bind();requestAnimationFrame(loop);registerGameCache();
}
function registerGameCache(){
 if(!('serviceWorker' in navigator)||['localhost','127.0.0.1'].includes(location.hostname))return;
 navigator.serviceWorker.register('./game-sw.js',{scope:'./'}).catch(()=>{});
}
let seat=null,motion=null,secondary=null;
const rise={id:'rise',title:'起身'},readTicket={id:'read',title:'翻看车票'},interactables=[...objects,...seats];
function changeSeat(next){
 if(motion||phase!=='explore')return;
 const from=camera.position.clone(),stand=seat?.stand||{pos:from.clone(),yaw,pitch};
 const to=next?new T.Vector3(...next.eye):stand.pos;
 const angle=(next?next.yaw:stand.yaw)-yaw;
 seat=next?{...next,stand}:null;
 motion={from,to,yaw,pitch,delta:Math.atan2(Math.sin(angle),Math.cos(angle)),endPitch:next?next.pitch:stand.pitch,t:0};
 release();interaction(null);
 $('#touch-controls').hidden=true;
 blip();
}
function moveSeat(dt){
 const m=motion;
 m.t=Math.min(1,m.t+dt/.55);
 const k=reduced?1:m.t*m.t*(3-2*m.t);
 camera.position.lerpVectors(m.from,m.to,k);
 camera.position.y+=.105*Math.sin(k*Math.PI);
 yaw=m.yaw+m.delta*k;pitch=T.MathUtils.lerp(m.pitch,m.endPitch,k);
 if(k===1){
   motion=null;clearInput();
   if(seat)yaw=seat.yaw;
   seatUI();
 }
}
function seatUI(){
 root.classList.toggle('seated',!!seat);
 $('#touch-controls').hidden=!touch||!!seat;
 $('#task b').textContent=seat?(seat.booth?'窗边卡座':'吧台高凳')+' · 环视酒馆':'前往吧台，和流萤交谈';
}
function currentFocus(){
 if(!started||phase!=='explore'||motion)return null;
 if(seat){
   const extra=!seat.booth?objects[0]:seat.id==='east'&&!seen.has('letter')?objects.find(o=>o.id==='letter'):readTicket;
   return {o:rise,extra};
 }
 let best=null,bench=null;
 const fx=-Math.sin(yaw),fz=-Math.cos(yaw),here=camera.position;
 for(const o of interactables){
  if(seen.has(o.id))continue;
  const dx=o.x-here.x,dz=o.z-here.z,dist=Math.hypot(dx,dz);if(dist>o.reach)continue;
  const dot=(dx*fx+dz*fz)/(dist||1);
  if(dot<(o.eye ? .56 : .69))continue;
  const score=dist*.25+(1-dot)*3;
  if(o.eye){if(!bench||score<bench.score)bench={o,score}}
  else if(!best||score<best.score)best={o,score};
 }
 if(best&&bench){
  const preferSeat=bench.score<best.score&&best.o.id==='host';
  return preferSeat?{...bench,extra:best.o}:{...best,extra:bench.o};
 }
 return best||bench;
}
function interaction(f){
 target=f;secondary=f?.extra||null;
 const el=$('#action'),alt=$('#secondary');
 if(alt.hidden!==(secondary===null))alt.hidden=secondary===null;
 if(secondary&&$('#secondary span').textContent!==secondary.title)$('#secondary span').textContent=secondary.title;
 if(!f){if(!el.hidden)el.hidden=true;return}
 if(el.hidden||$('#action-text').textContent!==f.o.title)$('#action-text').textContent=f.o.title;
 el.hidden=false;el.classList.toggle('host-action',f.o.id==='host');
}
function walk(dt){
 if(seat||motion)return;
 let f=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0)-axis.y;
 let s=(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0)+axis.x;
 const n=Math.hypot(f,s);if(n>1){f/=n;s/=n}
 const speed=keys.has('ShiftLeft')||keys.has('ShiftRight')?4.25:2.75,fx=-Math.sin(yaw),fz=-Math.cos(yaw),rx=Math.cos(yaw),rz=-Math.sin(yaw);
 const x=camera.position.x+(fx*f+rx*s)*speed*dt,z=camera.position.z+(fz*f+rz*s)*speed*dt;
 if(room.canStand(x,camera.position.z))camera.position.x=x;
 if(room.canStand(camera.position.x,z))camera.position.z=z;
}


function button(text,fn,tip=''){
 const b=document.createElement('button');b.className='choice';b.textContent=text;
 if(tip){const s=document.createElement('small');s.textContent=tip;b.append(s)}
 b.onclick=fn;return b;
}
function clearInput(){
 keys.clear();lookPointer=joystick=null;axis={x:0,y:0};$('#knob').style.transform='';
}
function release(){
 clearInput();
 if(document.pointerLockElement)document.exitPointerLock();
}
function lock(){
 if(!touch&&phase==='explore'&&!seat&&!$('#panel').open){
  try{renderer.domElement.requestPointerLock?.()?.catch(()=>{});}catch{}
 }
}
function explore(reset=false){
 if(!G.promised(save))return;
 started=true;game=null;setPhase('explore');clearInput();
 if(reset){seat=motion=null;camera.position.set(0,1.56,3.93);yaw=0;pitch=-.074;}
 actor.act();room.cups.forEach(c=>{c.move();c.hover(false);c.fill(1);c.reveal(null);});
 $('#found').textContent=seen.size+' / 3';
 $('#zone').textContent='夜航酒馆';$('#zone-sub').textContent='THE NIGHT EXPRESS';
 interaction(null);seatUI();compose();lock();
}
// Keep the v2 storage key; profile() migrates the schema and old unlocked stops.
const key='samlamp.night.embers.v2';
let save;
try{save=G.profile(JSON.parse(localStorage.getItem(key)))}catch{save=G.profile()}
seen=new Set(save.items);
function persist(){
 save.items=[...seen];
 props.stamp(G.stamps(save));
 try{localStorage.setItem(key,JSON.stringify(save))}catch{toast('无法写入本地存储，进度只在这次打开期间保留。')}
}
let supply=0,returnSpot=null,route=save.resume,transition=null;
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmt=n=>n<0?'−'+Math.abs(n):'+'+n;
const range=([l,h])=>l===h?fmt(l):fmt(l)+'~'+fmt(h);
function sit(direct=false){
 if(!G.promised(save))return;
 release();started=true;
 returnSpot=direct?[0,1.56,.13,0,-.064]:[...camera.position.toArray(),yaw,pitch];
 route=save.resume;welcome();
}
function welcome(){
 game=null;transition=null;
 setPhase('welcome');compose();
 const stop=G.stops[route],act=G.chapter(save,route);
 const [name,rule]=stop.acts[act],line=G.greeting(save,route,act);
 actor.act('happy',6,line);
 $('#tag').textContent=stop.name+'　·　'+(act?'下半场':'上半场')+' / '+name;
 $('#words').textContent=line;
 $('#effect').textContent='你 '+(stop.cap+save.rank+2*act+(act&&supply===0?3:0))+' : 流萤 '+(stop.limit+4*act)+'　·　'+rule;
 const teach=!act&&!save.taught&&route===0;
 const action=button(teach?'跟流萤学两轮':'开始对决',()=>begin(teach),teach?'含首局引导':name);
 action.id='start';
 const alt=act?button('更换补给 · '+G.supplies[supply][0],supplies,G.supplies[supply][1]):
  button(teach?'直接开始':'重温首局教学',()=>begin(!teach),teach?'自由出牌':'初灯站');
 $('#choices').replaceChildren(action,alt,button('航线 / 强化杯托',station,'星屑 '+save.dust),button('返回酒馆',leave));
}
function supplies(){
 modal('下一程带什么？','<p>只在本场生效。重试时可以重新选。</p>',
 G.supplies.map(([name,info],i)=>[name+' · '+info,()=>{supply=i;welcome()}]));
}
function station(){
 const actions=G.stops.flatMap((s,i)=>i<=save.stage?[[s.name,()=>{route=i;supply=0;welcome()}]]:[]);
 if(save.rank<3&&save.dust>=3)actions.push(['强化杯托 · 3 星屑',()=>{if(G.upgrade(save)){persist();welcome();station()}}]);
 modal('夜航车票',G.stops.map((s,i)=>{
   const act=G.chapter(save,i),state=i>save.stage?'未开放':act?'待赴约':save.cleared.includes(i)?'已抵达':'上半场';
   return '<p><b>'+s.name+'　·　'+state+'</b><br>'+s.acts.map(([name],j)=>j===act&&i<=save.stage?'<b>'+name+'</b>':name).join('　→　')+'</p>';
 }).join('')+'<p>每站两场。上半场获胜后保留车票，下半场获胜后前往下一站。<br><b>杯托 +'+save.rank+' / 3　·　星屑 '+save.dust+'</b><br>3 星屑永久提高 1 点上限。</p>',actions);
 showTicket();
}
function leave(){
 const [x,y,z,a,b]=returnSpot;
 transition=null;camera.position.set(x,y,z);yaw=a;pitch=b;explore();
}
function begin(guide=false){
 if(!G.promised(save))return;
 route=guide?0:route;
 matchTrack=nextMatchTrack();
 game=G.newTable(save,route,guide,Math.random,supply);game.teaching=guide;
 if(!guide&&!save.taught){save.taught=true;persist()}
 setPhase('table');compose();present();
}
function inspect(alt=false){
 if(!target||phase!=='explore'||motion||$('#panel').open)return;
 const o=alt?secondary:target.o;
 if(!o)return;
 if(o===rise||o.eye){changeSeat(o===rise?null:o);return}
 if(o===readTicket)return travelLog();
 if(o.id==='host'){sit();return;}
 const clue=G.clues[o.id];seen.add(o.id);interaction(null);persist();
 $('#found').textContent=seen.size+' / 3';
 if(!seat)$('#task b').textContent=seen.size===3?'纪念物已集齐，去吧台见流萤吧。':'前往吧台，和流萤交谈';
 modal(clue.name,'<p>'+clue.body+'</p><p>'+memory(o.id)+'</p><p><b>永久生效　·　'+clue.bonus+'</b></p>',[['收进口袋，继续探索']]);
 blip();
}
function say(line,expression='idle',length=3.2){
 $('#bubble').textContent=line;actor.act(expression,length,line);
}
function present(){
 room.cups.forEach(c=>c.fill(1));
 drawTable();say(game.intent[3],game.intent[0]==='invite'?'happy':'focus');
}
function burst(s,good=true){
 const e=$('#burst');e.textContent=s;e.classList.remove('pop');void e.offsetWidth;
 e.classList.toggle('warm',!good);e.classList.add('pop');
}
function special(label,id,fn,primary=false){
 const b=document.createElement('button');b.id=id;b.textContent=label;b.className=primary?'primary':'quiet';
 b.onclick=fn;return b;
}
function currentStats(){
 const g=game,busy=transition?.mode==='toast',r=g.result;
 const you=g.you-(busy?r.a:0),her=g.her-(busy?r.b:0);
 function panel(el,name,n,limit,subtitle,change,bonus){
   const level=Math.min(100,100*n/limit);
   el.classList.toggle('danger',limit-n<=5);
   el.innerHTML='<div><b>'+name+'</b><strong>'+n+'<small> / '+limit+'</small></strong></div>'+
    '<div class="meter"><i style="width:'+level+'%"></i></div><p>'+subtitle+'</p><small>'+bonus+'</small>'+
    (change?'<span class="gain">'+fmt(change)+'</span>':'');
 }
 const active=!r||busy;
 const head=active?(g.chain.length?'连打 ×'+g.chain.length+' · ':'')+(g.swapped?'已越轨':you>=14?'越轨就绪':'醉意 14 可越轨'):you>=g.cap?'已触线':'本杯 '+fmt(r.a);
 const sub=active?g.intent[1]+' · '+g.intent[2]:her>=g.limit?'已触线':'本杯 '+fmt(r.b);
 const e=G.effect(g);
 const mine='TP '+(g.skills.length>=2?'已满':Math.min(g.tp,3)+'/3')+' · '+(g.stage==='offer'?'手牌 '+g.hand.length:'杯面 ×'+g.mult+(e.me?' '+fmt(e.me):''));
 panel($('#player'),'你',you,g.cap,head,active?0:r.a,active?mine:'TP '+(g.skills.length>=2?'已满':Math.min(3,g.tp)+'/3')+' · 余量 '+Math.max(0,g.cap-you));
 panel($('#firefly'),'流萤',her,g.limit,sub,active?0:r.b,active?('杯面 ×'+e.times+(e.her?' '+fmt(e.her):'')):'余量 '+Math.max(0,g.limit-her));
}
const icons={
 kindle:'M17 2 Q18 10 11 14 L9 10 Q1 21 10 27 Q15 31 21 28 Q30 21 24 10 L21 15 Q23 9 17 2 Z M16 17 Q8 27 16 28 Q23 27 16 17Z',
 flare:'M16 1L19 12L30 8L22 17L29 26L18 22L14 31L12 21L2 24L9 15L3 7L13 11Z M1 1L6 5 M24 4L29 1',
 steer:'M5 22 L11 13L27 5L20 21L11 24Z M11 24L27 5 M4 6H10M7 3V9M21 27H27M24 24V30',
 aegis:'M16 2 L28 7L26 19Q23 26 16 30Q7 25 6 19L4 7Z M16 8V24 M9 12L23 20 M9 20L23 12',
 wake:'M5 17Q11 6 19 8Q26 10 24 14 Q23 19 18 19Q14 18 17 15 M4 24Q17 25 26 21 M6 28Q21 30 28 24 M8 6H14M11 3V9',
 tide:'M2 15Q9 16 13 8T28 9Q22 6 21 13T10 21 M3 23Q9 20 14 24T29 22 M5 28H23'
};
function drawHand(){
 const g=game,hand=$('#hand');
 hand.hidden=g.stage!=='play'||!!transition;
 hand.replaceChildren();
 if(hand.hidden)return;
 for(const [index,id] of g.hand.entries()){
   const c=G.cards[id],b=document.createElement('button'),reason=G.reason(g,id);
   const info=id==='aegis'?'自己本杯 −'+g.shield:c.info;
   b.className='card '+c.type;b.dataset.card=id;
   b.title=reason||info;b.disabled=!!reason;
   b.setAttribute('aria-label',c.name+'，'+(c.need?'醉意至少 '+c.need:'无门槛')+'，'+info+(reason?'，'+reason:''));
   b.innerHTML='<span class="gate">'+(c.need?'≥'+c.need:'自由')+'</span>'+
    '<svg viewBox="0 0 32 32"><path d="'+icons[id]+'"/></svg>'+
    '<strong>'+c.name+'</strong><small>'+info+'</small>';
   b.classList.toggle('locked',g.you<c.need);
   b.onclick=()=>useCard(index);hand.append(b);
 }
}
function drawCups(){
 const g=game;
 $('#targets').replaceChildren();
 room.cups.forEach((cup,i)=>{
   const b=document.createElement('button'),d=g.stock[i],r=g.result,held=i===1&&g.reserve;
   const visible=g.stage!=='play'||held;
   const assigned=i===g.assigned,select=G.canPick(g,i)&&!transition;
   b.className='cup';b.dataset.slot=i;b.disabled=!select;
   const her=assigned||g.pending||r&&r.j===i;
   const text=r&&i!==r.k?'空杯':visible?d.name+' '+fmt(d.power):String(i+1);
   let tag='',sub='';
   if(r){
     tag=i===r.i?'你 '+fmt(r.a):i===r.j?'流萤 '+fmt(r.b):'余杯';
   }else if(g.crossing){
     const {i:my,j}=g.crossing;
     tag=(i===my?'你':i===j?'流萤':'可换')+' '+fmt(G.delta(g,d,i===j));
   }else if(g.stage==='offer'){
     tag=held?'上轮留杯':'';
     sub='TP +'+d.tp+(d.special?' · '+G.cards[d.special].name:'');
   }else{
     tag=assigned?'已递给流萤':held?'留杯':'';
     const [l,h]=G.possibilities(g,i,her);
     sub=(her?'她 ':'你 ')+range([l,h]);
     if(h>=(her?g.limit-g.her:g.cap-g.you))b.classList.add('risk');
   }
   if(tag)b.dataset.by=tag;
   if(assigned||r&&r.j===i||g.crossing?.j===i)b.classList.add('other');
   b.setAttribute('aria-label',(select?g.pending?'给流萤':'自取':'')+'第 '+(i+1)+' 杯，'+text+' '+tag+' '+sub);
   b.innerHTML='<span>'+text+(sub?'<small>'+sub+'</small>':'')+'</span>';
   b.onclick=()=>choose(i);
   b.onpointerenter=()=>cup.hover(select);b.onpointerleave=()=>cup.hover(false);
   $('#targets').append(b);cup.hover(false);cup.reveal(visible?d.color:null,assigned&&!r);
 });
 placeCups();
}
function placeCups(){
 if(!game||phase!=='table')return;
 camera.updateMatrixWorld();
 room.cups.forEach((cup,i)=>{
   const b=$('#targets').children[i];if(!b)return;
   const p=cup.root.position.clone();p.y=1.084;
   const high=p.clone();high.y+=.27*cup.root.scale.y;
   p.project(camera);high.project(camera);
   const x=(p.x+1)*innerWidth/2,y=(1-p.y)*innerHeight/2,top=(1-high.y)*innerHeight/2;
   b.style.left=x+'px';b.style.top=top+'px';b.style.width=Math.max(54,(y-top)*.89)+'px';b.style.height=Math.max(40,y-top)+'px';
 });
}
function drawTable(){
 const g=game,r=g.result,offer=g.stage==='offer',l=G.lesson(g);
 syncBgm();
 const tray=$('#controls');
 root.dataset.step=transition?.mode||g.stage;
 const [actName,rule]=G.stops[g.route].acts[g.act];
 $('#number').textContent=actName+' · '+g.round+' / '+g.maxRounds;
 $('#perks').textContent=g.skills.map(id=>G.skills[id][0]).join(' · ');
 $('#step').textContent=(transition?(transition.mode==='toast'?'碰杯':'洗杯中'):offer?'选酒单':g.stage==='skill'?'选择天赋':r?'碰杯结算':g.crossing?'临界越轨':g.pending?'为她指定':'出牌 · 自取')+(g.heat?'　全场 +'+g.heat:g.mult>1?'　杯面 ×2':'');
 $('#skip').hidden=!g.guide||!!transition;
 $('#book').hidden=g.guide&&innerWidth<=innerHeight;
 currentStats();drawHand();drawCups();tray.replaceChildren();
 let help='';
 if(!transition){
   if(offer){
     const change=special('换一单 · '+g.rerolls,'renew',()=>{if(G.renew(g)){drawTable();say('这组怎么样？','happy');blip()}});
     change.disabled=g.guide||!g.rerolls;
     tray.append(change,special(g.reserve?'洗两侧的杯':'洗杯开局','lock',startShuffle,true));
     help=rule+(g.reserve?'　·　留杯明放中央':'');
   }else if(g.stage==='skill'){
     help='TP 满 3 · 选一项，本局生效';
     for(const id of g.options){
       const [title,info]=G.skills[id];
       const b=special(title,'skill-'+id,()=>{if(G.learn(g,id)){present();blip();burst(title)}});
       const desc=document.createElement('small');desc.textContent=info;b.append(desc);tray.append(b);
     }
   }else if(r){
     const d=g.stock[r.k];
     help='抽到「'+(r.draws||[r.draw]).map(id=>G.cards[id].name).join('」「')+'」。';
     if(r.end){
       help=(r.timeout?'轮满 · 按醉意比例':'触线')+' · '+({draw:'平局',win:'你赢了',loss:'流萤获胜'})[r.end]+'　'+g.you+' : '+g.her;
       tray.append(special(r.end==='win'&&!g.act&&!g.practice?'收下车票':'查看结算','result-btn',finish,true));
     }else{
       help+=g.tp>=3&&g.skills.length<2?'　下一步：选天赋':'';
       const sell=special('回收 · 1 星屑','sell',()=>nextRound(false));sell.disabled=g.guide;
       tray.append(sell,special('留 '+d.name+' · '+fmt(d.power)+' → '+fmt(G.nextPower(g,d)),'keep',()=>nextRound(true),true));
     }
   }else if(g.crossing){
     const {i,k}=g.crossing;
     const label=d=>{
       const n=Math.max(-g.you,G.delta(g,g.stock[d]));
       return fmt(n)+(n+g.you>=g.cap?' 触线':'');
     };
     help='可换余杯一次。';
     tray.append(special('原杯 '+label(i),'stay',()=>decide(false)),special('换余杯 '+label(k),'swap',()=>decide(true),true));
   }else if(g.pending){
     help='点一杯递给她。';
     if(!g.guide)tray.append(special('取消指定','cancel',()=>{G.cancel(g);drawTable()}));
   }else{
     help=(g.assigned>=0?'已递杯。':'')+'点杯同饮。';
     if(g.stock.some((_,i)=>i!==g.assigned&&G.possibilities(g,i)[1]+g.you>=g.cap))help='有杯可能触线。';
   }
   if(l){
     help=l[1];
     const id=l[0],el=id.startsWith('cup')?$('.cup[data-slot="'+id[3]+'"]'):$('#'+id)||$('[data-card="'+id+'"]');
     if(el)el.classList.add('guide');
   }
 }
 $('#duel-help').textContent=help;
}
function startShuffle(){
 if(transition||!G.shuffle(game))return;
 game.justTaught=false;
 transition={mode:'shuffle',elapsed:0,duration:reduced?.04:.86};
 drawTable();say('','focus');blip();
}
function useCard(index){
 if(transition||phase!=='table')return;
 const g=game,id=g.hand[index];
 if(!G.play(g,index))return;
 const lines={
   kindle:['你居然自己加了火。','alert','醉意 +3'],
   steer:['好，这一杯听你的。','happy','给流萤选杯'],
   flare:['翻倍？那你也得小心。','alert','流萤杯面 ×2'],
   aegis:['原来你留了一手。','focus','抵消 '+g.shield],
   tide:['等等……怎么跑到我这边来了？','alert','你 −3　她 +3'],
   wake:['这道尾焰可真长。','shy','流萤 +'+(g.chain.length>1?4:2)]
 };
 const [line,mood,s]=lines[id];say(line,mood);burst(s,id!=='kindle');blip();drawTable();
}
function choose(i){
 if(phase!=='table'||transition)return;
 const result=G.choose(game,i);
 if(result==='assigned'){
   say(i===1&&game.reserve?'那可是你专门留下的吧？':'好，我就拿这杯。','shy');
   drawTable();blip();
 }else if(result==='crossing'){
   say('等一下……你还能换杯？','alert');drawTable();blip(false);
 }else if(result==='toast')startToast();
}
function decide(swap){
 if(!transition&&G.cross(game,swap))startToast();
}
function startToast(){
   transition={mode:'toast',elapsed:0,duration:reduced?.04:2.15};
   say('','focus',0);drawTable();blip();
}
function nextRound(keep){
 if(transition||!G.advance(game,keep))return;
 if(game.stage==='skill'){say('挑一颗星，许个愿吧。','happy');drawTable()}
 else present();
 blip();
}
function frame(dt){
 const a=transition,g=game;
 a.elapsed+=dt;
 const t=Math.min(1,a.elapsed/a.duration);
 const wave=Math.sin(Math.PI*t),r=g.result;
 const smooth=x=>{x=T.MathUtils.clamp(x,0,1);return x*x*(3-2*x)};
 const sip=smooth((t-.3)/.29)*(1-smooth((t-.77)/.19));
 if(a.mode==='toast'&&!reduced&&t>=.24)actor.drink(sip);
 if(!reduced)room.cups.forEach((c,i)=>{
   const x=c.root.position.x;
   if(a.mode==='shuffle'){
     if(i===1&&g.reserve)return;
     const sz=room.cups[2].root.position.x,angle=t*Math.PI*2;
     c.move(x*(Math.cos(angle)-1)+(i===1?.42*sz*Math.sin(angle):0),wave*.039,(i-1)*.115*Math.sin(angle)+(i===1?.081*wave:0),0);
   }else if(i!==r.k){
     const mine=i===r.i,scale=c.root.scale.x;
     const lift=smooth(t/.28)*(1-smooth((t-.79)/.21));
     const mid=.088*scale;
     const roll=mine?-.09*wave:-.35*sip,tilt=mine?1.05*sip:-.86*sip;
     // Work back from the lip position, accounting for rotation and screen-dependent scale.
     const rim=.264*scale;
     const narrow=innerWidth<=innerHeight;
     const dest=mine?(narrow?.068:.103):-.008+rim*Math.sin(roll);
     const high=mine?(narrow?.094:.115):.405-rim*Math.cos(tilt)*Math.cos(roll);
     const depth=mine?(narrow?.51:.67):-.535-rim*Math.sin(tilt);
     c.fill(1-smooth((t-.52)/.245));
     c.move((T.MathUtils.lerp(mine?mid:-mid,dest,sip)-x)*lift,
       lift*T.MathUtils.lerp(.12,high,sip),depth*sip*lift,tilt,roll);
   }
 });
 if(a.mode==='toast'&&!a.hit&&t>.275){
   a.hit=true;clink();$('#burst').textContent='';
   $('#table').classList.remove('flash');void $('#table').offsetWidth;$('#table').classList.add('flash');
 }
 if(t<1)return;
 room.cups.forEach((c,i)=>{c.move();if(r&&i!==r.k)c.fill(0)});
 transition=null;
 if(a.mode==='shuffle'){
    say(g.intent[3],g.intent[0]==='invite'?'idle':'focus');
 }else{
    if(g.teaching&&!g.guide){g.teaching=false;g.justTaught=true;save.taught=true;persist()}
    if(r.end==='win')say('这次，是你赢了。','shy');
    else if(r.end==='loss')say('先休息一下，别勉强。','happy');
    else if(r.end==='draw')say('我们竟然同时……','alert');
    else if(r.b>=10)say(r.b>=16?'这也在你的计划里吗？':'这杯好烫！你早就想到了？','alert');
    else if(r.swap)say('好险，差点就赢过你了。','wink');
    else if(r.a<=-2)say('咦……你喝的是水？','focus');
    else if(r.a>r.b)say('下一轮，说不定就轮到我了。','wink');
    else say('还没结束呢。','happy');
 }
 drawTable();
}
function clink(){
 if(!audio||$('#sound').getAttribute('aria-pressed')!=='true')return;
 for(const [freq,delay,level] of [[1880,0,.038],[2411,.03,.021],[4253,0,.007]]){
   const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+delay;
   o.frequency.value=freq;g.gain.setValueAtTime(level*audioPrefs.sfx,t);g.gain.exponentialRampToValueAtTime(.00001,t+.65);
   o.connect(g).connect(audio.destination);o.start(t);o.stop(t+.66);
 }
}
function finish(){
 if(transition||!game?.result?.end)return;
 const prize=G.claim(game,save);if(!prize)return;persist();
 const final=prize.clear&&route===G.lastStop;
 endingTrack=prize.name==='dawn'?'REVELATION':prize.name==='loss'?'IDLE':prize.name==='draw'?'CONFESSION':final?'ABSOLUTION':'GRACE';
 const stop=G.stops[route],win=game.result.end==='win';
 let [id,title,copy]=G.endings[prize.name];
 if(game.practice){
   title='温习结束';copy='车票和航线进度没有改变。回到吧台，就能继续原来的旅程。';
 }else if(final){
   [title,copy]=G.passages[route][1];
 }else if(win){
   id='NIGHT EXPRESS　 /　 '+stop.name+' · '+(game.act?'抵达':'半程');
   [title,copy]=G.passages[route][game.act];
 }else if(game.act)copy+=' 下半场车票已保留。';
 setPhase('ending');compose();actor.act(win?'wink':'shy',2.7,copy.match(/「([^」]+)/)?.[1]||'');
 $('#end-id').textContent=id;$('#end-title').textContent=title;$('#end-copy').textContent=copy;
 $('#result').textContent=stop.name+' · '+stop.acts[game.act][0]+'　'+game.you+' : '+game.her+'　·　星屑 +'+prize.dust+'　·　结局 '+save.endings.length+' / 4';
 const again=$('#again');
 again.textContent=game.practice?'返回吧台':prize.stamp?'选补给 · 下半场':prize.clear?(final?'睁开眼睛':'前往 '+G.stops[route+1].name):'再试一次';
 $('#leave').hidden=final;
 again.onclick=()=>{
    if(final&&!mail){
      mail=true;root.dataset.mail='true';compose();
      $('#end-title').textContent=G.endings[prize.name][1];
      $('#end-copy').textContent=G.sendOff(prize.name,save.reply);
      $('#end-copy').setAttribute('aria-label',$('#end-copy').textContent+' 流萤：'+G.replies[save.reply][1]);
      again.textContent='回看航线';$('#leave').hidden=false;blip();
      return;
    }
    if(game.practice){route=save.resume;return welcome()}
    if(!win)return begin();
    if(prize.clear&&!final)route++;
    supply=0;welcome();if(prize.stamp)supplies();else if(final)station();
 };
 $('#leave').onclick=leave;
 const next=$('#next');next.hidden=final;
 next.textContent='航线 / 强化杯托　›';
 next.onclick=()=>{welcome();station()};
}
function modal(title,html,actions){
 release();$('#heading').textContent=title;$('#content').innerHTML=html;
 $('#options').replaceChildren(...actions.map(([name,fn])=>button(name,()=>{$('#panel').close();if(fn)fn();else lock()})));
 if(!$('#panel').open)$('#panel').showModal();
 $('#panel').scrollTop=0;
}
// Each action belongs to a single shot. The only exit is a valid promise on
// the last shot; no timer, keyboard accelerator or old read flag can finish it.
const {introShots}=G;
let beat=0,directEntry=false,mail=false,shotAge=0,ready=false,knocks=0;
function enterGame(direct){
 if(phase!=='intro')return;
 if(!G.promised(save))return prologue(direct);
 if(direct)sit(true);else explore(true);
 unlockBgm();
}
function prologue(direct){
 if(phase!=='intro')return;
 directEntry=direct;beat=0;setPhase('opening');unlockBgm();
 props.stamp(G.stops.map(()=>0));
 showBeat();
}
function showBeat(){
 const step=beat,shot=introShots[step];
 shotAge=0;knocks=0;ready=false;
 compose();actor.act(shot.pose||'idle',7,shot.pose?shot.text:'');
 if(shot.view==='clock')clink();
 const opening=$('#opening'),responses=$('#responses');
 opening.dataset.view=shot.view;
 $('#scene-id').textContent=String(step+1).padStart(2,'0')+'　/　'+shot.label;
 $('#narrator').textContent=shot.text;
 const door=shot.view==='door';
 function next(){
  if(phase!=='opening'||beat!==step||!ready||$('#panel').open)return;
  if(door){
   knock();room.door(0,++knocks);
   if(knocks<3){
    responses.firstChild.firstChild.textContent=knocks===1?'再敲一下':'最后一下';
    responses.firstChild.lastChild.textContent=knocks===1?'◆ ◇ ◇':'◆ ◆ ◇';
    return;
   }
  }else blip();
  beat++;showBeat();
 }
 if(shot.action)responses.replaceChildren(button(shot.action,next,door?'◇ ◇ ◇':'›'));
 else responses.replaceChildren(...Object.entries(G.replies).map(([key,[line]])=>button(line,()=>finishIntro(step,key))));
 for(const b of responses.children)b.disabled=true;
 const cap=$('.opening-caption');cap.classList.remove('arrive');void cap.offsetWidth;cap.classList.add('arrive');
}
function finishIntro(step,reply){
 if(phase!=='opening'||!ready||step!==beat||$('#panel').open||!G.signTicket(save,step,reply))return;
 ready=false;persist();
 if(directEntry)sit(true);else explore(true);
}
function knock(){
 if(!audioPrefs.sfxOn)return;
 try{
  audio??=new AudioContext();
  const at=audio.currentTime;
  for(const [hz,level] of [[185,.15],[390,.067],[830,.024]]){
   const o=audio.createOscillator(),g=audio.createGain();
   o.frequency.setValueAtTime(hz,at);o.frequency.exponentialRampToValueAtTime(hz*.58,at+.12);
   g.gain.setValueAtTime(level*audioPrefs.sfx,at);g.gain.exponentialRampToValueAtTime(.00001,at+.14);
   o.connect(g).connect(audio.destination);o.start(at);o.stop(at+.15);
  }
 }catch{}
}
function entrance(){
 const k=reduced?1:T.MathUtils.smoothstep(shotAge,.26,2.26);
 room.door(reduced?1:T.MathUtils.smoothstep(shotAge,0,1.08),3);
 camera.position.set(0,1.56+.024*Math.sin(k*5*Math.PI),9.54-5.9*k);
 camera.rotation.set(.038-.073*k,0,0,'YXZ');
}
function openingFrame(dt){
 const {view}=introShots[beat];
 shotAge+=dt;
 if(view==='ticket'&&knocks<3&&shotAge>.1+knocks*.325){knock();knocks++}
 if(view==='clock'&&shotAge>.42+knocks){if(knocks<3)blip(false);knocks++}
 if(view==='cross'&&!ready)entrance();
 if((view==='phone'||view==='ticket')&&!ready){
  const delay=view==='ticket'?.68:0;
  props.pose(view,reduced?1:T.MathUtils.smoothstep(shotAge,delay,delay+.48));
 }
 const minTime=view==='ticket'?1.2:view==='clock'?1.1:view==='cross'&&!reduced?2.26:.48;
 if(!ready&&shotAge>=minTime){
  ready=true;
  for(const b of $('#responses').children)b.disabled=false;
 }
}
function travelLog(){
 if(!G.promised(save))return;
 const entries=G.stops.flatMap((stop,i)=>{
   const done=save.cleared.includes(i),half=G.chapter(save,i);
   if(!done&&!half)return [];
   return G.passages[i].slice(0,done?2:1).map(([title,copy])=>{
     return '<p><b>'+stop.name+'　/　'+title+'</b><br>'+copy+'</p>';
   });
 });
 if(save.cleared.includes(G.lastStop)){
   for(const end of ['win','dawn']){
     if(!save.endings.includes(end))continue;
     const reply=save.letters[end]||save.reply;
     entries.push('<p><b>回信　/　'+G.endings[end][1]+'</b><br>'+G.sendOff(end,reply)+'<br>「'+G.replies[reply][1]+'」</p>');
   }
 }
 modal('车票背面','<p>「明天早上，能借我一扇窗吗？」<br>我：'+G.replies[save.reply][0]+'</p>'+
   (entries.join('')||'<p>车票上有五颗空心的星。赢下一场，第一颗星就会亮起一半。</p>'),
   [['合上车票'],['夜航纪念物',journal]]);
 showTicket();
}
function showTicket(){
 props.print.className='ticket-print';props.print.setAttribute('role','img');
 props.print.setAttribute('aria-label',G.stamps(save).map((n,i)=>G.stops[i].name+' '+['未盖印','半颗星','一颗星'][n]).join('，'));
 $('#content').prepend(props.print);
}
function memory(id){
 const seat=save.reply==='seat';
 if(id==='record')return '我认出了那三声。原来，手机里那段录音的后半截，被她悄悄剪掉了。';
 if(id==='scope')return seat?'底片的边角露出半截丝带。跟她系在靠窗那把椅子上的一模一样。':'我照着箭头转过底片。晚霞落回地面，最右边还空着一格。';
 return seat?'我在收件地址旁画了一把小椅子，给靠窗的位置做了个记号。':'我把它夹在车票里。等我醒来，就把第一缕光留在这里。';
}
function journal(){
 const list=objects.slice(1).map(o=>'<p><b>'+G.clues[o.id].name+'</b>　'+(seen.has(o.id)?'已收藏<br>'+G.clues[o.id].body+memory(o.id):o.area)+'<br>'+G.clues[o.id].bonus+'</p>').join('');
 modal('夜航纪念物',list+'<small>面向闪光点靠近互动，永久生效。集齐后赢下破晓港可解锁隐藏结局。<br>已解锁：'+(save.endings.map(id=>G.endings[id][1]).join(' · ')||'暂无结局')+'</small>',[['收好手册'],['车票背面',travelLog],['查看规则',menu]]);
}
function record(){
 const g=game;
 const log=g?.history.filter(r=>!transition||r!==g.result).map((r,i)=>
   '<p><b>第 '+(i+1)+' 轮　'+r.you+' : '+r.her+'</b>　'+(r.swap?'越轨换杯 · ':'')+(r.chain.map(x=>G.cards[x].name).join(' → ')||'不出牌')+'<br>你 · '+r.stock[r.i].name+' '+fmt(r.a)+'　流萤 · '+r.stock[r.j].name+' '+fmt(r.b)+'</p>').reverse().join('');
 const text=g?'<p><b>'+G.stops[g.route].name+' · '+G.stops[g.route].acts[g.act].slice(0,2).join(' · ')+'</b><br>本单：'+g.stock.map(d=>d.name+' '+fmt(d.power)).sort().join('、')+'。<br>本局 '+g.round+' / '+g.maxRounds+' 轮 · 回收 '+g.dust+' 星屑，结束时入账。<br>天赋：'+(g.skills.map(id=>G.skills[id].join(' · ')).join('、')||'暂无')+'</p>':'';
 modal('牌谱与记录',text+'<p>'+G.drinks.map(d=>{
  return '<b>'+d.name+' '+fmt(d.power)+'</b>　TP '+d.tp+' · '+d.draw.map(([id,w])=>G.cards[id].name+w+'%').join(' / ')+(d.special?'，追加「'+G.cards[d.special].name+'」':'');
 }).join('<br>')+'</p><p>醉意是门槛，不消耗。点火立即生效，不能用它直接触线。尾迹首张 +2，接在任意牌后共 +4。超燃只翻倍她的杯面，再算双方其他加减，最低为 0。</p>'+
 (log||''),[['继续'],['玩法说明',menu]]);
}
function menu(){
 const actions=[['继续'],['牌谱与记录',record],['纪念物',journal]];
 if(G.promised(save))actions.push(['车票背面',travelLog]);
 else actions.splice(2,1);
 if(phase==='explore')actions.push(['回到入口',()=>explore(true)]);
 if(phase!=='intro'&&phase!=='opening')actions.push(['标题画面',()=>modal('返回标题？','<p>将结束对局。本局尚未结算的星屑不会保留。</p>',[['取消'],['返回标题',()=>{
   game=null;transition=null;seat=motion=null;root.classList.remove('seated');started=false;actor.act();setPhase('intro');compose();
 }]])]);
 if(game||phase==='welcome')actions.splice(3,0,['离座',()=>modal('要离开吧台吗？','<p>当前对局不会保存。已结算的奖励与收藏仍在。</p>',[['继续'],['确认离座',leave]])]);
 const settings='<div class="audio-settings"><label><span>背景音乐</span><input id="music-volume" type="range" min="0" max="100" value="'+Math.round(audioPrefs.music*100)+'" aria-label="背景音乐音量"></label><label><span>提示音</span><input id="sfx-volume" type="range" min="0" max="100" value="'+Math.round(audioPrefs.sfx*100)+'" aria-label="提示音音量"></label></div>';
 if(phase==='opening')modal('序章 · 设置',settings,[['继续序章']]);
 else modal('夜航手册','<p><b>目标</b>　五站，每站两场。先让流萤达到醉意上限。你先触线就输，同时触线算平局；轮满无人触线，按双方距离各自上限的比例判定。</p>'+
 '<p><b>① 挑单</b>　先看三杯的醉意和 TP。不合适可以换单。洗杯会隐藏新杯，留杯始终明放中间。</p>'+
 '<p><b>② 连打</b>　达到牌面要求就能出牌，醉意不会被扣掉。先看流萤的动作，再决定要不要连打。她也会防守、反击。</p>'+
 '<p><b>③ 碰杯</b>　点杯即自取。只有打出引航后，下一次点杯才是给她。她从剩余杯中选一杯，两人同时结算。杯下是预计增量，红色表示可能触线。</p>'+
 '<p><b>越轨</b>　醉意达到 14 后，每局可在双方选定、三杯揭晓时，将自己的杯与余杯交换一次。流萤的杯不再变动。</p>'+
 '<p><b>④ 留杯</b>　按饮品概率抽牌，空手多补点火，满 5 张替换最左牌（信标为 6 张）。没喝的一杯能留到下轮（−3 至 12），也可回收 1 星屑，正常结束才入账。</p>'+
 '<p><b>⑤ 天赋</b>　每攒满 3 TP，可从三个天赋中选一个，每场最多两项。赢下上半场后自动保存车票，下半场可另选补给。</p>'+
 '<p><b>探索</b>　'+(touch?'左摇杆移动，右侧拖动环视。':'WASD 移动，鼠标环视，E 交互，F 次要动作。M 手册，1 / 2 / 3 点杯。')+' 寻找三处闪光点，或在入座时用星屑强化杯托。</p>'+
 '<small>流萤 · 模型编辑：神帝宇　/　模型版权：miHoYo<br>受邀体验 · 人物为预渲染 2D 画面</small>'+settings,actions);
 const display=button('画质设置',graphicsMenu,Q.names[Q.presetId(graphics)]+'　›');
 display.id='display-menu';$('#content').prepend(display);
 $('#music-volume').oninput=e=>{audioPrefs.music=Number(e.target.value)/100;saveAudioPrefs();changeBgmVolume()};
 $('#sfx-volume').oninput=e=>{audioPrefs.sfx=Number(e.target.value)/100;saveAudioPrefs()};
}

// Compose with the character's eyes and counter as anchors rather than
// cropping a landscape frame on portrait displays.
function compose(){
 const aspect=innerWidth/innerHeight,portrait=aspect<=1;
 camera.aspect=aspect;camera.clearViewOffset();
 const title=phase==='intro'||phase==='ending',close=phase==='welcome'||phase==='opening';
 const spaced=phase==='table',view=phase==='opening'?introShots[beat].view:'';
 const destination=phase==='explore'?save.resume:(phase==='intro'||view)?0:route;
 const sunrise=mail||(phase==='explore'&&save.cleared.includes(G.lastStop)&&destination===G.lastStop);
 room.sky(sunrise?G.lastStop+1:destination);
 if(mail||view&&view!=='host'){
  camera.fov=portrait?72:55;
  if(view==='door'||view==='cross'){
   if(view==='cross')entrance();
   else{camera.position.set(0,1.56,9.54);camera.rotation.set(.038,0,0,'YXZ')}
  }else if(view==='clock'){
   const distance=portrait?Math.max(2.32,1.07/aspect):2.05;
   camera.position.set(0,3.64,distance-5.68);camera.rotation.set(portrait?-.2:-.129,0,0,'YXZ');
  }else{
   camera.position.set(4.55,1.53,1.51);camera.rotation.set(.043,-Math.PI/2,0,'YXZ');
  }
 }else if(phase==='explore'){
  camera.fov=portrait?75:64;camera.rotation.set(pitch,yaw,0,'YXZ');
 }else{
  let h=spaced?(portrait?1.46:1.32):close?(portrait?1.06:.866):portrait?1.3:.98;
  if(portrait&&aspect<.45)h*=.45/aspect;
  camera.position.set(0,spaced?(portrait?1.26:1.246):1.344,-.854);
  const cy=spaced?(portrait?1.23:1.204):close?(portrait?1.326:1.383):portrait?1.235:1.372;
  camera.fov=2*Math.atan(h*.5/1.816)*180/Math.PI;
  camera.rotation.set(Math.atan2(cy-camera.position.y,1.816),0,0,'YXZ');
  if(title&&!portrait)camera.setViewOffset(innerWidth,innerHeight,-.211*innerWidth,0,innerWidth,innerHeight);
 }
 if(game&&spaced)$('#book').hidden=game.guide&&portrait;
 room.cups.forEach(({root},i)=>{
  root.position.x=(i-1)*(portrait?Math.min(.255,aspect*.307):Math.min(.362,aspect*.25));
  root.scale.setScalar(portrait?Math.min(.72,aspect*1.35):.625);
  root.visible=view==='cross'||!close&&!title;
 });
 props.pose(mail?'mail':view,(mail||ready||reduced)?1:0,mail?G.replies[save.reply][1]:'',save.reply==='seat');
 camera.updateProjectionMatrix();camera.updateMatrixWorld();placeCups();
}
function loop(now){
 requestAnimationFrame(loop);
 if(graphics.fps){
   if(now+.5<nextRender)return;
   nextRender=Q.frameDeadline(now,nextRender,graphics.fps);
 }
 const dt=T.MathUtils.clamp((now-last)/1000,0,.105);last=now;
 const t=now/1000;
 if(phase==='explore'&&!$('#panel').open){
  if(motion)moveSeat(dt);else walk(dt);camera.rotation.set(pitch,yaw,0,'YXZ');interaction(currentFocus());
 }
 if(phase==='opening'&&!$('#panel').open)openingFrame(dt);
 if(phase==='opening')room.tick(introShots[beat].view==='clock'?knocks:0);
 else room.tick(G.promised(save)?Math.floor(t)%60:0);
 if(transition&&!$('#panel').open)frame(dt);
 const close=phase!=='explore'&&(phase!=='opening'||introShots[beat].view==='host');
 actor.update(camera,t,dt,close);
 room.update(t,seen,phase!=='explore',close&&!mail);
 renderer.render(scene,camera);
 if(graphics.monitor){
   if(!sampleTime)sampleTime=now;
   else frames++;
   if(now-sampleTime>=600){
     const {width,height}=renderer.domElement;
     $('#performance').textContent=Math.round(frames*1000/(now-sampleTime))+' FPS · '+width+' × '+height;
     sampleTime=now;frames=0;
   }
 }
}
function stickMove(e){
 const r=$('#move-stick').getBoundingClientRect(),dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2,lim=r.width*.34,n=Math.hypot(dx,dy),m=Math.min(1,lim/(n||1));
 axis={x:dx*m/lim,y:dy*m/lim};$('#knob').style.transform='translate('+dx*m+'px,'+dy*m+'px)';
}
function turn(x,y,factor){
 if(motion)return;
 yaw-=x*factor;
 if(seat?.booth)yaw=T.MathUtils.clamp(yaw,seat.yaw-1.85,seat.yaw+1.85);
 pitch=T.MathUtils.clamp(pitch-y*factor,-1.21,1.17);
}
function bind(){
 addEventListener('resize',()=>{resizeWorld();compose();if(transition)frame(0)});
 $('#graphics').onclick=graphicsMenu;
 $('#prologue-button').onclick=()=>prologue(false);
 $('#enter-button').onclick=()=>enterGame(false);
 $('#quick').onclick=()=>enterGame(true);
 $('#action').onclick=()=>inspect();$('#secondary').onclick=()=>inspect(true);$('#journal').onclick=journal;
 $('#music').setAttribute('aria-pressed',String(audioPrefs.musicOn));
 $('#sound').setAttribute('aria-pressed',String(audioPrefs.sfxOn));
 $('#music').onclick=()=>{audioPrefs.musicOn=!audioPrefs.musicOn;saveAudioPrefs();$('#music').setAttribute('aria-pressed',String(audioPrefs.musicOn));if(audioPrefs.musicOn)unlockBgm();else stopBgm();toast(audioPrefs.musicOn?'背景音乐已开启':'背景音乐已关闭')};
 $('#sound').onclick=()=>{audioPrefs.sfxOn=!audioPrefs.sfxOn;saveAudioPrefs();$('#sound').setAttribute('aria-pressed',String(audioPrefs.sfxOn));if(audioPrefs.sfxOn)blip();toast(audioPrefs.sfxOn?'提示音已开启':'提示音已关闭')};
 $('#menu').onclick=menu;$('#book').onclick=record;
 $('#skip').onclick=()=>{if(!game?.guide||transition)return;game.guide=false;game.teaching=false;save.taught=true;persist();drawTable()};
 $('#panel').addEventListener('cancel',()=>{setTimeout(lock,0)});
 $('#panel').addEventListener('close',()=>{if(!$('#panel').open)qualityEditor=null});
 $('#close').onclick=()=>{$('#panel').close();lock()};

 addEventListener('keydown',e=>{
  if($('#panel').open)return;
  if(phase==='explore'&&['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight'].includes(e.code)){keys.add(e.code);e.preventDefault()}
  if(e.repeat)return;
  if(e.code==='KeyG'&&!e.ctrlKey&&!e.altKey&&!e.metaKey){graphicsMenu();return}
  if(phase==='opening'&&e.code==='Escape'){e.preventDefault();return}
  if(phase==='explore'&&(e.code==='KeyE'||e.code==='KeyF'))inspect(e.code==='KeyF');
  if(e.code==='KeyM')menu();
  if(e.code==='Escape'&&game?.pending&&G.cancel(game))drawTable();
  if(e.code==='Space'&&transition){e.preventDefault();transition.elapsed=transition.duration}
  if(['Digit1','Digit2','Digit3'].includes(e.code)&&phase==='table')choose(Number(e.code.slice(-1))-1);
 });
 addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',clearInput);
 document.addEventListener('visibilitychange',()=>{nextRender=frames=sampleTime=0});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)bgmDecks.forEach(a=>a.pause());else if(bgmUnlocked&&audioPrefs.musicOn)syncBgm()});
 document.addEventListener('mousemove',e=>{if(phase==='explore'&&document.pointerLockElement===renderer.domElement)turn(e.movementX,e.movementY,.0022)});
 world.addEventListener('click',()=>{if(!touch&&phase==='explore'){if(document.pointerLockElement&&target&&!seat)inspect();else if(!document.pointerLockElement)lock()}});
 world.addEventListener('pointerdown',e=>{
   if(phase==='explore'&&!document.pointerLockElement&&(seat||!touch||e.clientX>innerWidth*.31)){
    lookPointer=e.pointerId;lastLook={x:e.clientX,y:e.clientY};renderer.domElement.setPointerCapture(e.pointerId);
   }
 });
 world.addEventListener('pointermove',e=>{
   if(e.pointerId===lookPointer&&phase==='explore'&&lastLook&&!document.pointerLockElement){
    turn(e.clientX-lastLook.x,e.clientY-lastLook.y,.0045);lastLook={x:e.clientX,y:e.clientY};
   }
 });
 world.addEventListener('lostpointercapture',e=>{if(e.pointerId===lookPointer)lookPointer=null});
 const stick=$('#move-stick');
 stick.addEventListener('pointerdown',e=>{joystick=e.pointerId;stick.setPointerCapture(e.pointerId);stickMove(e)});
 stick.addEventListener('pointermove',e=>{if(e.pointerId===joystick)stickMove(e)});
 stick.addEventListener('lostpointercapture',e=>{if(e.pointerId===joystick){joystick=null;axis={x:0,y:0};$('#knob').style.transform=''}});
}
async function boot(){
 const gate=$('#access-gate'),message=$('#gate-message'),login=$('#gate-login'),form=$('#gate-form'),keyInput=$('#gate-key'),submit=$('#gate-submit');
 const enter=()=>{
  gate.hidden=true;root.dataset.phase='intro';
  init().catch(error=>{console.error(error);$('#loading').hidden=false;$('#progress').textContent='酒馆没有加载成功。请刷新页面重试。'});
 };
 // The single-file build is explicitly for local, offline play. Public HTTP(S)
 // builds always require both a valid Samlamp session and a server-side passcode.
 if(location.protocol==='file:'||location.hostname==='localhost'||location.hostname==='127.0.0.1'){
  enter();return;
 }
 try{
  const response=await fetch('/api/auth-me',{credentials:'same-origin',cache:'no-store'});
  if(!response.ok)throw new Error('HTTP '+response.status);
  const state=await response.json();
  if(!state.loggedIn){
   message.textContent='请先登录 Samlamp 账号，再输入体验密钥。';login.hidden=false;return;
  }
  message.textContent='账号已登录。请输入体验密钥。';form.hidden=false;keyInput.focus({preventScroll:true});
 }catch{
  message.textContent='暂时无法连接验证服务，请稍后刷新再试。';login.hidden=false;return;
 }
 form.addEventListener('submit',async event=>{
  event.preventDefault();submit.disabled=true;message.textContent='正在验证…';
  try{
   const response=await fetch('/api/game-access',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:keyInput.value})});
   const result=await response.json().catch(()=>({}));
   if(response.ok&&result.ok){enter();return}
   message.textContent=response.status===401?'请先登录 Samlamp 账号，再回来验证。':response.status===429?'尝试次数过多，请稍后再试。':result.error||'密钥不正确，请检查后重试。';
   if(response.status===401){form.hidden=true;login.hidden=false}
   else keyInput.select();
  }catch{message.textContent='暂时无法连接验证服务，请稍后重试。'}
  finally{submit.disabled=false}
 });
}
boot();
