// Local renderer preferences, deliberately independent of the campaign save.
export const storageKey='samlamp.night.graphics.v1';
export const presets={
 low:   {scale:100,aa:true,filter:4, shadow:0,   detail:0,lights:false,stars:315},
 medium:{scale:125,aa:true,filter:8, shadow:1024,detail:1,lights:true, stars:480},
 high:  {scale:150,aa:true,filter:8, shadow:2048,detail:2,lights:true, stars:630},
 ultra: {scale:200,aa:true,filter:16,shadow:4096,detail:2,lights:true, stars:945}
};
export const names={low:'低',medium:'中',high:'高',ultra:'极高',custom:'自定义'};
export const options={
 filter:[[1,'关闭'],[2,'2×'],[4,'4×'],[8,'8×'],[16,'16×']],
 shadow:[[0,'关闭'],[1024,'标准 · 1024'],[2048,'精细 · 2048'],[4096,'极致 · 4096']],
 detail:[[0,'标准'],[1,'精细'],[2,'极致']],
 stars:[[0,'关闭'],[315,'标准'],[480,'丰富'],[630,'密集'],[945,'繁星']],
 fps:[[0,'不限'],[30,'30 FPS'],[45,'45 FPS'],[60,'60 FPS'],[90,'90 FPS'],[120,'120 FPS']]
};
export function normalize(raw){
 const value={...presets.low,fps:0,monitor:false};
 if(!raw||typeof raw!=='object')return value;
 for(const [key,list] of Object.entries(options)){
   if(list.some(([n])=>n===raw[key]))value[key]=raw[key];
 }
 for(const key of ['aa','lights','monitor']){
   if(typeof raw[key]==='boolean')value[key]=raw[key];
 }
 if(Number.isFinite(raw.scale))value.scale=Math.max(50,Math.min(200,Math.round(raw.scale/5)*5));
 return value;
}
export function presetId(prefs){
 // The performance monitor and the refresh cap are independent preferences.
 return Object.keys(presets).find(id=>Object.entries(presets[id]).every(([k,v])=>v===prefs[k]))||'custom';
}
export function loadGraphics(){
 try{return normalize(JSON.parse(localStorage.getItem(storageKey)))}catch{return normalize()}
}
export function resolution(prefs,{width,height,dpr,touch,maxSide}){
 // 100% is the old game's resolution, not the HTML layout or a hard-coded
 // screen size. Preserve aspect ratio at both the pixel and GPU limits.
 const base=Math.min(dpr||1,touch?1.2:1.55);
 const requested=base*prefs.scale/100;
 const budget=touch?4194304:8388608;
 const ratio=Math.min(requested,maxSide/Math.max(width,height),Math.sqrt(budget/(width*height)));
 return {ratio,w:Math.floor(width*ratio),h:Math.floor(height*ratio),limited:ratio<requested};
}
export function deviceLimits(renderer){
 const gl=renderer.getContext(),viewport=gl.getParameter(gl.MAX_VIEWPORT_DIMS);
 return {
   maxSide:Math.min(...viewport,gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),renderer.capabilities.maxTextureSize),
   filter:Math.max(1,renderer.capabilities.getMaxAnisotropy()),
   aa:!!gl.getContextAttributes()?.antialias
 };
}
export function effective(prefs,limits){
 return {...prefs,filter:Math.min(prefs.filter,limits.filter),shadow:Math.min(prefs.shadow,limits.maxSide)};
}
// Advance from the previous deadline (not each actual frame) to maintain
// fractional refresh rates like 45 on a 60 Hz panel. Don't replay missed frames.
export function frameDeadline(now,previous,fps){
 const interval=1000/fps;
 return (previous&&now-previous<interval?previous:now)+interval;
}

// Edit a draft. Closing the dialog by Escape or × must never commit it.
export function editor(container,current,viewport,limits){
 let draft={...current};
 const fields=container.querySelector('form').elements;
 const presetButtons=container.querySelectorAll('[data-preset]');
 const label=container.querySelector('#grade'),size=container.querySelector('#resolution');
 const notes=container.querySelector('#quality-note');
 for(const [key,choices] of Object.entries(options)){
   for(const [value,name] of choices)fields[key].add(new Option(name,value));
 }
 function summary(){
   const id=presetId(draft),view=resolution(draft,viewport()),actual=effective(draft,limits);
   label.textContent=names[id]+(id==='custom'?'':'画质');
   for(const b of presetButtons)b.setAttribute('aria-pressed',String(b.dataset.preset===id));
   size.textContent=view.w+' × '+view.h;
   container.querySelector('#scale-label').textContent=draft.scale+'%';
   const info=[];
   if(view.limited)info.push('已达设备渲染上限');
   if(actual.filter!==draft.filter)info.push('过滤上限 '+actual.filter+'×');
   if(actual.shadow!==draft.shadow)info.push('阴影上限 '+actual.shadow);
   if(current.aa&&!limits.aa&&draft.aa)info.push('设备未开启 MSAA');
   if(draft.scale>150||draft.shadow===4096)info.push('较高负载，卡顿时请降低分辨率');
   notes.textContent=info.join(' · ')||'100% 为原版分辨率，文字和按钮不受缩放影响。';
 }
 function fill(){
   for(const [key,value] of Object.entries(draft)){
     if(typeof value==='boolean')fields[key].checked=value;
     else fields[key].value=value;
   }
   summary();
 }
 for(const b of presetButtons)b.onclick=()=>{
   draft={...draft,...presets[b.dataset.preset]};fill();
 };
 container.querySelector('form').oninput=({target})=>{
   if(!Object.hasOwn(draft,target.name))return;
   draft[target.name]=target.type==='checkbox'?target.checked:Number(target.value);
   summary();
 };
 fill();
 return {summary,reset(){draft=normalize();fill()},read(){return normalize(draft)}};
}
