import * as T from './assets/vendor/three.module.js';
import {lounge,objects} from './assets/game/lounge.js';
import {loadActor} from './assets/game/actor.js';
import * as G from './assets/game/tasting.js';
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
let audioPrefs={musicOn:true,sfxOn:false,music:.38,sfx:.55};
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
 if(phase==='welcome')return 'DAYDREAM';
 if(phase==='ending')return endingTrack||'GRACE';
 if(phase!=='table'||!game)return 'IDLE';
 const g=game;
 if(g.result?.end==='draw')return 'CONFESSION';
 if(g.result?.end==='win')return g.route===2?(save.items.length===3?'REVELATION':'ABSOLUTION'):'GRACE';
 if(g.result?.end==='loss')return 'DAMNATION';
 const variants=battleTrackSets[Math.max(0,matchTracks.indexOf(matchTrack))]||battleTrackSets[0];
 return variants[G.musicTier(g)];
}
function syncBgm(){playBgm(trackForPhase())}
function changeBgmVolume(){if(bgmIndex>=0)bgmDecks[bgmIndex].volume=audioPrefs.music}
function setPhase(p){
 phase=p;root.dataset.phase=p;
 for(const id of ['intro','explore','ending'])$('#'+id).hidden=id!==p;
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
async function init(){
 $('#loading').hidden=false;
 registerGameCache();
 renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
 renderer.setPixelRatio(Math.min(devicePixelRatio||1,touch?1.2:1.55));renderer.setSize(innerWidth,innerHeight);
 renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;world.append(renderer.domElement);
 scene=new T.Scene();scene.background=new T.Color(0x111024);scene.fog=new T.FogExp2(0x101022,.009);
 camera=new T.PerspectiveCamera(touch?53:51,innerWidth/innerHeight,.06,110);camera.rotation.order='YXZ';
 [room,actor]=await Promise.all([lounge(scene),loadActor(scene)]);
 camera.position.set(0,1.62,5.52);camera.rotation.set(-.015,0,0);
 compose();actor.update(camera,0,0,true);room.update(0,seen,true);renderer.render(scene,camera);$('#loading').remove();
 bind();requestAnimationFrame(loop);
}
function registerGameCache(){
 if(!('serviceWorker' in navigator))return;
 navigator.serviceWorker.register('./game-sw.js',{scope:'./'}).catch(()=>{});
}
function currentFocus(){
 if(!started||phase!=='explore')return null;
 let best=null;const dir=new T.Vector3(-Math.sin(yaw),0,-Math.cos(yaw)),here=camera.position;
 for(const o of objects){
  if(seen.has(o.id))continue;
  const dx=o.x-here.x,dz=o.z-here.z,dist=Math.hypot(dx,dz);if(dist>o.reach)continue;
  const dot=(dx*dir.x+dz*dir.z)/(dist||1),side=Math.abs(dx*dir.z-dz*dir.x)/(dist||1);
  if(dot>.25&&side<.72&&(!best||dist<best.dist))best={o,dist};
 }
 return best;
}
function interaction(f){
 target=f;const el=$('#action');
 if(!f){if(!el.hidden)el.hidden=true;return}
 if(el.hidden||$('#action-text').textContent!==f.o.title)$('#action-text').textContent=f.o.title;el.hidden=false;
 $('#action').classList.toggle('host-action',f.o.id==='host');

}
function walk(dt){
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
 if(!touch&&phase==='explore'&&!$('#panel').open){
  try{renderer.domElement.requestPointerLock?.()?.catch(()=>{});}catch{}
 }
}
function explore(reset=false){
 started=true;game=null;setPhase('explore');clearInput();
 if(reset){camera.position.set(0,1.56,3.93);yaw=0;pitch=-.074;}
 actor.act();room.cups.forEach(c=>{c.move();c.hover(false);c.reveal(null);});
 $('#task b').textContent='前往吧台，和流萤交谈';$('#found').textContent=seen.size+' / 3';
 $('#zone').textContent='夜航酒馆';$('#zone-sub').textContent='THE NIGHT EXPRESS';
 compose();lock();
}
const key='samlamp.night.embers.v2';
let save;
try{save=G.profile(JSON.parse(localStorage.getItem(key)))}catch{save=G.profile()}
seen=new Set(save.items);
function persist(){
 save.items=[...seen];
 try{localStorage.setItem(key,JSON.stringify(save))}catch{toast('无法写入本地存储，进度只在这次打开期间保留。')}
}
let returnSpot=null,route=save.stage,transition=null;
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmt=n=>n<0?'−'+Math.abs(n):'+'+n;
const range=([l,h])=>l===h?fmt(l):fmt(l)+'~'+fmt(h);
function sit(direct=false){
 release();started=true;
 returnSpot=direct?[0,1.56,.13,0,-.064]:[...camera.position.toArray(),yaw,pitch];
 route=save.stage;welcome();
}
function welcome(){
 game=null;transition=null;
 setPhase('welcome');compose();actor.act('happy',3.1);
 const stop=G.stops[route];
 $('#tag').textContent='第 '+(route+1)+' 站　·　'+stop.name;
 $('#words').textContent=stop.line;
 $('#effect').textContent='你 '+(stop.cap+save.rank)+' · 流萤 '+stop.limit+'　先触线者输。';
 const action=button(!save.taught?'跟着流萤打一局':'开始对决',()=>begin(!save.taught),!save.taught?'首局引导':stop.name);
 action.id='start';
 $('#choices').replaceChildren(action,button(!save.taught?'直接开始，不用教我':'重温首局教学',()=>begin(save.taught),!save.taught?'自由出牌':'初灯站'),
 button('选站 / 强化杯托',station,'星屑 '+save.dust),button('离开座位，去酒馆走走。',leave));
}
function station(){
 const actions=G.stops.flatMap((s,i)=>i<=save.stage?[[s.name,()=>{route=i;welcome()}]]:[]);
 if(save.rank<3&&save.dust>=3)actions.push(['强化杯托 · 3 星屑',()=>{if(G.upgrade(save)){persist();welcome();station()}}]);
 modal('选择航站',G.stops.map((s,i)=>'<p><b>'+(i<=save.stage?s.name:'未解锁 · '+s.name)+'</b>　'+(s.cap+save.rank)+' vs '+s.limit+'<br>'+s.rule+'</p>').join('')+
 '<p>获胜解锁下一站。赢一局 +3 星屑，平或输 +1。<br><b>杯托 +'+save.rank+' / 3　·　星屑 '+save.dust+'</b><br>每花 3 星屑永久提高 1 点醉意上限。</p>',actions);
}
function leave(){
 const [x,y,z,a,b]=returnSpot;
 transition=null;camera.position.set(x,y,z);yaw=a;pitch=b;explore();
}
function begin(guide=false){
 route=guide?0:route;
 matchTrack=nextMatchTrack();
 game=G.newTable(save,route,guide);game.teaching=guide;
 if(!guide&&!save.taught){save.taught=true;persist()}
 setPhase('table');compose();present();
}
function inspect(){
 if(!target||phase!=='explore')return;
 const o=target.o;
 if(o.id==='host'){sit();return;}
 const clue=G.clues[o.id];seen.add(o.id);interaction(null);persist();
 $('#found').textContent=seen.size+' / 3';
 $('#task b').textContent=seen.size===3?'纪念物已集齐，去吧台见流萤吧。':'前往吧台，和流萤交谈';
 modal(clue.name,'<p>'+clue.body+'</p><p><b>永久生效　·　'+clue.bonus+'</b></p>',[['收进口袋，继续探索']]);
 blip();
}
function say(line,expression='idle',length=2){
 $('#bubble').textContent=line;actor.act(expression,length);
}
function present(){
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
    (change?'<span class="gain">+'+change+'</span>':'');
 }
 const active=g.stage!=='result'||busy;
 const head=active?(g.chain.length?'连打 ×'+g.chain.length+' · ':'')+(g.swapped?'已越轨':you>=14?'越轨就绪':'醉意 14 可越轨'):you>=g.cap?'已触线':'本杯 '+fmt(r.a);
 const sub=active?g.intent[1]+' · '+g.intent[2]:her>=g.limit?'已触线':'本杯 '+fmt(r.b);
 const e=G.effect(g);
 const mine=g.stage==='offer'?'手牌 '+g.hand.map(c=>G.cards[c].name).join(' / '):e.me?'本杯 '+fmt(e.me):'本杯无加减';
 panel($('#player'),'你',you,g.cap,head,active?0:r.a,active?mine:'余量 '+Math.max(0,g.cap-you));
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
   const text=visible?d.name+' '+fmt(d.power):String(i+1);
   let tag='',sub='';
   if(r){
     tag=i===r.i?'你 '+fmt(r.a):i===r.j?'流萤 '+fmt(r.b):'余杯';
   }else if(g.crossing){
     const {i:my,j}=g.crossing;
     tag=(i===my?'你':i===j?'流萤':'可换')+' '+fmt(G.delta(g,d,i===j));
   }else if(g.stage==='offer'){
     tag=held?'上轮留杯':'';
     sub='抽 '+G.cards[d.card].name;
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
   $('#targets').append(b);cup.hover(false);cup.reveal(visible?d.color:null,assigned||!!r&&i!==r.k);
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
 $('#number').textContent=G.stops[g.route].name+'　/　第 '+g.round+' 轮';
 $('#step').textContent=(transition?(transition.mode==='toast'?'碰杯':'洗杯中'):offer?'选酒单':r?'碰杯结算':g.crossing?'临界越轨':g.pending?'为她指定':'出牌 · 自取')+(g.heat?'　全场 +'+g.heat:'');
 $('#skip').hidden=!g.guide||!!transition;
 $('#book').hidden=g.guide&&innerWidth<=innerHeight;
 currentStats();drawHand();drawCups();tray.replaceChildren();
 let help='';
 if(!transition){
   if(offer){
     const change=special('换一单 · '+g.rerolls,'renew',()=>{if(G.renew(g)){drawTable();say('这组怎么样？','happy');blip()}});
     change.disabled=g.guide||!g.rerolls;
     tray.append(change,special(g.reserve?'洗两侧的杯':'洗杯开局','lock',startShuffle,true));
     help=g.reserve?'留杯明置中间。':'选单，洗杯。';
   }else if(r){
     const d=g.stock[r.k];
     help='抽到「'+(r.draws||[r.draw]).map(id=>G.cards[id].name).join('」「')+'」。';
     if(r.end){
       help=(r.end==='draw'?'同时触线 · 平局':r.end==='win'?'流萤触线 · 你赢了':'你先触线 · 流萤获胜')+'　'+g.you+' : '+g.her;
       tray.append(special('查看结局','result-btn',finish,true));
     }else{
       help+=' 余杯：留存或回收。';
       const sell=special('回收 · 1 星屑','sell',()=>nextRound(false));sell.disabled=g.guide;
       tray.append(sell,special('留 '+d.name+' · '+fmt(d.power)+' → '+fmt(G.nextPower(g,d)),'keep',()=>nextRound(true),true));
     }
   }else if(g.crossing){
     const {i,k}=g.crossing;
     const label=d=>{
       const n=G.delta(g,g.stock[d]);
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
   transition={mode:'toast',elapsed:0,duration:reduced?.04:1.68};
   say('','focus',0);drawTable();blip();
}
function nextRound(keep){
 if(transition||!G.advance(game,keep))return;
 present();blip();
}
function frame(dt){
 const a=transition,g=game;
 a.elapsed+=dt;
 const t=Math.min(1,a.elapsed/a.duration);
 const wave=Math.sin(Math.PI*t),r=g.result;
 const smooth=x=>{x=T.MathUtils.clamp(x,0,1);return x*x*(3-2*x)};
 if(!reduced)room.cups.forEach((c,i)=>{
   if(a.mode==='shuffle'){
     if(i===1&&g.reserve)return;
     const x=c.root.position.x,sz=room.cups[2].root.position.x;
     const angle=t*Math.PI*2;
     c.move(x*(Math.cos(angle)-1)+(i===1?.42*sz*Math.sin(angle):0),wave*.039,(i-1)*.115*Math.sin(angle)+(i===1?.081*wave:0),0);
   }else if(i!==r.k){
     const mine=i===r.i;
     const hold=smooth(t/.36)*(1-smooth((t-.72)/.28));
     const sip=smooth((t-.35)/.24)*(1-smooth((t-.64)/.18));
     const x=c.root.position.x,mid=innerWidth<=innerHeight?.057:.072;
     const dest=mine?mid+(.095-mid)*sip:-mid-(.153-mid)*sip;
     c.move((dest-x)*hold,hold*(mine?.092+.073*sip:.12+.172*sip),hold*(mine?.26*sip:-.43*sip),sip*(mine?.7:-.48), (mine?-.07:.07)*wave);
   }
 });
 if(a.mode==='toast'&&!a.hit&&t>.32){
   actor.act('toast');a.hit=true;
   clink();$('#burst').textContent='';$('#table').classList.remove('flash');void $('#table').offsetWidth;$('#table').classList.add('flash');
 }
 if(t<1)return;
 room.cups.forEach(c=>c.move());
 transition=null;
 if(a.mode==='shuffle'){
    say(g.intent[3],g.intent[0]==='invite'?'idle':'focus');
 }else{
    if(g.teaching&&!g.guide){g.teaching=false;g.justTaught=true;save.taught=true;persist()}
    if(r.end==='win')say('这次，是你赢了。','shy');
    else if(r.end==='loss')say('先休息一下，别勉强。','happy');
    else if(r.end==='draw')say('我们竟然同时……','alert');
    else if(r.b>=10)say(r.b===16?'十六……这也在你的计划里吗？':'这杯好烫！你早就想到了？','alert');
    else if(r.swap)say('好险，差点就赢过你了。','wink');
    else if(r.a===0)say('你那杯，竟然一点都不烫。','focus');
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
 endingTrack=prize.name==='dawn'?'REVELATION':prize.name==='loss'?'IDLE':prize.name==='draw'?'CONFESSION':route===2?'ABSOLUTION':'GRACE';
 const [id,title,copy]=G.endings[prize.name];
 setPhase('ending');compose();actor.act(prize.name==='loss'?'shy':'wink',2.7);
 $('#end-id').textContent=id;$('#end-title').textContent=title;$('#end-copy').textContent=copy;
 $('#result').textContent='第 '+game.round+' 轮　'+game.you+' : '+game.her+'　·　星屑 +'+prize.dust+'　·　结局 '+save.endings.length+' / 4';
 $('#again').onclick=()=>begin();
 $('#leave').onclick=leave;
 const next=$('#next');next.hidden=false;
 const forward=route<save.stage;
 next.textContent=(forward?'前往 '+G.stops[route+1].name:'选择航站 / 强化杯托')+'　›';
 next.onclick=()=>{if(forward)route++;welcome();if(!forward)station()};
}
function modal(title,html,actions){
 release();$('#heading').textContent=title;$('#content').innerHTML=html;
 $('#options').replaceChildren(...actions.map(([name,fn])=>button(name,()=>{$('#panel').close();if(fn)fn();else lock()})));
 if(!$('#panel').open)$('#panel').showModal();
 $('#panel').scrollTop=0;
}
function journal(){
 const list=objects.slice(1).map(o=>'<p><b>'+G.clues[o.id].name+'</b>　'+(seen.has(o.id)?'已收藏':o.area)+'<br>'+G.clues[o.id].bonus+'</p>').join('');
 modal('夜航纪念物',list+'<small>面向闪光点靠近互动，永久生效。集齐后赢下破晓港可解锁隐藏结局。<br>已解锁：'+(save.endings.map(id=>G.endings[id][1]).join(' · ')||'暂无结局')+'</small>',[['收好手册'],['查看规则',menu]]);
}
function record(){
 const g=game;
 const log=g?.history.filter(r=>!transition||r!==g.result).map((r,i)=>
   '<p><b>第 '+(i+1)+' 轮　'+r.you+' : '+r.her+'</b>　'+(r.swap?'越轨换杯 · ':'')+(r.chain.map(x=>G.cards[x].name).join(' → ')||'不出牌')+'<br>你 · '+r.stock[r.i].name+' '+fmt(r.a)+'　流萤 · '+r.stock[r.j].name+' '+fmt(r.b)+'</p>').reverse().join('');
 const text=g?'<p><b>'+G.stops[g.route].name+' · '+G.stops[g.route].rule+'</b><br>本单：'+g.stock.map(d=>d.name+' '+fmt(d.power)).sort().join('、')+'。<br>本局 '+g.round+' / '+g.maxRounds+' 轮 · 回收 '+g.dust+' 星屑，结束时入账。</p>':'';
 modal('牌谱与记录',text+'<p>'+G.drinks.map(d=>{
  const c=G.cards[d.card];return '<b>'+d.name+' '+fmt(d.power)+'</b> → '+c.name+'　TP '+(d.tp||1)+' · '+(d.special?'特殊追加「'+G.cards[d.special].name+'」 · ':'')+(d.card==='aegis'?'本杯 −'+(seen.has('letter')?5:4):c.info);
 }).join('<br>')+'</p><p>醉意是门槛，不消耗。点火立即生效，不能用它直接触线。尾迹首张 +2，接在任意牌后共 +4。超燃只翻倍她的杯面，再算双方其他加减，最低为 0。</p>'+
 (log||''),[['继续'],['玩法说明',menu]]);
}
function menu(){
 const actions=[['继续'],['牌谱与记录',record],['纪念物',journal]];
 if(phase==='explore')actions.push(['回到入口',()=>explore(true)]);
 if(phase!=='intro')actions.push(['标题画面',()=>modal('返回标题？','<p>将结束对局。本局尚未结算的星屑不会保留。</p>',[['取消'],['返回标题',()=>{
   game=null;transition=null;started=false;actor.act();setPhase('intro');compose();
 }]])]);
 if(game||phase==='welcome')actions.splice(3,0,['离座',()=>modal('要离开吧台吗？','<p>当前对局不会保存。已结算的奖励与收藏仍在。</p>',[['继续'],['确认离座',leave]])]);
 const settings='<div class="audio-settings"><label><span>背景音乐</span><input id="music-volume" type="range" min="0" max="100" value="'+Math.round(audioPrefs.music*100)+'" aria-label="背景音乐音量"></label><label><span>提示音</span><input id="sfx-volume" type="range" min="0" max="100" value="'+Math.round(audioPrefs.sfx*100)+'" aria-label="提示音音量"></label></div>';
 modal('夜航手册','<p><b>目标</b>　六轮内设法让流萤先达到醉意上限。你先触线就输，同时触线算平局；六轮后无人触线，按双方距离各自上限的比例判定。</p>'+
 '<p><b>① 挑单</b>　先看三杯的醉意和附送的牌。不合适可以换单。洗杯会隐藏新杯，留杯始终明放中间。</p>'+
 '<p><b>② 连打</b>　达到牌面要求就能出牌，醉意不会被扣掉。先看流萤的动作，再决定要不要连打。她也会防守、反击，尽量避开强烈的留杯。</p>'+
 '<p><b>③ 碰杯</b>　点杯即自取。只有打出引航后，下一次点杯才是给她。她从剩余杯中选一杯，两人同时结算。杯下是预计增量，红色表示可能触线。</p>'+
 '<p><b>越轨</b>　醉意达到 14 后，每局可在双方选定、三杯揭晓时，将自己的杯与余杯交换一次。流萤的杯不再变动。</p>'+
 '<p><b>④ 留杯</b>　你喝什么就抽什么，空手多补点火，满 5 张替换最左牌。没喝的一杯能留到下轮升温（最高 12），也可回收 1 星屑，正常结束才入账。</p>'+
 '<p><b>探索</b>　'+(touch?'左摇杆移动，右侧拖动环视。':'WASD 移动，鼠标环视，E 交互。M 手册，1 / 2 / 3 点杯。')+' 寻找三处闪光点，或在入座时用星屑强化杯托。</p>'+
 '<small>流萤 · 模型编辑：神帝宇　/　模型版权：miHoYo<br>本地非商业体验 · 人物为预渲染 2D 画面</small>'+settings,actions);
 $('#music-volume').oninput=e=>{audioPrefs.music=Number(e.target.value)/100;saveAudioPrefs();changeBgmVolume()};
 $('#sfx-volume').oninput=e=>{audioPrefs.sfx=Number(e.target.value)/100;saveAudioPrefs()};
}

// Compose with the character's eyes and counter as anchors rather than
// cropping a landscape frame on portrait displays.
function compose(){
 const aspect=innerWidth/innerHeight,portrait=aspect<=1;
 camera.aspect=aspect;camera.clearViewOffset();
 const title=phase==='intro'||phase==='ending',close=phase==='welcome';
 const spaced=phase==='table';
 if(phase==='explore'){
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
  root.visible=!close&&!title;
 });
 camera.updateProjectionMatrix();camera.updateMatrixWorld();placeCups();
}
function loop(now){
 requestAnimationFrame(loop);
 const dt=Math.min((now-last)/1000,.105);last=now;
 const t=now/1000;
 if(phase==='explore'&&!$('#panel').open){
  walk(dt);camera.rotation.set(pitch,yaw,0,'YXZ');interaction(currentFocus());
 }
 if(transition&&!$('#panel').open)frame(dt);
 actor.update(camera,t,dt,phase!=='explore');
 room.update(t,seen,phase!=='explore');
 renderer.render(scene,camera);
}
function stickMove(e){
 const r=$('#move-stick').getBoundingClientRect(),dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2,lim=r.width*.34,n=Math.hypot(dx,dy),m=Math.min(1,lim/(n||1));
 axis={x:dx*m/lim,y:dy*m/lim};$('#knob').style.transform='translate('+dx*m+'px,'+dy*m+'px)';
}
function turn(x,y,factor){
 yaw-=x*factor;pitch=T.MathUtils.clamp(pitch-y*factor,-1.21,1.17);
}
function bind(){
 addEventListener('resize',()=>{renderer.setSize(innerWidth,innerHeight);compose()});
 $('#enter-button').onclick=()=>{unlockBgm();explore(true)};$('#quick').onclick=()=>{unlockBgm();sit(true)};
 $('#action').onclick=inspect;$('#journal').onclick=journal;
 $('#music').setAttribute('aria-pressed',String(audioPrefs.musicOn));
 $('#sound').setAttribute('aria-pressed',String(audioPrefs.sfxOn));
 $('#music').onclick=()=>{audioPrefs.musicOn=!audioPrefs.musicOn;saveAudioPrefs();$('#music').setAttribute('aria-pressed',String(audioPrefs.musicOn));if(audioPrefs.musicOn)unlockBgm();else stopBgm();toast(audioPrefs.musicOn?'背景音乐已开启':'背景音乐已关闭')};
 $('#sound').onclick=()=>{audioPrefs.sfxOn=!audioPrefs.sfxOn;saveAudioPrefs();$('#sound').setAttribute('aria-pressed',String(audioPrefs.sfxOn));if(audioPrefs.sfxOn)blip();toast(audioPrefs.sfxOn?'提示音已开启':'提示音已关闭')};
 $('#menu').onclick=menu;$('#book').onclick=record;
 $('#skip').onclick=()=>{if(!game?.guide||transition)return;game.guide=false;game.teaching=false;save.taught=true;persist();drawTable()};
 $('#panel').addEventListener('cancel',()=>{setTimeout(lock,0)});
 $('#close').onclick=()=>{$('#panel').close();lock()};

 addEventListener('keydown',e=>{
  if($('#panel').open)return;
  if(phase==='explore'&&['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight'].includes(e.code)){keys.add(e.code);e.preventDefault()}
  if(e.repeat)return;
  if(e.code==='KeyE'&&phase==='explore')inspect();
  if(e.code==='KeyM')menu();
  if(e.code==='Escape'&&game?.pending&&G.cancel(game))drawTable();
  if(e.code==='Space'&&transition){e.preventDefault();transition.elapsed=transition.duration}
  if(['Digit1','Digit2','Digit3'].includes(e.code)&&phase==='table')choose(Number(e.code.slice(-1))-1);
 });
 addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',clearInput);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)bgmDecks.forEach(a=>a.pause());else if(bgmUnlocked&&audioPrefs.musicOn)syncBgm()});
 const canvas=renderer.domElement;
 document.addEventListener('mousemove',e=>{if(phase==='explore'&&document.pointerLockElement===canvas)turn(e.movementX,e.movementY,.0022)});
 canvas.addEventListener('click',()=>{if(!touch&&phase==='explore'){if(document.pointerLockElement&&target)inspect();else if(!document.pointerLockElement)lock()}});
 canvas.addEventListener('pointerdown',e=>{
   if(phase==='explore'&&!document.pointerLockElement&&(!touch||e.clientX>innerWidth*.31)){
    lookPointer=e.pointerId;lastLook={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);
   }
 });
 canvas.addEventListener('pointermove',e=>{
   if(e.pointerId===lookPointer&&phase==='explore'&&lastLook&&!document.pointerLockElement){
    turn(e.clientX-lastLook.x,e.clientY-lastLook.y,.0045);lastLook={x:e.clientX,y:e.clientY};
   }
 });
 canvas.addEventListener('lostpointercapture',e=>{if(e.pointerId===lookPointer)lookPointer=null});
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
