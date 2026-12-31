// 测试只在一次性站点副本中运行。随机测试凭据、内存库、模拟服务商，绝不访问真实 API。
import test from "node:test";
import https from "node:https";
import dns from "node:dns";
import { PassThrough } from "node:stream";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm, readFile, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { register } from "node:module";

test("direct chat", async t => {
  const dir = await mkdtemp(join(tmpdir(), "samlamp-chat-"));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const root = pathToFileURL(dir + "/");
  const admin = randomUUID(), key = randomUUID(), uid = randomUUID();
  let now = Date.parse("2026-12-13T12:00:00+08:00");
  t.mock.method(Date,"now",()=>now);
  const routes = ["config", "models", "send", "clear", "broadcast", "preview", "personal"];
  const files = ["server/store.js", "server/resolve-hook.mjs", "server/chat-ai.mjs", "server/chat-personal.mjs", "server/chat-custom.mjs", "server/chat-schedule.mjs", "server/review.mjs",
    "edge-functions/admin-token.js", "edge-functions/chat-http.js", "edge-functions/api/auth-admin.js",
    ...routes.map(id => "edge-functions/api/chat-" + id + ".js")];
  await mkdir(join(dir, "edge-functions/api"), {recursive:true});
  await mkdir(join(dir, "server"));
  await writeFile(join(dir, "package.json"), '{"type":"module"}');
  for (const file of files) {
    const src = await readFile(new URL("../" + file, import.meta.url), "utf8");
    await writeFile(join(dir, file), src);
  }
  await writeFile(join(dir, "edge-functions/api/auth-me.js"),
    'export async function onRequestGet({request}) { return Response.json({ loggedIn:request.headers.has("x-test-user"),uid:"' + uid + '" }); }');
  process.env.SAMLAMP_ADMIN_SHA256 = createHash("sha256").update(admin).digest("hex");
  process.env.SAMLAMP_DB = ":memory:";
  delete process.env.SAMLAMP_DEEPSEEK_KEY;
  delete process.env.SAMLAMP_CHAT_BASE;
  register(new URL("server/resolve-hook.mjs", root));
  const {db} = await import(new URL("server/store.js", root));
  const {read, write, day, loadConfig} = await import(new URL("server/chat-ai.mjs", root));
  const {tick, scheduleStatus, broadcasts, recordRound, inbox, markSeen, generateGreeting} = await import(new URL("server/chat-schedule.mjs", root));
  const api = {};
  for (const id of routes) api[id] = await import(new URL("edge-functions/api/chat-" + id + ".js", root));
  const calls = [];
  let beforeReply, fail;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({url, options, body: options.body && JSON.parse(options.body)});
    if (beforeReply) await beforeReply();
    if (fail) return new Response("provider error with " + key, {status:401});
    if (url.endsWith("/models")) return Response.json({data:[{id:"model-b"}, {id:"model-a"}, {id:"model-a"}, {id:null}]});
    return Response.json({choices:[{message:{content:"你好！"}}]});
  });
  async function call(route, body, status = 200, as = "admin") {
    const headers = {"Content-Type":"application/json"};
    if (as === "admin") headers.Authorization = "Bearer " + admin;
    if (as === "user") headers["x-test-user"] = "1";
    const url = "https://example.test/api/chat-" + route + (as === "query" ? "?token=" + admin : "");
    const request = new Request(url, {headers, method:body ? "POST" : "GET", body: JSON.stringify(body)});
    const response = await api[route][body ? "onRequestPost" : "onRequestGet"]({request});
    const data = await response.json();
    assert.equal(response.status, status, route + " " + data.error);
    assert.equal(data.ok, status === 200);
    assert.ok(!JSON.stringify(data).includes(key));
    return data;
  }
  const user = (route, body, status) => call(route, body, status, "user");
  const account = "users/" + uid + ".json", ctx = "ctx/" + uid + ".json";
  const quota = "quota/" + uid + "-" + day(Date.now()) + ".json";
  let config;
  async function save(changes) {
    config = (await call("config", {...config, ...changes})).config;
  }
  await t.test("admin header required, public and auto off by default", async () => {
    await call("config", undefined, 401, "query");
    for (const route of ["config", "models", "preview", "broadcast"]) await user(route, {}, 401);
    config = (await call("config")).config;
    assert.equal(config.enabled, false);
    assert.equal(config.autoMessage.enabled, false);
    await user("send", {text:"hi"}, 403);
    await user("broadcast", undefined, 403);
    await tick();
    assert.equal(calls.length, 0);
  });
  await t.test("encrypted key, provider binding, allowlisted URLs, model list and safe diagnostics", async () => {
    await save({apiKey:key, persona:"温柔", rules:"不编造", model:"model-a"});
    assert.equal(config.hasKey, true);
    assert.ok(!JSON.stringify(read("settings", "direct-chat-v1.json")).includes(key));
    assert.ok(!("sealed" in config));
    await call("config", {...config, revision:0}, 409);
    await call("models", {...config, provider:"openai"}, 400);
    await call("config", {...config, provider:"custom"}, 400);
    await call("models", {...config, baseUrl:"https://example.test"}, 400);
    await call("config", {...config, autoMessage:{...config.autoMessage, intervalMinutes:1}}, 400);
    assert.equal(calls.length, 0);
    assert.deepEqual((await call("models", config)).models, ["model-a","model-b"]);
    assert.equal(calls[0].url, "https://api.deepseek.com/models");
    assert.equal(calls[0].options.redirect, "error");
    assert.equal(calls[0].options.headers.Authorization, "Bearer " + key);
    fail = true;
    await call("preview", {...config,text:"hi"}, 502);
    fail = false;
    const res = await call("preview", {...config,text:"hi"});
    assert.equal(res.text, "你好！");
    const {messages, model} = calls.at(-1).body;
    assert.equal(model, "model-a");
    assert.match(messages[0].content, /^温柔\n不编造\n/);
    assert.equal(messages[1].role, "user");
    await call("broadcast", {...config, text:"hi", confirm:true}, 403);
    await call("preview", {...config, greeting:true});
    assert.equal(broadcasts(0).length, 0);
  });
  await t.test("user checks, direct text response, private history, no queue or duplicate charges", async () => {
    await save({enabled:true});
    await call("send", {text:"hi"}, 401, "anon");
    await user("send", {text:"hi"}, 401);
    write("users", account, {regId:uid, chatPaused:true});
    await user("send", {text:"hi"}, 403);
    write("users", account, {regId:uid});
    await user("send", {text:"hi", files:[{}]}, 400);
    const r = await user("send", {text:"私聊内容"});
    assert.equal(r.remaining, 14);
    assert.equal(r.text, "你好！");
    assert.equal(db.prepare("SELECT count(*) n FROM blobs WHERE store='chat' AND key LIKE 'queue/%'").get().n, 0);
    beforeReply = () => user("send", {text:"并发"}, 409);
    await user("send", {text:"下一句"});
    assert.equal(calls.at(-1).body.messages[1].content, "私聊内容");
    beforeReply = () => user("clear", {});
    await user("send", {text:"清除中"}, 409);
    beforeReply = null;
    assert.equal(read("chat", ctx).round, 2);
    assert.equal(read("chat", ctx).messages.length, 0);
    fail = true;
    await user("send", {text:"错误"}, 502);
    fail = false;
    assert.equal(read("chat", quota).count, 2);
    write("chat", quota, {count:15});
    await user("send", {text:"hi"}, 429);
    write("users", account, {regId:uid, verified:true});
    assert.equal((await user("send", {text:"私聊内容"})).remaining, 284);
  });
  await t.test("manual messages require confirmation; reading never triggers model", async () => {
    const count = calls.length;
    await call("broadcast", {...config, text:"手动"}, 403);
    await call("broadcast", {...config, text:"手动", confirm:true});
    await call("broadcast", {...config, text:"手动", confirm:true}, 429);
    assert.equal((await user("broadcast")).items.length, 1);
    assert.equal(calls.length, count);
  });
  await t.test("activity is successful exchanges only; idle time is random and recorded", async () => {
    const gkey = "greeting/" + uid + ".json";
    assert.equal(read("chat",gkey).times.length,1); // previous round was cleared
    await user("send",{text:"第二轮"});
    assert.equal(read("chat",gkey).due,null);
    await user("send",{text:"第三轮"});
    const g = read("chat",gkey);
    assert.equal(g.times.length,3);
    assert.ok(g.due-g.times[2]>=7200000);
    assert.ok(g.due-g.times[2]<=24*3600000);
  });
  await t.test("targeted only, all guards, quiet hours, dedup, retries, read receipts and no repeat", async () => {
    const a = {...config.autoMessage, enabled:true, intervalMinutes:10, dailyLimit:2};
    await save({autoMessage:a});
    const cfg=loadConfig();
    const at=Date.parse("2099-01-01T23:10:00+08:00");
    const morning=Date.parse("2099-01-02T10:00:00+08:00");
    const count=calls.length;
    await tick(() => morning); // real exchanges expired
    assert.equal(scheduleStatus(cfg,morning).next,null);
    const seed=(id, t, n=3) => {
      write("users","users/"+id+".json",{regId:id});
      const initial={contextId:cfg.contextId,round:2,count:0};
      for(let i=0;i<n;i++) {
        const when=t-(n-1-i)*60000;
        recordRound(id,cfg,initial,when);
        db.prepare("UPDATE blobs SET updated=? WHERE store='chat' AND key=?").run(when,"greeting/"+id+".json");
        write("chat","ctx/"+id+".json",{...initial,count:i+1,updatedAt:new Date(when).toISOString()});
      }
    };
    const base=at-8*3600000;
    seed("silent",base,2);
    seed("paused",base);
    write("users","users/paused.json",{regId:"paused",chatPaused:true});
    seed("deleted",base);
    db.prepare("DELETE FROM blobs WHERE store='users' AND key='users/deleted.json'").run();
    seed("recent",morning-60*60000);
    await tick(() => morning);
    assert.equal(calls.length,count);
    seed(uid,base);
    const g=read("chat","greeting/"+uid+".json");
    assert.ok(g.due-base>=7200000 && g.due-base<=21600000);
    await tick(() => at);
    assert.equal(scheduleStatus(cfg,at).next, morning-7200000);
    assert.equal(calls.length,count);
    await Promise.all([tick(() => morning),tick(() => morning)]);
    assert.equal(calls.length,count+1);
    assert.equal(calls.at(-1).body.messages.length,2);
    assert.ok(!JSON.stringify(calls.at(-1).body).includes("私聊内容"));
    assert.equal(broadcasts(at).length,0);
    const feed=inbox(uid,cfg,at,false,morning);
    const hello=feed.items[0];
    assert.equal(hello.kind,"greeting");
    assert.equal(inbox("silent",cfg,at,false,morning).items.length,0);
    assert.equal(inbox(uid,cfg,hello.ts,false,morning).items.length,0);
    assert.deepEqual(inbox(uid,cfg,0,true,morning).items,[{id:hello.id,ts:morning}]);
    assert.deepEqual(inbox(uid,cfg,0,true,morning+14*3600000).items,[]);
    markSeen("silent",cfg,hello.id);
    assert.equal(inbox(uid,cfg,0,true,morning).items.length,1);
    const readReq=new Request("https://example.test/api/chat-broadcast",{method:"PUT",
      headers:{"x-test-user":"1","Content-Type":"application/json"},body:JSON.stringify({id:hello.id})});
    assert.equal((await api.broadcast.onRequestPut({request:readReq})).status,200);
    assert.equal(inbox(uid,cfg,0,true,morning).items.length,0);
    assert.equal((await user("broadcast")).items.filter(i=>i.kind==="greeting").length,1);
    await tick(() => morning+600000);
    assert.equal(calls.length,count+1);
    seed("other",base);
    fail=true;
    await tick(() => morning+600000);
    await tick(() => morning+1200000);
    fail=false;
    assert.equal(calls.length,count+2);
    const status=scheduleStatus(cfg,morning+1200000);
    assert.match(status.error,/401/);
    assert.equal(status.next,morning+86400000-7200000);
    beforeReply=()=>save({enabled:false,autoMessage:{...a,enabled:false}});
    await tick(() => morning+86400000);
    beforeReply=null;
    assert.equal(inbox("other",cfg,at,false,morning).items.length,0);
    assert.equal(inbox(uid,cfg,at,false,morning).items.length,1);
  });
  await t.test("new chat, reset or pause during generation cancels delivery", async () => {
    const a={...config.autoMessage,enabled:true,dailyLimit:12};
    await save({enabled:true,autoMessage:a});
    const cfg=loadConfig(), t=Date.parse("2099-02-10T16:00:00+08:00");
    for (const [n,action] of ["chat","reset","pause"].entries()) {
      const when=t+n*600000;
      const initial={contextId:cfg.contextId,round:3};
      write("users",account,{regId:uid});
      for (let i=2;i>=0;i--) recordRound(uid,cfg,initial,when-7*3600000-i*60000);
      db.prepare("UPDATE blobs SET updated=? WHERE store='chat' AND key=?").run(when,"greeting/"+uid+".json");
      write("chat",ctx,{...initial,updatedAt:new Date(when-7*3600000).toISOString()});
      beforeReply=()=>{
        if (action==="chat") recordRound(uid,cfg,initial,when);
        if (action==="reset") write("chat",ctx,{round:4});
        if (action==="pause") write("users",account,{regId:uid,chatPaused:true});
      };
      const start=calls.length;
      await tick(()=>when);
      assert.equal(calls.length,start+1);
      assert.equal(inbox(uid,cfg,0,true,when).items.length,0);
    }
    beforeReply=null;
    await save({enabled:false,autoMessage:{...a,enabled:false}});
  });
  await t.test("provider switches do not reuse credentials; explicit removal disables automation", async () => {
    await save({provider:"openai", model:"model-b"});
    assert.equal(config.hasKey, false);
    await call("models", config, 400);
    await save({apiKey:randomUUID(), enabled:true, autoMessage:{...config.autoMessage,enabled:true}});
    await call("preview", {...config, text:"hi"});
    assert.equal(calls.at(-1).url, "https://api.openai.com/v1/chat/completions");
    assert.ok(calls.at(-1).body.max_completion_tokens);
    await save({clearKey:true});
    assert.equal(config.enabled || config.autoMessage.enabled || config.hasKey, false);
  });
  await t.test("custom HTTPS base, saved models and completions, key isolation between API paths", async t => {
    const base = "https://custom.example.test/openai/v1";
    const custom = { provider:"custom", baseUrl:base, model:"example/chat:free", revision:config.revision };
    const requests = [];
    let responseStatus = 200;
    t.mock.method(https, "request", (url, options, respond) => {
      const req = new PassThrough();
      requests.push({url, options, req});
      const res = new PassThrough();
      res.statusCode = responseStatus;
      respond(res);
      res.end(JSON.stringify(url.endsWith("/models") ? {data:[{id:custom.model}]} :
        {choices:[{message:{content:"自定义回复"}}]}));
      return req;
    });
    for (const baseUrl of ["", "http://example.test", base+"?key=x", base+"#fragment", "https://localhost", "https://user@example.test"]) {
      await call("models", {...custom, baseUrl, apiKey:key}, 400);
      await call("config", {...config, ...custom, baseUrl, apiKey:key}, 400);
    }
    assert.equal(requests.length, 0);
    assert.ok(config.providers.some(p => p.id === "custom"));
    assert.deepEqual((await call("models", {...custom, apiKey:key})).models, [custom.model]);
    await save({...custom, baseUrl:base+"/chat/completions/", apiKey:key});
    assert.equal(config.baseUrl, base);
    assert.equal(config.hasKey, true);
    await save({baseUrl:base + "/"});
    await call("models", config);
    assert.equal(requests.at(-1).url, base+"/models");
    assert.equal(requests.at(-1).options.headers.Authorization, "Bearer "+key);
    assert.equal((await call("preview", {...config, text:"你好"})).text, "自定义回复");
    const {url, req, options} = requests.at(-1);
    assert.equal(url, base+"/chat/completions");
    assert.equal(options.method, "POST");
    assert.equal(JSON.parse(req.read()).model, custom.model);
    assert.equal(options.rejectUnauthorized, true);
    assert.equal(options.agent, false);
    const addresses = [{address:"1.1.1.1", family:4}];
    t.mock.method(dns, "lookup", (host, opts, cb) => cb(null, addresses));
    const lookup = () => new Promise((resolve, reject) => options.lookup("custom.example.test", {},
      (err, address) => err ? reject(err) : resolve(address)));
    assert.equal(await lookup(), addresses[0].address);
    addresses.push({address:"192.0.2.1", family:4});
    await assert.rejects(lookup());
    for (const baseUrl of [base+"/other", "https://other.example.test/v1"]) {
      await call("models", {...config, baseUrl}, 400);
      await call("config", {...config, baseUrl}, 400);
    }
    assert.equal(requests.length, 3);
    responseStatus = 302;
    await call("models", config, 502);
    assert.equal(requests.length, 4);
    responseStatus = 200;
    const nextKey = randomUUID();
    await save({baseUrl:base+"/other", apiKey:nextKey});
    await call("models", config);
    assert.equal(requests.at(-1).options.headers.Authorization, "Bearer "+nextKey);
    assert.equal(requests.at(-1).url, base+"/other/models");
    await save({provider:"deepseek", baseUrl:undefined, model:"deepseek-flash"});
    assert.equal(config.hasKey, false);
    assert.ok(!("baseUrl" in config));
  });
  now += 61000;
  const personalKey = randomUUID(), siteKey = randomUUID();
  const own = (action, options = {}, status = 200) => user("personal", {
    uid, action, revision, acceptRisk:true, provider:"qwen", model:"user-chat", ...options,
  }, status);
  let revision = 0;
  const sendOwn = (text,status) => user("send", {uid,text,personalRevision:revision}, status);
  const keyRecord = () => read("chat-keys",uid+".json");
  await t.test("personal key: authenticated consent, encrypted storage and account-only projection", async () => {
    await save({apiKey:siteKey, enabled:true, persona:"private admin prompt"});
    write("users",account,{regId:uid});
    write("chat",quota,{count:0});
    await user("clear",{});
    await user("send",{text:"仅发给网站"});
    write("chat",quota,{count:15});
    await call("personal",undefined,401,"anon");
    const view = await user("personal");
    assert.equal(view.siteRemaining,0);
    assert.equal(view.config.hasKey,false);
    assert.ok(view.providers.some(p=>p.id==="custom"));
    assert.ok(!JSON.stringify(view).includes("private admin prompt"));
    const start=calls.length;
    await own("models",{acceptRisk:false,apiKey:personalKey},400);
    await own("enable",{acceptRisk:false,apiKey:personalKey},400);
    await own("enable",{uid:randomUUID(),apiKey:personalKey},409);
    await own("enable",{provider:"deepseek"},400);
    await own("models",{provider:"deepseek"},400);
    await user("send",{text:"hi",personal:true,unlimited:true},429);
    assert.equal(calls.length,start);
    assert.deepEqual((await own("models",{apiKey:personalKey})).models,["model-a","model-b"]);
    assert.equal(keyRecord(),null);
    const result=await own("enable",{apiKey:personalKey});
    revision=result.config.revision;
    assert.equal(result.config.enabled,true);
    assert.equal(result.config.hasKey,true);
    assert.deepEqual((await user("personal")).config,result.config);
    assert.ok(keyRecord().sealed);
    assert.ok(!JSON.stringify(result).includes("sealed"));
    assert.ok(!JSON.stringify(result).includes(personalKey));
    assert.ok(!JSON.stringify(keyRecord()).includes(personalKey));
    const {replyWithPersonal}=await import(new URL("server/chat-personal.mjs",root));
    assert.throws(()=>replyWithPersonal(randomUUID(),{},keyRecord(),"test",[]),{status:409});
    assert.throws(()=>replyWithPersonal(uid,{},{...keyRecord(),provider:"openai"},"test",[]),{status:409});
    await own("models");
    assert.equal(calls.at(-1).options.headers.Authorization,"Bearer "+personalKey);
    now += 61000;
    await own("models",{provider:"openai"},400);
    await own("enable",{provider:"custom",baseUrl:"https://example.test/v1"},400);
    await own("disable",{revision:0},409);
    await user("send",{text:"旧页面"},409);
    await user("send",{uid,text:"旧设置",personalRevision:0},409);
  });
  await t.test("personal replies ignore only daily quota, never use site fallback or share context", async () => {
    const out=await sendOwn("个人第一句");
    assert.equal(out.personal,true);
    assert.equal(out.limit,null);
    assert.equal(out.remaining,null);
    const sent=calls.at(-1);
    assert.equal(sent.options.headers.Authorization,"Bearer "+personalKey);
    assert.match(sent.url,/^https:\/\/dashscope\.aliyuncs\.com\//);
    assert.equal(sent.body.model,"user-chat");
    assert.equal(sent.body.messages.length,2);
    assert.ok(!JSON.stringify(sent.body).includes("private admin prompt"));
    await sendOwn("第二句");
    assert.equal(calls.at(-1).body.messages[1].content,"个人第一句");
    await generateGreeting(loadConfig());
    assert.equal(calls.at(-1).options.headers.Authorization,"Bearer "+siteKey);
    const start=calls.length;
    fail=true;
    const problem=await sendOwn("失败不回退",502);
    fail=false;
    assert.equal(calls.length,start+1);
    assert.ok(!JSON.stringify(problem).includes(personalKey));
    assert.equal(read("chat",quota).count,15);
    assert.ok(!JSON.stringify(read("chat",ctx)).includes(personalKey));
    write("users",account,{regId:uid,chatPaused:true});
    await sendOwn("暂停",403);
    await own("models",{},403);
    write("users",account,{regId:uid,pwdAt:1});
    await sendOwn("重置密码",409);
    write("users",account,{regId:uid});
    beforeReply=async()=>{ await own("disable"); };
    await sendOwn("回复中停用",409);
    beforeReply=null;
    assert.equal(read("chat",ctx).count,2);
    await sendOwn("不同步",409);
    revision++;
    assert.equal(keyRecord().enabled,false);
    await sendOwn("恢复网站额度",429);
    write("chat",quota,{count:1});
    assert.equal((await sendOwn("恢复网站")).remaining,13);
    assert.equal(calls.at(-1).body.messages.length,2);
    assert.equal(calls.at(-1).options.headers.Authorization,"Bearer "+siteKey);
    revision=(await own("enable")).config.revision;
    await sendOwn("重新启用");
    assert.equal(calls.at(-1).body.messages.length,2);
    assert.equal(read("chat",quota).count,2);
  });
  await t.test("custom personal endpoint: HTTPS only, explicit key on switch, no credential reuse or retention", async t => {
    now += 61000;
    const baseUrl="https://provider.example.test/v1";
    const custom={provider:"custom",baseUrl};
    const secret=randomUUID();
    let requests=0;
    t.mock.method(https,"request",(url,options,respond)=>{
      requests++;
      assert.ok(url.startsWith(baseUrl+"/"));
      assert.equal(options.headers.Authorization,"Bearer "+secret);
      const res=new PassThrough();
      res.statusCode=200;
      respond(res);
      res.end(JSON.stringify(url.endsWith("/models")?{data:[{id:"model-c"},{id:secret}]}:{choices:[{message:{content:"自定义"}}]}));
      return new PassThrough();
    });
    for (const bad of ["http://example.test","https://localhost",baseUrl+"?x=y","https://example.test:8080/v1"]) {
      now += 61000;
      await own("models",{...custom,baseUrl:bad,apiKey:secret},400);
    }
    assert.equal(requests,0);
    now += 61000;
    revision=(await own("enable",{...custom,apiKey:secret})).config.revision;
    assert.deepEqual((await own("models",custom)).models,["model-c"]);
    assert.equal((await sendOwn("自定义")).text,"自定义");
    await own("models",{...custom,baseUrl:baseUrl+"/other"},400);
    await own("enable",{...custom,baseUrl:baseUrl+"/other"},400);
    assert.equal(requests,2);
    await save({enabled:false});
    await own("models",custom,403);
    await own("enable",custom,403);
    const removed=await own("delete");
    assert.equal(removed.config.hasKey,false);
    assert.deepEqual(keyRecord(),{revision:revision+1,enabled:false});
    assert.ok(!JSON.stringify(removed).includes(baseUrl));
  });
  await t.test("account and global AI windows are independent; expired requests no longer count", async () => {
    const {reserveChat,inFlight}=await import(new URL("server/chat-schedule.mjs",root));
    const a=randomUUID();
    for (const [kind, limit] of [["models",3],["send",10]]) {
      for (let i=0;i<limit;i++) {
        reserveChat(a,kind);
        assert.throws(()=>reserveChat(a,kind),{status:409});
        inFlight.delete(a);
      }
      assert.throws(()=>reserveChat(a,kind),{status:429});
    }
    now+=60000;
    reserveChat(a,"send");
    for (let i=0;i<9;i++) reserveChat(randomUUID(),"models");
    assert.throws(()=>reserveChat(randomUUID(),"send"),{status:429});
    inFlight.clear();
  });
  db.close();
});
