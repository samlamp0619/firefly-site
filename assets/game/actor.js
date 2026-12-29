import * as T from '../vendor/three.module.js';

// 16 azimuths for walking around the character; animated
// portraits for the counter. These are local 2D renders, not a downloadable rig.
export async function loadActor(scene) {
  const loader = new T.TextureLoader();
  const turns = await loader.loadAsync(new URL('frames/turns.webp',import.meta.url).href);
  turns.colorSpace = T.SRGBColorSpace;
  turns.repeat.set(.25,.25);
  const poses = ['idle','happy','shy','focus','wink','alert'];
  const [patches,sipMap,...images] = await Promise.all(['speech','sip',...poses.slice(0,5),'surprise'].map(async name=>{
    const map=await loader.loadAsync(new URL('frames/'+name+'.webp', import.meta.url).href);
    map.colorSpace=T.SRGBColorSpace;
    return map;
  }));
  const root = new T.Group();
  root.position.set(0,.002,-2.67);
  scene.add(root);
  const sheet = new T.Mesh(new T.PlaneGeometry(.88,1.76),
    new T.MeshBasicMaterial({map:turns,toneMapped:false,alphaTest:.38,alphaToCoverage:true}));
  sheet.position.y=.88;
  root.add(sheet);
  const bust = new T.Mesh(new T.PlaneGeometry(.88,.88),
    new T.MeshBasicMaterial({map:images[0],toneMapped:false,alphaTest:.35,alphaToCoverage:true}));
  bust.position.y=1.32;
  root.add(bust);
  // Masks are rendered from the same pose as the portrait, including
  // each tilted jaw. Swap atlas windows, never allocate textures mid-line.
  sipMap.repeat.set(1/3,1/2);
  function patch(x,y,w,h,dy){
    const map=patches.clone(),unit=.88/1024;
    // Keep mip sampling from bleeding the next pose into the forehead.
    map.minFilter=T.LinearFilter;map.generateMipmaps=false;
    map.repeat.set((w-1)/640,(h-1)/1248);
    const layer=new T.Mesh(new T.PlaneGeometry(unit*w,unit*h),
      new T.MeshBasicMaterial({map,toneMapped:false,alphaTest:.45,depthTest:true}));
    layer.position.set((x+w/2-512)*unit,(512-y-h/2)*unit,.0005);
    layer.renderOrder=1;
    bust.add(layer);
    return (column,row)=>{
      layer.visible=column>=0;
      if(layer.visible)map.offset.set((column*w+.5)/640,1-(row*208+dy+h-.5)/1248);
    };
  }
  const eyes=patch(384,163,256,112,0),lips=patch(432,272,160,96,112);
  let speech=0,pose='idle',age=0,blink=2.4,syllables=[],pace=.16,sip=-1;
  function act(expression='idle',length=0,line=''){
    pose=expression;
    syllables=Array.from(line.trim());
    speech=syllables.length?T.MathUtils.clamp(syllables.length*.17,.65,length||3.8):0;
    pace=speech/(syllables.length||1);
    age=0;sip=-1;
  }
  // Quiet breaks at punctuation. Closed -> narrow -> vowel -> narrow.
  // This follows displayed text, not a voice track.
  function mouth(){
    if(age>=speech)return -1;
    const i=Math.floor(age/pace),ch=syllables[i],f=age/pace-i;
    if(!ch||/[，。！？、…；：？「」　]/.test(ch)||f>.93)return -1;
    if(f<.18||f>.71)return 0;
    if('哦我不说杯火过你路'.includes(ch))return 2;
    if('一起来里心的呢星'.includes(ch))return 3;
    return [1,0,2,1,3][ch.codePointAt(0)%5];
  }
  function update(camera,t,dt,seated) {
    age+=dt;blink-=dt;
    if(blink<-.22)blink=2.8+1.05*Math.sin(t*1.4);
    const angle=Math.atan2(camera.position.x-root.position.x,camera.position.z-root.position.z);
    root.rotation.y=angle;
    root.scale.y=1+.002*Math.sin(2.08*t);
    const dir=(Math.round(angle*8/Math.PI)+16)%16;
    turns.offset.set((dir%4)*.25,.75-Math.floor(dir/4)*.25);
    bust.visible=seated;
    sheet.visible=!seated;
    if(!seated)return;
    const row=Math.max(0,poses.indexOf(pose)),drinking=sip>=0;
    if(drinking){
      const frame=Math.round(sip*4);
      sipMap.offset.set(frame%3/3,frame>=3?0:.5);
      bust.material.map=sipMap;
    }else bust.material.map=images[row];
    const eye=blink>0?-1:blink>-.045||blink<-.168?0:1;
    eyes(drinking||pose==='wink'?-1:eye,row);
    lips(drinking?-1:mouth(),row);
    const talk=Math.min(1,Math.max(0,speech-age)*5);
    bust.rotation.z=.008*Math.sin(t*1.43)+.008*talk*Math.sin(t*4.2);
    bust.position.z=drinking?.04*sip:0;
    bust.position.x=.005*Math.cos(t*.92);
    bust.position.y=1.32+.003*talk*Math.sin(t*7);
  }
  return {root,update,act,textures:[sipMap,...images],portrait:images[1].image,drink:value=>{sip=value}};
}
