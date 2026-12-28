// 星间夜谈 · 留杯航线。规则与帧率、动画和存档分离；各行动只在对应阶段生效。
export const cards={
  kindle:{name:'点火',need:0,info:'自己立即 +3',type:'fire'},
  steer:{name:'引航',need:3,info:'指定她的杯',type:'orbit'},
  aegis:{name:'隔热',need:0,info:'自己本杯 −4',type:'ice'},
  flare:{name:'超燃',need:7,info:'她杯 ×2，你 +2',type:'fire'},
  wake:{name:'尾迹',need:4,info:'她 +2，连打 +4',type:'orbit'},
  tide:{name:'潮汐',need:9,info:'本杯你 −3，她 +3',type:'ice'}
};
export const drinks=[
 {name:'地狱味美思',color:0x45e4cf,power:1,tp:1,card:'kindle',draw:[['kindle',70],['steer',20],['aegis',10]]},
 {name:'地狱龙舌兰',color:0xff8174,power:5,tp:1,card:'flare',draw:[['kindle',70],['steer',20],['aegis',10]]},
 {name:'水',color:0x54a9ff,power:-3,tp:1,card:'aegis',draw:[['aegis',70],['kindle',20],['steer',10]],ignoreGlassEffects:true},
 {name:'地狱生命之水',color:0xff5028,power:9,tp:2,card:'tide',draw:[['flare',70],['wake',20],['tide',10]],drawOnlyByTransform:true},
 {name:'路西法苦艾酒',color:0xbc84ff,power:1,tp:2,card:'steer',special:'wake',draw:[['kindle',70],['steer',20],['aegis',10]],specialDrink:true},
 {name:'别西卜蜂蜜酒',color:0x90dc4f,power:1,tp:2,card:'steer',special:'tide',draw:[['kindle',70],['steer',20],['aegis',10]],specialDrink:true},
 {name:'阿斯莫雷托',color:0xf2bd68,power:1,tp:3,card:'kindle',special:'flare',draw:[['kindle',70],['steer',20],['aegis',10]],specialDrink:true},
 {name:'撒旦伏特加',color:0xe56a9c,power:5,tp:2,card:'flare',special:'wake',draw:[['kindle',70],['steer',20],['aegis',10]],specialDrink:true},
 {name:'曼莫特罗',color:0x8e6ce8,power:5,tp:2,card:'flare',special:'tide',draw:[['kindle',70],['steer',20],['aegis',10]],specialDrink:true},
 {name:'利维亚维特',color:0xd6e58d,power:5,tp:3,card:'flare',special:'aegis',draw:[['kindle',70],['steer',20],['aegis',10]],specialDrink:true},
 {name:'别西卜波旁',color:0xd96a3d,power:5,tp:3,card:'flare',special:'kindle',draw:[['kindle',70],['steer',20],['aegis',10]],specialDrink:true},
 {name:'阿斯塔龙舌兰',color:0x8ad6d3,power:1,tp:3,card:'steer',draw:[['kindle',70],['steer',20],['aegis',10]],specialDrink:true,followsBartender:true}
];
export const stops=[
 {name:'初灯站',cap:22,limit:22,rule:'留杯升温 +2',line:'来试试这趟夜车的规矩？谁的醉意先碰到红线，谁就输了。',music:{mid:7,high:14,sourceMax:15}},
 {name:'回声湾',cap:23,limit:27,rule:'留杯升温 +4，她会反制连打',line:'海湾会把每一道火光都映回来。把最烈的那一杯留到下一轮，怎么样？',music:{mid:14,high:27,sourceMax:30}},
 {name:'破晓港',cap:24,limit:32,rule:'全场 +1，她能反击与爆发',line:'再过一站，天就亮了。这次我可不会轻易接下你递来的杯子。',music:{mid:21,high:41,sourceMax:45}}
];
// 原作的绝对阈值来自 DA_GameLevel_01..05；网站版三个航站使用自定义上限，
// 因此先按当前航站上限归一化，等航站数值定稿后可直接替换为绝对阈值。
export function musicTier(g){
 const m=stops[g?.route??0]?.music||stops[0].music;
 const scale=Math.max(.01,(g?.cap||m.sourceMax)/m.sourceMax);
 const mid=Math.max(1,Math.round(m.mid*scale));
 const high=Math.max(mid+1,Math.round(m.high*scale));
 return g?.you>=high?2:g?.you>=mid?1:0;
}
export const endings={
 win:['01　/　FIRST LIGHT','先到的晨光','她放下空杯，笑着在你的车票上盖了一颗星。「这站你赢了。下一站，换我来点单吧。」'],
 loss:['02　/　NIGHT WATCH','再坐一会儿','流萤把最后一杯换成温水。「不用急着赢。下一次，记得把隔热留给最烫的那杯。」'],
 draw:['03　/　IN TANDEM','同一秒的焰火','两只杯底同时落在桌面。谁都没有再提胜负。窗外，是刚好赶上的一场流星雨。'],
 dawn:['04　/　HOMEBOUND','把清晨寄给你','三张车票、一张合照和一幅星图，都放进了那封没寄出的信。「地址就写，下一趟夜车的靠窗座位。」']
};
export const clues={
 record:{name:'旧唱片',body:'唱片空白的最后一圈，刻着两道小小的火痕。你跟着唱针，在同一拍打出了两张牌。',bonus:'开局多一张「尾迹」'},
 scope:{name:'星轨底片',body:'镜片里有三颗星，亮度不一。调一下焦距，原来那是吧台上的三只杯子。',bonus:'每局多一次换单'},
 letter:{name:'未寄的明信片',body:'「玻璃很烫。我在杯托里多装了一层隔热片。下次一起试试？」落款是一只小小的萤火虫。',bonus:'隔热多抵消 1 点'}
};
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
export function profile(raw={}){
 const int=(n,max)=>Number.isInteger(n)?clamp(n,0,max):0;
 return {stage:int(raw?.stage,2),dust:int(raw?.dust,9999),rank:int(raw?.rank,3),
  items:Object.keys(clues).filter(k=>raw?.items?.includes?.(k)),
  endings:Object.keys(endings).filter(k=>raw?.endings?.includes?.(k)),taught:raw?.taught===true};
}
export function upgrade(save){
 if(save.dust<3||save.rank>=3)return false;
 save.rank++;save.dust-=3;return true;
}
function mixed(arr,rng){
 const a=arr.slice();
 for(let i=a.length-1;i>0;i--){
   const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]];
 }
 return a;
}
const pour=id=>({...drinks[id],id});
export function newTable(save,index=0,guide=false,rng=Math.random){
 const route=guide?0:clamp(index,0,save.stage);
 const g={route,guide,rng,round:0,maxRounds:6,history:[],stage:'ready',dust:0,chain:[],stock:[],
   cap:stops[route].cap+save.rank,limit:stops[route].limit,you:0,her:0,
   reserve:null,crossing:null,swapped:false,rerolls:2+Number(save.items.includes('scope')),shield:4+Number(save.items.includes('letter')),
   hand:['kindle','steer','aegis','flare'],result:null,claimed:false};
 if(save.items.includes('record'))g.hand.push('wake');
 deal(g);
 return g;
}
function offer(g){
 // The held cup remains face-up, anchored in the middle, even across redraws.
 const pool=mixed(drinks.map((_,i)=>i).filter(i=>i!==g.reserve?.id),g.rng);
 const first=g.guide&&g.round===1;
 if(first)g.stock=[3,5,1].map(pour);
 else if(g.guide&&g.round===2&&g.reserve)g.stock=[pour(0),g.reserve,pour(2)];
 else g.stock=[pour(pool[0]),g.reserve||pour(pool[2]),pour(pool[1])];
}
export function renew(g){
 if(g.stage!=='offer'||!g.rerolls||g.guide)return false;
 const old=g.stock.map(d=>d.id);
 g.rerolls--;offer(g);
 if(g.stock.every(d=>old.includes(d.id)))g.stock[0]=pour(drinks.map((_,i)=>i).find(i=>!old.includes(i))??0);
 return true;
}
function strategy(g){
 if(g.route===2&&g.her>=20&&g.history.at(-1)?.intent!=='pulse')return ['pulse','爆发','你本杯 +4','最后这一段路，要跟紧我。'];
 if(g.round===1)return ['invite','举杯','','第一杯，你先选吧。'];
 if(g.her>=g.limit-6&&g.history.at(-1)?.intent!=='guard')return ['guard','护盾','她本杯 −3','这一杯，我要加点冰。'];
 if(g.reserve&&g.reserve.power>=5)return ['dodge','避热','','中间这杯太烈，留给你吧。'];
 if(g.reserve&&g.reserve.power<=3)return ['take','续杯','','这杯温和，我先拿它。'];
 if(g.route>0&&g.round%2===0)return ['counter','反击','你连打则本杯 +3','连着打牌？小心我反击哦。'];
 if(g.round%3===0)return ['spark','升温','你本杯 +2','我也会给杯子加温哦。'];
 return ['invite','举杯','','你打算把哪一杯留到下一轮？'];
}
function cupCue(g,kind){
 if(!g.reserve)return '在可选杯中随机选择';
 if(kind==='guard')return g.reserve.power<=3?'优先拿中央低杯':'避开中央留杯';
 if(g.reserve.power>=5)return '避开中央烈杯';
 if(g.reserve.power<=3)return '优先拿中央低杯';
 return '中央留杯为普通备选';
}
function deal(g){
 g.round++;g.stage='offer';g.chain=[];g.assigned=-1;g.pending=false;g.block=0;g.burn=0;g.double=false;
 g.heat=(g.route===2?1:0)+Math.max(0,g.round-6);
 const [kind,name,effect,line]=strategy(g);
 g.intent=[kind,name,[effect,cupCue(g,kind)].filter(Boolean).join(' · '),line];
 offer(g);
}
export function shuffle(g){
 if(g.stage!=='offer')return false;
 g.stage='play';
 const a=mixed(g.stock.filter(d=>d!==g.reserve),g.rng);
 if(g.reserve)a.splice(1,0,g.reserve);
 g.stock=g.guide&&g.round===1?[1,3,5].map(pour):a;
 return true;
}
// Guided actions are a removable overlay on a normal first encounter.
export function lesson(g){
 if(!g.guide)return null;
 if(g.round===1){
   if(g.stage==='offer')return ['lock','① 先看酒单。每杯标着醉意和喝完得到的牌。点「洗杯」。'];
   if(g.result)return ['keep','⑥ 你抽到了引航。留住没喝的酒，下轮它会升温。'];
   if(!g.chain.length)return ['kindle','② 先打「点火」加 3 醉意，点亮原本不能用的「引航」。'];
   if(!g.pending&&!g.chain.includes('steer'))return ['steer','③ 门槛不扣醉意。继续打「引航」，替流萤挑一杯。'];
   if(g.pending)return ['cup0','④ 点左杯递给她。这里只是指定，还没结算。'];
   return ['cup1','⑤ 再点中杯给自己，双方一起喝。先触线的人输。'];
 }
 if(g.stage==='offer')return ['lock','留杯明放在中央。洗杯后，试试「超燃」接「引航」。'];
 if(g.assigned===1&&g.block)return ['cup0','现在拿左杯。隔热已生效，结算后自由出牌。'];
 if(g.double&&g.assigned===1)return ['aegis','她将喝下 8 × 2。用「隔热」抵消自己的风险。'];
 if(!g.double)return ['flare','醉意达到 7，打「超燃」让她的杯翻倍。'];
 if(g.pending)return ['cup1','把上轮留下的逆焰指定给她，即使她想避开。'];
 if(g.assigned<0)return ['steer','连打「引航」，把翻倍用在最烈的留杯上。'];
 return null;
}
export function reason(g,id){
 if(g.stage!=='play'||!g.hand.includes(id))return '现在不能出牌';
 if(g.pending)return '请先指定一杯';
 if(g.guide&&id!==lesson(g)?.[0])return '请跟随高亮，或跳过指引';
 if(cards[id].need>g.you)return '还差 '+(cards[id].need-g.you)+' 点醉意';
 if(id==='steer'&&g.assigned>=0)return '已经指定';
 if(id==='flare'&&g.double)return '本杯已经翻倍';
 if(id==='kindle'&&g.you+3>=g.cap)return '点火会触线';
 return '';
}
export function play(g,index){
 const id=g.hand[index];
 if(!id||reason(g,id))return false;
 if(id==='steer'){g.pending=true;return true}
 g.hand.splice(index,1);
 if(id==='kindle')g.you+=3;
 if(id==='aegis')g.block+=g.shield;
 if(id==='flare')g.double=true;
 if(id==='wake')g.burn+=g.chain.length?4:2;
 if(id==='tide'){g.block+=3;g.burn+=3}
 g.chain.push(id);
 return true;
}
export function cancel(g){
 if(!g.pending||g.stage!=='play'||g.guide)return false;
 g.pending=false;return true;
}
export function canPick(g,i){
 if(g.stage!=='play'||!Number.isInteger(i)||!g.stock[i]||i===g.assigned)return false;
 return !g.guide||lesson(g)?.[0]==='cup'+i;
}
export function effect(g){
 const [intent]=g.intent;
 const extra=intent==='pulse'?4:intent==='spark'?2:intent==='counter'&&g.chain.length>=2?3:0;
 return {me:g.heat+extra+(g.double?2:0)-g.block,her:g.heat+g.burn-(intent==='guard'?3:0),times:g.double?2:1};
}
export function delta(g,d,her=false){
 const e=effect(g);
 return her?d.power*e.times+e.her:d.power+e.me;
}
// Only use public information to estimate possible doses. Never reveal a hidden slot to the UI or AI.
export function possibilities(g,i,her=false){
 const pool=g.stage!=='play'||g.reserve&&i===1?[g.stock[i]]:g.stock.filter(d=>d!==g.reserve);
 const v=pool.map(d=>delta(g,d,her));
 return [Math.min(...v),Math.max(...v)];
}
function pickForHost(g,me){
 if(g.assigned>=0)return g.assigned;
 const left=[0,1,2].filter(i=>i!==me);
 // 原作 GA_Fam_SelectGlass：先排除已被选中的杯子，再从剩余杯子里随机选。
 // 梵规则或特殊酒诡卡可以在外围改写这个选择；普通状态不读取隐藏杯的度数。
 return left[Math.floor(g.rng()*left.length)];
}
export function nextPower(g,d){return Math.max(-3,Math.min(12,d.power+(g.route===1?4:2)))}
export function choose(g,i){
 if(!canPick(g,i))return false;
 if(g.pending){
   g.assigned=i;g.pending=false;g.hand.splice(g.hand.indexOf('steer'),1);g.chain.push('steer');
   return 'assigned';
 }
 const j=pickForHost(g,i);
 // This late-game exception happens AFTER both picks. The other drinker's
 // choice is frozen: neither a redraw nor a second AI roll is allowed.
 if(!g.swapped&&g.you>=14){
   g.stage='crossing';g.crossing={i,j,k:3-i-j};return 'crossing';
 }
 return settle(g,i,j);
}
export function cross(g,swap){
 if(g.stage!=='crossing')return false;
 const {i,j,k}=g.crossing;
 g.crossing=null;
 if(swap)g.swapped=true;
 return settle(g,swap?k:i,j,swap);
}
function settle(g,i,j,swap=false){
 const k=3-i-j;
 const a=delta(g,g.stock[i]),b=delta(g,g.stock[j],true);
 g.you=Math.max(0,g.you+a);g.her=Math.max(0,g.her+b);
 let end=g.you>=g.cap?g.her>=g.limit?'draw':'loss':g.her>=g.limit?'win':null;
 if(!end&&g.round>=g.maxRounds){
   const me=g.you/g.cap,her=g.her/g.limit;
   end=her>me?'win':her<me?'loss':'draw';
 }
 const drink=g.stock[i],draw=drawCard(g,drink);
 const draws=[draw,...(drink.special?[drink.special]:[])];
 // Keep the newest card. In a full hand, replace the oldest; an empty hand gets a safety card.
 const lost=[];
 const extra=!g.hand.length;
 if(extra)g.hand.push('kindle');
 for(const id of draws){if(g.hand.length>=5)lost.push(g.hand.shift());g.hand.push(id)}
 g.stage='result';g.result={i,j,k,a,b,end,draw,draws,extra,lost,lostCard:lost[0]||null,swap,intent:g.intent[0],chain:[...g.chain],stock:g.stock,you:g.you,her:g.her};
 g.history.push(g.result);
 if(g.guide&&g.round===2)g.guide=false;
 return 'toast';
}
function drawCard(g,d){
 const list=d.draw||[[d.card,100]];
 const total=list.reduce((n,item)=>n+item[1],0);
 let roll=g.rng()*total;
 let selected=list[list.length-1][0];
 for(const [id,weight] of list){roll-=weight;if(roll<=0){selected=id;break}}
 return selected;
}
export function advance(g,keep){
 if(g.stage!=='result'||g.result.end||(!keep&&g.guide))return false;
 const d=g.stock[g.result.k];
 g.reserve=keep?{...d,power:nextPower(g,d)}:null;
 if(!keep)g.dust++;
 g.result=null;deal(g);return true;
}
export function claim(g,save){
 if(g.stage!=='result'||!g.result.end||g.claimed)return null;
 const win=g.result.end==='win',dust=g.dust+(win?3:1);
 g.claimed=true;save.dust=Math.min(9999,save.dust+dust);
 const old=save.stage;
 if(win)save.stage=Math.min(2,Math.max(old,g.route+1));
 const name=win&&g.route===2&&save.items.length===3?'dawn':g.result.end;
 if(!save.endings.includes(name))save.endings.push(name);
 return {name,dust,unlock:save.stage>old};
}
