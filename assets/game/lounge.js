import * as T from '../vendor/three.module.js';
import {mergeGeometries} from '../vendor/BufferGeometryUtils.js';

export const objects = [
  {id:'host', title:'与流萤交谈', x:0, z:-2.67, y:1.56, reach:3.18},
  {id:'record', title:'转动留声机', x:-4.86, z:-.38, y:1.32, reach:2.1, area:'西侧 · 留声机'},
  {id:'scope', title:'校准望远镜', x:4.76, z:-3.82, y:1.52, reach:2.22, area:'东北 · 观星台'},
  {id:'letter', title:'翻开明信片', x:3.86, z:3.08, y:.85, reach:2.08, area:'东南 · 窗边茶座'}
];

// Keep seats separate from one-time collectibles. An approach point at the
// centre of a booth works from either aisle; the eye point is on its cushion.
const booths=[{x:3.86,z:3.08,angle:-.76,side:1},{x:-3.67,z:3.13,angle:.74,side:-1}];
const stools=[-2.23,-1.24,1.24,2.23];
export const seats=[
 ...booths.map(({x,z,side})=>({
  id:side>0?'east':'west',title:'坐下 · 窗边沙发',x,z,reach:2.44,
  eye:[x+side*.83,1.19,z+.38],yaw:side*1.06,pitch:-.255,booth:true
 })),
 ...stools.map(x=>({
  id:'stool'+x,title:'坐下 · 吧台高凳',x,z:-.852,reach:1.65,
  eye:[x,1.325,-.852],yaw:Math.atan2(x,1.82),pitch:-.075
 }))
];

export async function lounge(scene) {
  const tex={}, loader=new T.TextureLoader();
  await Promise.all(['night','panel','label','mosaic','walnut','dial','glow','spark','stone','lantern','filigree','distant'].map(async id=>{
    const t=await loader.loadAsync(new URL(id+'.webp',import.meta.url).href);
    t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;tex[id]=t;
  }));
  const PI=Math.PI,half=PI/2,tau=PI*2;
  const gold=0xd7a15b,lightGold=0xf6ce83,brass=0x90603a,ink=0x121527,navy=0x233047,wood=0x532e33,
    velvet=0x743d54,aqua=0x296779,trim=0x435674;
  const room=new T.Group(), solid=[],colliders=[],mats=new Map(),moving=[];
  scene.add(room);
  const block=(x,z,w,d)=>colliders.push([x-w/2,x+w/2,z-d/2,z+d/2]);
  let seed=857;
  const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  function mat(color,kind='lit',map=null){
    const key=color+' '+kind+' '+map;
    if(!mats.has(key)){
      const opt={color,map:tex[map]||null};
      const metal=[brass,gold,lightGold].includes(color);
      const m=kind==='lit'?new T.MeshPhongMaterial({...opt,shininess:metal?29:13,specular:metal?0xefba7b:0x1c1831}):
        new T.MeshBasicMaterial({...opt,side:T.DoubleSide,alphaTest:kind==='cut'?.32:0});
      m.userData.kind=kind;
      mats.set(key,m);
    }
    return mats.get(key);
  }
  const honey=mat(0xffe2a0,'emissive'),mint=mat(0x9fefeb,'emissive'),copper=mat(0xc08651,'emissive');
  function group(x,y,z,ry=0,parent=room){
    const g=new T.Group();g.position.set(x,y,z);g.rotation.y=ry;parent.add(g);return g;
  }
  function mesh(g,geo,x,y,z,m){
    const a=new T.Mesh(geo,m.isMaterial?m:mat(m));g.add(a);a.position.set(x,y,z);
    solid.push(a);return a;
  }
  // Parts of a moving object must be merged in its local space. Each door
  // leaf can then rotate around its hinge without a draw per brass fitting.
  function assembly(parent,build){
    const start=solid.length;
    build();
    moving.push([parent,solid.splice(start)]);
  }
  const box=(g,x,y,z,w,h,d,m)=>mesh(g,new T.BoxGeometry(w,h,d),x,y,z,m);
  const cyl=(g,x,y,z,t,b,h,m,n=20)=>mesh(g,new T.CylinderGeometry(t,b,h,n),x,y,z,m);
  const ball=(g,x,y,z,r,m)=>mesh(g,new T.SphereGeometry(r,14,9),x,y,z,m);
  const ring=(g,x,y,z,r,t,m,ang=tau,n=48)=>mesh(g,new T.TorusGeometry(r,t,6,n,ang),x,y,z,m);
  const plane=(g,x,y,z,w,h,m)=>mesh(g,new T.PlaneGeometry(w,h),x,y,z,m);
  const disk=(g,x,y,z,r,m)=>{const a=mesh(g,new T.CircleGeometry(r,72),x,y,z,m);a.rotation.x=-half;return a;};
  const rod=(g,start,end,r,col,n=9)=>{
    const a=new T.Vector3(...start), b=new T.Vector3(...end), dir=b.clone().sub(a);
    const m=cyl(g,...a.lerp(b,.5).toArray(),r,r,dir.length(),col,n);
    m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize());return m;
  };
  const lathe=(g,x,y,z,points,m,n=24)=>mesh(g,new T.LatheGeometry(points.map(p=>new T.Vector2(...p)),n),x,y,z,m);
  function diamond(g,x,y,z,w,h,col){
    const d=mesh(g,new T.OctahedronGeometry(1),x,y,z,col);
    d.scale.set(w,h,w);return d;
  }
  function halo(g,x,y,z,size,color=0xffae47,opacity=.45,spark=false){
    const a=new T.Sprite(new T.SpriteMaterial({map:spark?tex.spark:tex.glow,color,opacity,depthWrite:false,blending:T.AdditiveBlending}));
    a.position.set(x,y,z);a.scale.set(size,size,1);g.add(a);return a;
  }
  function shade(g,x,y,z,w,d,c=0x05020e,opacity=.86){
    const m=new T.MeshBasicMaterial({map:tex.glow,color:c,transparent:true,depthWrite:false,opacity});
    const a=new T.Mesh(new T.PlaneGeometry(w,d),m);a.rotation.x=-half;a.position.set(x,y,z);g.add(a);
    return a;
  }
  function point(x,y,z,color,power,reach){
    const l=new T.PointLight(color,power,reach,1.6);l.position.set(x,y,z);scene.add(l);return l;
  }
  const ambient=new T.HemisphereLight(0xfff1fa,0xa88bae,1.52);
  const moon=new T.DirectionalLight(0xb1d6ff,1.52);
  moon.position.set(2.8,5,-4).multiplyScalar(3);scene.add(moon,ambient);
  Object.assign(moon.shadow.camera,{left:-9.6,right:9.6,top:9.6,bottom:-9.6,near:1,far:36});
  moon.shadow.camera.updateProjectionMatrix();
  Object.assign(moon.shadow,{bias:-.00032,normalBias:.013,radius:1.65,intensity:.84});
  point(0,3.25,-.65,0xffbd80,10,6);
  point(0,3.15,3.28,0xffbf87,11,8);
  for(const side of [-1,1])point(side*3.8,2.07,-4.38,0xffb965,6,5);

  // Three large panoramic windows. The view is physically behind the frames.
  for(const side of [-1,1])plane(room,side*14,3.28,0,28,14,mat(0x9286ae,'sky','night')).rotation.y=-side*half;
  plane(room,0,3.91,-13.99,28,14,mat(0x8d8cb1,'sky','night'));
  tex.stone.wrapT=tex.stone.wrapS=T.RepeatWrapping;tex.stone.repeat.set(3.4,3.4);
  plane(room,0,-.004,0,13.5,13.6,mat(0xffffff,'lit','stone')).rotation.x=-half;
  for(let j=-6;j<=6;j++){
    box(room,j,0,0,.006,.008,13.4,0x5b4142);
    box(room,0,0,j,13.4,.008,.006,0x5b4142);
  }
  disk(room,0,.012,1.98,2.65,mat(0xfff6f6,'lit','mosaic'));
  for(const r of [2.66,2.73])ring(room,0,.008,1.98,r,.012,gold,tau,96).rotation.x=half;
  box(room,0,4.92,0,13.5,.24,13.6,ink);
  for(let z=-6;z<=6;z+=2){
    box(room,0,4.74,z,13.4,.17,.16,navy);
    box(room,0,4.65,z,13.4,.022,.06,brass);
  }
  for(const x of [-5.3,-3,3,5.3]){
    box(room,x,4.66,0,.16,.24,13.6,navy);box(room,x,4.53,0,.026,.014,13.6,copper);
  }
  for(const side of [-1,1]){
    const wing=group(side*6.58,0,0,-side*half);
    box(wing,0,.42,0,13.44,.87,.23,navy);
    box(wing,0,.89,0,13.5,.08,.39,brass);
    for(let j=-6;j<=6;j+=3){
      box(wing,j,2.5,0,.24,4.84,.34,ink);
      box(wing,j,2.5,.175,.046,4.8,.048,gold);
      for(let y of [1.04,1.16,3.21,3.39])box(wing,j,y,0,.315,.043,.42,brass);
      if(j===6)break;
      for(let r of [1.39,1.49])ring(wing,j+1.5,3.14,.06,r,.03,brass,PI);
      diamond(wing,j+1.5,3.95,.1,.057,.195,honey);
      cyl(wing,j+1.5,4.32,.1,.007,.007,.57,gold);
      for(let k=0;k<3;k++){
        const x=j+.5+k;
        box(wing,x,.43,.131,.96,.69,.055,ink);
        box(wing,x,.43,.176,.9,.61,.036,aqua);
      }
    }
    for(const y of [1.04,1.13,3.15,4.55])box(wing,0,y,0,13.5,.034,.05,brass);
    box(wing,0,4.65,0,13.5,.34,.26,navy);
  }
  function lamp(g,x,y,z,h=.55){
    const a=group(x,y,z,0,g);a.scale.setScalar(h/.55);
    lathe(a,0,0,0,[[0,0],[.108,.003],[.097,.03],[.057,.035],[.032,.068],[.018,.165],[.029,.244],[.045,.258]],gold);
    ball(a,0,.158,0,.048,aqua);
    cyl(a,0,.366,0,.084,.141,.208,mat(0xffe6b3,'emissive','lantern'),36);
    for(const [y,r] of [[.043,.049],[.151,.052],[.239,.034]])ring(a,0,y,0,r,.006,gold).rotation.x=half;
    for(const [r,y] of [[.145,.26],[.143,.274],[.087,.47]])cyl(a,0,y,0,r,r,.012,brass,12);
    for(let i=0;i<12;i++){
      const theta=tau*i/12,c=Math.cos(theta),s=Math.sin(theta);
      rod(a,[c*.142,.265,s*.142],[c*.086,.468,s*.086],.0036,brass,5);
    }
    diamond(a,0,.505,0,.031,.058,gold);
    halo(a,0,.373,.062,1.02,0xffad48,.66);
  }
  function bottle(g,x,y,z,h,clr,i){
    const a=group(x,y,z,0,g);a.scale.setScalar(h/.38);
    const rt=.068-(i%3)*.008;
    const near=g===room,n=near?32:12;
    lathe(a,0,0,0,[[0,0],[rt-.011,0],[rt-.003,.006],[rt,.017],[rt,.188],[rt*.96,.21],[rt*.86,.224],[.027,.249],[.021,.264],[.02,.34],[.025,.352],[.023,.365]],clr,n);
    cyl(a,0,.365,0,.024,.024,.054,i%2?brass:gold,n);
    cyl(a,0,.311,0,.023,.023,.012,lightGold,n);
    if(i%3!==0||near)cyl(a,0,.107,0,rt+.001,rt+.001,.09,mat(0xffe4b5,'lit','label'),n);
    box(a,-rt*.62,.17,rt*.78,.003,.036,.003,mat(0x92a0aa,'glint'));
    if(near){
      for(const y of [.029,.062,.152])ring(a,0,y,0,rt,.0019,gold,tau,n).rotation.x=half;
      for(const y of [.342,.383])ring(a,0,y,0,.024,.0015,lightGold,tau,n).rotation.x=half;
      cyl(a,0,.394,0,.018,.018,.005,clr,n);
      diamond(a,0,.208,rt*.97,.007,.015,gold);
    }
  }
  const colors=[0x1b8485,0x753142,0x425489,0x349993,0xb16237,0x236575];
  function cabinet(x,z){
    const g=group(x,0,z);
    box(g,0,2.19,-.19,2.35,4.38,.26,ink);
    plane(g,0,2.23,-.045,2.16,3.98,mat(0xf9c5ac,'lit','panel'));
    for(const s of [-1,1]){
      box(g,s*1.13,2.16,.12,.19,4.3,.58,navy);
      box(g,s*1.13,2.16,.42,.048,4.3,.034,gold);
    }
    for(const r of [1,1.09])ring(g,0,3.11,.4,r,.018,gold,PI);
    for(let j=0;j<4;j++){
      const y=.87+.651*j;
      box(g,0,y-.061,.16,2.19,.12,.5,wood);
      box(g,0,y-.018,.414,2.22,.028,.03,copper);
      box(g,0,y+.024,-.02,2.09,.046,.04,honey);
      halo(g,0,y+.08,.35,2.62,0xff8a37,.27).scale.y=.82;
      for(let k=0;k<10;k++){
        if((j===3&&(k<1||k>8))||rnd()<.1)continue;
        bottle(g,-.926+k*.205+rnd()*.032,y,.17+rnd()*.092,.31+.208*rnd(),colors[Math.floor(rnd()*6)],k+j);
      }
    }
    box(g,0,.424,.2,2.18,.81,.45,wood);
    for(const x of [-.545,.545])box(g,x,.42,.43,1.025,.706,.03,navy);
    diamond(g,0,3.825,.36,.079,.17,honey);
    block(x,z+.15,2.45,.7);
  }
  box(room,0,.38,-6.56,13.55,.77,.3,navy);
  box(room,0,.819,-6.51,13.5,.11,.45,brass);
  for(const s of [-1,1]){
    box(room,s*4.67,2.84,-6.62,4.13,4.02,.19,navy);
    cabinet(s*3.94,-6.12);
    plane(room,s*5.83,2.75,-6.47,1.24,4.03,mat(0xffffff,'lit','panel'));
    box(room,s*2.63,2.72,-6.3,.162,4.14,.26,brass);
    for(const r of [2.44,2.56])box(room,s*r,1.3,-6.31,.035,.91,.06,gold);
    box(room,s*1.78,2.04,-6.34,.042,2.49,.05,gold);
    for(const y of [.98,1.07])box(room,s*1.3,y,-6.36,2.61,.02,.038,brass);
    for(const [x,y] of [[1.37,2.31],[1.93,2.99],[.83,3.2]]){
      cyl(room,x*s,(4.8+y)/2,-5.82,.006,.006,4.8-y,brass);
      diamond(room,x*s,y,-5.82,.05,.154,honey);
      halo(room,x*s,y,-5.82,.75,0xffd18e,.54);
    }
  }
  for(const r of [2.42,2.54,2.66])ring(room,0,1.74,-6.33,r,.026,r===2.54?copper:gold,PI,76);
  for(let i=0;i<=32;i++){
    const a=PI*i/32;
    rod(room,[2.415*Math.cos(a),1.74+2.415*Math.sin(a),-6.33],[2.67*Math.cos(a),1.74+2.67*Math.sin(a),-6.33],.013,gold);
  }
  // Midnight station clock above the arch.
  const clock=group(0,3.64,-5.68);
  cyl(clock,0,0,-.049,.547,.548,.08,ink,72).rotation.x=half;
  plane(clock,0,0,0,1.052,1.052,mat(0xe7ba74,'cut','dial'));
  for(const r of [.526,.553,.62])ring(clock,0,0,0,r,r===.553?.017:.009,gold,tau,96);
  for(let i=0;i<60;i++){
    const a=i*PI/30,g=group(0,0,0,0,clock);g.rotation.z=a;
    box(g,0,.581,0,i%5?.004:.009,i%5?.019:.048,.012,i%5?brass:honey);
    if(!(i%5))diamond(g,0,.62,0,.016,.036,lightGold);
  }
  const hand=group(0,0,.038,0,clock);
  assembly(hand,()=>{
    box(hand,0,.198,0,.01,.571,.01,mint);
    diamond(hand,0,.478,0,.021,.051,mint);
    ring(hand,0,-.114,0,.03,.006,mint);
  });
  ball(clock,0,0,.059,.049,gold);
  ball(clock,0,0,.093,.028,aqua);
  const tick=(seconds)=>{hand.rotation.z=-tau*(10+seconds)/60};
  const furnitureStart=solid.length;
  // Front desk and inlaid stone.
  block(0,-1.86,5.3,.81);
  box(room,0,.51,-1.86,5.08,1,.636,wood);
  for(let i=-2;i<=2;i++){
    box(room,i,.502,-1.52,.99,.86,.06,gold);
    plane(room,i,.503,-1.483,.953,.814,mat(0xffffff,'lit','panel'));
  }
  for(const y of [.09,.93,.98])box(room,0,y,-1.476,5.17,.021,.028,gold);
  box(room,0,1.023,-1.86,5.31,.114,.821,wood);
  box(room,0,1.054,-1.86,5.328,.017,.83,gold);
  plane(room,0,1.081,-1.86,5.31,.821,mat(0xf1dce2,'lit','walnut')).rotation.x=-half;
  shade(room,0,.016,-1.81,9.4,4.5);
  shade(room,0,.017,-2.67,1.26,.72);
  // Brass skirting, footrest and reading lights running along the curved lip.
  for(const y of [.13,.856])box(room,0,y,-1.469,5.18,.011,.024,copper);
  for(const z of [-1.46,-2.259]){
    rod(room,[-2.635,1.064,z],[2.635,1.064,z],.017,gold,14);
    box(room,0,1.037,z,5.25,.009,.037,honey);
  }
  rod(room,[-2.58,.223,-1.326],[2.58,.223,-1.326],.026,gold,16);
  for(let k=-2;k<=2;k++){
    rod(room,[k,.153,-1.51],[k,.222,-1.326],.017,brass);
    ball(room,k,.222,-1.326,.042,lightGold);
    for(const x of [-.452,.452])box(room,k+x,.5,-1.475,.014,.72,.018,brass);
    for(let j=-2;j<=2;j++){
      const x=k+j*.195;
      diamond(room,x,.904,-1.466,.009,.018,j?brass:honey);
    }
    shade(room,k,.022,-1.29,2.77,2.4,0xff8531,.195);
  }
  for(const side of [-1,1]){
    const tray=group(1.92*side,1.083,-1.911);
    cyl(tray,0,.009,0,.271,.266,.018,gold,40);
    cyl(tray,0,.02,0,.262,.261,.006,ink,40);
    ring(tray,0,.028,0,.269,.008,lightGold).rotation.x=half;
    for(const x of [-.115,.115]){
      const g=group(x,.022,.047,0,tray);
      lathe(g,0,0,0,[[.01,0],[.055,.005],[.049,.014],[.01,.021],[.008,.082],[.033,.108],[.058,.118],[.077,.168],[.082,.218]],mat(0x485478),38);
      for(const [r,y] of [[.08,.207],[.082,.22],[.049,.117],[.052,.01]])ring(g,0,y,0,r,.0028,lightGold).rotation.x=half;
      diamond(g,0,.165,.078,.008,.021,honey);
    }
    for(const x of [.7,2.06,3.68])shade(room,side*x,.021,-.36,1.12,5.12,0xd67c47,.26);
    for(let j=0;j<4;j++)shade(room,side*5.85,.022,4.5-j*3,3.55,2.5,0x357dba,.4);
    for(let i=0;i<5;i++){
      const x=side*(.64+i*.208);
      const g=group(x,0,-5.95);
      const len=(i%3)*.16+.35;
      cyl(g,0,4.69-len*.5,0,.004,.004,len,gold);
      const y=4.69-len;
      ring(g,0,y,0,.068,.009,gold);
      diamond(g,0,y,0,.023,.061,mint);
    }
    // Small amber pools keep the countertop grounded without shadow maps.
    shade(room,.71*side,1.085,-2,1.13,.72,0xffc889,.61);
    shade(room,1.33*side,1.085,-2,.87,.51,0x0a0617,.96);
  }
  // Recessed panels on the staff side are visible from the rear aisle.
  for(let i=-2;i<=2;i++){
    const rear=group(i,0,-2.184,PI);
    box(rear,0,.54,0,.94,.79,.016,brass);
    box(rear,0,.54,.011,.91,.76,.018,navy);
    for(let h of [.32,.75]){
      box(rear,0,h,.028,.82,.278,.026,wood);
      box(rear,0,h,.045,.71,.216,.015,0x3c2733);
      for(const x of [-.19,.19])rod(rear,[x,h,.051],[x,h,.098],.014,gold);
      rod(rear,[-.19,h,.098],[.19,h,.098],.019,brass);
    }
  }
  block(0,-2.67,.52,.38);
  for(const s of [-1,1]){
    lamp(room,s*.71,1.082,-2.004,.448);
    shade(room,s*.71,1.084,-1.997,.82,.78,0xffa243,.52);
    for(let i=0;i<3;i++)bottle(room,s*(1.14+i*.168),1.083,-2.06+.075*(i%2),.385+.084*Math.sin(i*4),colors[i+1],i+1);
    for(const x of stools.filter(x=>x>0)){
      const g=group(x*s,0,-.852);
      cyl(g,0,.057,0,.195,.266,.09,ink);cyl(g,0,.382,0,.035,.068,.67,brass);
      ring(g,0,.29,0,.18,.014,gold).rotation.x=half;
      lathe(g,0,.61,0,[[.046,0],[.081,.027],[.136,.04],[.223,.057],[.244,.077],[.256,.104]],gold,40);
      lathe(g,0,.7,0,[[.238,0],[.256,.013],[.267,.042],[.266,.084],[.248,.115],[.204,.136],[.132,.148],[0,.137]],velvet,40);
      ring(g,0,.761,0,.267,.006,brass).rotation.x=half;
      for(let k=0;k<20;k++)ball(g,.265*Math.sin(k*PI/10),.74,.265*Math.cos(k*PI/10),.008,lightGold);
      for(const y of [.142,.254,.312,.578])cyl(g,0,y,0,.072,.072,.017,gold);
      for(let k=0;k<3;k++)rod(g,[0,.29,0],[.182*Math.cos(tau*k/3),.29,.182*Math.sin(tau*k/3)],.011,brass);
      shade(g,0,.02,0,1.4,1.3);block(s*x,-.852,.434,.434);
    }
  }


  // Two seating areas, half-round benches, tables and a brass reading light.
  function booth(x,z,angle){
    const g=group(x,0,z,angle);
    // Continuous upholstery with closed ends. Radial compression at the
    // buttons gives the backrest tufts without intersecting cylinders.
    const begin=PI*.43,sweep=PI*1.14;
    function wrap(profile,color,tuft=false){
      const points=profile.map(p=>new T.Vector2(...p));
      const geo=new T.LatheGeometry([...points,points[0]],tuft?144:80,begin,sweep);
      if(tuft){
        const pos=geo.attributes.position;
        for(let i=0;i<pos.count;i++){
          const x=pos.getX(i),z=pos.getZ(i),y=pos.getY(i),r=Math.hypot(x,z);
          if(r>1.16||y<.61||y>1.17)continue;
          const u=Math.floor(i/(points.length+1))/8;
          const groove=Math.pow(Math.cos(PI*u),8);
          const press=(.016+.036*Math.exp(-((y-.9)**2)/.008))*groove;
          pos.setXYZ(i,x*(1+press/r),y,z*(1+press/r));
        }
        geo.computeVertexNormals();
      }
      mesh(g,geo,0,0,0,color);
      const cap=mat(color);cap.side=T.DoubleSide;
      for(const a of [begin,begin+sweep])mesh(g,new T.ShapeGeometry(new T.Shape(points)),0,0,0,cap).rotation.y=a-half;
    }
    function welt(r,y,thick,col){
      const rim=ring(g,0,y,0,r,thick,col,sweep,80);
      rim.rotation.set(half,0,half-begin-sweep);
    }
    wrap([[1.31,.055],[1.33,.126],[1.33,.467],[.712,.467],[.712,.105],[.754,.055]],wood);
    wrap([[1.33,.37],[1.367,.44],[1.367,1.136],[1.35,1.19],[1.311,1.228],[1.26,1.25],
     [1.193,1.25],[1.132,1.23],[1.095,1.19],[1.074,1.14],[1.055,1.07],[1.047,1.01],
     [1.044,.955],[1.043,.9],[1.044,.845],[1.045,.79],[1.052,.722],[1.069,.625],[1.108,.37]],velvet,true);
    wrap([[1.14,.443],[1.14,.584],[1.043,.61],[.927,.623],[.81,.62],[.748,.607],
      [.703,.582],[.684,.543],[.684,.501],[.696,.466],[.746,.443]],velvet);
    for(const [r,y] of [[.718,.13],[1.33,.13],[1.365,.47],[1.348,1.19]])welt(r,y,.017,gold);
    for(const [r,y] of [[.684,.532],[1.108,1.208],[1.04,.608]])welt(r,y,.007,0xb77165);
    for(let j=1;j<18;j++){
      const a=begin+sweep*j/18,s=Math.sin(a),c=Math.cos(a);
      ball(g,s*1.089,.90,c*1.089,.023,lightGold);
      ball(g,s*.707,.359,c*.707,.011,brass);
    }
    for(const a of [begin,begin+sweep]){
      const end=group(0,0,0,a,g);
      for(const r of [1.15,1.29])rod(end,[0,.54,r],[0,1.15,r],.009,gold);
      diamond(end,0,.83,1.218,.038,.094,gold);
    }
    for(let j=0;j<=10;j++){
      const a=angle+PI*.43+PI*1.14*j/10;
      block(x+Math.sin(a),z+Math.cos(a),.49,.49);
    }
    cyl(g,0,.364,0,.086,.134,.72,brass);cyl(g,0,.07,0,.17,.334,.12,ink);
    cyl(g,0,.76,0,.616,.585,.09,gold,40);
    cyl(g,0,.797,0,.608,.606,.05,wood,40);
    disk(g,0,.824,0,.57,mat(0xb58a63,'cut','dial'));
    lamp(g,-.232,.826,-.227,.47);shade(g,0,.019,0,4,4);
    block(x,z,1.02,1.02);
    return g;
  }
  const [table,tea]=booths.map(({x,z,angle})=>booth(x,z,angle));
  const card=group(.074,.832,.174,.25,table);
  assembly(card,()=>{
   box(card,0,0,0,.34,.01,.221,0xffe5bd);
   for(const s of [-1,1]){
    rod(card,[s*.168,.006,-.109],[0,.006,.022],.0013,brass);
    rod(card,[s*.168,.006,.109],[s*.033,.006,0],.001,brass);
    box(card,s*.16,.006,0,.002,.001,.204,brass);
    box(card,0,.006,s*.102,.32,.001,.002,brass);
   }
   cyl(card,0,.012,.02,.035,.037,.012,0x9f2646,32);
   ring(card,0,.018,.02,.03,.002,0xd36259).rotation.x=half;
   plane(card,0,.019,.02,.054,.054,mat(0xffe2a0,'cut','dial')).rotation.x=-half;
  });
  // A cut sponge roll, a porcelain saucer, and the little fork left at the
  // other seat. Its cream spiral is a single tube, not a stack of decals.
  const cake=group(.052,.826,.094,-1.24,tea),cream=0xffead1;
  lathe(cake,0,0,0,[[0,0],[.125,.002],[.178,.016],[.192,.027],[.189,.034],[.147,.018],[.102,.01],[0,.01]],cream,40);
  ring(cake,0,.033,0,.188,.002,gold).rotation.x=half;
  cyl(cake,0,.097,0,.094,.094,.165,0x995335,36).rotation.x=half;
  for(const s of [-1,1]){
    cyl(cake,0,.097,s*.083,.086,.086,.004,0xeaa653,36).rotation.x=half;
    const spiral=[];
    for(let i=0;i<64;i++){
      const r=.002+.072*i/63,a=i*.22;
      spiral.push(new T.Vector3(r*Math.sin(a),.097+r*Math.cos(a),s*.085));
    }
    mesh(cake,new T.TubeGeometry(new T.CatmullRomCurve3(spiral),64,.008,6),0,0,0,cream);
  }
  for(let j=-2;j<=2;j++)ball(cake,0,.193,j*.028,.022,cream);
  ball(cake,0,.226,.005,.026,0xb52541);
  ball(cake,.026,.22,-.014,.022,aqua).scale.set(1.5,.25,.89);
  rod(cake,[.22,.009,.164],[.22,.009,-.013],.008,gold);
  for(const i of [-1,0,1])rod(cake,[.22+i*.008,.009,-.009],[.22+i*.009,.012,-.073],.0025,lightGold);
  box(cake,.22,.009,-.01,.025,.007,.018,lightGold);
  const furnitureEnd=solid.length;
  // South vestibule with framed double doors.
  box(room,0,4.05,6.64,2.61,1.64,.27,navy);
  box(room,0,0,8.57,5.76,.028,4.1,wood);
  box(room,0,.019,8.55,1.92,.013,4.14,velvet);
  box(room,0,3.52,8.56,5.76,.08,4.1,ink);
  box(room,0,3.28,6.63,2.87,.125,.55,brass);
  const doors=[],signals=[];
  for(const s of [-1,1]){
    box(room,s*4.05,2.43,6.64,5.49,4.9,.27,navy);
    box(room,s*1.355,1.61,6.58,.112,3.22,.58,brass);
    box(room,s*.893,.028,8.55,.018,.006,4.14,gold);
    box(room,s*2.84,1.78,8.55,.11,3.57,4.14,navy);
    plane(room,s*2.09,1.61,6.786,1.34,3.18,mat(0xe8cfaf,'lit','panel'));
    for(const y of [.1,1.06,3.11])box(room,s*2.09,y,6.8,1.35,.042,.071,brass);
    box(room,s*1.887,1.51,6.85,.115,.85,.143,gold);
    lamp(room,s*1.887,1.73,6.988,.72);
    const hinge=group(s*1.296,0,6.56);
    doors.push([s,hinge]);
    assembly(hinge,()=>{
      box(hinge,-s*.646,1.62,0,1.284,3.22,.144,wood);
      for(const face of [-1,1]){
        const g=group(-s*.646,0,face*.072,face<0?PI:0,hinge),side=s*face;
        box(g,0,1.62,.004,1.18,3.12,.025,gold);
        box(g,0,1.62,.025,1.127,3.06,.025,ink);
        for(const [y,h] of [[.503,.68],[2.08,2.01]]){
          plane(g,0,y,.04,.96,h,mat(0xffdfa7,'lit','panel'));
          for(const d of [-1,1]){
            box(g,d*.487,y,.052,.017,h,.026,brass);
            box(g,0,y+d*h/2,.052,.99,.024,.042,brass);
          }
        }
        // The two half-dials separate at the centre seam.
        const seal=plane(g,-side*.342,2.184,.08,.592,1.184,mat(0xffdea2,'cut','dial'));
        const uv=seal.geometry.attributes.uv;
        for(let i=0;i<uv.count;i++)uv.setX(i,(uv.getX(i)+(side>0?1:0))/2);
        const hx=-side*.383;
        for(const y of [1.09,1.532]){
          rod(g,[hx,y,.04],[hx,y,.174],.033,brass);
          ball(g,hx,y,.067,.063,gold);ball(g,hx,y,.169,.039,lightGold);
        }
        rod(g,[hx,1.08,.174],[hx,1.54,.174],.025,lightGold,16);
        rod(g,[hx,1.153,.174],[hx,1.474,.174],.03,brass,16);
        for(const y of [.2,1.615,3.06])cyl(g,side*.609,y,.032,.036,.036,.222,gold,12);
      }
    });
    for (const y of [.16,1.07,4.57]){
      box(room,s*3.99,y,6.455,5.22,.069,.094,brass);
    }
    for(let i=1;i<=3;i++){
      const x=s*(.85+1.61*i);
      box(room,x,2.835,6.444,1.3,2.9,.07,brass);
      box(room,x,2.835,6.4,1.265,2.857,.069,navy);
      plane(room,x,2.835,6.357,1.19,2.79,mat(0xe8cfaf,'lit','panel')).rotation.y=PI;
      diamond(room,x,2.389,6.263,.057,.192,honey);
      cyl(room,x,3.163,6.26,.008,.008,1.28,gold);
      halo(room,x,2.394,6.189,.86,0xffb458,.63);
    }
  }
  for(const s of [-1,1]){
    for(let i=1;i<=3;i++)plane(room,s*(.86+1.61*i),2.38,6.493,1.55,4.69,mat(0xfcdbbb,'lit','panel'));
    lamp(room,s*1.64,1.58,6.14,.77);
    box(room,s*1.64,.785,6.14,.325,1.57,.32,brass);
    block(s*1.64,6.14,.34,.38);
  }
  for(const r of [1.24,1.33])ring(room,0,3.24,6.24,r,.034,gold,PI);
  for(const x of [-.18,0,.18])signals.push(halo(room,x,1.82,6.78,.31,0xffc376,.95,true));
  function door(progress,count){
    for(const [s,hinge] of doors)hinge.rotation.y=-s*progress*1.51;
    signals.forEach((star,i)=>{star.visible=count>i&&progress<.45;star.material.opacity=1-progress*2});
  }
  door(0,0);
  // Tripod telescope.
  const instrumentsStart=solid.length;
  const scope=group(4.76,0,-3.82,-.65);
  block(4.76,-3.82,.87,1.06);
  for(let j=0;j<3;j++){
    const a=j*tau/3;
    rod(scope,[.49*Math.sin(a),0,.49*Math.cos(a)],[0,1.28,0],.038,wood);
    rod(scope,[.49*Math.sin(a),0,.49*Math.cos(a)],[.44*Math.sin(a),.16,.44*Math.cos(a)],.043,gold);
  }
  cyl(scope,0,1.21,0,.16,.16,.105,gold);
  const tube=group(0,1.43,0,0,scope);
  tube.rotation.x=-1.14;
  assembly(tube,()=>{
    for(const [y,r,h,m] of [[0,.147,.92,aqua],[.49,.173,.187,gold],[.59,.139,.019,mint],[-.49,.143,.084,gold],[-.63,.065,.205,brass],[-.76,.079,.081,ink],[.28,.16,.048,gold],[-.1,.158,.12,gold]])cyl(tube,0,y,0,r,r,h,m);
    for(let i=0;i<24;i++)box(tube,.15*Math.sin(i*tau/24),-.102,.15*Math.cos(i*tau/24),.015,.064,.015,brass);
    for(const y of [-.55,-.679])cyl(tube,0,y,0,.071,.071,.015,lightGold);
    cyl(tube,0,-.803,0,.05,.05,.008,0x3466a0);
    ring(tube,0,-.805,0,.053,.004,gold).rotation.x=half;
  });
  // Gramophone: flared brass horn and shellac disc.
  const stereo=group(-4.86,0,-.38,.98);
  block(-4.86,-.38,1.22,1.23);
  box(stereo,0,.53,0,.92,1.02,.88,wood);
  for(const y of [.1,.85,1.01])box(stereo,0,y,0,.99,.061,.96,gold);
  for(const x of [-.4,.4])box(stereo,x,.48,.438,.036,.83,.033,gold);
  plane(stereo,0,.47,.447,.656,.657,mat(0xffd482,'cut','dial'));
  cyl(stereo,0,1.088,.065,.317,.317,.077,ink,40);
  for(let i=0;i<12;i++)ring(stereo,0,1.127,.065,.123+i*.016,.0017,trim,tau,60).rotation.x=half;
  cyl(stereo,0,1.133,.065,.095,.095,.018,velvet);
  const disc=new T.Mesh(new T.CircleGeometry(.09,48),mat(0xffdd96,'cut','dial'));
  disc.position.set(0,1.144,.065);disc.rotation.x=-half;stereo.add(disc);
  cyl(stereo,0,1.153,.065,.012,.013,.042,gold);
  ball(stereo,.152,1.156,.079,.027,brass);
  rod(stereo,[.152,1.156,.079],[.128,1.127,.069],.005,lightGold);
  rod(stereo,[.29,1.04,-.3],[.29,1.42,-.3],.061,brass);
  rod(stereo,[.3,1.23,-.25],[.152,1.156,.079],.017,lightGold);
  const horn=group(.29,1.38,-.3,-.63,stereo);horn.rotation.x=.82;
  lathe(horn,0,0,0,[[.06,0],[.092,.18],[.14,.31],[.23,.42],[.39,.53],[.515,.585],[.521,.6],[.51,.61],[.38,.55],[.21,.44],[.12,.33],[.057,.155],[.045,0]],gold,12);
  ring(horn,0,.603,0,.517,.014,honey,tau,12).rotation.x=half;
  // Pendant chandelier and alcove fixtures.
  for(const [x,z,scale] of [[0,2.13,1],[-3.8,3.12,.5],[3.8,3.12,.5],[-2.19,-1.88,.42],[2.19,-1.88,.42]]){
    const g=group(x,3.52,z);g.scale.setScalar(scale);
    cyl(room,x,4.16,z,.019,.019,1.28,gold);
    for(const r of [.39,.51,.94,.98])ring(g,0,.31-r*.49,0,r,.021,r===.94?honey:gold).rotation.x=half;
    for(let j=0;j<12;j++){
      const a=j*tau/12,b=Math.cos(a),c=Math.sin(a);
      rod(g,[b*.38,.16,c*.38],[b*.962,-.16,c*.962],.011,gold);
      cyl(g,b*.962,-.317,c*.962,.009,.009,.31,gold);
      diamond(g,b*.962,-.54,c*.962,.046,j%2?.181:.105,honey);
    }
    diamond(g,0,-.32,0,.129,.41,honey);halo(g,0,-.42,.14,2.67,0xff9f4b,.54);
  }
  // Keep the roof out of the cached moon shadow. Only static furniture and
  // instruments cast into it; moving parts cannot leave ghost shadows.
  function compile(parent,parts,cast=false){
    const batches=new Map(),inverse=parent.matrixWorld.clone().invert();
    for(const o of parts){
      if(!batches.has(o.material))batches.set(o.material,[]);
      const geometry=o.geometry.index?o.geometry.toNonIndexed():o.geometry;
      geometry.applyMatrix4(o.matrixWorld).applyMatrix4(inverse);
      batches.get(o.material).push(geometry);
      o.removeFromParent();
    }
    for(const [m,geos] of batches){
      const batch=new T.Mesh(mergeGeometries(geos),m);
      batch.receiveShadow=!!m.isMeshPhongMaterial;
      batch.castShadow=cast&&batch.receiveShadow;
      parent.add(batch);
      for(const g of geos)g.dispose();
    }
  }
  room.updateMatrixWorld(true);
  compile(scene,solid.slice(0,furnitureStart).concat(solid.slice(furnitureEnd,instrumentsStart)));
  compile(scene,solid.slice(furnitureStart,furnitureEnd).concat(solid.slice(instrumentsStart)),true);
  for(const [parent,parts] of moving)compile(parent,parts);
  solid.length=moving.length=0;

  // Build optional ornament layers only once and only if requested.
  function ornamentLayer(level){
    const g=group(0,0,0);
    if(level===1){
      for(const s of [-1,1]){
        for(const x of [.71,1.92]){
          const z=x===.71?-2.004:-1.911;
          const r=x===.71?.155:.295;
          for(const radius of [r,r+.009])ring(g,s*x,1.083,z,radius,.0016,gold).rotation.x=half;
          for(let i=0;i<18;i++){
            const a=i*tau/18;
            diamond(g,s*x+Math.cos(a)*r,1.084,z+Math.sin(a)*r,.005,.002,lightGold);
          }
        }
        // Art deco finials and fine brass tracery in front of the windows.
        for(let j=-1;j<=1;j++){
          const frame=group(s*6.37,0,j*3,-s*half,g);
          for(const x of [-.18,.18]){
            rod(frame,[x,1.16,.05],[x,3.16,.05],.01,brass);
            for(const y of [1.45,2.87])diamond(frame,x,y,.05,.031,.098,gold);
          }
          ring(frame,0,2.16,.13,.209,.009,gold);
          ring(frame,0,2.16,.13,.166,.006,gold);
          diamond(frame,0,2.16,.17,.048,.15,mint);
        }
      }
    }else{
      for(const s of [-1,1]){
        for(let i=0;i<6;i++){
          const x=s*(.86+.256*i),y=3.63-.16*Math.sin(i*.96);
          rod(g,[x,y,-5.513],[x,4.62,-5.513],.003,gold);
          ring(g,x,y,-5.513,.054,.005,gold);
          diamond(g,x,y,-5.513,.018,.034,i%2?mint:honey);
        }
        for(const x of [.98,1.08,1.18]){
          const goblet=group(s*x,1.083,-1.705,0,g);
          lathe(goblet,0,0,0,[[0,0],[.04,.002],[.035,.007],[.005,.012],[.005,.063],[.025,.069],[.04,.092],[.042,.14],[.036,.14],[.031,.106],[0,.084]],aqua,24);
          for(const [r,y] of [[.041,.14],[.04,.128],[.038,.006]])ring(goblet,0,y,0,r,.0018,gold,tau,24).rotation.x=half;
        }
      }
      for(const {x,z,angle} of booths){
        const b=group(x,0,z,angle,g);
        for(let i=0;i<42;i++){
          const a=i*tau/42;
          diamond(b,.59*Math.sin(a),.824,.59*Math.cos(a),.008,.002,gold);
        }
      }
    }
    g.updateMatrixWorld(true);compile(g,solid.splice(0));
    return g;
  }
  const dust=new T.BufferGeometry(),dots=[];
  for(let i=0;i<945;i++)dots.push(rnd()*12-6,rnd()*4.3,rnd()*11.9-6);
  dust.setAttribute('position',new T.Float32BufferAttribute(dots,3));
  const motes=new T.Points(dust,new T.PointsMaterial({size:.075,map:tex.spark,color:0xffdf9e,transparent:true,opacity:.77,blending:T.AdditiveBlending,depthWrite:false}));
  scene.add(motes);
  const markers=objects.map(o=>halo(room,o.x,o.id==='host'?2.06:o.y+.81,o.z,.45,0xffde88,1,true));
  const cups=makeCups(scene,tex);
  const windows=[...mats.values()].filter(m=>m.userData.kind==='sky');
  const scenery=panorama(tex.night.image),starColors=[0xffdf9e,0x93edff,0xe4ffff,0xff9a76,0xffbf9b,0xffefab];
  let destination=0,detail=0,shadows=0,shadowCache,lightRig;
  const ornaments=[];
  function lighting(){
    const g=group(0,0,0),warm=0xffa452;
    const local=(x,y,z,power,reach)=>{
      const light=new T.PointLight(warm,power,reach,1.6);
      light.position.set(x,y,z);g.add(light);
      halo(g,x,y,z,1.04,warm,.48);
    };
    for(const s of [-1,1])local(s*.71,1.373,-2.004,.68,1.95);
    for(const {x,z,angle} of booths){
      const dx=-.232*Math.cos(angle)-.227*Math.sin(angle),dz=.232*Math.sin(angle)-.227*Math.cos(angle);
      local(x+dx,1.145,z+dz,.91,2.35);
    }
    const glow=halo(g,0,1.53,-3.08,2.05,0x8fd7ff,.26);
    // Soft-edged projections sit just above the mosaic. The furniture still
    // receives real depth-tested shadows from the directional light.
    const mask=document.createElement('canvas');mask.width=512;mask.height=512;
    const ctx=mask.getContext('2d');
    const fade=ctx.createLinearGradient(0,0,0,512);
    fade.addColorStop(0,'#fff0');fade.addColorStop(.18,'#fffd');fade.addColorStop(.6,'#fff6');fade.addColorStop(1,'#fff0');
    ctx.fillStyle=fade;ctx.shadowColor='#fff';ctx.shadowBlur=13;
    for(const left of [18,259]){
      ctx.beginPath();ctx.roundRect(left,26,222,458,[109,109,0,0]);ctx.fill();
    }
    ctx.globalCompositeOperation='destination-out';ctx.shadowBlur=0;
    ctx.fillStyle='#fffd';ctx.fillRect(0,166,512,10);
    const projection=new T.MeshBasicMaterial({map:new T.CanvasTexture(mask),color:0x80baff,
      transparent:true,opacity:.21,depthWrite:false,blending:T.AdditiveBlending});
    for(const z of [-2.74,2.76]){
      const patch=new T.Mesh(new T.PlaneGeometry(5.51,4.35),projection);
      patch.position.set(3.59,.027,z);patch.rotation.set(-half,0,half+.24);g.add(patch);
    }
    return {g,glow,projection};
  }
  function tint(){
    if(!lightRig)return;
    const color=[0x689eff,0x52deda,0xb5dffa,0xff9664,0xffb675,0xffda85][destination];
    lightRig.glow.material.color.set(color);
    lightRig.projection.color.set(color);
  }
  function quality(p,renderer){
    const resized=detail!==p.detail;
    detail=p.detail;
    for(let i=0;i<2;i++){
      if(i<detail)ornaments[i]??=ornamentLayer(i+1);
      if(ornaments[i])ornaments[i].visible=i<detail;
    }
    motes.visible=p.stars>0;dust.setDrawRange(0,p.stars);
    if(p.lights&&!lightRig)lightRig=lighting();
    if(lightRig)lightRig.g.visible=p.lights;
    tint();
    ambient.intensity=p.lights?1.19:1.52;
    moon.intensity=p.lights?2.23:1.52;
    // Reuse the map across FPS, lighting and render-scale changes. Three
    // creates a different shadow manager on context restore or MSAA change.
    if(shadows!==p.shadow||shadowCache!==renderer.shadowMap){
      shadowCache=renderer.shadowMap;
      shadows=p.shadow;
      moon.shadow.dispose();moon.shadow.map=null;
      moon.castShadow=shadows>0;
      if(shadows)moon.shadow.mapSize.set(shadows,shadows);
      shadowCache.enabled=!!shadows;
      shadowCache.type=T.PCFShadowMap;
      shadowCache.autoUpdate=false;
      shadowCache.needsUpdate=!!shadows;
      for(const m of mats.values())if(m.isMeshPhongMaterial)m.needsUpdate=true;
    }
    for(const id of ['panel','walnut','stone','mosaic','label','filigree','dial','lantern']){
      const map=tex[id];
      if(map.anisotropy!==p.filter){map.anisotropy=p.filter;map.needsUpdate=true}
    }
    if(resized){
      scenery.resize(detail);
      if(destination)scenery.draw(destination);
    }
    for(const c of cups)c.light(p.lights);
  }
  function sky(id){
    if(destination===id)return;
    destination=id;
    tint();
    if(id)scenery.draw(id);
    moon.color.set([0xb1d6ff,0x87e7ff,0xa4c8ff,0xffa08b,0xffc1ba,0xffdc9a][id]);
    motes.material.color.set(starColors[id]);
    for(const m of windows)m.color.set(id?0xffffff:m===windows[0]?0x9286ae:0x8d8cb1);
  }
  function update(t,seen,playing,close=playing){
    for(const m of windows)m.map=destination?scenery.map:close&&detail===0?tex.distant:tex.night;
    card.visible=!seen.has('letter');
    if(seen.has('record'))disc.rotation.z=-t*2.8;
    tube.rotation.x=T.MathUtils.lerp(tube.rotation.x,seen.has('scope')?-.87:-1.14,.08);
    motes.rotation.y=t*.013;motes.position.y=Math.sin(t*.4)*.09;
    if(destination===2)motes.position.y-=.43*Math.sin(t*.18);
    markers.forEach((m,i)=>{
      m.visible=!playing&&!seen.has(objects[i].id);
      m.position.y=(i?objects[i].y+.86:1.98)+Math.sin(t*2+i)*.043;
      m.scale.setScalar((i?.58:.36)+.09*Math.sin(t*2.5+i));
    });
    cups.forEach(c=>c.update(t));
  }
  function canStand(x,z){
    return Math.abs(x)<6.16&&Math.abs(z)<6.04&&!colliders.some(([l,r,b,f])=>x>l-.235&&x<r+.235&&z>b-.235&&z<f+.235);
  }
  return {update,cups,canStand,door,sky,tick,quality,textures:[...Object.values(tex),scenery.map]};
}

// One reusable sky texture instead of an extra panorama download per stop.
// The horizon sits at 68%: it clears the windowsill in the seated camera.
function panorama(image){
  const canvas=document.createElement('canvas'),w=1536,h=768;
  canvas.width=w;canvas.height=h;
  const c=canvas.getContext('2d'),map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  function resize(detail){
    const scale=1+detail*.5;
    if(canvas.width===w*scale)return;
    map.dispose();canvas.width=w*scale;canvas.height=h*scale;
    c.setTransform(scale,0,0,scale,0,0);
  }
  const line=(x,y,X,Y,color,width=1)=>{
    c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.lineWidth=width;c.strokeStyle=color;c.stroke();
  };
  function gradient(a,b,stops){
    const g=c.createLinearGradient(0,a,0,b);
    stops.forEach(([p,v])=>g.addColorStop(p,v));c.fillStyle=g;c.fillRect(0,a,w,b-a);
  }
  function draw(id){
    let seed=537;
    const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
    c.drawImage(image,0,0,w,h);
    if(id===1){
      gradient(0,524,[[0,'#14275644'],[.81,'#00789944'],[1,'#72f2e7cb']]);
      gradient(524,h,[[0,'#137b8d'],[.4,'#112353'],[1,'#090f2a']]);
      for(let i=0;i<4300;i++){
        const x=rnd()*w,y=524+230*rnd()**2;
        line(x,y,x+2+rnd()*(y-495)*.12,y,rnd()>.4?'#7fe4d775':'#071c46aa');
      }
      line(0,524,w,524,'#b8ffff',2);
    }else if(id===2){
      gradient(0,h,[[0,'#14416522'],[.54,'#87e4ee55'],[.75,'#c7faffb0'],[1,'#b9ceff']]);
      for(let i=0;i<128;i++){
        c.save();c.translate(rnd()*w,rnd()>.38?552+rnd()*52:241+rnd()*47);c.rotate(rnd()*3);
        const length=7+rnd()*35;
        for(let j=0;j<6;j++){
          c.rotate(Math.PI/3);line(0,0,0,length,'#e2ffffc0',1.5);
          for(const s of [-1,1])line(0,length*.52,s*length*.22,length*.74,'#e2ffff99');
        }
        c.restore();
      }
    }else if(id===3){
      c.save();c.translate(0,h);c.scale(1,-1);c.drawImage(image,0,0,w,h);c.restore();
      gradient(210,h,[[0,'#290e3966'],[.45,'#f25b6299'],[.72,'#ffb15fbd'],[1,'#3c194669']]);
      line(0,365,w,365,'#221937',11);
      for(let x=0;x<w;x+=256){
        line(x,360,x,473,'#251d39',11);
        for(let i=0;i<32;i++){
          const a=i/32,Y=400+269*(a-.5)**2;
          line(x+i*8,367,x+i*8,Y,'#31203d99');
          line(x+i*8,Y,x+(i+1)*8,400+269*(a+1/32-.5)**2,'#ffb16b',2);
        }
      }
    }else{
      const dawn=id===5;
      gradient(0,h,dawn?[[0,'#0c1f50'],[.44,'#527cbd'],[.6,'#e19186'],[.7,'#ffdc8a'],[1,'#6d4264']]:
        [[0,'#11133566'],[.54,'#4b285edd'],[.69,'#fa7d70ec'],[.8,'#ffaa82'],[1,'#412a52']]);
      const x=864,y=dawn?477:565;
      const glow=c.createRadialGradient(x,y,16,x,y,205);
      glow.addColorStop(0,'#fffed3');glow.addColorStop(.4,'#ffb46b88');glow.addColorStop(1,'#ff887800');
      c.fillStyle=glow;c.fillRect(0,0,w,h);
      c.beginPath();c.arc(x,y,dawn?35:23,0,Math.PI*2);c.fillStyle='#fffbd9';c.fill();
      for(let i=0;i<112;i++){
        const xx=rnd()*w,yy=375+rnd()*180;
        line(xx,yy,xx+30+rnd()*125,yy-5,'#ffd7bf3b',1+3*rnd());
      }
      for(let j=0;j<3;j++){
        c.fillStyle=['#9255717a','#4c395da6','#252442'][j];
        for(let i=0;i<w;i+=9){
          const top=526+32*j+rnd()*33+Math.sin(i*.028)*13;
          c.fillRect(i,top,10,h-top);
          if(rnd()>.8)c.fillRect(i+4,top-14,2,14);
        }
      }
    }
    map.needsUpdate=true;
  }
  return {draw,map,resize};
}

// The inner surface and shell use independent normals, so the bright fluid
// remains legible inside the cut glass without a transmission render pass.
function makeCups(scene,tex){
  const gold=new T.MeshPhongMaterial({color:0xe0ae68,emissive:0x452014,specular:0xffecc1,shininess:39});
  const bright=new T.MeshBasicMaterial({color:0xffedba});
  const dark=new T.MeshPhongMaterial({color:0x173656,specular:0xffebcb,shininess:31});
  const trim=new T.MeshBasicMaterial({map:tex.filigree,transparent:true,opacity:.87,depthWrite:false});
  const vertexShader=`
    varying vec3 n;varying vec3 v;varying vec3 p;varying vec2 st;
    void main(){
      vec4 view=modelViewMatrix*vec4(position,1.);
      st=uv;n=normalMatrix*normal;v=-view.xyz;p=position;
      gl_Position=projectionMatrix*view;
    }`;
  function crystal(wine,uniforms){
    return new T.ShaderMaterial({vertexShader,uniforms,transparent:!wine,depthWrite:wine,
      fragmentShader:`
      varying vec3 n;varying vec3 v;varying vec3 p;varying vec2 st;
      uniform vec3 hue;uniform float time;uniform float lamps;
      float beam(float a,float b,float w){return 1.-smoothstep(0.,w,abs(a-b));}
      void main(){
        vec3 N=normalize(n),V=normalize(v);
        float f=max(0.,dot(N,V)),edge=pow(1.-f,1.55);
        float x=N.x+.095*sin(p.y*29.)-.21*V.x;
        float y=clamp((p.y-.09)/.13,0.,1.);
        float facets=.5+.5*cos(st.x*75.3982);
        float strip=beam(x,-.58,.09)+.53*beam(x,-.45,.035)+.83*beam(x,.7,.1);
        float star=pow(max(dot(N,normalize(vec3(-.55,.19,.84))),0.),125.);
        vec3 tint;
        float alpha=1.;
        if(${wine}){
          float glow=beam(y,.21+.037*sin(x*6.+time*1.2),.23);
          float line=beam(y,.915+.04*sin(x*6.),.035);
          float flute=(1.-y)*pow(facets,4.);
          tint=hue*(.26+.55*y+glow*1.2+flute*.62+edge*1.1)
            +vec3(.12,.26,.5)*(glow*.16+line*.35)+vec3(.008,.004,.027);
          tint+=sqrt(hue)*(.085*facets*y+.48*glow*edge);
          tint=mix(tint,sqrt(hue)+vec3(.18),smoothstep(.815,1.,N.y));
        }else{
          tint=vec3(.22,.42,.62)*(.3+edge)+vec3(.32,.17,.06)*facets;
          float spec=strip*(.4+.4*y)+star*1.3+beam(x,.9,.04);
          tint+=vec3(.81,.94,1.)*spec+vec3(1.,.7,.38)*edge*.8;
          alpha=min(.95,.085+.75*edge+.73*spec+.04*(1.-y)*facets);
          float amber=lamps*(beam(abs(N.x),.82,.075)*.7+beam(abs(N.x),.71,.026))*(.46+.54*y);
          tint+=vec3(1.,.52,.18)*amber;
          alpha=min(.98,alpha+amber*.35);
        }
        gl_FragColor=vec4(tint,alpha);
        #include <colorspace_fragment>
      }`});
  }
  return [-1,0,1].map((slot,i)=>{
    const root=new T.Group(),body=new T.Group();root.add(body);
    root.position.set(slot*.35,1.084,-2.015);scene.add(root);
    const uniforms={hue:{value:new T.Color()},time:{value:0},lamps:{value:0}};
    const enamel=new T.MeshBasicMaterial({color:0x47d9ff});
    function add(geo,m,y=0,base=false){
      const obj=new T.Mesh(geo,m);obj.position.y=y;(base?root:body).add(obj);return obj;
    }
    const lathe=(p,m,base=false)=>add(new T.LatheGeometry(p.map(a=>new T.Vector2(...a)),72),m,0,base);
    const band=(r,y,t,m,base=false)=>{const o=add(new T.TorusGeometry(r,t,8,72),m,y,base);o.rotation.x=Math.PI/2;return o;};
    const dial=new T.MeshBasicMaterial({map:tex.dial,color:0xffdfad,transparent:true,opacity:.86,depthWrite:false});
    const coaster=add(new T.CircleGeometry(.135,72),dial,.005,true);coaster.rotation.x=-Math.PI/2;
    const shade=add(new T.PlaneGeometry(.48,.38),new T.MeshBasicMaterial({map:tex.glow,color:0x060211,transparent:true,opacity:.99,depthWrite:false}),.0005,true);
    shade.rotation.x=-Math.PI/2;
    // Light refracted by the drink stays on the bar, not on the tilted glass.
    const caustic=add(new T.PlaneGeometry(.46,.44),new T.MeshBasicMaterial({
      map:tex.glow,transparent:true,depthWrite:false,blending:T.AdditiveBlending
    }),.006,true);
    caustic.rotation.x=-Math.PI/2;
    caustic.renderOrder=1;
    add(new T.CylinderGeometry(.134,.14,.003,80),dark,.002,true);
    band(.135,.004,.0014,gold,true);
    lathe([[0,.006],[.053,.006],[.064,.009],[.063,.012],[.044,.015],[.022,.018],[.018,.025],[.012,.03],[.009,.041],[.007,.051],[.01,.081],[.014,.087],[.013,.099],[.037,.107],[.047,.117]],gold);
    lathe([[.011,.035],[.019,.046],[.021,.058],[.019,.07],[.009,.082]],dark);
    const jewel=add(new T.OctahedronGeometry(.011),enamel,.058);jewel.position.z=.018;
    jewel.scale.set(.68,1.4,.6);
    const profile=[[.008,.099],[.03,.105],[.049,.112],[.063,.12],[.076,.132],[.084,.149],[.089,.168],[.091,.188],[.09,.21],[.085,.233],[.083,.25],[.084,.263]];
    const shell=lathe(profile,crystal(false,uniforms));shell.renderOrder=3;
    const pattern=lathe(profile.map(([r,y])=>[r+.0004,y]),trim);pattern.renderOrder=4;
    const liquid=lathe([[0,.108],[.03,.111],[.046,.118],[.06,.126],[.071,.136],[.08,.154],[.085,.17],[.087,.19],[.085,.214],[.082,.217],[.078,.216],[.069,.215],[0,.215]],crystal(true,uniforms));
    for(const [r,y,w,m] of [[.084,.263,.002,gold],[.083,.265,.00087,bright],[.083,.252,.001,gold],[.046,.112,.002,gold],[.063,.12,.0014,gold],[.061,.013,.0016,bright],[.013,.037,.002,gold],[.014,.079,.002,gold],[.017,.099,.0026,bright]])band(r,y,w,m);
    function sprite(map,x,y,z,size,color=0xffffff){
      const a=new T.Sprite(new T.SpriteMaterial({map,color,depthWrite:false,blending:T.AdditiveBlending}));
      a.scale.setScalar(size);a.position.set(x,y,z);a.renderOrder=5;body.add(a);return a;
    }
    const sparkle=sprite(tex.spark,-.044,.221,.082,.056);
    const glint=sprite(tex.glow,0,.17,.065,.325);
    const low=sprite(tex.spark,.046,.139,.067,.032,0xffca7d);
    const bubbles=[];
    for(let j=0;j<14;j++){
      const b=add(new T.SphereGeometry(.0016+j%4*.0007,7,5),j%3?bright:enamel);
      b.position.x=Math.sin(j*4.14)*.066;bubbles.push(b);
    }
    const meniscus=band(.082,.216,.001,bright);
    let chosen=false,hover=false,level=1;
    // Pivot the shrinking volume at the bottom of the bowl, not at the
    // foot. Its radius follows the taper, including the bright surface rim.
    function fill(value){
      const v=T.MathUtils.clamp(value,0,1);
      if(level===v)return;
      level=v;
      const radius=Math.sqrt(v*(2-v));
      liquid.scale.set(radius,v,radius);
      liquid.position.y=.108*(1-v);
      meniscus.scale.setScalar(radius);
      meniscus.position.y=.108+.108*v;
      liquid.visible=meniscus.visible=glint.visible=sparkle.visible=low.visible=v>.008;
      bubbles.forEach((b,j)=>b.visible=v>.15&&j<Math.max(0,Math.ceil(14*v)));
    }
    function reveal(color,select=false){
      chosen=select;uniforms.hue.value.set(color||0x684cbe);
      glint.material.color.set(color||0x8173f2);
      caustic.material.color.copy(glint.material.color);
      enamel.color.copy(glint.material.color).lerp(new T.Color(0xffffff),.29);
      dial.color.set(color||0xf3cb81);
    }
    reveal(null);
    function update(t){
      uniforms.time.value=t;
      if(level>.15)bubbles.forEach((b,j)=>{
        if(!b.visible)return;
        const f=(t*(.38+.073*(j%4))+j/14)%1;
        b.position.y=.108+(.031+f*.075)*level;
        b.position.x=Math.sin(j*4.14)*.066*Math.sqrt(level);
        b.position.z=Math.sqrt(.087**2*level-b.position.x**2)-Math.max(0,.18-b.position.y)*.37*level;
        b.scale.setScalar(Math.sin(f*Math.PI)*.88);
      });
      sparkle.material.opacity=.54+.4*Math.cos(t*3+i*4);
      low.material.opacity=.51+.41*Math.sin(t*4.7+i);
      glint.material.opacity=level*((hover||chosen)?.75:.31);
      coaster.rotation.z=.12*t*(i===1?-1:1);
      body.position.y=body.userData.raise||(hover?.015+.003*Math.sin(4*t):0);
      const {x,y,z}=body.position;
      caustic.visible=!!uniforms.lamps.value&&level>.008&&y<.14;
      if(caustic.visible){
        caustic.position.x=x-slot*.068;
        caustic.position.z=z+.079;
        caustic.material.opacity=.62*level*(1-y/.14);
      }
    }
    function move(x=0,y=0,z=0,tilt=0,roll=0){
      const s=root.scale.x;body.position.set(x/s,y/s,z/s);body.userData.raise=y/s;
      body.rotation.set(tilt,0,roll);
    }
    return {root,reveal,update,move,fill,get level(){return level},hover:v=>{hover=v},light:v=>{uniforms.lamps.value=Number(v)}};
  });
}
