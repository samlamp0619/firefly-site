import assert from 'node:assert/strict';
import * as G from '../assets/game/tasting.js';

function rngFrom(seed){
 return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
}
function finish(g,end='win'){
 g.stage='result';g.result={end,timeout:false};
 return g.result;
}

// New saves and the previous three-station save both remain valid.
const initial=G.profile();
assert.equal(initial.version,3);
assert.equal(G.lastStop,4);
// The old "read" flag included skips. A reply can be committed only on the
// final scene, without losing an in-progress leg or a previously earned item.
const returning=G.profile({version:3,letterRead:true,reply:'seat',stage:2,resume:2,rank:2,dust:7,cleared:[0,1],tickets:[2],items:['scope']});
assert.equal(G.promised(initial),false);
assert.equal(G.promised(returning),false);
const oldFinish=G.profile({version:3,stage:4,cleared:[4],endings:['win'],letterRead:true,reply:'seat'});
G.signTicket(oldFinish,G.introShots.length-1,'photo');
assert.deepEqual(oldFinish.letters,{win:'seat'});
assert.equal(G.promised(G.profile({openingVersion:G.openingVersion,reply:'missing'})),false);
assert.equal(G.promised(G.profile({openingVersion:G.openingVersion,reply:['seat']})),false);
const last=G.introShots.length-1;
assert.equal(G.introShots[last].action,undefined);
for(const [step,shot] of G.introShots.slice(0,last).entries()){
 assert(shot.action);
 assert.equal(G.signTicket(returning,step,'photo'),false);
}
for(const reply of [null,undefined,'constructor','',false]){
 assert.equal(G.signTicket(returning,last,reply),false);
}
assert.equal(G.promised(returning),false);
assert.equal(G.signTicket(returning,last,'photo'),true);
assert.equal(G.promised(G.profile(JSON.parse(JSON.stringify(returning)))),true);
assert.deepEqual(G.stamps(returning),[2,2,1,0,0]);
assert.equal(returning.rank,2);
assert.equal(returning.dust,7);
assert.equal(returning.resume,2);
assert.deepEqual(returning.items,['scope']);
for(let i=0;i<=G.lastStop;i++){
 assert([0,1].some(a=>G.greeting(returning,i,a)!==G.greeting({...returning,reply:'seat'},i,a)));
}
for(const full of [false,true]){
 const completed=G.profile({version:3,stage:4,tickets:[4],items:full?Object.keys(G.clues):[]});
 G.signTicket(completed,last,'seat');
 const matchup=G.newTable(completed,4);
 finish(matchup);
 const {name}=G.claim(matchup,completed);
 assert.equal(name,full?'dawn':'win');
 G.signTicket(completed,last,'photo');
 assert.equal(G.profile(completed).letters[name],'seat');
 assert.notEqual(G.sendOff(name,'photo'),G.sendOff(name,'seat'));
}
const legacy=G.profile({stage:2,dust:4,rank:1,items:['record'],endings:['win'],taught:true});
assert.equal(legacy.stage,4);
assert.equal(legacy.resume,2);
assert.deepEqual(legacy.cleared,[0,1]);
assert.equal(legacy.dust,4);
assert.deepEqual(legacy.items,['record']);

// The first win stores a half-ticket; the rematch clears that station.
const campaign=G.profile();
const first=G.newTable(campaign,0,false,rngFrom(2));
assert.equal(first.act,0);
assert.equal(first.maxRounds,8);
finish(first);
const ticket=G.claim(first,campaign);
assert.equal(ticket.stamp,true);
assert.deepEqual(campaign.tickets,[0]);
assert.equal(campaign.stage,0);
const second=G.newTable(campaign,0,false,rngFrom(4),2);
assert.equal(second.act,1);
assert.equal(second.cargo,2);
assert.equal(second.hand.includes('steer'),true);
finish(second);
const clear=G.claim(second,campaign);
assert.equal(clear.clear,true);
assert.equal(campaign.stage,1);
assert.deepEqual(campaign.cleared,[0]);
assert.equal(campaign.resume,1);
assert.equal(G.profile(campaign).resume,1);

// All five destinations have two distinct rule sets and increasing match length.
for(const [i,stop] of G.stops.entries()){
 assert.equal(stop.acts.length,2);
 assert.equal(G.chapter(G.profile({version:3,stage:i,tickets:[i]}),i),1);
 for(let act=0;act<2;act++){
  const save=G.profile({version:3,stage:i,tickets:act?[i]:[]});
  const game=G.newTable(save,i,false,rngFrom(100+i*4+act),1);
  assert.equal(game.act,act);
  assert.equal(game.maxRounds,8+i+act);
  assert(game.cap>=stop.cap);
  assert(game.limit>=stop.limit);
  for(let r=0;r<900&&!game.result?.end;r++){
   if(game.stage==='offer'){
    assert(G.shuffle(game));
    continue;
   }
   if(game.stage==='skill'){
    assert(game.options.length===3);
    assert(G.learn(game,game.options[0]));
    continue;
   }
   if(game.stage==='play'){

    for(let n=0;n<2;n++){
     const idx=game.hand.findIndex(id=>!G.reason(game,id));
     if(idx<0)break;
     const id=game.hand[idx];
     if(id==='steer'){
      G.play(game,idx);const pick=game.reserve?1:0;
      if(G.canPick(game,pick))G.choose(game,pick);

     }else G.play(game,idx);
    }
    if(game.pending){
     const pick=game.reserve?1:0;
     if(G.canPick(game,pick))G.choose(game,pick);
    }
    if(game.stage==='play'){
     const opts=[0,1,2].filter(k=>G.canPick(game,k));
     if(opts.length){
      const chosen=opts[Math.floor(game.rng()*opts.length)];
      const result=G.choose(game,chosen);
      if(result==='crossing')G.cross(game,game.rng()<.5);
     }
    }
    continue;
   }
   if(game.stage==='result'){
    if(game.result.end)break;
    assert(G.advance(game,game.rng()<.8));
   }
  }
  assert(game.result?.end,stop.name+' / act '+act+' must end deterministically');
  assert(game.round<=game.maxRounds);
 }
}

// Card thresholds, repeatable effects, drink sampling and capped progression.
const stageOne=G.profile({version:3,stage:1});
const sample=G.newTable(stageOne,1,false,rngFrom(50));
assert.equal(G.musicTier({...sample,you:0}),0);
assert.equal(G.nextPower(sample,{power:5}),9);
sample.stage='play';sample.you=7;sample.hand=['flare','wake'];
assert(G.play(sample,0));
assert.equal(G.effect(sample).times,2);
assert(G.play(sample,0));
assert.equal(G.effect(sample).her,4);

const growth=G.newTable(initial,0,false,rngFrom(9));
growth.stage='result';growth.tp=3;growth.stock=[G.drinks[0],G.drinks[1],G.drinks[2]];
growth.result={end:null,i:0,j:1,k:2};
assert(G.advance(growth,true));
assert.equal(growth.stage,'skill');
growth.options=['horizon'];
assert(G.learn(growth,'horizon'));
assert.equal(growth.cap,27);
assert.equal(growth.stage,'offer');

// The guided first two rounds remain playable and lead into the regular match.
const tut=G.newTable(G.profile(),0,true,rngFrom(1));
for(let guard=0;guard<40&&tut.guide;guard++){
 const [action]=G.lesson(tut);
 if(action==='lock')assert(G.shuffle(tut));
 else if(action==='keep')assert(G.advance(tut,true));
 else if(action.startsWith('cup'))assert(G.choose(tut,Number(action.slice(3))));
 else assert(G.play(tut,tut.hand.indexOf(action)),action);
}
assert.equal(tut.guide,false);
assert.equal(tut.round,2);
assert.equal(tut.result?.end,null);
assert(G.advance(tut,true));
if(tut.stage==='skill')assert(G.learn(tut,tut.options[0]));
assert.equal(tut.round,3);
assert.equal(tut.practice,false);
assert.equal(tut.stock.length,3);
finish(tut);
const player=G.profile();
assert(G.claim(tut,player).stamp);
assert.equal(G.chapter(player,0),1);
assert.equal(G.claim(tut,player),null);
assert.equal(G.newTable(player,0,true).practice,true);
assert.equal(G.profile({letterRead:true,reply:'seat'}).reply,'seat');
assert.equal(G.profile({reply:'unexpected'}).reply,'photo');
for(let i=0;i<=G.lastStop;i++){
 const win=()=>{const table=G.newTable(player,i);finish(table);return G.claim(table,player)};
 if(i>0)assert(win().stamp);
 const lost=G.newTable(player,i);finish(lost,'loss');G.claim(lost,player);
 assert.equal(G.chapter(G.profile(player),i),1);
 if(i===G.lastStop)player.items=Object.keys(G.clues);
 const result=win();
 assert.equal(result.clear,true);
 assert.equal(result.name,i===G.lastStop?'dawn':'win');
 assert.equal(player.resume,Math.min(G.lastStop,i+1));
}
assert(tut.hand.length>=1);
console.log('night game core: campaign, tutorial, 10 match variants, skills, and caps passed');
