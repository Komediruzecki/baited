import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import test from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { Game, defaults } from '@baited/game-core';
import { helpText, scoreText, streakText, topText, whoText } from '../../app/server/chat-copy.js';

const ORIGIN = 'https://pilot.test';
const WEBHOOK_SECRET = 'public-fixture-webhook-secret-not-a-credential';
const source = `
import { DurableObject } from 'cloudflare:workers';
import { TwitchControl } from './src/control.ts';
export class FixtureControl extends TwitchControl {
  failDelete=false;
  rowsRead=0; holdValidation=false; releaseValidation=null; validationTask=null; conflict=false; dropped=false;
  holdProvider='';heldProvider='';releaseProvider=null;failCheckpoint=0;checkpointWrites=0;pageConflict=false;
  overlayStream=null;overlayTask=null;overlayBody='';
  constructor(ctx,env) {
    const written={cursors:[],alarms:0},exec=ctx.storage.sql.exec.bind(ctx.storage.sql),setAlarm=ctx.storage.setAlarm.bind(ctx.storage);
    Object.defineProperty(ctx.storage.sql,'exec',{configurable:true,value:(...args)=>{const cursor=exec(...args);written.cursors.push(cursor);return cursor;}});
    Object.defineProperty(ctx.storage,'setAlarm',{configurable:true,value:(...args)=>{written.alarms++;return setAlarm(...args);}});
    super(ctx,env);this.written=written;
  }
  writeCheckpointRow(key,value) {
    super.writeCheckpointRow(key,value);if(this.failCheckpoint && ++this.checkpointWrites===this.failCheckpoint)throw new Error('fixture-storage-failure');
  }
  inboxQuery(query,...bindings) {
    const cursor=this.ctx.storage.sql.exec(query,...bindings);const rows=cursor.toArray();this.rowsRead+=cursor.rowsRead;return rows;
  }
  async fetch(request) {
    await this.ready;
    const url=new URL(request.url);
    if (url.pathname==='/__fixture/clock') {
      const at=Number(url.searchParams.get('at'));Date.now=()=>at;return Response.json({at});
    }
    if (url.pathname==='/__fixture/overlay-hold') {
      this.overlayBody=await request.text();
      const body=new ReadableStream({start:controller=>{this.overlayStream=controller;controller.enqueue(new TextEncoder().encode('{'));}});
      this.overlayTask=super.fetch(new Request('https://pilot.test/api/edge/overlay',{method:'POST',headers:{origin:'https://pilot.test','content-type':'application/json'},body}));
      this.ctx.waitUntil(this.overlayTask);return Response.json({ok:true});
    }
    if (url.pathname==='/__fixture/overlay-release') {
      if(!this.overlayStream)return Response.json({status:0});
      this.overlayStream.enqueue(new TextEncoder().encode(this.overlayBody.slice(1)));this.overlayStream.close();this.overlayStream=null;
      return Response.json({status:(await this.overlayTask).status});
    }
    if (url.pathname==='/__fixture/alarm') return Response.json({alarm:await this.ctx.storage.getAlarm()});
    if (url.pathname==='/__fixture/state') return Response.json(this.committed);
    if (url.pathname==='/__fixture/durable-state') return Response.json(this.loadCheckpoint());
    if (url.pathname==='/__fixture/provider-hold') {
      this.holdProvider=url.searchParams.get('kind');
      if(this.holdProvider==='token'){this.data.appToken=undefined;delete this.data.channels['123'].moderationSubscriptions['channel.chat.clear_user_messages'];await this.persist();}
      return Response.json({ok:true});
    }
    if (url.pathname==='/__fixture/removed') return Response.json(this.removed||[]);
    if (url.pathname==='/__fixture/provider-status') return Response.json({kind:this.heldProvider});
    if (url.pathname==='/__fixture/provider-release') {this.releaseProvider?.();return Response.json({ok:true});}
    if (url.pathname==='/__fixture/legacy') {
      await this.ctx.storage.put('control-v1',this.committed);this.ctx.storage.sql.exec('DELETE FROM control_state');return Response.json({ok:true});
    }
    if (url.pathname==='/__fixture/storage-stats') return Response.json({legacy:!!await this.ctx.storage.get('control-v1'),...this.ctx.storage.sql.exec('SELECT COUNT(*) AS rows,COALESCE(SUM(length(CAST(key||value AS BLOB))),0) AS bytes,COALESCE(MAX(length(CAST(key||value AS BLOB))),0) AS largest FROM control_state').toArray()[0]});
    if (url.pathname==='/__fixture/rollback') {
      this.failCheckpoint=2;this.checkpointWrites=0;
      try {await this.serial(async()=>{this.data.channels['123'].active=false;this.data.sessions={};this.data.queue.push({id:'rollback',channelId:'123',key:'test',text:'rollback',expiresAt:Date.now()+10000});await this.persist();});return Response.json({threw:false});}
      catch{return Response.json({threw:true});}finally{this.failCheckpoint=0;}
    }
    if (url.pathname==='/__fixture/large-checkpoint') {
      await this.serial(async()=>{
        const template=this.data.channels['123'];
        for(let i=0;i<99;i++)this.data.channels[String(1000+i)]={...structuredClone(template),id:String(1000+i),credentials:{version:1,iv:'x'.repeat(16),ciphertext:'x'.repeat(75000)}};
        for(let i=0;i<1600;i++)this.data.dedupe['room:'+String(1000+i%10)+':round:'+String(i).padStart(160,'x')]=Date.now()+600000;
        await this.persist();
      });return Response.json({ok:true});
    }
    if (url.pathname==='/__fixture/rows') return Response.json({rowsRead:this.rowsRead,rowsWritten:this.written.cursors.reduce((sum,cursor)=>sum+cursor.rowsWritten,0)+this.written.alarms,
      counts:this.ctx.storage.sql.exec('SELECT COUNT(*) AS total,COALESCE(SUM(delivered=0),0) AS pending FROM twitch_inbox').toArray()[0]});
    if (url.pathname==='/__fixture/fill-inbox') {
      this.ctx.storage.sql.exec("WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<1024) INSERT INTO twitch_inbox(id,expires_at,next_at,payload) SELECT 'waiting-'||x,?,?,json_object('eventId','waiting-'||x,'channelId','789','kind','message') FROM n",Date.now()+600000,Date.now()+600000);
      return Response.json({ok:true});
    }
    if (url.pathname==='/__fixture/pending-eight') {
      for(let i=0;i<8;i++)this.ctx.storage.sql.exec('INSERT INTO twitch_inbox(id,expires_at,next_at,payload) VALUES(?,?,?,?)','queued-'+i,Date.now()+600000,Date.now(),JSON.stringify({eventId:'queued-'+i,channelId:'123',at:Date.now(),kind:'message',messageId:'queued-'+i,userId:'555',name:'viewer',text:'Queued clue',badges:[]}));
      return Response.json({ok:true});
    }
    if (url.pathname==='/__fixture/hundred-sessions') {
      await this.serial(async()=>{const template=Object.values(this.data.sessions)[0];for(let i=0;Object.keys(this.data.sessions).length<100;i++)this.data.sessions['fixture-session-'+i]={...template};await this.persist();});
      return Response.json({ok:true});
    }
    if (url.pathname==='/__fixture/many-channels') {
      await this.serial(async()=>{const template=this.data.channels['123'];for(let i=0;Object.keys(this.data.channels).length<Number(url.searchParams.get('count'));i++){
        const id=String(5000+i);this.data.channels[id]={...structuredClone(template),id,login:'fixture_'+i,chatWanted:false,subscriptionStatus:'offline',pendingDeletion:[],moderationSubscriptions:{},subscriptionId:undefined,lastStudioAt:Number(url.searchParams.get('last')||1000)+i};}await this.persist();});
      return Response.json({ok:true});
    }
    if (url.pathname==='/__fixture/token-channels') {
      await this.serial(async()=>{for(let id=6000;id<6000+Number(url.searchParams.get('count'));id++){const login='fixture_'+id,scopes=['user:read:chat','user:bot','channel:bot'];
        this.data.channels[id]={id:String(id),login,name:login,active:true,scopes,validatedAt:1,overlayKeyHash:'x',subscriptionStatus:'offline',chatWanted:false,lastStudioAt:Date.now(),
          credentials:await this.seal({id:String(id),login,name:login,accessToken:'fixture-access:u'+id,refreshToken:'fixture-refresh',expiresAt:Date.now()+7200000,scopes,validatedAt:1},'channel:'+id)};
        this.data.sessions['fixture-session-'+id]={channelId:String(id),csrf:'x',expiresAt:Date.now()+3600000};}await this.persist();});
      return Response.json({ok:true});
    }
    if (url.pathname==='/__fixture/forget') {await this.serial(async()=>{delete this.data.channels[url.searchParams.get('id')];this.data.sessions={};await this.persist();});return Response.json({ok:true});}
    if (url.pathname==='/__fixture/run-alarm') {
      this.validated=[];this.failValidation=url.searchParams.get('fail')||'';await this.alarm();return Response.json(this.validated);
    }
    if (url.pathname==='/__fixture/fill-pending') {
      await this.serial(async()=>{for(let i=0;Object.keys(this.data.pending).length<1000;i++)this.data.pending['fixture-pending-'+i]={cookieHash:'x',kind:'broadcaster',expiresAt:Date.now()+600000};await this.persist();});
      return Response.json({ok:true});
    }
    if (url.pathname==='/__fixture/rows-reset') {this.rowsRead=0;this.written.cursors=[];this.written.alarms=0;this.nextInboxPruneAt=0;return Response.json({ok:true});}
    if (url.pathname==='/__fixture/inbox') {
      this.ctx.storage.sql.exec("WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<10000) INSERT INTO twitch_inbox(id,expires_at,next_at,delivered) SELECT 'fixture-old-'||x,?,0,1 FROM n",Date.now()+600000);
      this.rowsRead=0;this.nextInboxPruneAt=0;return Response.json({ok:true});
    }
    if (url.pathname==='/__fixture/expire-inbox') {this.ctx.storage.sql.exec('UPDATE twitch_inbox SET expires_at=0');this.nextInboxPruneAt=0;this.prune();return Response.json({ok:true});}
    if (url.pathname==='/__fixture/validate-hold') {
      this.holdValidation=true;this.data.channels['123'].validatedAt=1;this.validationTask=this.alarm();this.ctx.waitUntil(this.validationTask);return Response.json({ok:true});
    }
    if (url.pathname==='/__fixture/validation-status') return Response.json({holding:!!this.releaseValidation});
    if (url.pathname==='/__fixture/validation-release') {this.releaseValidation?.();await this.validationTask;return Response.json({ok:true});}
    if (url.pathname==='/__fixture/conflict') {this.conflict=true;this.pageConflict=url.searchParams.get('pages')==='true';return Response.json({ok:true});}
    if (url.pathname==='/__fixture/unreadable-token') {await this.serial(async()=>{this.data.channels['123'].credentials.ciphertext='x'.repeat(64);await this.persist();});return Response.json({ok:true});}
    if (url.pathname==='/__fixture/secret-change') {this.data.channels['123'].subscriptionSecretHash='previous-secret-fingerprint';this.data.channels['123'].subscriptionRetryAt=0;await this.persist();return Response.json({ok:true});}
    if (url.pathname==='/__fixture/drop') {this.dropped=true;return Response.json({ok:true});}
    if (url.pathname==='/__fixture/fail-delete') {this.failDelete=url.searchParams.get('value')==='true';return Response.json({ok:true});}
    if (url.pathname==='/__fixture/idle') {
      for(const c of Object.values(this.data.channels)) c.lastStudioAt=Date.now()-16*60*1000;
      await this.alarm();return Response.json({ok:true});
    }
    if (url.pathname==='/__fixture/flush') {
      for(const c of Object.values(this.data.channels)) {c.subscriptionRetryAt=0;c.deleteRetryAt=0;if(c.deleting)c.deleting.retryAt=0;}
      this.data.channelSentAt={};
      this.ctx.storage.sql.exec('UPDATE twitch_inbox SET next_at=0 WHERE delivered=0');
      await this.alarm();return Response.json({ok:true});
    }
    return super.fetch(request);
  }
  async externalFetch(input,init={}) {
    const url=new URL(input); const headers=new Headers(init.headers);
    const kind=url.pathname==='/oauth2/token' && new URLSearchParams(init.body).get('grant_type')==='client_credentials'?'token':url.pathname==='/oauth2/token' && new URLSearchParams(init.body).get('grant_type')==='authorization_code'?'oauth':url.pathname==='/helix/chat/messages'?'send':url.pathname==='/helix/eventsub/subscriptions'?init.method==='DELETE'?'delete':init.method==='POST'?'subscribe':'list':'';
    if(kind && this.holdProvider===kind){this.holdProvider='';this.heldProvider=kind;await new Promise(resolve=>{this.releaseProvider=resolve});this.releaseProvider=null;this.heldProvider='';}
    const users={komediruzecki7:['123','komediruzecki7'],lakeeko:['456','lakeeko'],yahwehwastaken:['789','yahwehwastaken'],outsider:['987','outsider'],renamed:['987','outsider_renamed'],bot:['999','baity_bot'],wrongclient:['123','komediruzecki7'],missingscope:['123','komediruzecki7']};
    if(url.origin==='https://id.twitch.tv' && url.pathname==='/oauth2/token') {
      const params=new URLSearchParams(init.body);const code=params.get('code')||(params.get('refresh_token')||'').split('fixture-refresh:')[1]||'komediruzecki7';
      return Response.json({access_token:params.get('grant_type')==='client_credentials'?'fixture-app':'fixture-access:'+code,refresh_token:'fixture-refresh:'+code,expires_in:7200,scope:['user:read:chat','user:bot','channel:bot']});
    }
    if(url.origin==='https://id.twitch.tv' && url.pathname==='/oauth2/revoke') return new Response(null,{status:200});
    const code=(headers.get('authorization')||'').split('fixture-access:')[1]||'komediruzecki7';
    const [id,login]=users[code]||(/^u\\d+$/.test(code)?[code.slice(1),'fixture_'+code.slice(1)]:users.komediruzecki7);
    if(url.origin==='https://id.twitch.tv' && url.pathname==='/oauth2/validate') {
      this.validated?.push(id);if(this.failValidation===id)return new Response(null,{status:503});
      if(this.holdValidation){this.holdValidation=false;await new Promise(resolve=>{this.releaseValidation=resolve});this.releaseValidation=null;}
      return Response.json({client_id:code==='wrongclient'?'wrong':'fixture-client',user_id:id,login,expires_in:7200,scopes:code==='missingscope'?[]:code==='bot'?['user:write:chat','user:bot']:['user:read:chat','user:bot','channel:bot']});
    }
    if(url.origin==='https://api.twitch.tv' && url.pathname==='/helix/users') return Response.json({data:[{id,login,display_name:login}]});
    if(url.origin==='https://api.twitch.tv' && url.pathname==='/helix/eventsub/subscriptions') {
      if(init.method==='DELETE') {(this.removed??=[]).push(url.searchParams.get('id'));if(!this.failDelete)this.conflict=false;return new Response(null,{status:this.failDelete?503:204});}
      if(init.method==='GET') {
        if(this.pageConflict && !url.searchParams.has('after'))return Response.json({data:[{id:'unrelated-subscription',type:'channel.chat.message',version:'1',condition:{broadcaster_user_id:'123',user_id:'123'},transport:{method:'webhook',callback:'https://another.example/api/twitch/eventsub'},status:'enabled'}],pagination:{cursor:'fixture-page-2'}});
        return Response.json({data:[{id:'sub-disabled',type:'channel.chat.message',version:'1',condition:{broadcaster_user_id:'123',user_id:'123'},transport:{method:'webhook',callback:'https://pilot.test/api/twitch/eventsub'},status:'notification_failures_exceeded'}]});
      }
      if(this.conflict)return new Response(null,{status:409});
      const body=JSON.parse(init.body||'{}');
      return Response.json({data:[{id:'sub-'+body.condition.broadcaster_user_id+'-'+body.type,status:'enabled'}]},{status:202});
    }
    if(url.origin==='https://api.twitch.tv' && url.pathname==='/helix/chat/messages') {
      const sent=await this.ctx.storage.get('fixture-sent')||[];
      sent.push(JSON.parse(init.body));await this.ctx.storage.put('fixture-sent',sent);
      return Response.json({data:[this.dropped?{is_sent:false,drop_reason:{code:'rate_limit_exceeded'}}:{is_sent:true,message_id:'fixture-message'}]});
    }
    throw new Error('Unexpected provider request in offline fixture');
  }
}
export class FixtureRoom extends DurableObject {
  roundAt=undefined;failControl=false;failChat=false;failErase=false;holdPath='';releaseRoom=null;draftCurrent=true;calls=[];
  constructor(ctx,env) {super(ctx,env);ctx.blockConcurrencyWhile(async()=>{this.calls=await ctx.storage.get('calls')||[];});}
  async fetch(request) {
    const url=new URL(request.url),calls=this.calls;
    if(url.pathname==='/__fixture/calls') return Response.json(calls);
    if(url.pathname==='/__fixture/config') {const round=url.searchParams.get('round');if(round)this.roundAt=round==='never'?null:Number(round);this.failControl=url.searchParams.get('fail')==='true';this.failChat=url.searchParams.get('fail')==='chat';this.failErase=url.searchParams.get('fail')==='erase';this.holdPath=url.searchParams.get('hold')||'';this.draftCurrent=url.searchParams.get('draft')!=='stale';return Response.json({ok:true});}
    if(url.pathname==='/__fixture/release') {this.releaseRoom?.();this.releaseRoom=null;return Response.json({ok:true});}
    if(url.pathname==='/__fixture/connection') return Response.json({connected:await this.ctx.storage.get('connected')||false});
    const body=await request.json();calls.push({path:url.pathname,body});await this.ctx.storage.put('calls',calls);
    if(this.holdPath===url.pathname){this.holdPath='';await new Promise(resolve=>{this.releaseRoom=resolve});}
    if(url.pathname==='/internal/control' && this.failControl)return new Response(null,{status:503});
    if(url.pathname==='/internal/twitch-chat' && this.failChat)return new Response(null,{status:503});
    if(['/internal/erase','/internal/forget-player'].includes(url.pathname) && this.failErase)return new Response(null,{status:503});
    if(url.pathname==='/internal/forget-player') return Response.json({removed:body.player==='Ana'});
    if(url.pathname==='/internal/operator-status') return Response.json({ok:true,roundAt:this.roundAt});
    if(url.pathname==='/internal/voice-draft-current') return Response.json({current:this.draftCurrent});
    if(body.type==='connection' && body.connectionRevision>(await this.ctx.storage.get('connectionRevision')||0))
      await this.ctx.storage.put({connected:body.status==='connected',connectionRevision:body.connectionRevision});
    if(body.text==='fixture-retry' && calls.filter(c=>c.body.eventId===body.eventId).length===1) return new Response(null,{status:503});
    return Response.json({ok:true});
  }
}
export default {fetch(request,env) {
  const url=new URL(request.url);
  if(url.pathname.startsWith('/__fixture/room-config/')) return env.ROOMS.get(env.ROOMS.idFromName('channel:'+url.pathname.split('/').pop())).fetch('https://room.internal/__fixture/config'+url.search);
  if(url.pathname.startsWith('/__fixture/room-release/')) return env.ROOMS.get(env.ROOMS.idFromName('channel:'+url.pathname.split('/').pop())).fetch('https://room.internal/__fixture/release');
  if(url.pathname.startsWith('/__fixture/room-connection/')) return env.ROOMS.get(env.ROOMS.idFromName('channel:'+url.pathname.split('/').pop())).fetch('https://room.internal/__fixture/connection');
  if(url.pathname.startsWith('/__fixture/room/')) return env.ROOMS.get(env.ROOMS.idFromName('channel:'+url.pathname.split('/').pop())).fetch('https://room.internal/__fixture/calls');
  if(url.pathname==='/__fixture/authorize') return env.CONTROL.get(env.CONTROL.idFromName('control-v1')).fetch('https://control.internal/internal/authorize',{method:'POST',body:request.body});
  if(url.pathname==='/__fixture/event') return env.CONTROL.get(env.CONTROL.idFromName('control-v1')).fetch('https://control.internal/internal/room-event',{method:'POST',body:request.body});
  // dispatchFetch uses the local transport Host. Reconstruct the real custom-domain
  // Host in this offline gateway fixture; production never rewrites caller Host.
  if(url.pathname.startsWith('/api/operator/')) {const headers=new Headers(request.headers);headers.set('host',url.host);request=new Request(request,{headers});}
  return env.CONTROL.get(env.CONTROL.idFromName('control-v1')).fetch(request);
}};`;

async function fixture(overrides: Record<string, string> = {}, persistence?: string) {
  const result = await build({ stdin: { contents: source, resolveDir: new URL('..', import.meta.url).pathname, sourcefile: 'control-fixture.ts', loader: 'ts' },
    bundle: true, write: false, format: 'esm', platform: 'browser', target: 'es2022', external: ['cloudflare:workers'], logLevel: 'silent' });
  const mf = new Miniflare(convertV4MiniflareOptions({ name: 'control-fixture', modules: true, script: result.outputFiles[0]!.text, host: '127.0.0.1', port: 0,
    compatibilityDate: '2026-09-07', cf: false, telemetry: { enabled: false }, unsafeRegisterWorker: false, unsafeLocalExplorer: false, unsafeObservability: false,
    bindings: { EDGE_PILOT_ENABLED: 'true', EDGE_PUBLIC_ORIGIN: ORIGIN, TWITCH_CLIENT_ID: 'fixture-client', TWITCH_CLIENT_SECRET: 'fixture-client-secret',
      TWITCH_EVENTSUB_SECRET: WEBHOOK_SECRET, EDGE_BOT_USER_ID: '999', EDGE_BOT_MESSAGES_PER_30_SECONDS: '2',
      EDGE_PILOT_SECRET_B64: Buffer.alloc(32, 17).toString('base64'), EDGE_TOKEN_ENCRYPTION_KEY_B64: Buffer.alloc(32, 29).toString('base64'), ...overrides },
    durableObjects: { CONTROL: { className: 'FixtureControl', useSQLite: true }, ROOMS: { className: 'FixtureRoom', useSQLite: true } },
    outboundService: () => new Response('External networking forbidden', { status: 503 }), cacheAPI: false,
    resourcePersistencePath: persistence,
  } as any));
  await mf.ready;
  const request = (path: string, init: RequestInit = {}) => mf.dispatchFetch(`${ORIGIN}${path}`, { redirect: 'manual', ...init } as any);
  return { mf, request };
}
const jsonPost = (body: unknown, headers: Record<string, string> = {}) => ({ method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
function cookies(response: Response): string {
  const headers = response.headers as Headers & { getSetCookie(): string[] };
  return headers.getSetCookie().map((value) => value.split(';')[0]).join('; ');
}
async function login(f: Awaited<ReturnType<typeof fixture>>, code = 'komediruzecki7') {
  const start = await f.request('/auth/twitch');
  assert.equal(start.status, 302); const location = new URL(start.headers.get('location')!);
  assert.deepEqual(location.searchParams.get('scope')!.split(' '), ['user:read:chat', 'user:bot', 'channel:bot']);
  const callback = await f.request(`/auth/twitch/callback?state=${location.searchParams.get('state')}&code=${code}`, { headers: { cookie: cookies(start) } });
  return { callback, cookie: cookies(callback), location, start };
}
function webhook(body: unknown, id: string, type = 'notification', timestamp = new Date().toISOString()) {
  const raw = JSON.stringify(body);
  return { method: 'POST', body: raw, headers: { 'content-type': 'application/json', 'twitch-eventsub-message-id': id, 'twitch-eventsub-message-type': type,
    'twitch-eventsub-message-timestamp': timestamp, 'twitch-eventsub-message-signature': `sha256=${createHmac('sha256', WEBHOOK_SECRET).update(id + timestamp + raw).digest('hex')}` } };
}
function event(id = 'message-1', type = 'channel.chat.message') {
  return { subscription: { id: `sub-123-${type}`, type, version: '1', condition: { broadcaster_user_id: '123', user_id: '123' } },
    event: { broadcaster_user_id: '123', chatter_user_id: '555', chatter_user_name: 'viewer', target_user_id: '555', message_id: id, message: { text: 'A useful clue' }, badges: [] } };
}

test('control OAuth is state-bound, encrypted, allowlisted, and logout revokes the durable session', async () => {
  const f = await fixture();
  try {
    assert.equal((await f.request('/api/session').then((r) => r.json()) as any).authenticated, false);
    const { callback, cookie, location, start } = await login(f);
    assert.equal(callback.status, 302); assert.equal(callback.headers.get('location'), `${ORIGIN}/studio`);
    const bootstrap = await f.request('/api/edge/session', { headers: { cookie } }).then((r) => r.json()) as any;
    assert.equal(bootstrap.channelId, '123'); assert.equal(bootstrap.viewerUrl, 'https://www.twitch.tv/komediruzecki7');
    assert.equal(bootstrap.bot.canAuthorize,true);
    assert.match(bootstrap.overlayUrl, /^https:\/\/pilot\.test\/overlay\/123#key=/);
    const claims = JSON.parse(Buffer.from(bootstrap.token.split('.')[1], 'base64url').toString());
    const admission = await f.request('/__fixture/authorize', jsonPost({ channelId: '123', sessionId: claims.sid, role: 'studio' })).then((r) => r.json()) as any;
    assert.equal(admission.allowed, true);
    const state = await f.request('/__fixture/state').then((r) => r.text());
    assert(!state.includes('fixture-access:')); assert(!state.includes('fixture-refresh:')); assert(!state.includes(new URL(bootstrap.overlayUrl).hash.slice(5)));
    assert.equal((await f.request(`/auth/twitch/callback?state=${location.searchParams.get('state')}&code=komediruzecki7`, { headers: { cookie: cookies(start) } })).status, 403);
    assert.equal((await f.request('/api/logout', jsonPost({}, { cookie, 'x-csrf-token': 'wrong' }))).status, 403);
    assert.equal((await f.request('/api/logout', jsonPost({}, { cookie, 'x-csrf-token': bootstrap.csrf }))).status, 200);
    assert.equal((await f.request('/__fixture/authorize', jsonPost({ channelId: '123', sessionId: claims.sid, role: 'studio' })).then((r) => r.json()) as any).allowed, false);
    assert.equal((await f.request('/api/edge/session', { headers: { cookie } })).status, 401);
    const calls = await f.request('/__fixture/room/123').then((r) => r.json()) as any[];
    assert(calls.some((c) => c.body.type === 'disconnect' && c.body.sessionId === claims.sid));
  } finally { await f.mf.dispose(); }
});

test('chat disconnect deletes subscriptions, retries failures, and reconnect is explicit after idle', async () => {
  const f = await fixture();
  try {
    const { cookie } = await login(f); const bootstrap = await f.request('/api/edge/session', { headers: { cookie } }).then((r) => r.json()) as any;
    const headers = { cookie, 'x-csrf-token': bootstrap.csrf };
    await f.request('/__fixture/flush'); await f.request('/__fixture/flush'); await f.request('/__fixture/flush');
    assert.equal((await f.request('/api/edge/chat', jsonPost({ connected: false }, { cookie }))).status, 403);
    await f.request('/__fixture/fail-delete?value=true');
    const stopping = await f.request('/api/edge/chat', jsonPost({ connected: false }, headers));
    assert.equal(stopping.status,503);
    assert.equal((await stopping.json() as any).subscriptionStatus,'stopping');
    assert.equal((await f.request('/api/edge/chat', jsonPost({ connected: true }, headers))).status,409);
    assert.equal((await f.request('/api/twitch/eventsub', webhook(event(), 'evt-stopped'))).status,204);
    assert(!(await f.request('/__fixture/room/123').then((r)=>r.json()) as any[]).some(c=>c.body.eventId==='evt-stopped'));
    await f.request('/__fixture/fail-delete?value=false'); await f.request('/__fixture/flush');
    let state=await f.request('/__fixture/state').then(r=>r.json()) as any;
    assert.equal(state.channels['123'].subscriptionStatus,'offline');assert.equal(state.channels['123'].pendingDeletion.length,0);
    assert.equal(state.channels['123'].active,true);
    await f.request('/api/edge/session',{headers:{cookie}});await f.request('/__fixture/flush');
    state=await f.request('/__fixture/state').then(r=>r.json()) as any;
    assert.equal(state.channels['123'].subscriptionStatus,'offline','bootstrap does not recreate subscriptions');
    assert.equal((await f.request('/api/edge/chat',jsonPost({connected:true},headers))).status,200);
    await f.request('/__fixture/flush');
    state=await f.request('/__fixture/state').then(r=>r.json()) as any;
    assert.equal(state.channels['123'].subscriptionStatus,'enabled');
    await f.request('/__fixture/idle');await f.request('/__fixture/flush');
    state=await f.request('/__fixture/state').then(r=>r.json()) as any;
    assert.equal(state.channels['123'].subscriptionStatus,'offline');
    assert.equal((await f.request('/api/edge/session',{headers:{cookie}})).status,200,'idle disconnect preserves Studio sign-in');
  } finally {await f.mf.dispose();}
});

test('wrong browser, identity scopes, account allowlist and channel limits fail closed', async () => {
  const f = await fixture({ EDGE_MAX_CHANNELS: '1' });
  try {
    const start = await f.request('/auth/twitch'); const url = new URL(start.headers.get('location')!);
    assert.equal((await f.request(`/auth/twitch/callback?state=${url.searchParams.get('state')}&code=komediruzecki7`)).status, 400);
    for (const code of ['wrongclient', 'missingscope']) {
      const response = (await login(f, code)).callback;
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { error: 'Twitch connection could not be completed. Try again.',
        code: 'oauth_token-validation_token_revoked' });
    }
    assert.equal((await login(f, 'outsider')).callback.status, 403);
    assert.equal((await login(f)).callback.status, 302);
    assert.equal((await login(f, 'lakeeko')).callback.status, 409);
    assert.equal((await f.request('/__fixture/authorize', jsonPost({ channelId: '456' })).then((r) => r.json()) as any).allowed, false);
  } finally { await f.mf.dispose(); }
});

test('open mode admits a channel that is not on the list', async () => {
  const f = await fixture({ EDGE_ADMISSION: 'open' });
  try {
    const { callback, cookie } = await login(f, 'outsider');
    assert.equal(callback.status, 302); assert.equal(callback.headers.get('location'), `${ORIGIN}/studio`);
    assert.equal((await f.request('/api/edge/session', { headers: { cookie } })).status, 200);
    assert.equal((await f.request('/__fixture/authorize', jsonPost({ channelId: '987', role: 'viewer' })).then((r) => r.json()) as any).allowed, true);
    assert.equal((await f.request('/__fixture/authorize', jsonPost({ channelId: '456', role: 'viewer' })).then((r) => r.json()) as any).allowed, false, 'only channels that signed in are admitted');
  } finally { await f.mf.dispose(); }
});

test('an invalid admission mode keeps every channel out', async () => {
  const f = await fixture({ EDGE_ADMISSION: 'everyone' });
  try { assert.equal((await f.request('/auth/twitch')).status, 503); } finally { await f.mf.dispose(); }
});

test('each sign-in refusal names its own page', async () => {
  const f = await fixture({ EDGE_MAX_CHANNELS: '1' });
  try {
    const uninvited = (await login(f, 'outsider')).callback;
    assert.equal(uninvited.status, 403); assert.equal(uninvited.headers.get('x-baited-error'), 'invite');
    assert.equal((await login(f)).callback.status, 302);
    const full = (await login(f, 'lakeeko')).callback;
    assert.equal(full.status, 409); assert.equal(full.headers.get('x-baited-error'), 'full');
    const start = await f.request('/auth/twitch'); const state = new URL(start.headers.get('location')!).searchParams.get('state');
    const cancelled = await f.request(`/auth/twitch/callback?state=${state}&error=access_denied&error_description=The+user+denied+you+access`, { headers: { cookie: cookies(start) } });
    assert.equal(cancelled.status, 400); assert.equal(cancelled.headers.get('x-baited-error'), 'cancelled');
    assert.match(cancelled.headers.get('set-cookie')!, /Max-Age=0/);
  } finally { await f.mf.dispose(); }
});

test('a sixth sign-in ends only that channel\'s oldest Studio session', async () => {
  const f = await fixture();
  try {
    const status = async (cookie: string) => (await f.request('/api/edge/session', { headers: { cookie } })).status;
    const other = (await login(f, 'lakeeko')).cookie; const mine: string[] = [];
    for (let i = 0; i < 6; i++) mine.push((await login(f)).cookie);
    assert.deepEqual(await Promise.all(mine.map(status)), [401, 200, 200, 200, 200, 200]);
    assert.equal(await status(other), 200);
    const ended = (await f.request('/__fixture/room/123').then((r) => r.json()) as any[]).filter((c) => c.body.type === 'disconnect');
    assert.equal(ended.length, 1); assert.equal(ended[0].body.sessionIds.length, 1);
  } finally { await f.mf.dispose(); }
});

const studioOf = (f: Awaited<ReturnType<typeof fixture>>, cookie: string) => f.request('/api/edge/session', { headers: { cookie } }).then((r) => r.json()) as Promise<any>;
async function setChat(f: Awaited<ReturnType<typeof fixture>>, cookie: string, connected: boolean) {
  const { csrf } = await studioOf(f, cookie);
  return f.request('/api/edge/chat', jsonPost({ connected }, { cookie, 'x-csrf-token': csrf }));
}

test('places are limited to channels with chat on, and a freed place needs no new sign-in', async () => {
  const f = await fixture({ EDGE_ADMISSION: 'open', EDGE_CHANNEL_LOGIN_ALLOWLIST: 'reserved_only', EDGE_MAX_LIVE_CHANNELS: '1' });
  try {
    const first = await login(f); const second = await login(f, 'outsider');
    assert.equal(second.callback.status, 302, 'Studio and Cards stay open when every place is taken');
    assert.equal((await studioOf(f, first.cookie)).hold, undefined);
    assert.equal((await studioOf(f, second.cookie)).hold, 'full');
    const state = await f.request('/__fixture/state').then((r) => r.json()) as any;
    assert.equal(state.channels['987'].chatWanted, false); assert.equal(state.channels['987'].subscriptionStatus, 'offline');
    const refused = await setChat(f, second.cookie, true);
    assert.equal(refused.status, 409); const reason = await refused.json() as any;
    assert.equal(reason.code, 'live_full'); assert.match(reason.error, /live places are taken/);
    assert.equal((await setChat(f, first.cookie, true)).status, 200, 'a channel keeps the place it has');
    assert.equal((await setChat(f, first.cookie, false)).status, 200);
    assert.equal((await setChat(f, second.cookie, true)).status, 200);
    assert.equal((await studioOf(f, second.cookie)).hold, undefined);
    assert.equal((await setChat(f, first.cookie, true)).status, 409);
  } finally { await f.mf.dispose(); }
});

test('a reserved channel connects when every place is taken', async () => {
  const f = await fixture({ EDGE_ADMISSION: 'open', EDGE_CHANNEL_LOGIN_ALLOWLIST: 'lakeeko', EDGE_MAX_LIVE_CHANNELS: '1' });
  try {
    await login(f, 'outsider'); const reserved = await login(f, 'lakeeko');
    assert.equal((await studioOf(f, reserved.cookie)).hold, undefined);
    assert.equal((await setChat(f, reserved.cookie, false)).status, 200);
    assert.equal((await setChat(f, reserved.cookie, true)).status, 200);
  } finally { await f.mf.dispose(); }
});

test('used-up monthly hours stop new games, leave running ones to the hourly check and restart with the month', async () => {
  const f = await fixture({ EDGE_ADMISSION: 'open', EDGE_CHANNEL_LOGIN_ALLOWLIST: 'reserved_only', EDGE_MONTHLY_STREAM_HOURS: '1' });
  try {
    const clock = (value: string) => f.request(`/__fixture/clock?at=${Date.parse(value)}`);
    await clock('2027-01-31T22:30:00Z');
    const running = await login(f); await f.request('/__fixture/flush');
    await clock('2027-01-31T23:00:00Z');
    assert.equal((await login(f, 'outsider')).callback.status, 302);
    const waiting = await login(f, 'lakeeko'); assert.equal((await setChat(f, waiting.cookie, false)).status, 200);
    await clock('2027-01-31T23:40:00Z');
    const late = await setChat(f, waiting.cookie, true);
    assert.equal(late.status, 409); assert.equal((await late.json() as any).code, 'month_full');
    let state = await f.request('/__fixture/state').then((r) => r.json()) as any;
    assert.equal(state.channels['123'].chatWanted, true, 'the running game continues'); assert.equal(state.usage.month, '2027-01');
    await clock('2027-02-01T00:04:00Z');
    assert.equal((await setChat(f, waiting.cookie, true)).status, 200);
    state = await f.request('/__fixture/state').then((r) => r.json()) as any;
    assert.equal(state.usage.month, '2027-02'); assert.ok(state.usage.ms <= 5 * 60_000 * state.usage.live, `${state.usage.ms} ms counted`);
    assert.equal((await studioOf(f, running.cookie)).channelId, '123');
  } finally { await f.mf.dispose(); }
});

/** Channels that play with an open Studio, on a clock that starts at a fixed time in the future, where no alarm rings by itself. */
async function played(bindings: Record<string, string>) {
  const f = await fixture({ EDGE_ADMISSION: 'open', EDGE_CHANNEL_LOGIN_ALLOWLIST: 'lakeeko', EDGE_MAX_LIVE_CHANNELS: '5', ...bindings });
  const start = Date.parse('2027-03-10T18:00:00Z'), studios: string[] = [];
  const at = (minutes: number) => start + minutes * 60_000;
  const clock = (minutes: number) => f.request(`/__fixture/clock?at=${at(minutes)}`);
  const channel = async (id: string) => ((await f.request('/__fixture/state').then((r) => r.json()) as any).channels[id]);
  /** Twitch confirms one subscription at a time. */
  const connect = async () => { for (let i = 0; i < 5; i++) await f.request('/__fixture/flush'); };
  await clock(0);
  return { ...f, clock, channel,
    round: (id: string, minutes: number | 'never') => f.request(`/__fixture/room-config/${id}?round=${minutes === 'never' ? minutes : at(minutes)}`),
    join: async (code?: string) => { const { cookie } = await login(f, code); studios.push(cookie); await connect(); return cookie; }, connect,
    /** The hourly check of every channel that is due, with each Studio still open. */
    hourly: async (minutes: number) => { await clock(minutes); for (const cookie of studios) await studioOf(f, cookie); await f.request('/__fixture/run-alarm'); } };
}

test('an hour without a round turns chat off, and one click brings it back', async () => {
  const f = await played({});
  try {
    const idle = await f.join(); await f.join('outsider'); await f.join('lakeeko');
    await f.round('123', 'never'); await f.round('987', 20); await f.round('456', 'never');
    await f.hourly(61);
    assert.deepEqual([(await f.channel('123')).chatWanted, (await f.channel('123')).hold], [false, 'unused']);
    assert.equal((await f.channel('987')).connectionConnected, true, 'a round 41 minutes ago is play');
    assert.equal((await f.channel('456')).connectionConnected, true, 'a listed channel stays ready');
    assert.equal((await studioOf(f, idle)).hold, 'unused');
    await f.connect(); assert.equal((await setChat(f, idle, true)).status, 200);
    await f.connect(); await f.hourly(122);
    assert.equal((await f.channel('123')).chatWanted, false, 'and again an hour later');
    assert.equal((await f.channel('987')).hold, 'unused', 'its last round is 102 minutes old');
  } finally { await f.mf.dispose(); }
});

test('a room that cannot say when it last played keeps its chat', async () => {
  const f = await played({});
  try { await f.join(); await f.hourly(61); assert.equal((await f.channel('123')).connectionConnected, true); } finally { await f.mf.dispose(); }
});

test('used-up monthly hours stop running games within the hour, except for listed channels', async () => {
  const f = await played({ EDGE_MONTHLY_STREAM_HOURS: '1' });
  try {
    const cookie = await f.join(); await f.join('lakeeko'); await f.round('123', 60); await f.round('456', 60);
    await f.hourly(61);
    assert.deepEqual([(await f.channel('123')).chatWanted, (await f.channel('123')).hold], [false, 'month']);
    assert.equal((await f.channel('456')).connectionConnected, true);
    await f.connect(); const refused = await setChat(f, cookie, true);
    assert.equal(refused.status, 409); assert.equal((await refused.json() as any).code, 'month_full');
  } finally { await f.mf.dispose(); }
});

test('one channel can use up only its own share of the month', async () => {
  const f = await played({ EDGE_MONTHLY_STREAM_HOURS: '100', EDGE_CHANNEL_MONTHLY_HOURS: '2' });
  try {
    await f.join(); await f.clock(10); const other = await f.join('outsider');
    await f.round('123', 60); await f.round('987', 60); await f.hourly(61);
    assert.equal((await f.channel('123')).connectionConnected, true);
    await f.round('123', 121); await f.round('987', 121); await f.hourly(122);
    assert.deepEqual([(await f.channel('123')).chatWanted, (await f.channel('123')).hold], [false, 'share']);
    assert.equal((await f.channel('987')).connectionConnected, true); assert.equal((await studioOf(f, other)).hold, undefined);
    await f.connect(); const again = await f.join();
    assert.equal((await studioOf(f, again)).hold, 'share', 'a new sign-in does not refill the share');
    const refused = await setChat(f, again, true);
    assert.equal(refused.status, 409); assert.match((await refused.json() as any).error, /^This channel’s play time for the month is used up/);
    await f.request(`/__fixture/clock?at=${Date.parse('2027-04-01T00:01:00Z')}`); const april = await f.join();
    assert.equal((await f.channel('123')).connectionConnected, true, 'April starts with a full share'); assert.equal((await studioOf(f, april)).hold, undefined);
  } finally { await f.mf.dispose(); }
});

test('overlay bootstrap requires its fragment capability and exact same-origin POST', async () => {
  const f = await fixture();
  try {
    const { cookie } = await login(f); const bootstrap = await f.request('/api/edge/session', { headers: { cookie } }).then((r) => r.json()) as any;
    const key = new URL(bootstrap.overlayUrl).hash.slice(5);
    assert.equal((await f.request('/api/edge/overlay', jsonPost({ channelId: '123', key }, { origin: 'https://attacker.test' }))).status, 403);
    assert.equal((await f.request('/api/edge/overlay', jsonPost({ channelId: '123', key: 'x'.repeat(43) }))).status, 403);
    const result = await f.request('/api/edge/overlay', jsonPost({ channelId: '123', key })).then((r) => r.json()) as any;
    const claims = JSON.parse(Buffer.from(result.token.split('.')[1], 'base64url').toString());
    assert.equal(claims.role, 'overlay'); assert.equal(claims.sid, 'overlay:123');
  } finally { await f.mf.dispose(); }
});

test('verified webhooks deliver once, reject altered payloads and handle moderation/revocation', async () => {
  const f = await fixture();
  try {
    await login(f); await f.request('/__fixture/flush'); await f.request('/__fixture/flush'); await f.request('/__fixture/flush');
    const good = webhook(event(), 'evt-one');
    assert.equal((await f.request('/api/twitch/eventsub', good)).status, 204);
    assert.equal((await f.request('/api/twitch/eventsub', good)).status, 204);
    assert.equal((await f.request('/api/twitch/eventsub', { ...good, body: `${good.body} ` })).status, 403);
    const shared = event('message-shared'); (shared.event as any).source_broadcaster_user_id = '456';
    assert.equal((await f.request('/api/twitch/eventsub', webhook(shared, 'evt-shared'))).status, 204);
    assert.equal((await f.request('/api/twitch/eventsub', webhook(event('message-delete', 'channel.chat.message_delete'), 'evt-delete'))).status, 204);
    const longName = event('message-long-name');
    longName.event.chatter_user_name = 'v'.repeat(65);
    (longName.event.badges as any[]) = [{ set_id: 'moderator' }, { set_id: 'x'.repeat(41) }];
    assert.equal((await f.request('/api/twitch/eventsub', webhook(longName, 'evt-normalized'))).status, 204);
    const calls = await f.request('/__fixture/room/123').then((r) => r.json()) as any[];
    assert.equal(calls.filter((c) => c.body.eventId === 'evt-one').length, 1);
    assert(calls.some((c) => c.body.kind === 'delete' && c.body.userId === '555'));
    const normalized = calls.find((c) => c.body.eventId === 'evt-normalized')!.body;
    assert.equal(normalized.name.length, 40); assert.deepEqual(normalized.badges, ['moderator']);
    const revoked = event(); (revoked.subscription as any).status = 'authorization_revoked';
    assert.equal((await f.request('/api/twitch/eventsub', webhook(revoked, 'evt-revoke', 'revocation'))).status, 204);
    assert.equal((await f.request('/__fixture/authorize', jsonPost({ channelId: '123' })).then((r) => r.json()) as any).allowed, false);
  } finally { await f.mf.dispose(); }
});

test('bot authorization is owner/CSRF gated and global send reservations are durable and bounded', async () => {
  const f = await fixture();
  try {
    const { cookie } = await login(f); const bootstrap = await f.request('/api/edge/session', { headers: { cookie } }).then((r) => r.json()) as any;
    assert.equal((await f.request('/api/bot/authorize', jsonPost({}, { cookie }))).status, 403);
    const botStart = await f.request('/api/bot/authorize', jsonPost({}, { cookie, 'x-csrf-token': bootstrap.csrf }));
    const botUrl = new URL((await botStart.json() as any).url);
    assert.equal((await f.request(`/auth/twitch/callback?state=${botUrl.searchParams.get('state')}&code=bot`, { headers: { cookie: cookies(botStart) } })).status, 302);
    const game = new Game({ id: 'fixture-room', owner: '123', channel: 'komediruzecki7', mode: 'demo', overlayKey: 'unused', settings: { ...defaults, chatBot: true }, history: [], priorWins: 0, priorPlayed: 0, priorBest: 0, leaders: {} });
    game.start(); const safeView = game.view('viewer'); const target = safeView.round!.target!;
    for (let i = 0; i < 3; i++) {
      assert.equal((await f.request('/__fixture/event', jsonPost({ channelId: '123', eventId: `round-${i}`, safeView, event: { type: 'start' } }))).status, 200);
      await f.request('/__fixture/flush');
    }
    const state = await f.request('/__fixture/state').then((r) => r.json()) as any;
    assert.equal(state.sentAt.length, 2); assert.equal(state.receipts.filter((r: any) => r.status === 'sent').length, 2);
    assert.equal(state.queue.length, 1); assert(!state.queue[0].text.toLowerCase().includes(target.toLowerCase()));
    assert(!JSON.stringify(state).includes('fixture-access:bot'));
    for (let i = 0; i < 2; i++) await f.request('/__fixture/event', jsonPost({ channelId: '123', eventId: `command-${i}`, safeView,
      event: { type: 'chat-command', command: 'help', userId: String(555 + i) } }));
    const cooldown = await f.request('/__fixture/state').then((r) => r.json()) as any;
    assert.equal(cooldown.queue.filter((q: any) => q.key === 'command').length, 1);
    assert.equal(Object.keys(cooldown.commandCooldowns).length, 2);
    const generationBeforeReset = cooldown.channels['123'].botGeneration ?? 0;
    await f.request('/__fixture/event', jsonPost({ channelId: '123', eventId: 'recording-reset', safeView, event: {type:'recording-reset'} }));
    const reset = await f.request('/__fixture/state').then(r=>r.json()) as any;
    assert.equal(reset.queue.length,0);
    assert.equal(reset.channels['123'].botGeneration,generationBeforeReset+1);
    await f.request('/__fixture/event', jsonPost({channelId:'123',eventId:'new-take-round',safeView,event:{type:'start'}}));
    assert.equal((await f.request('/__fixture/state').then(r=>r.json()) as any).queue.length,1);
    await f.request('/__fixture/event', jsonPost({channelId:'123',eventId:'recording-reset',safeView,event:{type:'recording-reset'}}));
    const retriedReset=await f.request('/__fixture/state').then(r=>r.json()) as any;
    assert.equal(retriedReset.queue.length,1,'A retried reset marker cannot clear new take announcements.');
    assert.equal(retriedReset.channels['123'].botGeneration,generationBeforeReset+1);
    await f.request('/__fixture/event', jsonPost({ channelId: '123', eventId: 'disabled', safeView: { ...safeView, settings: { ...safeView.settings, chatBot: false } }, event: { type: 'bot-settings' } }));
    assert.equal((await f.request('/__fixture/state').then((r) => r.json()) as any).queue.length, 0);
  } finally { await f.mf.dispose(); }
});

test('Control public reply cooldowns open at 15 seconds per channel and user without crossing channels', {timeout:15_000}, async () => {
  const f = await fixture();
  try {
    const { cookie } = await login(f);
    await login(f, 'lakeeko');
    const bootstrap = await f.request('/api/edge/session', { headers: { cookie } }).then(r => r.json()) as any;
    const botStart = await f.request('/api/bot/authorize', jsonPost({}, { cookie, 'x-csrf-token': bootstrap.csrf }));
    const botUrl = new URL((await botStart.json() as any).url);
    assert.equal((await f.request(`/auth/twitch/callback?state=${botUrl.searchParams.get('state')}&code=bot`, { headers: { cookie: cookies(botStart) } })).status, 302);
    const game = new Game({ id: 'cooldown-room', owner: '123', channel: 'komediruzecki7', mode: 'demo', overlayKey: 'unused',
      settings: { ...defaults, chatBot: true }, history: [], priorWins: 0, priorPlayed: 0, priorBest: 0, leaders: {} });
    const safeView = game.view('overlay'), base = Date.now() + 1000;
    const clock = (at: number) => f.request(`/__fixture/clock?at=${at}`);
    const post = async (eventId: string, channelId = '123', userId = '555', command = 'help') => {
      assert.equal((await f.request('/__fixture/event', jsonPost({ channelId, eventId, safeView,
        event: { type: 'chat-command', command, userId } }))).status, 200);
    };
    const state = () => f.request('/__fixture/state').then(r => r.json()) as Promise<any>;
    await clock(base); await post('first');
    let current = await state();
    assert.equal(current.commandCooldowns['channel:123'], base + 15_000);
    assert.equal(current.commandCooldowns['user:123:555'], base + 15_000);
    await clock(base + 14_999);
    await post('same-user', '123', '555', 'score');
    await post('other-user', '123', '556', 'who');
    current = await state();
    assert.equal(current.commandCooldowns['channel:123'], base + 15_000);
    assert.equal(current.commandCooldowns['user:123:556'], undefined);
    await post('other-channel', '456');
    current = await state();
    assert.equal(current.commandCooldowns['channel:456'], base + 29_999);
    assert.equal(current.commandCooldowns['user:456:555'], base + 29_999);
    await clock(base + 15_000); await post('same-user-boundary', '123', '555', 'score');
    current = await state();
    assert.equal(current.commandCooldowns['channel:123'], base + 30_000);
    assert.equal(current.commandCooldowns['user:123:555'], base + 30_000);
    await clock(base + 30_000); await post('other-user-boundary', '123', '556', 'who');
    current = await state();
    assert.equal(current.commandCooldowns['user:123:556'], base + 45_000);
  } finally { await f.mf.dispose(); }
});

test('pilot queues a reply for every advertised public bot command', {timeout:20_000}, async () => {
  for (const [command, text] of Object.entries({help:helpText,score:scoreText,streak:streakText,top:topText,who:whoText})) {
    const f=await fixture();
    try {
      const {cookie}=await login(f);
      const bootstrap=await f.request('/api/edge/session',{headers:{cookie}}).then(r=>r.json()) as any;
      const botStart=await f.request('/api/bot/authorize',jsonPost({},{cookie,'x-csrf-token':bootstrap.csrf}));
      const botUrl=new URL((await botStart.json() as any).url);
      assert.equal((await f.request(`/auth/twitch/callback?state=${botUrl.searchParams.get('state')}&code=bot`,{headers:{cookie:cookies(botStart)}})).status,302);
      const game=new Game({id:'fixture-room',owner:'123',channel:'komediruzecki7',mode:'demo',overlayKey:'unused',
        settings:{...defaults,chatBot:true},history:[],priorWins:0,priorPlayed:0,priorBest:0,leaders:{}});
      const safeView=game.view('overlay');
      const response=await f.request('/__fixture/event',jsonPost({channelId:'123',eventId:`reply-${command}`,safeView,
        event:{type:'chat-command',command,userId:'555'}}));
      assert.equal(response.status,200,command);
      const state=await f.request('/__fixture/state').then(r=>r.json()) as any;
      assert.equal(state.queue.find((q:any)=>q.key==='command')?.text,text(safeView),command);
      assert.equal(Object.keys(state.commandCooldowns).length,2,'Channel and user cooldowns still apply.');
    } finally {await f.mf.dispose();}
  }
});

test('credentials, sessions, webhook retry and replay receipts survive control eviction', async () => {
  const root = process.env.BAITED_EDGE_TEST_OUTPUT ?? tmpdir();
  assert(isAbsolute(root)); await mkdir(root, { recursive: true });
  const persistence = await mkdtemp(join(root, 'baited-control-recovery-'));
  let f = await fixture({}, persistence); let passed = false;
  try {
    const { cookie } = await login(f); await f.request('/__fixture/flush');
    const payload = event('retry-message'); payload.event.message.text = 'fixture-retry';
    const notification = webhook(payload, 'evt-durable-retry');
    assert.equal((await f.request('/api/twitch/eventsub', notification)).status, 204);
    await f.mf.dispose(); f = await fixture({}, persistence);
    assert.equal((await f.request('/api/edge/session', { headers: { cookie } })).status, 200);
    await f.request('/__fixture/flush');
    assert.equal((await f.request('/api/twitch/eventsub', notification)).status, 204);
    const calls = await f.request('/__fixture/room/123').then((r) => r.json()) as any[];
    assert.equal(calls.filter((c) => c.body.eventId === 'evt-durable-retry').length, 2, 'one failed delivery, one durable retry, no third delivery');
    passed = true;
  } finally {
    await f.mf.dispose();
    if (passed || !process.env.BAITED_EDGE_TEST_OUTPUT) await rm(persistence, { recursive: true });
  }
});

test('OAuth state capacity evicts oldest attempts and a legitimate sign-in still completes', async () => {
  const f = await fixture();
  try {
    const oldest = await f.request('/auth/twitch');
    for (let i = 0; i < 3; i++) assert.equal((await f.request('/auth/twitch')).status, 302);
    await f.request('/__fixture/fill-pending');
    assert.equal((await login(f)).callback.status, 302);
    const location = new URL(oldest.headers.get('location')!);
    assert.equal((await f.request(`/auth/twitch/callback?state=${location.searchParams.get('state')}&code=komediruzecki7`, { headers: { cookie: cookies(oldest) } })).status, 403);
    const state = await f.request('/__fixture/state').then(r => r.json()) as any;
    assert(Object.keys(state.pending).length <= 1000);
  } finally { await f.mf.dispose(); }
});

/** One signed chat notification for a channel, as Twitch sends it. */
function chatFrom(channelId: string, id: string, change: Record<string, unknown> = {}, type = 'channel.chat.message', at = new Date()) {
  const body = event(id, type);
  body.subscription.id = `sub-${channelId}-${type}`; body.subscription.condition = { broadcaster_user_id: channelId, user_id: channelId };
  Object.assign(body.event, { broadcaster_user_id: channelId }, change);
  return webhook(body, id, 'notification', at.toISOString());
}
const roomEvents = async (f: Awaited<ReturnType<typeof fixture>>, channelId = '123') =>
  (await f.request(`/__fixture/room/${channelId}`).then((r) => r.json()) as any[]).filter((c) => c.path === '/internal/twitch-chat').map((c) => c.body.eventId as string);
const inbox = async (f: Awaited<ReturnType<typeof fixture>>) => await f.request('/__fixture/rows').then((r) => r.json()) as { rowsRead: number; rowsWritten: number; counts: { total: number; pending: number } };

test('chat that reaches its room writes nothing in Control, and a repeat goes no further', async () => {
  const f = await fixture();
  try {
    await login(f); for (let i = 0; i < 4; i++) await f.request('/__fixture/flush');
    await f.request('/__fixture/rows-reset');
    for (let i = 0; i < 20; i++) assert.equal((await f.request('/api/twitch/eventsub', chatFrom('123', `chat-${i}`))).status, 204);
    assert.equal((await f.request('/api/twitch/eventsub', chatFrom('123', 'chat-7'))).status, 204);
    const after = await inbox(f); assert.equal(after.rowsWritten, 0); assert.equal(after.counts.total, 0);
    assert.equal((await roomEvents(f)).length, 20);
  } finally { await f.mf.dispose(); }
});

test('a room that is down gets its message later, once, however often Twitch repeats it', async () => {
  const f = await fixture();
  try {
    await login(f); await f.request('/__fixture/flush');
    const down = chatFrom('123', 'evt-down', { message: { text: 'fixture-retry' } });
    assert.equal((await f.request('/api/twitch/eventsub', down)).status, 204);
    assert.equal((await inbox(f)).counts.pending, 1);
    assert.equal((await f.request('/api/twitch/eventsub', down)).status, 204);
    assert.equal((await roomEvents(f)).length, 1, 'a repeat waits for the stored copy');
    await f.request('/__fixture/flush');
    assert.equal((await f.request('/api/twitch/eventsub', down)).status, 204);
    assert.deepEqual(await roomEvents(f), ['evt-down', 'evt-down']); assert.equal((await inbox(f)).counts.total, 0);
    await f.request('/__fixture/room-config/123?hold=/internal/twitch-chat');
    const slow = chatFrom('123', 'evt-slow'); const both = Promise.all([f.request('/api/twitch/eventsub', slow), f.request('/api/twitch/eventsub', slow)]);
    await new Promise((resolve) => setTimeout(resolve, 100)); await f.request('/__fixture/room-release/123');
    assert.deepEqual((await both).map((r) => r.status), [204, 204]);
    assert.equal((await roomEvents(f)).filter((id) => id === 'evt-slow').length, 1, 'a repeat joins the delivery that is still running');
  } finally { await f.request('/__fixture/room-release/123').catch(() => {}); await f.mf.dispose(); }
});

test('one broken room keeps a short waiting list, and deletions outlast the chat in it', async () => {
  const f = await fixture();
  try {
    await login(f); await login(f, 'lakeeko'); for (let i = 0; i < 8; i++) await f.request('/__fixture/flush');
    await f.request('/__fixture/inbox'); // 10,000 receipts from before the update
    await f.request('/__fixture/room-config/123?fail=chat');
    for (let i = 0; i < 90; i += 30) await Promise.all(Array.from({ length: 30 }, (_, n) => f.request('/api/twitch/eventsub', chatFrom('123', `lost-${i + n}`))));
    assert.equal((await inbox(f)).counts.pending, 64);
    assert.equal((await f.request('/api/twitch/eventsub', chatFrom('123', 'deleted', {}, 'channel.chat.message_delete'))).status, 204);
    assert.equal((await inbox(f)).counts.pending, 65, 'a deletion is kept although the list is full');
    await f.request('/__fixture/rows-reset');
    assert.equal((await f.request('/api/twitch/eventsub', chatFrom('123', 'one-more'))).status, 204);
    const looked = (await inbox(f)).rowsRead; assert.ok(looked < 200, `a failed delivery read ${looked} rows beside 10,000 old receipts`);
    assert.equal((await f.request('/api/twitch/eventsub', chatFrom('456', 'elsewhere'))).status, 204);
    assert.deepEqual(await roomEvents(f, '456'), ['elsewhere']);
    await f.request('/__fixture/room-config/123'); await f.request(`/__fixture/clock?at=${Date.now() + 16_000}`);
    const before = (await roomEvents(f)).length; await f.request('/__fixture/flush');
    assert.deepEqual((await roomEvents(f)).slice(before), ['deleted'], 'the game no longer accepts the chat, so it is gone');
    assert.equal((await inbox(f)).counts.pending, 0);
    await f.request('/__fixture/expire-inbox'); assert.equal((await inbox(f)).counts.total, 0);
  } finally { await f.mf.dispose(); }
});

test('Twitch tokens are kept only while a streamer is signed in or has chat on', async () => {
  const f = await fixture();
  try {
    const stored = async () => !!(await f.request('/__fixture/state').then((r) => r.json()) as any).channels['123'].credentials;
    const bootstrap = async (cookie: string) => await f.request('/api/edge/session', { headers: { cookie } }).then((r) => r.json()) as any;
    const { cookie } = await login(f); for (let i = 0; i < 4; i++) await f.request('/__fixture/flush');
    const first = await bootstrap(cookie);
    assert.equal((await f.request('/api/logout', jsonPost({}, { cookie, 'x-csrf-token': first.csrf }))).status, 200);
    assert.equal(await stored(), true, 'chat is still on');
    await f.request('/__fixture/idle'); assert.equal(await stored(), false);
    const again = await login(f); const second = await bootstrap(again.cookie);
    assert.equal(second.overlayUrl, first.overlayUrl, 'the OBS link survives');
    assert.equal(await stored(), true, 'signed in, chat off');
    assert.equal((await f.request('/api/logout', jsonPost({}, { cookie: again.cookie, 'x-csrf-token': second.csrf }))).status, 200);
    assert.equal(await stored(), false);
  } finally { await f.mf.dispose(); }
});

test('Studio learns whether Baited is invite-only, and why a server that is not set up refuses it', async () => {
  const session = async (bindings: Record<string, string>) => {
    const f = await fixture(bindings);
    try { const response = await f.request('/api/session'); return [response.status, await response.json()] as [number, any]; } finally { await f.mf.dispose(); }
  };
  const [invited, open, unfinished] = await Promise.all([session({}), session({ EDGE_ADMISSION: 'open' }), session({ EDGE_TOKEN_ENCRYPTION_KEY_B64: '' })]);
  assert.deepEqual([invited[0], invited[1].inviteOnly], [200, true]);
  assert.deepEqual([open[0], open[1].inviteOnly], [200, false]);
  assert.deepEqual([unfinished[0], unfinished[1].code], [503, 'pilot_not_configured']);
});

/** Signs in and hands back what deleting this channel's data takes. */
async function deletable(f: Awaited<ReturnType<typeof fixture>>) {
  const { cookie } = await login(f);
  const { csrf } = await f.request('/api/edge/session', { headers: { cookie } }).then((r) => r.json()) as any;
  return { cookie, remove: () => f.request('/api/account/delete', jsonPost({}, { cookie, 'x-csrf-token': csrf })),
    registered: async () => !!(await f.request('/__fixture/state').then((r) => r.json()) as any).channels['123'] };
}
test('a deletion outlasts a busy room and a failed Twitch call, and signing in waits for it', async () => {
  const f = await fixture();
  try {
    const { cookie, remove, registered } = await deletable(f); for (let i = 0; i < 4; i++) await f.request('/__fixture/flush');
    await f.request('/__fixture/room-config/123?fail=erase'); await f.request('/__fixture/fail-delete?value=true'); await f.request('/__fixture/unreadable-token');
    assert.equal((await remove()).status, 200, 'the decision is stored, the rest is retried');
    assert.equal((await f.request('/api/edge/session', { headers: { cookie } })).status, 401);
    assert.equal((await login(f)).callback.status, 503);
    await f.request('/__fixture/room-config/123'); await f.request('/__fixture/flush');
    assert.equal(await registered(), true, 'Twitch still sends chat for this channel');
    await f.request('/__fixture/fail-delete?value=false'); for (let i = 0; i < 2; i++) await f.request('/__fixture/flush');
    assert.equal(await registered(), false);
    assert.equal((await login(f)).callback.status, 302);
  } finally { await f.mf.dispose(); }
});
test('a chat subscription that Twitch confirms after a deletion is removed as well', async () => {
  const f = await fixture();
  try {
    const { remove, registered } = await deletable(f);
    await f.request('/__fixture/provider-hold?kind=subscribe'); const connecting = f.request('/__fixture/flush'); await heldProvider(f, 'subscribe');
    assert.equal((await remove()).status, 200);
    await f.request('/__fixture/provider-release'); await connecting; for (let i = 0; i < 3; i++) await f.request('/__fixture/flush');
    assert.deepEqual(await f.request('/__fixture/removed').then((r) => r.json()), ['sub-123-channel.chat.message']);
    assert.equal(await registered(), false);
  } finally { await f.mf.dispose(); }
});

test('hourly token checks take five accounts at a time and wait five minutes after a failure', async () => {
  const f = await fixture({ EDGE_ADMISSION: 'open' });
  try {
    const run = async (fail = '') => await f.request(`/__fixture/run-alarm?fail=${fail}`).then((r) => r.json()) as string[];
    await f.request('/__fixture/token-channels?count=12');
    assert.deepEqual(await run('6001'), ['6000', '6001', '6002', '6003', '6004']);
    assert.deepEqual(await run(), ['6005', '6006', '6007', '6008', '6009']);
    assert.deepEqual(await run(), ['6010', '6011']);
    assert.deepEqual(await run(), [], 'the failed one is not tried again at once');
    await f.request(`/__fixture/clock?at=${Date.now() + 301_000}`); assert.deepEqual(await run(), ['6001']);
  } finally { await f.mf.dispose(); }
});

test('a full registry makes room by forgetting the channel unused for longest', async () => {
  const f = await fixture({ EDGE_ADMISSION: 'open', EDGE_MAX_LIVE_CHANNELS: '5', EDGE_OPERATOR_KEY: OPERATOR_KEY });
  try {
    const state = async () => await f.request('/__fixture/state').then((r) => r.json()) as any;
    await login(f); await f.request('/__fixture/many-channels?count=1000');
    assert.equal((await f.request('/api/operator/channel', { method: 'POST', headers: { ...operatorHeaders, 'content-type': 'application/json' }, body: JSON.stringify({ login: 'fixture_0', action: 'block', reason: 'Fixture block' }) })).status, 200);
    assert.equal((await login(f, 'outsider')).callback.status, 302);
    const after = (await state()).channels;
    assert.equal(Object.keys(after).length, 1000); assert.ok(after['987']); assert.ok(after['5000'].blocked, 'a block is never forgotten'); assert.equal(after['5001'], undefined);
  } finally { await f.mf.dispose(); }
  const busy = await fixture({ EDGE_ADMISSION: 'open', EDGE_MAX_LIVE_CHANNELS: '5' });
  try {
    await login(busy); await busy.request(`/__fixture/many-channels?count=1000&last=${Date.now() - 60 * 86_400_000}`);
    const refused = await login(busy, 'outsider'); assert.equal(refused.callback.status, 409); assert.equal(refused.callback.headers.get('x-baited-error'), 'full');
  } finally { await busy.mf.dispose(); }
});

test('a forgotten channel that returns connects its chat again', async () => {
  const f = await fixture({ EDGE_ADMISSION: 'open', EDGE_MAX_LIVE_CHANNELS: '5' });
  try {
    const connected = async () => (await f.request('/__fixture/room-connection/987').then((r) => r.json()) as any).connected;
    const { cookie } = await login(f, 'outsider'); for (let i = 0; i < 4; i++) await f.request('/__fixture/flush');
    const { csrf } = await f.request('/api/edge/session', { headers: { cookie } }).then((r) => r.json()) as any;
    for (const on of [false, true, false]) { assert.ok((await f.request('/api/edge/chat', jsonPost({ connected: on }, { cookie, 'x-csrf-token': csrf }))).ok); for (let i = 0; i < 4; i++) await f.request('/__fixture/flush'); }
    assert.equal(await connected(), false);
    await f.request('/__fixture/forget?id=987');
    await f.request(`/__fixture/clock?at=${Date.now() + 90 * 86_400_000}`);
    await login(f, 'outsider'); for (let i = 0; i < 4; i++) await f.request('/__fixture/flush');
    assert.equal(await connected(), true, 'the room accepts the new registration');
  } finally { await f.mf.dispose(); }
});

test('a full waiting list drops chat and asks Twitch to repeat a deletion', async () => {
  const f = await fixture();
  try {
    await login(f); for (let i = 0; i < 4; i++) await f.request('/__fixture/flush');
    await f.request('/__fixture/fill-inbox'); await f.request('/__fixture/room-config/123?fail=chat');
    assert.equal((await f.request('/api/twitch/eventsub', chatFrom('123', 'dropped'))).status, 204);
    assert.equal((await f.request('/api/twitch/eventsub', chatFrom('123', 'repeat-me', {}, 'channel.chat.message_delete'))).status, 503);
    assert.equal((await inbox(f)).counts.pending, 1024);
    await f.request('/__fixture/room-config/123');
    assert.equal((await f.request('/api/twitch/eventsub', chatFrom('123', 'repeat-me', {}, 'channel.chat.message_delete'))).status, 204);
    assert.deepEqual(await roomEvents(f), ['dropped', 'repeat-me', 'repeat-me']);
  } finally { await f.mf.dispose(); }
});

test('chat past the minute limit stops before the room; deletions, the streamer and mods still pass', async () => {
  const f = await fixture({ EDGE_CHAT_EVENTS_PER_MINUTE: '5' });
  try {
    await login(f); await login(f, 'lakeeko'); for (let i = 0; i < 8; i++) await f.request('/__fixture/flush');
    const minute = Math.ceil(Date.now() / 60_000) * 60_000 + 1000; await f.request(`/__fixture/clock?at=${minute}`);
    const send = async (channelId: string, id: string, change = {}, type?: string, at = minute) => assert.equal((await f.request('/api/twitch/eventsub', chatFrom(channelId, id, change, type, new Date(at)))).status, 204);
    for (let i = 0; i < 8; i++) await send('123', `busy-${i}`);
    await send('123', 'by-mod', { badges: [{ set_id: 'moderator' }] }); await send('123', 'by-streamer', { chatter_user_id: '123' });
    await send('123', 'cleared', {}, 'channel.chat.clear_user_messages'); await send('456', 'other-channel');
    assert.deepEqual(await roomEvents(f), ['busy-0', 'busy-1', 'busy-2', 'busy-3', 'busy-4', 'by-mod', 'by-streamer', 'cleared']);
    assert.deepEqual(await roomEvents(f, '456'), ['other-channel']);
    await f.request(`/__fixture/clock?at=${minute + 60_000}`); await send('123', 'next-minute', {}, undefined, minute + 60_000);
    assert.equal((await roomEvents(f)).at(-1), 'next-minute');
  } finally { await f.mf.dispose(); }
});

test('unsigned requests and a slow credential validation do not block signed chat or read-only sessions', async () => {
  const f = await fixture();
  try {
    const { cookie } = await login(f); await f.request('/__fixture/flush');
    await f.request('/__fixture/validate-hold');
    let holding = false;
    for (let i = 0; i < 30 && !holding; i++) holding = (await f.request('/__fixture/validation-status').then(r => r.json()) as any).holding;
    assert(holding, 'fixture holds provider validation open');
    const responses = await Promise.all(Array.from({ length: 80 }, (_, i) => i % 2 ?
      f.request('/api/session', { headers: { cookie } }) : f.request('/api/twitch/eventsub', { method: 'POST', body: '{}' })));
    assert(responses.every((r, i) => r.status === (i % 2 ? 200 : 403)));
    assert.equal((await f.request('/api/twitch/eventsub', webhook(event(), 'while-validation-waits'))).status, 204);
    const revoked = event(); (revoked.subscription as any).status = 'authorization_revoked';
    assert.equal((await f.request('/api/twitch/eventsub', webhook(revoked, 'revoke-during-validation', 'revocation'))).status, 204);
    await f.request('/__fixture/validation-release');
    const state = await f.request('/__fixture/state').then(r => r.json()) as any;
    assert.equal(state.channels['123'].active, false); assert.equal(state.channels['123'].credentials, undefined);
    assert.deepEqual(state.channels['123'].scopes, []); assert.equal(Object.keys(state.sessions).length, 0);
    assert.equal((await f.request('/api/session', { headers: { cookie } }).then(r => r.json()) as any).authenticated, false);
    const calls = await f.request('/__fixture/room/123').then(r => r.json()) as any[];
    assert(calls.some(c => c.body.type === 'disconnect' && c.body.sessionIds?.length));
  } finally { await f.request('/__fixture/validation-release').catch(() => {}); await f.mf.dispose(); }
});

test('delivery-failure revocation keeps OAuth sessions and reconciles the disabled exact subscription', async () => {
  const f = await fixture();
  try {
    const { cookie } = await login(f); await f.request('/__fixture/flush');
    const revoked = event(); (revoked.subscription as any).status = 'notification_failures_exceeded';
    assert.equal((await f.request('/api/twitch/eventsub', webhook(revoked, 'failure-revoked', 'revocation'))).status, 204);
    let state = await f.request('/__fixture/state').then(r => r.json()) as any;
    assert.equal(state.channels['123'].active, true); assert.equal(state.channels['123'].subscriptionStatus, 'failed');
    assert.equal((await f.request('/api/edge/session', { headers: { cookie } })).status, 200);
    await f.request('/__fixture/conflict?pages=true'); await f.request('/__fixture/flush');
    state = await f.request('/__fixture/state').then(r => r.json()) as any;
    assert.equal(state.channels['123'].subscriptionStatus, 'stopping');
    await f.request('/__fixture/flush'); await f.request('/__fixture/flush');
    state = await f.request('/__fixture/state').then(r => r.json()) as any;
    assert.equal(state.channels['123'].subscriptionStatus, 'enabled');
    await f.request('/__fixture/secret-change'); await f.request('/__fixture/flush');
    state = await f.request('/__fixture/state').then(r => r.json()) as any;
    assert.equal(state.channels['123'].subscriptionStatus, 'stopping'); assert.equal(state.channels['123'].chatWanted, true);
    await f.request('/__fixture/flush'); await f.request('/__fixture/flush');
    state = await f.request('/__fixture/state').then(r => r.json()) as any;
    assert.equal(state.channels['123'].subscriptionStatus, 'enabled');
    assert.notEqual(state.channels['123'].subscriptionSecretHash, 'previous-secret-fingerprint');
  } finally { await f.mf.dispose(); }
});

test('command spam cannot consume round receipt capacity or another channel bot share', async () => {
  const f = await fixture({ EDGE_BOT_MESSAGES_PER_30_SECONDS: '15' });
  try {
    const { cookie } = await login(f); await login(f, 'lakeeko');
    const bootstrap = await f.request('/api/edge/session', { headers: { cookie } }).then(r => r.json()) as any;
    const botStart = await f.request('/api/bot/authorize', jsonPost({}, { cookie, 'x-csrf-token': bootstrap.csrf }));
    const botUrl = new URL((await botStart.json() as any).url);
    assert.equal((await f.request(`/auth/twitch/callback?state=${botUrl.searchParams.get('state')}&code=bot`, { headers: { cookie: cookies(botStart) } })).status, 302);
    const game = new Game({ id: 'fixture-room', owner: '123', channel: 'komediruzecki7', mode: 'demo', overlayKey: 'unused', settings: { ...defaults, chatBot: true }, history: [], priorWins: 0, priorPlayed: 0, priorBest: 0, leaders: {} });
    game.start(); const safeView = game.view('overlay');
    for (let i = 0; i < 600; i++) assert.equal((await f.request('/__fixture/event', jsonPost({ channelId: '123', eventId: `spam-${i}`, safeView,
      event: { type: 'chat-command', command: 'help', userId: String(555 + i % 2) } }))).status, 200);
    let state = await f.request('/__fixture/state').then(r => r.json()) as any;
    assert.equal(Object.keys(state.dedupe).length, 1, 'cooldown-ignored commands do not consume receipts');
    for (let i = 0; i < 8; i++) {
      assert.equal((await f.request('/__fixture/event', jsonPost({ channelId: '123', eventId: `start-${i}`, safeView, event: { type: 'start' } }))).status, 200);
      await f.request('/__fixture/flush');
    }
    assert.equal((await f.request('/__fixture/event', jsonPost({ channelId: '456', eventId: 'other-start', safeView, event: { type: 'start' } }))).status, 200);
    await f.request('/__fixture/flush');
    state = await f.request('/__fixture/state').then(r => r.json()) as any;
    assert.equal(state.receipts.filter((r: any) => r.channelId === '123').length, 6);
    assert.equal(state.receipts.filter((r: any) => r.channelId === '456').length, 1);
    await f.request('/__fixture/drop');
    await f.request('/__fixture/event', jsonPost({ channelId: '456', eventId: 'drop-start', safeView, event: { type: 'start' } })); await f.request('/__fixture/flush');
    state = await f.request('/__fixture/state').then(r => r.json()) as any;
    assert(state.pausedUntil > Date.now(), 'Twitch rate-limit drop responses back off');
  } finally { await f.mf.dispose(); }
});


async function heldProvider(f: Awaited<ReturnType<typeof fixture>>, kind: string) {
  for (let i = 0; i < 50; i++) {
    if ((await f.request('/__fixture/provider-status').then(r => r.json()) as any).kind === kind) return;
  }
  assert.fail(`fixture did not reach held ${kind} provider request`);
}
async function bounded<T>(task: Promise<T>, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  try { return await Promise.race([task, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(message)), 1000); })]); }
  finally { clearTimeout(timer!); }
}
test('a held overlay body cannot block signed chat, and a revocation before completion denies its capability', async () => {
  const f = await fixture();
  try {
    const { cookie } = await login(f); await f.request('/__fixture/flush');
    const bootstrap = await f.request('/api/edge/session', { headers: { cookie } }).then(r => r.json()) as any;
    await f.request('/__fixture/overlay-hold', jsonPost({ channelId: '123', key: new URL(bootstrap.overlayUrl).hash.slice(5) }));
    const chat = await bounded(f.request('/api/twitch/eventsub', webhook(event(), 'during-held-overlay')), 'signed chat waited for an unauthenticated overlay body');
    assert.equal(chat.status, 204);
    const revoked = event(); (revoked.subscription as any).status = 'authorization_revoked';
    assert.equal((await bounded(f.request('/api/twitch/eventsub', webhook(revoked, 'revoke-held-overlay', 'revocation')), 'revocation waited for overlay body')).status, 204);
    assert.equal((await f.request('/__fixture/overlay-release').then(r => r.json()) as any).status, 403);
  } finally { await f.request('/__fixture/overlay-release').catch(() => {}); await f.mf.dispose(); }
});

test('Studio bootstrap heals a lost connection push with a durable monotonic projection', async () => {
  const f = await fixture();
  try {
    await f.request('/__fixture/room-config/123?fail=true');
    const { cookie } = await login(f);
    const pending = (await f.request('/__fixture/state').then(r => r.json()) as any).channels['123'];
    await f.request('/__fixture/flush');
    const enabled = await f.request('/__fixture/state').then(r => r.json()) as any;
    assert.equal(pending.connectionConnected, false); assert.equal(enabled.channels['123'].connectionConnected, true);
    const revision = enabled.channels['123'].connectionRevision; assert.equal(revision, pending.connectionRevision + 1);
    assert.equal((await f.request('/__fixture/room-connection/123').then(r => r.json()) as any).connected, false);
    assert.equal((await f.request('/api/edge/session', { headers: { cookie } })).status, 503, 'do not claim a successful bootstrap while Room is unavailable');
    await f.request('/__fixture/room-config/123');
    const bootstrap = await f.request('/api/edge/session', { headers: { cookie } }).then(r => r.json()) as any;
    assert.equal(bootstrap.channelId, '123');
    assert.equal((await f.request('/__fixture/room-connection/123').then(r => r.json()) as any).connected, true);
    await f.request('/api/edge/session', { headers: { cookie } });
    assert.equal((await f.request('/__fixture/state').then(r => r.json()) as any).channels['123'].connectionRevision, revision, 'repeated bootstrap preserves its projection revision');
    assert.equal((await f.request('/api/edge/chat', jsonPost({ connected: false }, { cookie, 'x-csrf-token': bootstrap.csrf }))).status, 200);
    const offline = await f.request('/__fixture/state').then(r => r.json()) as any;
    assert.equal(offline.channels['123'].connectionConnected, false);
    assert.equal(offline.channels['123'].connectionRevision, revision + 1, 'stopping and offline share the same disconnected projection');
  } finally { await f.mf.dispose(); }
});

test('internal Room waits expire after five seconds; bootstrap does not hold chat and delivery retries durably', { timeout: 20_000 }, async () => {
  const f = await fixture();
  try {
    const { cookie } = await login(f); await f.request('/__fixture/flush');
    await f.request('/__fixture/room-config/123?hold=/internal/control');
    const started = Date.now();
    const bootstrap = f.request('/api/edge/session', { headers: { cookie } });
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal((await bounded(f.request('/api/twitch/eventsub', webhook(event(), 'while-room-control-waits')), 'bootstrap held Control queue during a Room wait')).status, 204);
    assert.equal((await bootstrap).status, 503);
    assert.ok(Date.now() - started >= 4900 && Date.now() - started < 7500, 'Room control wait obeys its five-second deadline');
    await f.request('/__fixture/room-release/123');
    assert.equal((await f.request('/api/edge/session', { headers: { cookie } })).status, 200);
    await f.request('/__fixture/room-config/123?hold=/internal/twitch-chat');
    const deliveryStarted = Date.now();
    assert.equal((await f.request('/api/twitch/eventsub', webhook(event('retry-after-timeout'), 'retry-after-timeout'))).status, 204);
    assert.ok(Date.now() - deliveryStarted >= 4900 && Date.now() - deliveryStarted < 7500, 'Room delivery wait obeys its five-second deadline');
    assert.equal((await f.request('/__fixture/rows').then(r => r.json()) as any).counts.pending, 1, 'timed-out delivery stays durably retryable');
    await f.request('/__fixture/room-release/123'); await f.request('/__fixture/flush');
    assert.equal((await f.request('/__fixture/rows').then(r => r.json()) as any).counts.pending, 0);
  } finally { await f.request('/__fixture/room-release/123').catch(() => {}); await f.mf.dispose(); }
});

test('an eight-event alarm retry batch waits outside Control so another channel can deliver chat', async () => {
  const f = await fixture(); let operation: Promise<Response> | undefined;
  try {
    await login(f); await login(f, 'lakeeko');
    for (let i = 0; i < 6; i++) await f.request('/__fixture/flush');
    await f.request('/__fixture/room-config/123?hold=/internal/twitch-chat');
    await f.request('/__fixture/pending-eight');
    operation = f.request('/__fixture/flush');
    await new Promise(resolve => setTimeout(resolve, 50));
    const other = event('other-channel-during-batch');
    other.subscription.id = 'sub-456-channel.chat.message';
    other.subscription.condition = { broadcaster_user_id: '456', user_id: '456' };
    other.event.broadcaster_user_id = '456';
    assert.equal((await bounded(f.request('/api/twitch/eventsub', webhook(other, 'other-channel-during-batch')), 'retry batch held unrelated signed chat')).status, 204);
    assert((await f.request('/__fixture/room/456').then(r => r.json()) as any[]).some(call => call.body.eventId === 'other-channel-during-batch'));
    await f.request('/__fixture/room-release/123');
    assert.equal((await operation).status, 200);
    assert.equal((await f.request('/__fixture/rows').then(r => r.json()) as any).counts.pending, 0);
    const calls = await f.request('/__fixture/room/123').then(r => r.json()) as any[];
    assert.equal(calls.filter(c => c.body.eventId?.startsWith('queued-')).length, 8, 'each committed event is delivered once');
  } finally { await f.request('/__fixture/room-release/123').catch(() => {}); await operation?.catch(() => {}); await f.mf.dispose(); }
});

test('revoking one hundred saved sessions uses one bounded Room batch', { timeout: 12_000 }, async () => {
  const f = await fixture();
  try {
    await login(f); await f.request('/__fixture/flush'); await f.request('/__fixture/hundred-sessions');
    await f.request('/__fixture/room-config/123?hold=/internal/control');
    const revoked = event(); (revoked.subscription as any).status = 'authorization_revoked';
    const started = Date.now();
    assert.equal((await f.request('/api/twitch/eventsub', webhook(revoked, 'revoke-hundred', 'revocation'))).status, 204);
    assert.ok(Date.now() - started < 7500, 'one stalled projection does not become a per-session timeout loop');
    const state = await f.request('/__fixture/state').then(r => r.json()) as any;
    assert.equal(Object.keys(state.sessions).length, 0);
    const calls = await f.request('/__fixture/room/123').then(r => r.json()) as any[];
    const batches = calls.filter(c => c.body.type === 'disconnect');
    assert.equal(batches.length, 1);
    assert.equal(new Set(batches[0].body.sessionIds).size, 100);
  } finally { await f.request('/__fixture/room-release/123').catch(() => {}); await f.mf.dispose(); }
});

test('due subscription deletion and bot sending finish before a held Room retry batch', async () => {
  const f = await fixture(); let operation: Promise<Response> | undefined;
  try {
    const owner = await login(f); const other = await login(f, 'lakeeko');
    for (let i = 0; i < 6; i++) await f.request('/__fixture/flush');
    const ownerBootstrap = await f.request('/api/edge/session', { headers: { cookie: owner.cookie } }).then(r => r.json()) as any;
    const otherBootstrap = await f.request('/api/edge/session', { headers: { cookie: other.cookie } }).then(r => r.json()) as any;
    const bot = await f.request('/api/bot/authorize', jsonPost({}, { cookie: owner.cookie, 'x-csrf-token': ownerBootstrap.csrf }));
    const url = new URL((await bot.json() as any).url);
    assert.equal((await f.request(`/auth/twitch/callback?state=${url.searchParams.get('state')}&code=bot`, { headers: { cookie: cookies(bot) } })).status, 302);
    await f.request('/__fixture/fail-delete?value=true');
    assert.equal((await f.request('/api/edge/chat', jsonPost({ connected: false }, { cookie: other.cookie, 'x-csrf-token': otherBootstrap.csrf }))).status, 503);
    await f.request('/__fixture/fail-delete?value=false');
    const game = new Game({ id: 'fixture-room', owner: '123', channel: 'komediruzecki7', mode: 'demo', overlayKey: 'unused', settings: { ...defaults, chatBot: true }, history: [], priorWins: 0, priorPlayed: 0, priorBest: 0, leaders: {} });
    game.start();
    assert.equal((await f.request('/__fixture/event', jsonPost({ channelId: '123', eventId: 'before-held-retries', safeView: game.view('overlay'), event: { type: 'start' } }))).status, 200);
    await f.request('/__fixture/room-config/123?hold=/internal/twitch-chat');
    await f.request('/__fixture/pending-eight');
    operation = f.request('/__fixture/flush');
    await bounded((async () => {
      for (;;) {
        const calls = await f.request('/__fixture/room/123').then(r => r.json()) as any[];
        if (calls.some(call => call.body.eventId === 'queued-0')) break;
        await new Promise(resolve => setTimeout(resolve, 10));
      }
    })(), 'alarm did not reach the held Room retry');
    const state = await f.request('/__fixture/state').then(r => r.json()) as any;
    assert.equal(state.channels['456'].subscriptionStatus, 'offline', 'due deletion completed while the Room retry remains held');
    assert.equal(state.channels['456'].pendingDeletion.length, 0);
    assert.equal(state.queue.length, 0, 'due bot message was not delayed by pending chat delivery');
    assert.equal(state.receipts.filter((receipt: any) => receipt.status === 'sent').length, 1);
    await f.request('/__fixture/room-release/123');
    assert.equal((await operation).status, 200);
  } finally { await f.request('/__fixture/room-release/123').catch(() => {}); await operation?.catch(() => {}); await f.mf.dispose(); }
});
for (const kind of ['subscribe', 'delete', 'send', 'token']) test(`a stalled Twitch ${kind} request does not hold signed chat delivery`, async () => {
  const f = await fixture(); let operation: Promise<Response> | undefined;
  try {
    const owner = await login(f); await f.request('/__fixture/flush'); await f.request('/__fixture/flush'); await f.request('/__fixture/flush');
    const other = await login(f, 'lakeeko'); await f.request('/__fixture/flush'); await f.request('/__fixture/flush'); await f.request('/__fixture/flush');
    let target = other;
    if (kind === 'subscribe') target = await login(f, 'yahwehwastaken');
    if (kind === 'send') {
      const bootstrap = await f.request('/api/edge/session', { headers: { cookie: owner.cookie } }).then(r => r.json()) as any;
      const bot = await f.request('/api/bot/authorize', jsonPost({}, { cookie: owner.cookie, 'x-csrf-token': bootstrap.csrf }));
      const url = new URL((await bot.json() as any).url);
      await f.request(`/auth/twitch/callback?state=${url.searchParams.get('state')}&code=bot`, { headers: { cookie: cookies(bot) } });
      const game = new Game({ id: 'fixture-room', owner: '123', channel: 'komediruzecki7', mode: 'demo', overlayKey: 'unused', settings: { ...defaults, chatBot: true }, history: [], priorWins: 0, priorPlayed: 0, priorBest: 0, leaders: {} });
      game.start();
      await f.request('/__fixture/event', jsonPost({ channelId: '123', eventId: 'held-send', safeView: game.view('overlay'), event: { type: 'start' } }));
    }
    const bootstrap = await f.request('/api/edge/session', { headers: { cookie: target.cookie } }).then(r => r.json()) as any;
    await f.request(`/__fixture/provider-hold?kind=${kind}`);
    operation = kind === 'delete' ? f.request('/api/edge/chat', jsonPost({ connected: false }, { cookie: target.cookie, 'x-csrf-token': bootstrap.csrf })) : f.request('/__fixture/flush');
    await heldProvider(f, kind);
    const id = `chat-during-${kind}`;
    assert.equal((await bounded(f.request('/api/twitch/eventsub', webhook(event(id), id)), `signed chat stalled behind ${kind}`)).status, 204);
    const calls = await f.request('/__fixture/room/123').then(r => r.json()) as any[];
    assert(calls.some(c => c.body.eventId === id), 'signed event reached the room while Twitch was still held');
    if (kind === 'subscribe') {
      assert.equal((await bounded(f.request('/api/edge/chat', jsonPost({ connected: false }, { cookie: target.cookie, 'x-csrf-token': bootstrap.csrf })), 'disconnect stalled behind subscribe')).status, 200);
    }
    await f.request('/__fixture/provider-release'); assert.equal((await operation).status, 200);
    if (kind === 'subscribe') {
      let state = await f.request('/__fixture/state').then(r => r.json()) as any;
      assert.equal(state.channels['789'].chatWanted, false);
      assert.equal(state.channels['789'].subscriptionStatus, 'stopping', 'late subscription result schedules orphan cleanup');
      await f.request('/__fixture/flush');
      state = await f.request('/__fixture/state').then(r => r.json()) as any;
      assert.equal(state.channels['789'].subscriptionStatus, 'offline'); assert.equal(state.channels['789'].subscriptionId, undefined);
    }
  } finally {
    await f.request('/__fixture/provider-release').catch(() => {});
    await operation?.catch(() => {}); await f.mf.dispose();
  }
});

test('authorization revocation clears grants and Studio sessions after explicit chat disconnect', async () => {
  const f = await fixture();
  try {
    const { cookie } = await login(f); await f.request('/__fixture/flush');
    const bootstrap = await f.request('/api/edge/session', { headers: { cookie } }).then(r => r.json()) as any;
    assert.equal((await f.request('/api/edge/chat', jsonPost({ connected: false }, { cookie, 'x-csrf-token': bootstrap.csrf }))).status, 200);
    const revoked = event(); (revoked.subscription as any).status = 'authorization_revoked';
    assert.equal((await f.request('/api/twitch/eventsub', webhook(revoked, 'revoked-after-disconnect', 'revocation'))).status, 204);
    const state = await f.request('/__fixture/state').then(r => r.json()) as any;
    assert.equal(state.channels['123'].credentials, undefined); assert.equal(state.channels['123'].active, false);
    assert.equal(Object.keys(state.sessions).length, 0);
    const calls = await f.request('/__fixture/room/123').then(r => r.json()) as any[];
    assert(calls.some(c => c.body.type === 'disconnect' && c.body.sessionIds?.length));
  } finally { await f.mf.dispose(); }
});

test('Control checkpoint migrates, rolls back atomically and partitions large bounded state', async (t) => {
  const root = process.env.BAITED_EDGE_TEST_OUTPUT ?? tmpdir();
  await mkdir(root, { recursive: true }); const persistence = await mkdtemp(join(root, 'baited-control-partition-'));
  let f = await fixture({}, persistence); let passed = false;
  try {
    const { cookie } = await login(f);
    const before = await f.request('/__fixture/state').then(r => r.json()) as any;
    assert.equal((await f.request('/__fixture/rollback').then(r => r.json()) as any).threw, true);
    const after = await f.request('/__fixture/durable-state').then(r => r.json()) as any;
    assert.equal(after.channels['123'].active, true); assert.deepEqual(after.sessions, before.sessions); assert.equal(after.queue.length, 0);
    assert.equal((await f.request('/api/session', { headers: { cookie } }).then(r => r.json()) as any).authenticated, true);
    await f.request('/__fixture/legacy'); await f.mf.dispose(); f = await fixture({}, persistence);
    assert.equal((await f.request('/api/edge/session', { headers: { cookie } })).status, 200);
    let stats = await f.request('/__fixture/storage-stats').then(r => r.json()) as any;
    assert.equal(stats.legacy, false); assert(stats.rows > 1);
    assert.equal((await f.request('/__fixture/large-checkpoint')).status, 200);
    stats = await f.request('/__fixture/storage-stats').then(r => r.json()) as any;
    assert(stats.bytes > 2 * 1024 * 1024, 'stress checkpoint is larger than the single-value limit');
    assert(stats.largest <= 512 * 1024); assert(stats.rows < 20_000); assert(stats.bytes < 16 * 1024 * 1024);
    t.diagnostic(`Partitioned checkpoint stress: ${stats.bytes} bytes across ${stats.rows} records; largest ${stats.largest} bytes.`);
    await f.mf.dispose(); f = await fixture({}, persistence);
    assert.equal((await f.request('/api/session', { headers: { cookie } }).then(r => r.json()) as any).authenticated, true);
    const recovered = await f.request('/__fixture/durable-state').then(r => r.json()) as any;
    assert.equal(Object.keys(recovered.channels).length, 100); assert.equal(Object.keys(recovered.dedupe).length, 1600);
    passed = true;
  } finally { await f.mf.dispose(); if (passed || !process.env.BAITED_EDGE_TEST_OUTPUT) await rm(persistence, { recursive: true }); }
});


const OPERATOR_KEY='public-fixture-operator-key-00000000000000000000';
const operatorHeaders={authorization:`Bearer ${OPERATOR_KEY}`,host:'pilot.test'};
const operatorPost=(enabled:boolean,expectedRevision:number)=>({method:'POST',headers:{...operatorHeaders,'content-type':'application/json'},body:JSON.stringify({enabled,expectedRevision,reason:'Fixture operator test'})});

test('operator stop denies admission, drains bot work, retries cleanup and requires an explicit fresh enable', async()=>{
  const f=await fixture({EDGE_OPERATOR_KEY:OPERATOR_KEY});
  try {
    const {cookie}=await login(f);
    await f.request('/__fixture/flush');
    await f.request('/__fixture/fail-delete?value=true');
    const get=()=>f.request('/api/operator/status',{headers:operatorHeaders}).then(r=>r.json()) as Promise<any>;
    assert.equal((await get()).status,'running');
    assert.equal((await f.request('/api/operator/pilot',operatorPost(false,0))).status,200);
    let state=await get();assert.equal(state.enabled,false);assert.equal(state.status,'stopping');assert.equal(state.stats.activeSessions,0);
    assert.ok(state.stats.pendingSubscriptions>0);assert.equal(state.stats.queuedAnnouncements,0);
    assert.equal((await f.request('/api/edge/session',{headers:{cookie}})).status,503);
    assert.equal((await f.request('/auth/twitch')).status,503);
    assert.equal((await f.request('/api/operator/pilot',operatorPost(true,0))).status,409);
    assert.equal((await f.request('/api/operator/pilot',operatorPost(true,1))).status,409);
    await f.request('/__fixture/flush');assert.equal((await get()).status,'stopping');
    await f.request('/__fixture/fail-delete?value=false');await f.request('/__fixture/flush');
    state=await get();assert.equal(state.status,'stopped');assert.equal(state.stats.pendingSubscriptions,0);
    const enabled=await f.request('/api/operator/pilot',operatorPost(true,1));assert.equal(enabled.status,200);
    state=await enabled.json();assert.equal(state.status,'running');assert.equal(state.stats.connectedChats,0);assert.equal(state.stats.activeSessions,0);
    const body=JSON.stringify(state);assert.doesNotMatch(body,/ciphertext|csrf|refreshToken|accessToken|overlayKey|sessionId|secret/i);
    assert.equal((await login(f)).callback.status,302);
    const reopened=await f.request('/__fixture/state').then(r=>r.json()) as any;assert.equal(reopened.channels['123'].chatWanted,false);
  } finally {await f.mf.dispose();}
});

test('operator API rejects browser requests, missing keys, stale revisions and malformed commands',async()=>{
  const f=await fixture({EDGE_OPERATOR_KEY:OPERATOR_KEY});
  try {
    assert.equal((await f.request('/api/operator/status')).status,401);
    assert.equal((await f.request('/api/operator/status',{headers:{...operatorHeaders,origin:ORIGIN}})).status,401);
    assert.equal((await f.request('/api/operator/status',{headers:{...operatorHeaders,cookie:'x=y'}})).status,401);
    assert.equal((await f.request('/api/operator/status?ignored=1',{headers:operatorHeaders})).status,401);
    assert.equal((await f.request('/api/operator/pilot',{...operatorPost(false,0),body:JSON.stringify({enabled:false,expectedRevision:0,reason:'test',extra:true})})).status,400);
    assert.equal((await f.request('/api/operator/pilot',{...operatorPost(false,0),body:'{'})).status,400);
    assert.equal((await f.request('/api/operator/pilot',operatorPost(false,0))).status,200);
    assert.equal((await f.request('/api/operator/pilot',operatorPost(true,0))).status,409);
  } finally {await f.mf.dispose();}
});

const operatorChannel = (body: unknown) => ({ ...operatorPost(false, 0), body: JSON.stringify(body) });
test('an operator block ends sessions and chat, survives a rename and lifts on request', async () => {
  const f = await fixture({ EDGE_OPERATOR_KEY: OPERATOR_KEY, EDGE_ADMISSION: 'open' });
  try {
    const { cookie } = await login(f, 'outsider'); const other = await login(f);
    for (let i = 0; i < 3; i++) await f.request('/__fixture/flush');
    const viewer = async (channelId: string) => (await f.request('/__fixture/authorize', jsonPost({ channelId, role: 'viewer' })).then((r) => r.json()) as any).allowed;
    assert.equal(await viewer('987'), true);
    const blocked = await f.request('/api/operator/channel', operatorChannel({ login: 'Outsider', action: 'block', reason: 'Fixture block' }));
    assert.equal(blocked.status, 200); assert.deepEqual(await blocked.json(), { login: 'outsider', blocked: true });
    assert.equal((await f.request('/api/edge/session', { headers: { cookie } })).status, 401);
    assert.equal((await f.request('/api/edge/session', { headers: { cookie: other.cookie } })).status, 200);
    assert.equal(await viewer('987'), false); assert.equal(await viewer('123'), true);
    await f.request('/__fixture/flush');
    let state = await f.request('/__fixture/state').then((r) => r.json()) as any;
    assert.equal(state.channels['987'].pendingDeletion.length, 0, 'the chat subscriptions are removed'); assert.equal(state.channels['987'].credentials, undefined);
    assert.ok((await f.request('/__fixture/room/987').then((r) => r.json()) as any[]).some((call) => call.body.type === 'disconnect'));
    for (const code of ['outsider', 'renamed']) {
      const refusal = (await login(f, code)).callback;
      assert.equal(refusal.status, 403); assert.equal(refusal.headers.get('x-baited-error'), 'blocked');
    }
    assert.equal((await f.request('/api/operator/channel', operatorChannel({ login: 'outsider', action: 'unblock', reason: 'Fixture lift' }))).status, 200);
    assert.equal((await login(f, 'renamed')).callback.status, 302);
    state = await f.request('/__fixture/state').then((r) => r.json()) as any;
    assert.equal(state.channels['987'].login, 'outsider_renamed'); assert.equal(state.channels['987'].blocked, undefined);
  } finally { await f.mf.dispose(); }
});
test('the operator deletes a channel on request, and a block outlives the deletion', async () => {
  const f = await fixture({ EDGE_OPERATOR_KEY: OPERATOR_KEY, EDGE_ADMISSION: 'open' });
  try {
    const flush = async () => { for (let i = 0; i < 5; i++) await f.request('/__fixture/flush'); };
    await login(f, 'outsider'); await flush(); await login(f, 'lakeeko');
    assert.equal(((await f.request('/__fixture/state').then((r) => r.json())) as any).channels['987'].usage.live, 1);
    const act = async (channel: string, action: string) => await f.request('/api/operator/channel', operatorChannel({ login: channel, action, reason: 'Asked by email' })).then((r) => r.json());
    assert.deepEqual(await act('lakeeko', 'delete'), { login: 'lakeeko', deleted: true });
    await act('outsider', 'block'); await flush(); assert.deepEqual(await act('outsider', 'delete'), { login: 'outsider', deleted: true });
    const { channels } = await f.request('/__fixture/state').then((r) => r.json()) as any;
    assert.deepEqual(Object.keys(channels), ['987']); assert.equal(channels['987'].credentials, undefined); assert.equal(channels['987'].deleting, undefined);
    assert.equal(channels['987'].usage, undefined, 'only the block stays');
    for (const id of ['987', '456']) assert.ok((await f.request(`/__fixture/room/${id}`).then((r) => r.json()) as any[]).some((call) => call.path === '/internal/erase'), id);
    assert.equal((await login(f, 'outsider')).callback.headers.get('x-baited-error'), 'blocked');
    assert.equal((await login(f, 'lakeeko')).callback.status, 302);
  } finally { await f.mf.dispose(); }
});
test('the operator removes one player from one channel on request', async () => {
  const f = await fixture({ EDGE_OPERATOR_KEY: OPERATOR_KEY });
  try {
    await login(f); await login(f, 'lakeeko');
    const forget = async (player: unknown, channel = 'lakeeko') => {
      const response = await f.request('/api/operator/channel', operatorChannel({ login: channel, action: 'forget-player', player, reason: 'Asked by email' }));
      return [response.status, await response.json()];
    };
    assert.deepEqual(await forget(' @Ana '), [200, { login: 'lakeeko', removed: true }]);
    assert.deepEqual(await forget('Ben'), [200, { login: 'lakeeko', removed: false }]);
    const asked = async (id: string) => (await f.request(`/__fixture/room/${id}`).then((r) => r.json()) as any[]).filter((call) => call.path === '/internal/forget-player').map((call) => call.body);
    assert.deepEqual(await asked('456'), [{ channelId: '456', player: 'Ana' }, { channelId: '456', player: 'Ben' }]);
    assert.deepEqual(await asked('123'), [], 'other channels are left alone');
    for (const player of [undefined, '', '@', 7, 'x'.repeat(41), 'A\nB']) assert.equal((await forget(player))[0], 400, String(player));
    assert.equal((await f.request('/api/operator/channel', operatorChannel({ login: 'lakeeko', action: 'block', player: 'Ana', reason: 'x' }))).status, 400);
    assert.equal((await forget('Ana', 'nobody_here'))[0], 404);
    await f.request('/__fixture/room-config/456?fail=erase');
    assert.deepEqual(await forget('Ana').then(([status, body]) => [status, (body as any).code]), [503, 'room_unavailable']);
  } finally { await f.mf.dispose(); }
});
test('operator channel requests are validated and need the operator key', async () => {
  const f = await fixture({ EDGE_OPERATOR_KEY: OPERATOR_KEY });
  try {
    await login(f);
    assert.equal((await f.request('/api/operator/channel', jsonPost({ login: 'komediruzecki7', action: 'block', reason: 'x' }))).status, 401);
    for (const body of [{ login: 'komediruzecki7', action: 'remove', reason: 'x' }, { login: 'komediruzecki7', action: 'block', reason: ' ' },
      { login: 'not a login', action: 'block', reason: 'x' }, { login: 'komediruzecki7', action: 'block', reason: 'x', extra: 1 }, null])
      assert.equal((await f.request('/api/operator/channel', operatorChannel(body))).status, 400, JSON.stringify(body));
    const missing = await f.request('/api/operator/channel', operatorChannel({ login: 'nobody_here', action: 'block', reason: 'x' }));
    assert.equal(missing.status, 404); assert.equal((await missing.json() as any).code, 'unknown_channel');
  } finally { await f.mf.dispose(); }
});
test('operator status lists at most 100 channels, live ones first, and counts them all', async () => {
  const f = await fixture({ EDGE_OPERATOR_KEY: OPERATOR_KEY, EDGE_ADMISSION: 'open', EDGE_CHANNEL_LOGIN_ALLOWLIST: 'reserved_only', EDGE_MAX_LIVE_CHANNELS: '25', EDGE_MONTHLY_STREAM_HOURS: '290' });
  try {
    await login(f); for (let i = 0; i < 3; i++) await f.request('/__fixture/flush');
    await f.request('/__fixture/many-channels?count=150');
    const status = await f.request('/api/operator/status', { headers: operatorHeaders }).then((r) => r.json()) as any;
    assert.equal(status.admission, 'open'); assert.equal(status.stats.registeredChannels, 150); assert.equal(status.channels.length, 100);
    assert.equal(status.channels[0].login, 'komediruzecki7'); assert.equal(status.channels[0].chatConnected, true); assert.equal(status.channels[0].blocked, false);
    assert.equal(status.channels[1].login, 'fixture_148', 'then the most recently used'); assert.equal(status.stats.liveChannels, 1); assert.equal(status.stats.connectedChats, 1);
    assert.equal(typeof status.stats.monthHours, 'number'); assert.equal(status.limits.liveChannels, 25); assert.equal(status.limits.monthlyHours, 290);
    assert.deepEqual(await f.request('/__fixture/room/5000').then((r) => r.json()), [], 'an unlisted channel room stays asleep');
  } finally { await f.mf.dispose(); }
});
test('operator initial stop is durable and the master configuration cannot be overridden',async()=>{
  const f=await fixture({EDGE_OPERATOR_KEY:OPERATOR_KEY,EDGE_OPERATOR_INITIAL_ENABLED:'false',EDGE_PILOT_ENABLED:'false'});
  try {
    const status=await f.request('/api/operator/status',{headers:operatorHeaders}).then(r=>r.json()) as any;
    assert.equal(status.enabled,false);assert.equal(status.configured,false);assert.equal(status.revision,1);
    assert.equal((await f.request('/api/operator/pilot',operatorPost(true,1))).status,409);
    const stored=await f.request('/__fixture/durable-state').then(r=>r.json()) as any;assert.equal(stored.operator.enabled,false);
  } finally {await f.mf.dispose();}
});


test('operator safe seed checkpoints existing channels and retains stop across restart',async()=>{
  const root=process.env.BAITED_EDGE_TEST_OUTPUT??tmpdir();await mkdir(root,{recursive:true});
  const persistence=await mkdtemp(join(root,'baited-operator-seed-'));
  let f=await fixture({EDGE_OPERATOR_KEY:OPERATOR_KEY},persistence);let passed=false;
  try {
    await login(f);await f.request('/__fixture/flush');await f.mf.dispose();
    f=await fixture({EDGE_OPERATOR_KEY:OPERATOR_KEY,EDGE_OPERATOR_INITIAL_ENABLED:'false'},persistence);
    const seeded=await f.request('/__fixture/durable-state').then(r=>r.json()) as any;
    assert.equal(seeded.operator.enabled,false);assert.deepEqual(seeded.operator.pendingRooms,['123']);
    assert.equal(seeded.channels['123'].chatWanted,false);assert.deepEqual(seeded.sessions,{});
    assert.ok((await f.request('/__fixture/alarm').then(r=>r.json()) as any).alarm);
    await f.mf.dispose();f=await fixture({EDGE_OPERATOR_KEY:OPERATOR_KEY},persistence);
    const recovered=await f.request('/api/operator/status',{headers:operatorHeaders}).then(r=>r.json()) as any;
    assert.equal(recovered.enabled,false);assert.equal((await f.request('/auth/twitch')).status,503);
    passed=true;
  } finally {await f.mf.dispose();if(passed||!process.env.BAITED_EDGE_TEST_OUTPUT)await rm(persistence,{recursive:true});}
});


test('operator stop and enable cannot revive an OAuth exchange prepared before the stop',async()=>{
  const f=await fixture({EDGE_OPERATOR_KEY:OPERATOR_KEY});let callback:Promise<Response>|undefined;
  try {
    const start=await f.request('/auth/twitch');assert.equal(start.status,302);
    const location=new URL(start.headers.get('location')!);
    await f.request('/__fixture/provider-hold?kind=oauth');
    callback=f.request(`/auth/twitch/callback?state=${location.searchParams.get('state')}&code=komediruzecki7`,{headers:{cookie:cookies(start)}});
    await heldProvider(f,'oauth');
    assert.equal((await f.request('/api/operator/pilot',operatorPost(false,0))).status,200);
    assert.equal((await f.request('/api/operator/pilot',operatorPost(true,1))).status,200);
    await f.request('/__fixture/provider-release');
    assert.equal((await callback).status,403);
    const data=await f.request('/__fixture/state').then(r=>r.json()) as any;
    assert.equal(Object.keys(data.sessions).length,0);assert.equal(Object.keys(data.channels).length,0);
    assert.equal((await login(f)).callback.status,302,'A new OAuth flow after explicit enable is permitted.');
  } finally {await f.request('/__fixture/provider-release').catch(()=>{});await callback?.catch(()=>{});await f.mf.dispose();}
});


test('operator newer stop wins while a room enable acknowledgement is delayed',async()=>{
  const f=await fixture({EDGE_OPERATOR_KEY:OPERATOR_KEY});let enabling:Promise<Response>|undefined;
  try {
    await login(f);
    assert.equal((await f.request('/api/operator/pilot',operatorPost(false,0))).status,200);
    await f.request('/__fixture/flush');
    await f.request('/__fixture/room-config/123?hold=/internal/operator');
    enabling=f.request('/api/operator/pilot',operatorPost(true,1));
    let prepared=false;
    for(let i=0;i<30&&!prepared;i++) {const state=await f.request('/__fixture/state').then(r=>r.json()) as any;prepared=state.operator.revision===2&&state.operator.target===true;}
    assert(prepared,'The enable intent is durable before its room acknowledgement.');
    assert.equal((await f.request('/api/operator/pilot',operatorPost(false,2))).status,200);
    await f.request('/__fixture/room-release/123');await enabling;
    const result=await f.request('/api/operator/status',{headers:operatorHeaders}).then(r=>r.json()) as any;
    assert.equal(result.enabled,false);assert.equal(result.revision,3);assert.equal(result.status,'stopped');
    assert.equal((await f.request('/auth/twitch')).status,503);
  } finally {await f.request('/__fixture/room-release/123').catch(()=>{});await enabling?.catch(()=>{});await f.mf.dispose();}
});


test('voice draft delivery preserves the explicit guess, retires stale work and never retries a send', async () => {
  const f=await fixture({EDGE_BOT_MESSAGES_PER_30_SECONDS:'15'});
  try {
    const {cookie}=await login(f);const bootstrap=await f.request('/api/edge/session',{headers:{cookie}}).then(r=>r.json()) as any;
    const botStart=await f.request('/api/bot/authorize',jsonPost({},{cookie,'x-csrf-token':bootstrap.csrf}));
    const botUrl=new URL((await botStart.json() as any).url);
    assert.equal((await f.request(`/auth/twitch/callback?state=${botUrl.searchParams.get('state')}&code=bot`,{headers:{cookie:cookies(botStart)}})).status,302);
    const game=new Game({id:'fixture',owner:'123',channel:'komediruzecki7',mode:'demo',overlayKey:'unused',settings:{...defaults,chatBot:true,callBait:true},history:[],priorWins:0,priorPlayed:0,priorBest:0,leaders:{}});
    game.start();const safeView=game.view('viewer'),r=safeView.round!;
    const draft=(word:string)=>({type:'voice-guess-draft',word,roundId:r.id,epoch:r.epoch,draftId:crypto.randomUUID(),expiresAt:Date.now()+15000});
    const post=async(id:string,event:unknown)=>f.request('/__fixture/event',jsonPost({channelId:'123',eventId:id,safeView,event}));
    const exact=draft(r.target!);
    assert.equal((await post('exact',exact)).status,200);
    await post('exact',exact);
    let state=await f.request('/__fixture/state').then(r=>r.json()) as any;
    assert.equal(state.queue.length,1);
    assert.equal(state.queue[0].text,`komediruzecki7's unconfirmed guess: ${r.target!.toLowerCase()}. Waiting for lock in.`);
    assert.equal(state.queue[0].expiresAt,exact.expiresAt);
    await f.request('/__fixture/flush');
    state=await f.request('/__fixture/state').then(r=>r.json()) as any;
    assert.equal(state.receipts.filter((r:any)=>r.status==='sent').length,1);
    assert.equal(game.round!.guessUsed,false);
    assert.equal((await post('invalid',draft('two words'))).status,400);
    assert.equal((await post('expired',{...draft('banana'),expiresAt:Date.now()-1})).status,400);
    assert.equal((await post('stale',draft('fish'))).status,200);
    await f.request('/__fixture/room-config/123?draft=stale');
    await f.request('/__fixture/flush');
    state=await f.request('/__fixture/state').then(r=>r.json()) as any;
    assert.equal(state.receipts.filter((r:any)=>r.status==='sent').length,1,'A retired Room draft never reaches Twitch.');
    assert.equal(state.receipts.filter((r:any)=>r.status==='dropped').length,1);
    await f.request('/__fixture/room-config/123');
    await f.request('/__fixture/drop');
    await post('dropped',draft('ghost'));await f.request('/__fixture/flush');
    state=await f.request('/__fixture/state').then(r=>r.json()) as any;
    assert.equal(state.queue.length,0,'A provider failure cannot put a spoken draft back in the queue.');
    const receipts=state.receipts.length;await f.request('/__fixture/flush');
    assert.equal((await f.request('/__fixture/state').then(r=>r.json()) as any).receipts.length,receipts);
  } finally {await f.mf.dispose();}
});
