import test from 'node:test';
import assert from 'node:assert/strict';
import * as Q from '../assets/game/graphics.js';

const screen={width:1000,height:600,dpr:1,touch:false,maxSide:8192};
const size=(preset,overrides={})=>Q.resolution(Q.presets[preset],{...screen,...overrides});

test('the original renderer remains the default on desktop and touch screens',()=>{
  const original={scale:100,aa:true,filter:4,shadow:0,detail:0,lights:false,stars:315,fps:0,monitor:false};
  assert.deepEqual(Q.normalize(),original);
  assert.equal(Q.presetId(original),'low');
  assert.equal(size('low').ratio,1);
  assert.equal(size('low',{dpr:3}).ratio,1.55);
  assert.equal(size('low',{dpr:3,touch:true}).ratio,1.2);
  assert.deepEqual(['low','medium','high','ultra'].map(id=>size(id).w),[1000,1250,1500,2000]);
});

test('invalid preferences fall back without enabling costly effects',()=>{
  const original=Q.normalize();
  for(const data of [null,false,'ultra',{scale:NaN,aa:1,shadow:5000,lights:'true',detail:-1,fps:999,stars:50000,filter:9,monitor:1}]){
    assert.deepEqual(Q.normalize(data),original);
  }
  for(const [n,v] of [[-5,50],[107,105],[109,110],[999,200]])assert.equal(Q.normalize({scale:n}).scale,v);
});

test('frame rate and monitor do not change the preset; manual effects do',()=>{
  for(const [id,preset] of Object.entries(Q.presets)){
    const prefs=Q.normalize({...preset,fps:45,monitor:true});
    assert.equal(Q.presetId(prefs),id);
    assert.equal(Q.presetId({...prefs,lights:!prefs.lights}),'custom');
    assert.equal(prefs.lights,id!=='low');
    assert.equal(prefs.shadow>0,id!=='low');
  }
});

test('scaling respects pixel and side limits while preserving the aspect ratio',()=>{
  for(const touch of [false,true]){
    const {w,h,limited}=size('ultra',{width:3840,height:2160,dpr:3,touch});
    const cap=touch?4194304:8388608;
    assert.ok(limited&&w*h<=cap&&w*h>cap*.99);
    assert.ok(Math.abs(w/h-16/9)<.002);
  }
  assert.deepEqual(size('ultra',{width:800,height:1600,maxSide:2048}),{w:1024,h:2048,ratio:1.28,limited:true});
  assert.equal(size('medium').limited,false);
});

test('GPU fallbacks do not overwrite the selected quality',()=>{
  const prefs=Q.normalize(Q.presets.ultra);
  const actual=Q.effective(prefs,{maxSide:2048,filter:2});
  assert.equal(actual.shadow,2048);
  assert.equal(actual.filter,2);
  assert.equal(prefs.shadow,4096);
  assert.equal(prefs.filter,16);
  assert.equal(Q.presetId(prefs),'ultra');
});

test('frame pacing accounts for fractional refresh intervals and long stalls',()=>{
  for(const fps of [30,45,60,90,120]){
    let next=0,count=0;
    for(let i=0;i<120;i++){
      const now=1000+i*1000/120;
      if(now+.5<next)continue;
      next=Q.frameDeadline(now,next,fps);
      count++;
    }
    assert.equal(count,fps);
    assert.equal(Q.frameDeadline(7000,next,fps),7000+1000/fps);
  }
});
