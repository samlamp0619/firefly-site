// node --test server/admin-mobile.test.mjs. A disposable site copy, in-memory DB and a random fixture credential only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash,randomBytes } from 'node:crypto';
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtemp,readFile,writeFile,mkdir,rm } from 'node:fs/promises';

test('private console', async t=>{
  const dir=await mkdtemp(join(tmpdir(),'samlamp-fixture-'));
  t.after(async()=>rm(dir,{recursive:true,force:true}));
  const token=randomBytes(24).toString('hex');
  const uid=randomBytes(16).toString('hex');
  const testSite=pathToFileURL(dir+'/');
  await mkdir(join(dir,'server')); await mkdir(join(dir,'edge-functions/api'),{recursive:true});
  await writeFile(join(dir,'package.json'),'{"type":"module"}');
  for (const f of ['server/store.js','server/chat-ai.mjs','server/chat-personal.mjs','server/chat-schedule.mjs','server/chat-custom.mjs','server/review.mjs','edge-functions/chat-http.js','server/resolve-hook.mjs','edge-functions/admin-token.js',...['admin-stats','submissions','exam-results','auth-admin','admin-mobile','community-posts','community-comments','chat-send','auth-me'].map(n=>'edge-functions/api/'+n+'.js')]) {
    const src=await readFile(new URL('../'+f,import.meta.url),'utf8');
    await writeFile(join(dir,f),src);
  }
  process.env.SAMLAMP_ADMIN_SHA256=createHash('sha256').update(token).digest('hex');
  process.env.SAMLAMP_DB=':memory:';
  register(new URL('server/resolve-hook.mjs',testSite));
  const {getStore,db}=await import(new URL('server/store.js',testSite));
  const api=f=>import(new URL(`edge-functions/api/${f}.js`,testSite));
  const {onRequestPost}=await api('admin-mobile');
  const post=async (op,params={},auth=token,status=200)=>{
    const res=await onRequestPost({request:new Request('https://example.test/api/admin-mobile',{method:'POST',headers:{authorization:`Bearer ${auth}`},body:JSON.stringify({op,...params})})});
    const json=await res.json();
    assert.equal(res.status,status,op+' '+json.error);
    assert.equal(json.ok,status===200);
    return json;
  };
  const users=getStore('users'), community=getStore('community');
  const account=`users/${uid}.json`;
  const user={regId:uid,sid:'000001',username:'小灯',email:'fixture@test.invalid',hash:'fixture-only',createdAt:new Date().toISOString()};
  await users.setJSON(account,user);
  await t.test('web console reads require a valid administrator header',async()=>{
    for (const route of ['admin-stats','auth-admin','submissions','exam-results']) {
      const {onRequestGet}=await api(route);
      const read=headers=>onRequestGet({request:new Request('https://example.test/api/'+route,{headers})});
      assert.equal((await read({})).status,401,route);
      const res=await read({Authorization:'Bearer '+token});
      assert.equal(res.status,200,route);
      assert.equal((await res.json()).ok,true,route);
    }
  });
  await t.test('admin credential is fail-closed, header-only and rotation invalidates notification subscriptions',async()=>{
    const {adminToken, validAdminToken}=await import(new URL("edge-functions/admin-token.js",testSite));
    const {ticket}=await post('subscribe');
    const previous=process.env.SAMLAMP_ADMIN_SHA256;
    try {
      assert.equal(adminToken(new Request("https://example.test/?token=unused",{headers:{"X-Token":"unused"}})),"");
      delete process.env.SAMLAMP_ADMIN_SHA256;
      assert.equal(validAdminToken(token),false);
      const next=randomBytes(32).toString('hex');
      process.env.SAMLAMP_ADMIN_SHA256=createHash('sha256').update(next).digest('hex');
      assert.equal(validAdminToken(next),true);
      assert.equal(validAdminToken(token),false);
      await post('events',{},ticket,401);
    } finally {process.env.SAMLAMP_ADMIN_SHA256=previous;}
  });
  const {ticket,counts}=await post('subscribe');
  await t.test('authentication and separation of listener permissions',async()=>{
    await post('home',{},'invalid',401); await post('home',{},ticket,401);
    await post('pause',{id:uid,enable:true},ticket,401);
    await post('verify',{id:'no',enable:true},token,400);
    assert.deepEqual((await post('events',{},ticket)).counts,counts);
  });
  await t.test('user projection, search and reversible verification',async()=>{
    let r=await post('users',{q:'小灯'});
    assert.equal(r.items.length,1); assert.ok(!('email' in r.items[0] || 'hash' in r.items[0]));
    assert.equal((await post('users',{q:'zzz'})).items.length,0);
    for(const enable of [true,false]) {
      await post('verify',{id:uid,enable});
      assert.equal((await post('users')).items[0].verified,enable);
      assert.equal((await users.get(account,{type:'json'})).hash,user.hash);
    }
  });
  await t.test('reversible community mute independent of chat permission',async()=>{
    const {communityMuted}=await api('community-posts');
    for(const enable of [true,false]) {
      await post('mute',{id:uid,enable});
      assert.equal(await communityMuted(uid),enable);
      const [u]=(await post('users')).items;
      assert.equal(u.muted,enable); assert.equal(u.paused,false);
    }
  });
  const ts=Date.now(), id=`posts/${ts}-abc.json`,cid=`comments/abc/${ts}-def.json`;
  const item={name:'小灯',sid:'000001',body:'测试用帖子',ts,id:'abc',status:'ok'};
  await t.test('new content wakes long poll; updates do not increment counters',async()=>{
    const waiting=post('events',{wait:true,since:counts},ticket);
    await new Promise(resolve=>setTimeout(resolve,50));
    await community.setJSON(id,item);
    assert.equal((await waiting).counts.posts,1);
    await community.setJSON(id,{...item,commentCount:1});
    await community.setJSON(cid,{...item,id:'def',postId:'abc'});
    assert.deepEqual((await post('events',{},ticket)).counts,{posts:1,comments:1,songs:0,users:1});
  });
  await t.test('hide and restore on ordinary feeds, isolate thread and reject stale writes',async()=>{
    const posts=await api('community-posts'), comments=await api('community-comments');
    const ctx={request:new Request('https://example.test/?postId=abc')};
    assert.equal((await post('comments',{postId:'abc'})).items.length,1);
    assert.equal((await post('comments',{postId:'other'})).items.length,0);
    for (const hide of [true,false]) {
      await post('moderate',{id,hide}); await post('moderate',{id:cid,hide});
      await post('moderate',{id,hide},token,409);
      assert.equal((await (await posts.onRequestGet(ctx)).json()).posts.length,hide?0:1);
      assert.equal((await (await comments.onRequestGet(ctx)).json()).comments.length,hide?0:1);
    }
    assert.equal((await post('events',{},ticket)).counts.posts,1);
  });
  await t.test('conversation state and safe reset',async()=>{
    const day=new Date(Date.now()+28800000).toISOString().slice(0,10);
    await getStore('chat').setJSON(`quota/${uid}-${day}.json`,{count:6,day});
    for(const enable of [true,false]) {
      await post('pause',{id:uid,enable});
      const [r]=(await post('chat')).items;
      const {chatPolicy}=await api('chat-send');
      const policy=chatPolicy(await users.get(account,{type:'json'}));
      assert.equal(policy.paused,enable); assert.equal(r.limit,policy.limit);
      assert.equal(r.paused,enable); assert.equal(r.used,6); assert.equal(r.round,1);
    }
    await post('reset',{id:uid,round:1}); await post('reset',{id:uid,round:1},token,409);
    const [r]=(await post('chat')).items;
    assert.equal(r.round,2); assert.equal(r.used,6);
  });
  await t.test('request history, search, pagination and overview',async()=>{
    for(let n=0;n<21;n++) await getStore('submissions').setJSON(`items/${n}.json`,{song:'曲目 '+n,at:new Date(ts+n).toISOString(),singer:'歌手',submitter:'小灯'});
    assert.equal((await post('songs',{q:'歌手'})).items[0].song,'曲目 20');
    assert.equal((await post('songs',{page:1})).items.length,1);
    const home=await post('home'); assert.equal(home.totals.songs,21); assert.equal(home.totals.active,1); assert.equal(home.recent[0].body,item.body);
    assert.equal((await post('events',{},ticket)).counts.songs,21);
  });
  await t.test('revocation and expiry',async()=>{
    await post('unsubscribe',{},ticket); await post('events',{},ticket,401);
    const expired=(await post('subscribe')).ticket;
    db.exec('UPDATE mobile_listeners SET expires=0'); await post('events',{},expired,401);
  });
  db.close();
});
