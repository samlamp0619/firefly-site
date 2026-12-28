import * as T from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';

// Soft cel ramp, cool shadows and warm key light. Keep UV-painted highlights on the eyes.
function toon(src) {
  const m=new T.MeshLambertMaterial({ color: src.color, map:src.map, side:T.DoubleSide, toneMapped:false });
  const type= ['face','skin','pale'].includes(src.name)?1:['iris','lash','ink','brow','shadow','rose','liner'].includes(src.name)?2:0;
  m.customProgramCacheKey=()=>String(type);
  m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 n=normalize(normal);
      float key=dot(n,normalize(vec3(-.52,.68,.53)));
      float f=clamp(dot(n,normalize(vViewPosition)),0.,1.);
      float sh=smoothstep(-.23,-.17,key);
      vec3 shadow=vec3(.48,.50,.71);
      vec3 ramp=mix(shadow,vec3(.86,.86,.97),sh);
      ramp+=vec3(.21,.17,.13)*smoothstep(.28,.66,key);
      float rim=(1.-smoothstep(.04,.36,f))*smoothstep(-.36,.45,n.x);
      vec3 glow=vec3(.26,.44,.51)*rim;
      if(${type}==1){ramp=mix(vec3(.93,.67,.7),vec3(1.03,.99,1.),smoothstep(-.6,-.24,key));glow*=.22;}
      if(${type}==2){ramp=vec3(1.);glow=vec3(0.);}
      outgoingLight=diffuseColor.rgb*ramp + glow;
      #include <opaque_fragment>`);
  };
  return m;
}
export async function loadHost(){
  const {scene:root}=await new GLTFLoader().loadAsync(new URL('./nightfall.glb',import.meta.url).href);
  const mats=new Map(), bones={},morph=[];
  root.traverse(o=>{
    if(o.isMesh){
      const s=o.material;
      if(!mats.has(s)) mats.set(s,toon(s));
      o.material=mats.get(s);
      o.frustumCulled=false;
      if(o.morphTargetDictionary) morph.push(o);
    }
    if(o.isBone) bones[o.name]=o;
  });
  const rest=new Map(Object.values(bones).map(b=>[b,b.quaternion.clone()]));
  const turn=(name,x,y,z)=>{
    const b=bones[name]; if(!b)return;
    b.quaternion.copy(rest.get(b)).multiply(new T.Quaternion().setFromEuler(new T.Euler(x,y,z)));
  };
  let talking=0,gesture=0,lean=0;
  function react(t=2){talking=t;gesture=1;}
  function tick(t,dt,look=0,mood=0,pick=0){
    talking=Math.max(0,talking-dt);gesture=Math.max(0,gesture-dt*.63);
    lean=T.MathUtils.damp(lean,pick,6,dt);
    const blink=Math.pow(Math.max(0,Math.cos(t*1.92)),138);
    for(const o of morph){
      const keys=o.morphTargetDictionary;
      if('Blink' in keys)o.morphTargetInfluences[keys.Blink]=blink;
      if('Talk' in keys)o.morphTargetInfluences[keys.Talk]=talking>0?.55+.4*Math.sin(t*19):0;
    }
    turn('Spine',.013*Math.sin(t*2.2),-.017*Math.sin(t*.95),.008*lean);
    turn('Head',.025*Math.cos(t*1.73)+.078*Math.sin(gesture*6)+mood*.02,-look-.15*lean,.05*Math.sin(t*1.24)+mood*.012);
    turn('HairL',.04*Math.cos(t*1.3),.065*Math.sin(t),.048*Math.sin(t*1.45));
    turn('HairR',.05*Math.sin(t*1.5),-.07*Math.sin(t),-.04*Math.sin(t*1.4));
    turn('ElbowL',-.41*Math.sin(gesture*Math.PI),0,.06*Math.sin(t*1.6));
    turn('WristL',-.1,0,.23*Math.sin(t*6)*gesture);
    turn('ElbowR',-.08*mood,0,0);
  }
  return {root,tick,react};
}
