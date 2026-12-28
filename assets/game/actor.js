import * as T from '../vendor/three.module.js';

// 16 azimuths for walking around the character; animated
// portraits for the counter. These are local 2D renders, not a downloadable rig.
export async function loadActor(scene) {
  const loader = new T.TextureLoader();
  const turns = await loader.loadAsync(new URL('frames/turns.webp',import.meta.url).href);
  turns.colorSpace = T.SRGBColorSpace;
  turns.repeat.set(.25,.25);
  const poses = ['idle','happy','shy','focus','toast','wink','alert'];
  const [patches,...images] = await Promise.all(['faces',...poses].map(async name=>{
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
  // The eyes and mouth share a GPU atlas. Blinking changes UVs, not
  // the whole portrait, even on a high-DPI mobile screen.
  function patch(x,y,w,h){
    const map=patches.clone();
    map.repeat.set(w/1152,h/1024);
    const unit=.88/1024;
    const layer=new T.Mesh(new T.PlaneGeometry(unit*w,unit*h),
      new T.MeshBasicMaterial({map,toneMapped:false,alphaTest:.45}));
    layer.position.set((x+w/2-512)*unit,(512-y-h/2)*unit,.0002);
    bust.add(layer);
    return (column,row,show)=>{
      layer.visible=show;
      map.offset.set((384*column+x-320)/1152,1-(row*256+y-144+h)/1024);
    };
  }
  const eyes=patch(396,186,232,94),lips=patch(402,280,224,88);
  let speech=0,pose='idle',poseAge=0,blink=2.4;
  function act(expression='idle',length=0) {
    pose=expression;
    speech=length;
    poseAge=0;
  }
  function update(camera,t,dt,seated) {
    speech=Math.max(0,speech-dt);
    poseAge+=dt;
    blink-=dt;
    if(blink<-.22)blink=2.8+1.05*Math.sin(t*1.4);
    const angle=Math.atan2(camera.position.x-root.position.x,camera.position.z-root.position.z);
    const sip=pose==='toast'?Math.sin(Math.PI*Math.min(1,poseAge/1.02)):0;
    root.rotation.y=angle-.014*sip;
    root.position.y=.002+.012*sip;
    root.scale.y=1+.002*Math.sin(2.08*t)+.004*sip;
    const dir=(Math.round(angle*8/Math.PI)+16)%16;
    turns.offset.set((dir%4)*.25,.75-Math.floor(dir/4)*.25);
    // The plane is in world space; the counter, pillars and glassware write
    // depth in front of it. Do not expose the lower edge of a cropped still.
    bust.visible=seated;
    sheet.visible=!seated;
    if (!seated) return;
    const eye=blink>0?0:blink>-.045||blink<-.168?2:1;
    const mouth=speech>0 && Math.sin(t*26)+Math.sin(t*11)>.0;
    const row=poses.indexOf(pose);
    bust.material.map=images[row];
    eyes(eye,row,row<4&&eye>0);
    lips(0,row,row<4&&mouth);
    bust.rotation.z=.008*Math.sin(t*1.43)+.009*Math.min(1,speech)*Math.sin(t*4.2)-.055*sip;
    bust.position.z=.058*sip;
    bust.position.x=.005*Math.cos(t*.92)-.012*sip;
    bust.position.y=1.32+.002*Math.min(1,speech)*Math.sin(t*7)+.033*sip;
  }
  return {root,update,act};
}
