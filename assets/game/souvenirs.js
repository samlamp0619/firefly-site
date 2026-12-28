import * as T from '../vendor/three.module.js';

// Draw the print once per change. The logbook and the object in the player's
// hand use the same ticket artwork; no font, image or model request is needed.
function paper(w,h){
 const el=document.createElement('canvas');
 el.width=w;el.height=h;
 const map=new T.CanvasTexture(el);
 map.colorSpace=T.SRGBColorSpace;
 map.anisotropy=4;
 return {el,c:el.getContext('2d'),map};
}
const gold='#ffdc94',ink='#17203c',mint='#aef7e8';
function line(c,x,y,u,v,color,w=2){
 c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.lineWidth=w;c.strokeStyle=color;c.stroke();
}
function rect(c,x,y,w,h,r,color){
 c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=color;c.fill();
}
function circle(c,x,y,r,color){
 c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();
}
function type(c,words,x,y,size,color,font='serif',align='center'){
 c.fillStyle=color;c.font='bold '+size+'px '+font;c.textAlign=align;c.fillText(words,x,y);
}
function star(c,x,y,r){
 c.beginPath();
 for(let i=0;i<8;i++){
  const a=Math.PI*i/4,l=i%2?r*.32:r;
  c.lineTo(x+Math.cos(a)*l,y+Math.sin(a)*l);
 }
 c.closePath();
}
function ticket({c,map},marks,names){
 const width=1200,height=496;
 c.clearRect(0,0,width,height);
 const bg=c.createLinearGradient(70,0,1040,height);
 bg.addColorStop(0,'#133044');bg.addColorStop(.42,'#1b4250');bg.addColorStop(1,'#151429');
 c.save();rect(c,0,0,width,height,32,bg);c.clip();
 for(let i=0;i<145;i++){
  circle(c,(i*487)%1200,(i*i*17)%497,i%5===4?2.2:1,'#ffe2b775');
 }
 for(let r=80;r<420;r+=16){
  c.beginPath();c.ellipse(460,600,r*1.8,r,-.26,0,Math.PI*2);c.lineWidth=1.5;c.strokeStyle='#8ed5cc20';c.stroke();
 }
 rect(c,944,0,260,height,0,'#f6daa1');
 for(const inset of [14,24]){
  c.beginPath();c.roundRect(inset,inset,width-2*inset,height-2*inset,20);
  c.strokeStyle=inset===14?'#b8804c':'#ce995f';c.lineWidth=inset===14?6:2;c.stroke();
 }
 c.setLineDash([10,9]);line(c,944,24,944,472,'#90563a',4);c.setLineDash([]);
 type(c,'N I G H T   E X P R E S S     /     0 0 : 0 0',474,86,26,gold,'Georgia');
 type(c,'夜  航  车  票',474,174,66,'#fff3cd');
 for(const x of [174,774]){
  line(c,x-80,150,x+80,150,gold);star(c,x,150,16);c.fillStyle=gold;c.fill();
 }
 line(c,144,277,804,277,'#bb9861',3);
 marks.forEach((level,i)=>{
  const x=144+i*165;
  circle(c,x,277,41,ink);star(c,x,277,39);
  c.save();c.clip();c.fillStyle=gold;c.fillRect(x-40,236,level*40,84);c.restore();
  c.strokeStyle=level?gold:'#ebc490';c.lineWidth=4;c.stroke();
  type(c,names[i],x,361,31,level?gold:'#f4e7d1');
 });
 type(c,'初 灯   —   破 晓      ·      两 人 同 行',474,435,27,mint);
 type(c,'双 人 票',1062,100,35,ink);
 for(const r of [67,76]){
  c.beginPath();c.arc(1062,211,r,0,Math.PI*2);c.strokeStyle=ink;c.lineWidth=3;c.stroke();
 }
 star(c,1062,211,60);c.fillStyle=ink;c.fill();
 for(let x=986;x<1139;x+=7)c.fillRect(x,330,2+(x*23)%5,52);
 type(c,'N°  0520',1062,435,30,ink);
 c.globalCompositeOperation='destination-out';
 for(const y of [0,height])circle(c,944,y,26,ink);
 for(const x of [0,width])circle(c,x,248,25,ink);
 c.restore();map.needsUpdate=true;
}
function message({c,map},avatar,reply,seat){
 const bg=c.createLinearGradient(0,0,512,1024);
 bg.addColorStop(0,'#143d50');bg.addColorStop(.48,'#172842');bg.addColorStop(1,'#0b1022');
 c.clearRect(0,0,512,1024);
 rect(c,0,0,512,1024,40,bg);
 for(let i=0;i<75;i++)circle(c,(i*139)%512,170+(i*313)%740,1+i%3,'#d6e9f529');
 rect(c,190,16,132,26,15,'#080a15');
 type(c,reply?'06:05':'23:58',72,48,26,'#fff','sans-serif');
 rect(c,416,28,45,20,4,mint);
 type(c,'流 萤',256,126,44,'#fff');
 type(c,'‹',46,128,52,mint);type(c,'···',447,125,42,mint);
 line(c,16,164,496,164,'#c3fffd55');
 type(c,reply?'今 早':'刚 刚',256,232,26,'#b3cdd8');
 if(reply){
  // The last photo is framed differently for the two promises.
  const g=c.createLinearGradient(0,278,0,538);
  g.addColorStop(0,'#6c7fbd');g.addColorStop(.55,'#ffc290');g.addColorStop(1,'#7c425e');
  rect(c,98,278,388,260,24,g);
  circle(c,348,402,38,'#fff7c3');
  for(let i=0;i<30;i++)line(c,110+i*12,515,110+i*12,445+Math.sin(i*25)*15,'#514363',12);
  rect(c,98,499,388,39,12,ink);
  rect(c,186,278,13,238,2,ink);
  if(seat){
   rect(c,148,397,133,107,24,'#35273c');rect(c,152,401,125,99,22,'#a6535b');
   rect(c,135,475,166,40,12,'#5f3346');rect(c,173,404,82,25,4,'#ffebc5');
  }
 }
 const y=reply?584:302;
 c.save();circle(c,66,y+40,42,'#abd0d8');c.clip();
 c.drawImage(avatar,291,24,435,435,23,y-3,86,86);c.restore();
 rect(c,124,y,364,reply?233:164,24,'#ecf6fb');
 const lines=reply?reply.match(/.{1,8}/gu):['明天早上，','能借我一扇窗吗？'];
 lines.forEach((s,i)=>type(c,s,148,y+65+i*54,39,ink,'sans-serif','left'));
 if(!reply){
  rect(c,124,486,286,86,20,'#a8ecdc');
  for(let i=0;i<17;i++){
   const h=6+Math.abs(Math.sin(i*1.87))*28;
   line(c,154+i*9,529-h/2,154+i*9,529+h/2,ink,5);
  }
  type(c,'3″',354,542,36,ink,'sans-serif');
 }
 rect(c,32,889,448,76,35,'#364059');
 type(c,'＋',440,942,44,mint);rect(c,164,997,184,8,4,'#fff');
 map.needsUpdate=true;
}
function plate(w,h,r,d,color){
 const path=new T.Shape(),l=-w/2,b=-h/2,R=w/2,t=h/2;
 path.moveTo(l+r,b);path.lineTo(R-r,b);path.quadraticCurveTo(R,b,R,b+r);
 path.lineTo(R,t-r);path.quadraticCurveTo(R,t,R-r,t);path.lineTo(l+r,t);
 path.quadraticCurveTo(l,t,l,t-r);path.lineTo(l,b+r);path.quadraticCurveTo(l,b,l+r,b);
 const geo=new T.ExtrudeGeometry(path,{depth:d,bevelSegments:3,bevelSize:.009,bevelThickness:.01});
 geo.translate(0,0,-d-.011);
 return new T.Mesh(geo,new T.MeshPhongMaterial({color,specular:0xffdc94,shininess:34}));
}
export function souvenirs(camera,avatar,names){
 const pass=paper(1200,496),screen=paper(512,1024);
 const face=(p,w,h)=>new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:p.map,toneMapped:false,alphaTest:.45,fog:false}));
 const phone=new T.Group(),stub=face(pass,1,496/1200);
 phone.add(plate(1.054,2.054,.115,.088,0xb48653),plate(1.027,2.027,.1,.105,0x1d233b),face(screen,1,2));
 phone.children[0].position.z=-.012;
 for(const [y,h] of [[.51,.16],[.29,.16],[-.14,.28]]){
  const key=plate(.038,h,.017,.052,0xe3b677);
  key.position.set(y>0?-.54:.54,y,-.04);phone.add(key);
 }
 camera.add(stub,phone);stub.visible=phone.visible=false;
 let printed='',displayed=null;
 function stamp(marks){
  if(printed===marks.join(''))return;
  printed=marks.join('');ticket(pass,marks,names);
 }
 function pose(view,amount=1,reply='',seat=false){
  const mail=view==='mail',reading=view==='phone'||mail;
  phone.visible=reading;stub.visible=view==='ticket';
  if(!reading&&!stub.visible)return;
  if(reading&&displayed!==reply){displayed=reply;message(screen,avatar,reply,seat)}
  const h=2*Math.tan(camera.fov*Math.PI/360)*.55,w=h*camera.aspect;
  const portrait=camera.aspect<=1;
  const prop=reading?phone:stub;
  const scale=reading?Math.min(h*(mail?(portrait?.218:.344):.261),w*.62):Math.min(h*.827,w*.86);
  prop.scale.setScalar(scale);
  prop.position.set(mail&&!portrait?w*.209:0,h*((mail?(portrait?.21:0):.146)-.71*(1-amount)),-.55);
  prop.rotation.set(-.075-.26*(1-amount),mail?-.12:.09,reading?-.052:.058);
 }
 return {stamp,pose,print:pass.el};
}
