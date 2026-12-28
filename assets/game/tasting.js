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
// 一站两幕：上半场拿到车票，下半场带一份补给赴约。规则在开局时锁定。
export const stops=[
 {name:'初灯站',cap:24,limit:24,music:{mid:7,high:14,sourceMax:15},acts:[
  ['试温','留杯升温 +2','你赢一场，车票就亮半颗星。两半拼起来，我们就能去下一站。'],
  ['灯芯','每次留杯，下轮双方 +1','你看，灯亮了一半。还有，别笑话我……那些吓人的酒名，是我照着旧菜单抄的。']]},
 {name:'回声湾',cap:27,limit:30,music:{mid:14,high:27,sourceMax:30},acts:[
  ['潮声','留杯升温 +4','每次碰杯，海湾都会把声音送回来。试试？我一直想知道，两个人的声音会不会多响一会儿。'],
  ['回响','连打两张起，双方 +2','听见了吗？刚才你笑了两次。第二次是海湾学的。']]},
 {name:'霜花庭',cap:30,limit:35,music:{mid:21,high:41,sourceMax:45},acts:[
  ['融雪','每轮都有一杯水','这片玻璃上的霜，我画了好几遍。你们坐着列车醒来，窗户也会这样白茫茫的吗？'],
  ['冰封','留杯降温 3 点，最低 −3','萨姆的面甲上也起过雾。可那时候，我得马上擦掉。今天……我想先画点什么。']]},
 {name:'逆星桥',cap:34,limit:40,music:{mid:27,high:54,sourceMax:60},acts:[
  ['逆流','偶数轮杯面翻倍','糟糕，星星往回走了。做这座桥时，我把你发来的照片拿反了。别告诉三月七。'],
  ['星陨','每三轮送一杯烈酒','我试过把日出也放进梦里。可每次到这里，天就又黑了。照片里只有前一天的晚霞。']]},
 {name:'破晓港',cap:39,limit:46,music:{mid:28,high:55,sourceMax:61},acts:[
  ['晨雾','全场 +1，流萤会爆发','现在你知道我想借什么了吧？我想看看，星穹列车上的一个普普通通的早晨。'],
  ['日出','每过两轮，全场再 +1','天快亮了。等你听到第三声，就睁开眼睛。']]}
];
export const lastStop=stops.length-1;
export const supplies=[
 ['热茶','上限 +3'],['星图','换单 +2'],['信标','起手多一张引航']
];
export const skills={
 ice:['碎冰','立即 −3'], map:['寻路','再换两单'], wick:['余烬','每次连打，她 +1'],
 horizon:['远光','上限 +3'], shield:['霜盾','隔热多挡 2'], compass:['罗盘','补一张引航']
};
export function chapter(save,route){return save.tickets.includes(route)?1:0}
export function musicTier(g){
 const m=stops[g?.route??0]?.music||stops[0].music;
 const scale=Math.max(.01,(g?.cap||m.sourceMax)/m.sourceMax);
 const mid=Math.max(1,Math.round(m.mid*scale));
 const high=Math.max(mid+1,Math.round(m.high*scale));
 return g?.you>=high?2:g?.you>=mid?1:0;
}
// 一张票的两次盖印分别揭开一段记忆；重试不提前播放后续剧情。
export const passages=[
 [
  ['半颗星','车票上洇开一点金色。流萤把它举到灯下。「原来真的能亮啊。我自己试的时候，怎么都不行。」'],
  ['窗外的海','我把剩下的那杯推到窗边。杯里漾起一道小小的浪。等我再抬头，海水已经铺到了天边。']
 ],[
  ['第二声笑','海风卷走了我们的碰杯声。片刻后，窗外传来一阵笑。我和流萤同时指着对方，谁都没承认。'],
  ['一小段录音','她把唱针轻轻提起。「留一点空白吧。等到最后一站，还想录一段。」']
 ],[
  ['留白','流萤用指尖在雾气上画了一扇窗。窗里是一张桌子，两把椅子。窗外什么也没有。'],
  ['慢一点的钟','霜花化开了，列车也慢了下来。「真好。刚刚那一分钟，我一点也没想它还剩几秒。」']
 ],[
  ['颠倒的晚霞','列车驶过倒悬的桥。我认出了筑梦边境的屋顶，连栏杆上那道斜斜的影子都和那天一样。'],
  ['缺的那一格','整卷底片只有最后一格是空的。流萤翻来覆去地看了两遍。「这里本来应该是清晨。」']
 ],[
  ['最后一次停靠','第五颗星亮了一半。流萤借走我的票，在背面写了几笔。「好啦，这下就算你睡过头，也知道往哪儿寄了。」'],
  ['车窗的另一边','第五颗星亮起。流萤把最后一杯放在窗台上，屈起指节。笃、笃……第三声，落在了我额头抵着的玻璃上。']
 ]
];
export const replies={
 photo:['我把第一缕晨光寄给你。','收到啦。连窗上那道小小的额头印也拍进去了。'],
 seat:['我给你留个靠窗的位置。','看见我的座位了。下次，别又拿它放行李哦。']
};
// A promise changes the conversation, never the difficulty or the rewards.
const echoes=[
 ['好，我等你的照片。','那就说好了，靠窗的位置归我。'],
 ['拍照的时候，能把声音也留住吗？就像这片海，碰一下杯，它就学一声。','我坐在靠窗这边，你坐哪儿？……咦，海湾替你答了句「对面」。'],
 ['雾气先别擦。我想在玻璃上画个取景框。你看，这样拍，刚好能装下两个人。','看，我在结霜的玻璃上画了两把椅子。这把是我的，旁边那把……我故意画得近了一点。'],
 ['我把晚霞翻过来，想假装是日出。可我还是想知道，你寄来的清晨会是什么颜色。','我在靠窗那把椅子上系了条丝带。可惜底片里只有晚霞，天一黑，丝带就看不见了。'],
 ['要是来不及对焦，就拍糊一点吧。我想要的是你睁眼看见的第一眼。','其实，能有个人一醒来就记得给我留座……我已经很高兴了。']
];
export function greeting(save,route,act){
 const line=stops[route].acts[act][2],echo=echoes[route][Number(save.reply==='seat')];
 if(route===0&&!act){
   if(!save.cleared.includes(0))return echo+line;
   return save.reply==='seat'?'又回到初灯站了。靠窗的老位置，还是我的吧？':'又回到初灯站了。这次，换我给你拍张照片吧。';
 }
 if(((route===1||route===2)&&!act)||(route===3&&act))return echo;
 if(route===lastStop&&act)return echo+'听到第三声，就睁开眼睛。';
 return line;
}
export const openingVersion=2;
export const introShots=[
 {view:'window',label:'星穹列车　/　熄灯后',text:'观景车厢安静下来。我把外套往上拉了拉，额头抵着冰凉的车窗，正要睡着，口袋里轻轻震了一下。',action:'查看消息'},
 {view:'phone',label:'未读消息　/　流萤',text:'一扇窗？我还没想好怎么回，她又发来一段三秒钟的录音。',action:'听听录音'},
 {view:'ticket',label:'梦中　/　无日期的车票',text:'笃、笃、笃。最后一下，分明是从窗外传来的。我一低头，手里多了张车票。没有日期，只有五颗空心的星。',action:'循着声音往前走'},
 {view:'door',label:'列车尽头　/　没有门牌的房间',text:'平时在这里，往左拐就是我的房间。今晚，走廊却多出一截。门缝里透着光，有人在等我回音。',action:'敲门'},
 {view:'cross',label:'夜航酒馆　/　第一站之前',text:'门里传来一声「哎呀」，接着是杯碟碰在一起的脆响。隔着一整个车厢，我看见流萤正把第三只杯子摆好。',action:'走到吧台前'},
 {view:'host',pose:'happy',label:'流萤　/　初次来访',text:'你真的听见了！我用忆质搭了个小小的候车室。可是，坐在里面的人总是盯着钟看……嗯，那个人就是我。',action:'所以，改成了酒馆？'},
 {view:'host',pose:'shy',label:'流萤　/　第三只杯子',text:'对呀。等人的时候，可以先练练调饮料。你一杯，我一杯，剩下的留给下一站。只是，我一个人碰了好多次杯，钟都没走过。',action:'我和你碰一次试试。'},
 {view:'clock',label:'流萤　/　两个人的车票',text:'……听！刚刚那一声，秒针动了。原来，车票上写的「两人同行」，真的得有另一个人回应才行。',action:'那你想借的窗呢？'},
 {view:'host',pose:'happy',label:'流萤　/　明早的约定',text:'我试着把列车的窗也做了出来。可梦里过了好多个晚上，天都没亮。明天你醒来的时候，能让我也看看那扇窗吗？'}
];
const validReply=value=>typeof value==='string'&&Object.hasOwn(replies,value);
export function promised(save){
 return save?.openingVersion===openingVersion&&validReply(save.reply);
}
export function signTicket(save,step,reply){
 if(step!==introShots.length-1||!validReply(reply))return false;
 save.reply=reply;save.openingVersion=openingVersion;
 return true;
}
export function stamps(save){
 return stops.map((_,i)=>save.cleared.includes(i)?2:chapter(save,i));
}
export const endings={
 win:['01　/　FIRST LIGHT','窗边的早晨','我从观景车厢醒来。玻璃上还留着一点雾气，阳光已经落在了我的袖口。'],
 loss:['02　/　NIGHT WATCH','再坐一会儿','流萤把最后一杯换成温水。「不用急着赢。下一次，记得把隔热留给最烫的那杯。」'],
 draw:['03　/　IN TANDEM','同一秒的焰火','两只杯底同时落在桌面。谁都没有再提胜负。窗外，是刚好赶上的一场流星雨。'],
 dawn:['04　/　HOMEBOUND','把清晨寄给你','醒来时，唱片末尾的空白里，多了我们碰杯的声音。我顺着底片上的箭头，把清晨印在了那张明信片上。']
};
export function sendOff(ending,reply){
 const frame=reply==='seat'?'我挪开背包，把靠窗的空座也拍了进去。':'我赶在第一缕光消失前按下了快门。';
 return endings[ending][2]+frame+(ending==='dawn'?'明信片刚离手，手机就亮了。':'照片刚发出去，手机就震了一下。');
}
export const clues={
 record:{name:'旧唱片',body:'唱针划到尽头，传来三声轻响。是流萤在学敲车窗。她又录了一遍，最后没忍住，笑出了声。',bonus:'开局多一张「尾迹」'},
 scope:{name:'星轨底片',body:'取景器里，筑梦边境的晚霞倒悬在夜空。底片背后画了个小箭头，旁边写着：这边朝上！',bonus:'每局多一次换单'},
 letter:{name:'未寄的明信片',body:'明信片背面写着「寄给明早的我」。收件人是流萤。她把整张正面都空着，像在等一张照片。',bonus:'隔热多抵消 1 点'}
};
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
export function profile(raw={}){
 const int=(n,max)=>Number.isInteger(n)?clamp(n,0,max):0;
 // 老版本第三站是破晓港。保留其进入权限，也可按顺序补玩两处新站。
 const legacy=raw?.version!==3;
 const old=int(raw?.stage,2);
 const stage=legacy?(old===2?lastStop:old):int(raw.stage,lastStop);
 const tickets=stops.map((_,i)=>i).filter(i=>i<=stage&&raw?.tickets?.includes?.(i));
 const cleared=stops.map((_,i)=>i).filter(i=>legacy?i<old: i<=stage&&raw?.cleared?.includes?.(i));
 const unlocked=Object.keys(endings).filter(k=>raw?.endings?.includes?.(k));
 const reply=raw?.reply==='seat'?'seat':'photo';
 const letters={};
 for(const end of ['win','dawn']){
   if(unlocked.includes(end)&&cleared.includes(lastStop)){
     letters[end]=validReply(raw?.letters?.[end])?raw.letters[end]:reply;
   }
 }
 // letterRead used to be set by Skip as well as the final reply. Do not
 // import it as completion or reset any of the existing itinerary.
 return {version:3,stage,tickets,cleared,openingVersion:promised(raw)?openingVersion:0,
  reply,letters,resume:legacy?old:Number.isInteger(raw?.resume)?int(raw.resume,stage):stage,
  dust:int(raw?.dust,9999),rank:int(raw?.rank,3),
  items:Object.keys(clues).filter(k=>raw?.items?.includes?.(k)),
  endings:unlocked,taught:raw?.taught===true};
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
export function newTable(save,index=0,guide=false,rng=Math.random,supply=0){
 const route=guide?0:clamp(index,0,save.stage);
 const act=guide?0:chapter(save,route),stop=stops[route];
 const cargo=act&&supplies[supply]?supply:act?0:-1;
 const g={route,act,cargo,guide,rng,round:0,maxRounds:8+route+act,history:[],stage:'ready',dust:0,chain:[],stock:[],
   tp:0,skills:[],options:[],practice:guide&&(chapter(save,0)===1||save.cleared.includes(0)),
   cap:stop.cap+save.rank+act*2+(cargo===0?3:0),limit:stop.limit+act*4,you:0,her:0,
   reserve:null,crossing:null,swapped:false,rerolls:2+Number(save.items.includes('scope')),shield:4+Number(save.items.includes('letter')),
   hand:['kindle','steer','aegis','flare'],result:null,claimed:false};
 if(save.items.includes('record'))g.hand.push('wake');
 if(cargo===1)g.rerolls+=2;
 if(cargo===2)g.hand.push('steer');
 deal(g);
 return g;
}
function offer(g){
 // The held cup remains face-up, anchored in the middle, even across redraws.
 if(g.guide){
   g.stock=g.round===1?[1,7,0].map(pour):[pour(0),g.reserve,pour(2)];
   return;
 }
 const fixed=g.route===2&&!g.act?2:g.route===3&&g.act&&g.round%3===0?3:null;
 const pool=mixed(drinks.map((_,i)=>i).filter(i=>i!==g.reserve?.id&&i!==3&&i!==2),g.rng);
 if(fixed!==null&&g.reserve?.id!==fixed)pool.unshift(fixed);
 g.stock=[pour(pool[0]),g.reserve||pour(pool[2]),pour(pool[1])];
}
export function renew(g){
 if(g.stage!=='offer'||!g.rerolls||g.guide)return false;
 const old=g.stock.map(d=>d.id);
 g.rerolls--;offer(g);
 if(g.stock.every(d=>old.includes(d.id)))g.stock[2]=pour(drinks.findIndex((_,i)=>i!==2&&i!==3&&!old.includes(i)));
 return true;
}
function strategy(g){
 if(g.route===lastStop&&g.her>=22&&g.history.at(-1)?.intent!=='pulse')return ['pulse','爆发','你本杯 +4','最后这一段路，要跟紧我。'];
 if(g.round===1)return ['invite','举杯','','第一杯，你先选吧。'];
 if(g.her>=g.limit-6&&g.history.at(-1)?.intent!=='guard')return ['guard','护盾','她本杯 −3','这一杯，我要加点冰。'];
 if(g.route>0&&g.round%2===0)return ['counter','反击','你连打则本杯 +3','连着打牌？小心我反击哦。'];
 if(g.round%3===0)return ['spark','升温','你本杯 +2','我也会给杯子加温哦。'];
 return ['invite','举杯','','你打算把哪一杯留到下一轮？'];
}
function deal(g){
 g.round++;g.stage='offer';g.chain=[];g.assigned=-1;g.pending=false;g.block=0;g.burn=0;g.double=false;
 const {route,act,round}=g;
 g.heat=Math.max(0,round-7);
 if(route===0&&act&&g.reserve)g.heat++;
 if(route===lastStop)g.heat+=act?Math.floor((round-1)/2):1;
 g.mult=route===3&&!act&&round%2===0?2:1;
 const [kind,name,effect,line]=strategy(g);
 g.intent=[kind,name,effect||'随机选余杯',line];
 offer(g);
}
export function shuffle(g){
 if(g.stage!=='offer')return false;
 g.stage='play';
 const a=mixed(g.stock.filter(d=>d!==g.reserve),g.rng);
 if(g.reserve)a.splice(1,0,g.reserve);
 g.stock=g.guide&&g.round===1?[0,7,1].map(pour):a;
 return true;
}
// Guided actions are a removable overlay on a normal first encounter.
export function lesson(g){
 if(!g.guide)return null;
 if(g.round===1){
   if(g.stage==='offer')return ['lock','① 先看酒单。每杯标着醉意和成长点 TP。点「洗杯」。'];
   if(g.result)return ['keep','⑥ 你抽到了引航。留住没喝的酒，下轮它会升温。'];
   if(!g.chain.length)return ['kindle','② 先打「点火」加 3 醉意，点亮原本不能用的「引航」。'];
   if(!g.pending&&!g.chain.includes('steer'))return ['steer','③ 门槛不扣醉意。继续打「引航」，替流萤挑一杯。'];
   if(g.pending)return ['cup0','④ 点左杯递给她。这里只是指定，还没结算。'];
   return ['cup1','⑤ 再点中杯给自己，双方一起喝。先触线的人输。'];
 }
 if(g.stage==='offer')return ['lock','留杯明放在中央。洗杯后，试试「超燃」接「引航」。'];
 if(g.assigned===1&&g.block)return ['cup0','现在拿左杯。隔热已生效，结算后自由出牌。'];
 if(g.double&&g.assigned===1)return ['aegis','她将喝下 7 × 2。用「隔热」抵消自己的风险。'];
 if(!g.double)return ['flare','醉意达到 7，打「超燃」让她的杯翻倍。'];
 if(g.pending)return ['cup1','把上轮留下的 +7 指定给她。'];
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
 const combo=g.chain.length>=2;
 const heat=g.heat+Number(g.route===1&&g.act&&combo)*2;
 return {me:heat+extra+(g.double?2:0)-g.block,her:heat+g.burn+Number(combo&&g.skills.includes('wick'))-(intent==='guard'?3:0),times:g.mult*(g.double?2:1)};
}
export function delta(g,d,her=false){
 const e=effect(g);
 return her?d.power*e.times+e.her:d.power*g.mult+e.me;
}
// Only use public information to estimate possible doses. Never reveal a hidden slot to the UI or AI.
export function possibilities(g,i,her=false){
 const pool=g.stage!=='play'||g.reserve&&i===1?[g.stock[i]]:g.stock.filter(d=>d!==g.reserve);
 const v=pool.map(d=>Math.max(her?-g.her:-g.you,delta(g,d,her)));
 return [Math.min(...v),Math.max(...v)];
}
function pickForHost(g,me){
 if(g.assigned>=0)return g.assigned;
 const left=[0,1,2].filter(i=>i!==me);
 // 原作 GA_Fam_SelectGlass：先排除已被选中的杯子，再从剩余杯子里随机选。
 // 梵规则或特殊酒诡卡可以在外围改写这个选择；普通状态不读取隐藏杯的度数。
 return left[Math.floor(g.rng()*left.length)];
}
export function nextPower(g,d){return d.id===2?-3:Math.max(-3,Math.min(12,d.power+(g.route===2&&g.act?-3:g.route===1&&!g.act?4:2)))}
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
 const a=Math.max(-g.you,delta(g,g.stock[i])),b=Math.max(-g.her,delta(g,g.stock[j],true));
 g.you=Math.max(0,g.you+a);g.her=Math.max(0,g.her+b);
 let end=g.you>=g.cap?g.her>=g.limit?'draw':'loss':g.her>=g.limit?'win':null;
 const timeout=!end&&g.round>=g.maxRounds;
 if(timeout){
   const me=g.you/g.cap,her=g.her/g.limit;
   end=her>me?'win':her<me?'loss':'draw';
 }
 const drink=g.stock[i],draw=g.guide&&g.round===1?'steer':drawCard(g,drink);
 if(g.skills.length<2)g.tp+=drink.tp;
 const draws=[draw,...(drink.special?[drink.special]:[])];
 // Keep the newest card. In a full hand, replace the oldest; an empty hand gets a safety card.
 const lost=[];
 const extra=!g.hand.length;
 if(extra)g.hand.push('kindle');
 for(const id of draws){if(g.hand.length>=(g.cargo===2?6:5))lost.push(g.hand.shift());g.hand.push(id)}
 g.stage='result';g.result={i,j,k,a,b,end,timeout,draw,draws,extra,lost,lostCard:lost[0]||null,swap,intent:g.intent[0],chain:[...g.chain],stock:g.stock,you:g.you,her:g.her};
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
 if(g.tp>=3&&!g.guide&&g.skills.length<2){
   g.stage='skill';
   g.options=mixed(Object.keys(skills).filter(k=>!g.skills.includes(k)),g.rng).slice(0,3);
 }else{g.result=null;deal(g)}
 return true;
}
export function learn(g,id){
 if(g.stage!=='skill'||!g.options.includes(id))return false;
 g.tp-=3;g.skills.push(id);g.options=[];
 if(id==='ice')g.you=Math.max(0,g.you-3);
 if(id==='map')g.rerolls+=2;
 if(id==='horizon')g.cap+=3;
 if(id==='shield')g.shield+=2;
 if(id==='compass'){if(g.hand.length>=(g.cargo===2?6:5))g.hand.shift();g.hand.push('steer')}
 g.result=null;deal(g);return true;
}
export function claim(g,save){
 if(g.stage!=='result'||!g.result.end||g.claimed)return null;
 const win=g.result.end==='win',dust=g.practice?0:g.dust+(win?3:1);
 g.claimed=true;save.dust=Math.min(9999,save.dust+dust);
 const old=save.stage;
 const stamp=win&&!g.practice&&!g.act;
 const clear=win&&g.act===1;
 if(stamp&&!save.tickets.includes(g.route))save.tickets.push(g.route);
 if(clear){
   save.tickets=save.tickets.filter(i=>i!==g.route);
   if(!save.cleared.includes(g.route))save.cleared.push(g.route);
   save.stage=Math.min(lastStop,Math.max(old,g.route+1));
 }
 if(!g.practice)save.resume=clear?Math.min(lastStop,g.route+1):g.route;
 const name=clear&&g.route===lastStop&&save.items.length===3?'dawn':g.result.end;
 if(clear&&g.route===lastStop)save.letters[name]=save.reply;
 if(!g.practice&&(!win||clear&&g.route===lastStop)&&!save.endings.includes(name))save.endings.push(name);
 return {name,dust,stamp,clear,unlock:save.stage>old};
}
