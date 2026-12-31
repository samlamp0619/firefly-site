/** Private Android console. Only the existing site administrator can manage data.
 * Notification tickets are separate, revocable and can read only aggregate counters. */
import { createHash, randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { db } from '../../server/store.js';
import { validAdminToken } from './auth-admin.js';
import { chatPolicy } from './chat-send.js';
import { reviewStateOf } from './community-posts.js';

const kinds = { posts:['community','posts'], comments:['community','comments'],
  users:['users','users'], songs:['submissions','items'] };
// Only INSERT (not likes, edits, AI reviews or moderator actions) advances a counter.
// Store no messages, identities or event log. Counters survive service restarts.
db.exec(`CREATE TABLE IF NOT EXISTS mobile_counts(kind TEXT PRIMARY KEY, n INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS mobile_listeners(digest TEXT PRIMARY KEY, expires INTEGER NOT NULL);`);
for (const [kind,[store,prefix]] of Object.entries(kinds)) {
  db.exec(`INSERT OR IGNORE INTO mobile_counts VALUES ('${kind}',0);
    CREATE TEMP TRIGGER IF NOT EXISTS mobile_new_${kind} AFTER INSERT ON blobs
    WHEN NEW.store='${store}' AND NEW.key GLOB '${prefix}/*.json'
    BEGIN UPDATE mobile_counts SET n=n+1 WHERE kind='${kind}'; END;`);
}
const counters = db.prepare('SELECT kind,n FROM mobile_counts');
const counts = () => Object.fromEntries(counters.all().map(r => [r.kind,r.n]));
// 轮换管理令牌后，旧 App 的只读通知凭证也需要重新订阅。
const digest = s => createHash('sha256').update(process.env.SAMLAMP_ADMIN_SHA256 || '').update(':').update(s).digest('hex');
const listener = db.prepare('SELECT expires FROM mobile_listeners WHERE digest=?');
const day = () => new Date(Date.now()+28800000).toISOString().slice(0,10);
const reply = (body,status=200) => Response.json({ok:status===200,...body}, {status,headers:{'Cache-Control':'no-store'}});
const invalid = () => reply({error:'请求参数不正确'},400);
const denied = () => reply({error:'请重新验证管理员身份'},401);
const conflict = () => reply({error:'记录已改变，请刷新后重试'},409);

async function notifications(b, token) {
  if (!/^watch_[0-9a-f]{64}$/.test(token)) return denied();
  const hash = digest(token);
  if (b.op === 'unsubscribe') {
    db.prepare('DELETE FROM mobile_listeners WHERE digest=?').run(hash);
    return reply({});
  }
  // Foreground long poll; a background JobService requests a single snapshot.
  for (let i=0;;i++) {
    if (!(listener.get(hash)?.expires > Date.now())) return denied();
    const now = counts();
    if (i>=20 || b.wait !== true || Object.keys(now).some(k=>now[k]!==b.since?.[k]))
      return reply({counts:now});
    await sleep(1000);
  }
}
function home() {
  const totals = {};
  for (const [kind,[store,prefix]] of Object.entries(kinds)) {
    totals[kind]=db.prepare('SELECT count(*) n FROM blobs WHERE store=? AND key GLOB ?').get(store,prefix+'/*.json').n;
  }
  totals.queue=db.prepare("SELECT count(*) n FROM blobs WHERE store='chat' AND key GLOB 'queue/*.json'").get().n;
  totals.active=db.prepare("SELECT count(*) n FROM blobs WHERE store='chat' AND key GLOB ? AND json_extract(value,'$.count')>0").get('quota/*-'+day()+'.json').n;
  return reply({totals,recent:list({op:'posts'},3).items});
}
const pageSize = 20;
function list(b, size=pageSize) {
  const op=b.op, q=String(b.q||'').trim().slice(0,80);
  const page=Number.isSafeInteger(b.page)&&b.page>=0&&b.page<=100000?b.page:0;
  let sql, args=[];
  // Explicit projections: never return contact details, login fields or chat contents.
  if (op==='users'||op==='chat') {
    sql=`SELECT u.value->>'regId' id, u.value->>'sid' sid, u.value->>'username' name,
      u.value->>'verified' verified, u.value->>'communityMuted' muted, u.value->>'chatPaused' paused, u.value->>'createdAt' at,
      coalesce(c.value->>'round',1) round, coalesce(t.value->>'count',0) used
      FROM blobs u LEFT JOIN blobs c ON c.store='chat' AND c.key='ctx/'||(u.value->>'regId')||'.json'
      LEFT JOIN blobs t ON t.store='chat' AND t.key='quota/'||(u.value->>'regId')||?
      WHERE u.store='users' AND u.key GLOB 'users/*.json'
      AND instr(lower((u.value->>'username')||' '||(u.value->>'sid')),lower(?))>0
      ORDER BY ${op==='chat'?'used DESC, paused DESC,':''} sid DESC,u.key DESC`;
    args=['-'+day()+'.json',q];
  } else if (op==='songs') {
    sql=`SELECT value->>'song' song,value->>'singer' singer,value->>'submitter' submitter,value->>'at' at
      FROM blobs WHERE store='submissions' AND key GLOB 'items/*.json'
      AND instr(lower(coalesce(value->>'song','')||' '||coalesce(value->>'singer','')||' '||coalesce(value->>'submitter','')),lower(?))>0
      ORDER BY at DESC,key DESC`;
    args=[q];
  } else {
    const prefix = op==='comments' && b.postId ? `comments/${b.postId}` : op;
    sql=`SELECT key id,value->>'name' name,value->>'sid' sid,value->>'body' body,value->>'ts' ts,
      value->>'status' status,value->>'id' ref,value->>'commentCount' replies,value->>'reviewReason' reason
      FROM blobs WHERE store='community' AND key GLOB ?
      AND instr(lower(coalesce(value->>'name','')||' '||coalesce(value->>'sid','')||' '||coalesce(value->>'body','')),lower(?))>0
      ORDER BY ts DESC,key DESC`;
    args=[prefix+'/*.json',q];
  }
  const rows=db.prepare(sql+' LIMIT ? OFFSET ?').all(...args,size+1,page*size);
  const items=rows.slice(0,size);
  for (const r of items) {
    if (op==='posts'||op==='comments') r.status=reviewStateOf(r);
    if (op==='users'||op==='chat') { r.muted=!!r.muted; Object.assign(r,chatPolicy({verified:r.verified,chatPaused:!!r.paused})); }
  }
  return {items,more:rows.length>size};
}

function change(b) {
  if (typeof b.id!=='string') return invalid();
  const stamp=new Date().toISOString();
  if (b.op==='moderate') {
    if (!/^(posts|comments\/[a-z0-9]+)\/\d+-[a-z0-9]+\.json$/.test(b.id) || typeof b.hide!=='boolean') return invalid();
    const r=db.prepare(`UPDATE blobs SET value=json_set(value,'$.status',?,'$.moderatedAt',?),updated=?
      WHERE store='community' AND key=? AND (coalesce(value->>'status','ok')='blocked')<>?`)
      .run(b.hide?'blocked':'ok',stamp,Date.now(),b.id,Number(b.hide));
    return r.changes?reply({}):conflict();
  }
  if (!/^[a-f0-9]{32}$/.test(b.id)) return invalid();
  const key=`users/${b.id}.json`;
  if (b.op==='reset') {
    if (!Number.isSafeInteger(b.round)||b.round<1) return invalid();
    const ctx=`ctx/${b.id}.json`;
    const r=db.prepare(`INSERT INTO blobs(store,key,value,updated)
      SELECT 'chat',?,?,? WHERE EXISTS(SELECT 1 FROM blobs WHERE store='users' AND key=?)
      AND coalesce((SELECT value->>'round' FROM blobs WHERE store='chat' AND key=?),1)=?
      ON CONFLICT(store,key) DO UPDATE SET value=excluded.value,updated=excluded.updated`)
      .run(ctx,JSON.stringify({round:b.round+1,count:1,updatedAt:stamp}),Date.now(),key,ctx,b.round);
    return r.changes?reply({}):conflict();
  }
  if (!['verify','pause','mute'].includes(b.op)||typeof b.enable!=='boolean') return invalid();
  const field={verify:'verified',pause:'chatPaused',mute:'communityMuted'}[b.op];
  const r=db.prepare(`UPDATE blobs SET value=json_patch(value,?),updated=?
    WHERE store='users' AND key=? AND coalesce(value->>'${field}',0)<>?`)
    .run(JSON.stringify({[field]:b.enable,[field+'At']:b.enable?stamp:''}),Date.now(),key,Number(b.enable));
  return r.changes?reply({}):conflict();
}
export async function onRequestPost({request}) {
  const token=request.headers.get('authorization')?.match(/^Bearer (\S{1,512})$/)?.[1];
  if (!token) return denied();
  if (Number(request.headers.get('content-length'))>4096) return invalid();
  const b=await request.json().catch(()=>null);
  if (!b||typeof b.op!=='string') return invalid();
  if (['events','unsubscribe'].includes(b.op)) return notifications(b,token);
  if (!await validAdminToken(token)) return denied();
  if (b.op==='subscribe') {
    const ticket='watch_'+randomBytes(32).toString('hex');
    db.prepare('DELETE FROM mobile_listeners WHERE expires<=?').run(Date.now());
    db.prepare('INSERT INTO mobile_listeners VALUES (?,?)').run(digest(ticket),Date.now()+30*86400000);
    return reply({ticket,counts:counts()});
  }
  if (b.op==='home') return home();
  if (['users','posts','comments','songs','chat'].includes(b.op)) {
    if (b.postId&&!/^[a-z0-9]{1,64}$/.test(b.postId)) return invalid();
    return reply(list(b));
  }
  return change(b);
}
