import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {readFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {AsyncLocalStorage} from 'node:async_hooks';
const repo=process.env.ORLOFF_QA_REPO||process.cwd();
const require=createRequire(repo+'/package.json'),ts=require('typescript');
const dbFile=path.join(mkdtempSync(path.join(tmpdir(),'orloff-triangle-qa-')),'isolated.sqlite');
const sqlRunner=`import sqlite3,json,sys
x=json.load(sys.stdin)
c=sqlite3.connect(x['db']); c.row_factory=sqlite3.Row
if x.get('script'):
 c.executescript(x['sql']); out={'results':[]}
else:
 out=[]
 for item in x['items']:
  k=c.execute(item['sql'],item.get('args',[])); out.append({'results':[dict(v) for v in k.fetchall()] if k.description else [],'meta':{'changes':max(k.rowcount,0)}})
c.commit(); print(json.dumps(out))`;
function sql(query,args=[],script=false){return JSON.parse(execFileSync('python3',['-c',sqlRunner],{stdio:['pipe','pipe','pipe'],input:JSON.stringify({db:dbFile,sql:query,script,items:[{sql:query,args}]})}).toString())[script?'results':0];}
function transaction(items){return JSON.parse(execFileSync('python3',['-c',sqlRunner],{stdio:['pipe','pipe','pipe'],input:JSON.stringify({db:dbFile,items})}).toString());}
let barrier,batchBarrier;
const DB={prepare(query){const q={query,args:[],bind(...values){q.args=values;return q;},async first(){return sql(query,q.args).results[0]||null;},async all(){return sql(query,q.args);},async run(){if(barrier&&/^INSERT(?: OR \w+)? INTO reservations/i.test(query))await barrier();return sql(query,q.args);}};return q;},async batch(items){if(batchBarrier)await batchBarrier();if(barrier&&items[0].query.startsWith('INSERT INTO reservations'))await barrier();return transaction(items.map(q=>({sql:q.query,args:q.args})));}};
const userContext=new AsyncLocalStorage(),emails=[],outside=[];
const env={DB,BUCKET:{async put(){},async get(){return null;}},RESEND_API_KEY:'qa-not-a-real-key',EMAIL_FROM:'qa@example.invalid'};
let clock=Date.parse('2027-02-01T15:00:00Z');
class FixedDate extends Date{constructor(...args){super(...(args.length?args:[clock]));}static now(){return clock;}}
const cache=new Map();
function load(file){
 if(cache.has(file))return cache.get(file);
 if(file.endsWith('.json'))return {default:JSON.parse(readFileSync(path.join(repo,file),'utf8'))};
 const exports={};cache.set(file,exports);
 const code=ts.transpileModule(readFileSync(path.join(repo,file),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 vm.runInNewContext(code,{exports,require(name){if(name.startsWith('node:'))return require(name);if(name==='cloudflare:workers')return {env};if(name.includes('chatgpt-auth'))return {getChatGPTUser:async()=>userContext.getStore(),isStudioOwner:user=>user?.userId==='qa-alex'};if(name.startsWith('.'))return load(path.join(path.dirname(file),name)+(name.endsWith('.json')?'':'.ts'));throw Error('Unexpected import '+name);},Date:FixedDate,Intl,Map,Set,Response,Request,File,FormData,Blob,URL,URLSearchParams,TextEncoder,crypto,console:{...console,error:(message)=>console.log('INJECTED_FAILURE',message)},fetch:async(url,options)=>{if(url!=='https://api.resend.com/emails'){outside.push(url);throw Error('External calls prohibited');}emails.push(JSON.parse(options.body));return Response.json({id:'qa-not-delivered'});}}, {filename:file});
 return exports;
}
const flash=load('app/api/flash/route.ts'),availabilityApi=load('app/api/availability/route.ts'),workspace=load('app/api/workspace/route.ts'),calendar=load('app/api/calendar/route.ts');
const model=load('app/model.ts'),store=load('app/flash-store.ts'),picking=load('app/calendar-picking.ts');
const design=load('app/flash-data.ts').flashCatalog.find(d=>!d.retired&&d.price_usd!==null&&!d.selectionRequired&&d.title!=='Adventure Time');
const alex={userId:'qa-alex',email:'alex@example.invalid'},A={userId:'qa-a',email:'a@example.invalid'},B={userId:'qa-b',email:'b@example.invalid'};
const day='2027-03-01',local=time=>day+'T'+time;
async function call(api,who,body,url='http://local/api/flash'){
 return userContext.run(who,async()=>{const response=body?await api.POST(new Request(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})):await api.GET(new Request(url));return {status:response.status,data:await response.json()};});
}
const ok=r=>{assert.equal(r.status,200,JSON.stringify(r));return r.data.booking||r.data.project||r.data;};
const count=()=>sql("SELECT * FROM reservations WHERE status IN ('confirmed','flash_hold')").results;
function reset(){sql(readFileSync(path.join(repo,'drizzle/0000_warm_starfox.sql'),'utf8').replaceAll('--> statement-breakpoint',''),[],true);}
function clear(){for(const table of ['assets','projects','reservations','settings','payment_events'])sql('DELETE FROM '+table);clock=Date.parse('2027-02-01T15:00:00Z');emails.length=0;barrier=undefined;}
async function create(who,city='Boston'){
 return ok(await call(flash,who,{action:'create',id:crypto.randomUUID(),designId:design.id,size:Math.max(3,design.size_inches||3),region:'arm-r',side:'front',city,name:'Synthetic client',email:who.email}));
}
const offer=(p,start='12:00',city)=>call(flash,alex,{action:'offer',id:p.id,slots:[local(start)],duration:120,address:'QA Studio'}).then(ok);
function asset(who){const id=crypto.randomUUID();sql('INSERT INTO assets(id,user_id,name,type,size) VALUES(?,?,?,?,?)',[id,who.userId,'qa-proof.png','image/png',100]);return id;}
const proof=(p,who,extra={})=>call(flash,who,{action:'proof',id:p.id,start:p.slots[0],expires:p.expires,proof:asset(who),acceptTerms:true,...extra});
const available=(p,who)=>call(availabilityApi,who,undefined,'http://local/api/availability?flash='+p.id);
async function pair(){const a=await offer(await create(A));const b=await offer(await create(B));return [a,b];}
function gate(n=2){let reached=0,release;const done=new Promise(r=>release=r);return async()=>{if(++reached===n)release();await done;};}
const checks=[];
async function check(name,fn){clear();try{await fn();checks.push({name,result:'PASS'});console.log('PASS '+name);}catch(e){checks.push({name,result:'FAIL',error:e.message});console.log('FAIL '+name+' '+e.message);}}
reset();
await check('A offered slot; wait 48 hours; B offered the same slot; notifications; no calendar reservation until acceptance',async()=>{
 let a=await offer(await create(A));assert.equal(Date.parse(a.expires)-clock,72*3600000);assert.ok(emails.some(e=>e.subject===`Alex has offered Flash appointment times (Order #${a.orderNumber})`&&e.to.includes(A.email)));
 assert.equal(count().length,0);assert.equal(picking.calendarBooking(store.calendarProject(a)),false);
 clock+=48*3600000;const b=await offer(await create(B));assert.equal(a.slots[0],b.slots[0]);assert.equal((await available(a,A)).data.slots[0].available,true);assert.equal((await available(b,B)).data.slots[0].available,true);
 a=ok(await proof(a,A));assert.equal(a.status,'review');assert.equal(count()[0].status,'flash_hold');assert.equal(picking.calendarBooking(store.calendarProject(a)),true);
 const bOpen=await available(b,B);assert.equal(bOpen.data.slots[0].available,false);assert.match(bOpen.data.slots[0].reason,/taken/);
 clock+=1000;assert.equal((await proof(b,B)).status,409);assert.equal(count().length,1);
 const denied=await call(flash,alex,{action:'offer',id:b.id,slots:[local('12:00')],duration:120,address:'QA Studio'});assert.equal(denied.status,409);
 a=ok(await call(flash,alex,{action:'confirmDeposit',id:a.id}));assert.equal(a.status,'booked');assert.equal(count()[0].status,'confirmed');assert.equal(count().length,1);
});
await check('10 forced simultaneous Flash races: exactly one winner and one HTTP 409 per race',async()=>{
 for(let i=0;i<10;i++){
  if(i)clear();const [a,b]=await pair();const pa=asset(A),pb=asset(B);barrier=gate();
  const req=(p,who,id)=>call(flash,who,{action:'proof',id:p.id,start:p.slots[0],expires:p.expires,proof:id,acceptTerms:true});
  const results=await Promise.all(i%2?[req(b,B,pb),req(a,A,pa)]:[req(a,A,pa),req(b,B,pb)]);barrier=undefined;
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(count().length,1);assert.equal(count()[0].status,'flash_hold');
 }
});
await check('Same client double submit: one accepted mutation, second rejected, one hold',async()=>{
 const a=await offer(await create(A)),id=asset(A);barrier=gate();const body={action:'proof',id:a.id,start:a.slots[0],expires:a.expires,proof:id,acceptTerms:true};
 const results=await Promise.all([call(flash,A,body),call(flash,A,body)]);barrier=undefined;assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(count().length,1);
});
await check('Returning rejected proof releases hold; other client can then reserve it',async()=>{
 let [a,b]=await pair();a=ok(await proof(a,A));assert.equal((await proof(b,B)).status,409);
 a=ok(await call(flash,alex,{action:'returnProof',id:a.id,reason:'QA rejected synthetic proof'}));assert.equal(count().length,0);
 assert.equal((await available(b,B)).data.slots[0].available,true);assert.equal((await proof(b,B)).status,200);assert.equal(count().length,1);
});
await check('Expiry boundary 72h minus 1ms accepts; exact 72h rejects; stale expiry token rejects',async()=>{
 let a=await offer(await create(A));const original=clock;clock=original+72*3600000-1;assert.equal((await proof(a,A)).status,200);
 clear();a=await offer(await create(A));clock+=72*3600000;assert.equal((await proof(a,A)).status,409);assert.equal(count().length,0);assert.equal((await available(a,A)).data.slots.length,0);
 clear();a=await offer(await create(A));const old=a.expires;clock+=1000;a=await offer(a,'14:00');assert.equal((await proof(a,A,{expires:old})).status,409);assert.equal(count().length,0);
});
await check('Overlap, adjacency, city lock: offered alternatives do not reserve, held duration does',async()=>{
 const [a,b]=await pair();ok(await proof(a,A));
 for(const time of ['11:00','12:00','13:50'])assert.equal((await call(flash,alex,{action:'offer',id:b.id,slots:[local(time)],duration:120,address:'QA'})).status,409);
 assert.equal((await call(flash,alex,{action:'offer',id:b.id,slots:[local('14:00')],duration:120,address:'QA'})).status,200);
 const c=await create(B,'Seattle');assert.equal((await call(flash,alex,{action:'offer',id:c.id,slots:[local('18:00')],duration:120,address:'QA'})).status,409);
});
await check('Unauthenticated/foreign access, artist-only deposit confirmation, missing terms and alien proof',async()=>{
 const a=await offer(await create(A));assert.equal((await available(a,null)).status,401);assert.equal((await available(a,B)).status,404);
 assert.equal((await call(flash,B,{action:'confirmDeposit',id:a.id})).status,404);
 assert.equal((await proof(a,A,{acceptTerms:false})).status,400);assert.equal((await proof(a,A,{proof:asset(B)})).status,400);assert.equal(count().length,0);
});
function seedCustom(who,start='12:00'){
 const id=crypto.randomUUID(),now=new FixedDate().toISOString();const p={id,name:'Synthetic custom client',email:who.email,title:'QA Custom',idea:'Synthetic',meaning:'',composition:'',keep:'',avoid:'',links:'',examples:'',city:'Boston',placement:'Outer upper arm',size:'3 inches',budget:'',dates:'',otherArtist:false,artistDetails:'',reuse:false,marketing:false,assets:[],status:'ready',created:now,updated:now,fee:150,credit:0,estimate:'350',deposit:100,due:'2027-02-10',offerExpires:'',duration:120,rounds:0,extraAllowed:false,paid:true,depositPaid:false,versions:[{id:'v1',asset:{id:'qa-design',name:'qa.png',type:'image/png',size:10},created:now,round:0,note:''}],approvedVersion:'v1',history:[],mail:[],support:false,sessionOffer:{slots:[{id:'slot',start:model.localSessionTime(local(start),'Boston')}],address:'QA',message:'QA',prep:''}};
 sql('INSERT INTO projects(id,user_id,data,updated_at) VALUES(?,?,?,?)',[id,who.userId,JSON.stringify(p),now]);return p;
}
await check('Custom/Custom concurrent confirmation of the same slot',async()=>{
 const a=seedCustom(A),b=seedCustom(B);barrier=gate();const results=await Promise.all([call(workspace,A,{action:'book',id:a.id,slotId:'slot'}),call(workspace,B,{action:'book',id:b.id,slotId:'slot'})]);barrier=undefined;assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(count().length,1);
});
await check('Forced simultaneous Flash/Custom race: shared reservation lock',async()=>{
 const a=await offer(await create(A)),b=seedCustom(B);const id=asset(A);barrier=gate();
 const results=await Promise.all([call(workspace,B,{action:'book',id:b.id,slotId:'slot'}),call(flash,A,{action:'proof',id:a.id,start:a.slots[0],expires:a.expires,proof:id,acceptTerms:true})]);barrier=undefined;
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(count().length,1);
});
await check('Forced simultaneous Flash/manual-calendar race: shared reservation lock',async()=>{
 const a=await offer(await create(A)),id=asset(A);barrier=gate();
 const results=await Promise.all([call(calendar,alex,{action:'save',title:'QA DM',name:'QA',city:'Boston',address:'QA',start:local('12:00'),duration:120}),call(flash,A,{action:'proof',id:a.id,start:a.slots[0],expires:a.expires,proof:id,acceptTerms:true})]);barrier=undefined;
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(count().length,1);
});
await check('Flash hold blocks Custom booking; Custom confirmed session blocks Flash booking',async()=>{
 const a=await offer(await create(A)),b=seedCustom(B);ok(await proof(a,A));assert.equal((await call(workspace,B,{action:'book',id:b.id,slotId:'slot'})).status,409);assert.equal(count().length,1);
 clear();const c=seedCustom(A),f=await offer(await create(B));ok(await call(workspace,A,{action:'book',id:c.id,slotId:'slot'}));assert.equal((await proof(f,B)).status,409);assert.equal(count().length,1);
});
await check('Manual booking racing after an offer blocks stale client acceptance',async()=>{
 const a=await offer(await create(A));ok(await call(calendar,alex,{action:'save',title:'QA DM',name:'QA',city:'Boston',address:'QA',start:local('12:00'),duration:120}));assert.equal((await available(a,A)).data.slots[0].available,false);assert.equal((await proof(a,A)).status,409);assert.equal(count().length,1);
});
await check('Manual calendar rejects a new past event on the server',async()=>{
 const r=await call(calendar,alex,{action:'save',title:'QA past',name:'QA',city:'Boston',address:'QA',start:'2027-01-01T12:00',duration:120});
 assert.equal(r.status,400);
});
await check('NEW: Flash old confirmation rejected when artist replaces offer before atomic reservation',async()=>{
 const a=await offer(await create(A)),id=asset(A);let reached,release;const arrived=new Promise(r=>reached=r),resume=new Promise(r=>release=r);
 barrier=async()=>{reached();await resume;};
 const pending=call(flash,A,{action:'proof',id:a.id,start:a.slots[0],expires:a.expires,proof:id,acceptTerms:true});await arrived;
 clock+=1000;await offer(a,'14:00');barrier=undefined;release();const result=await pending;
 assert.equal(result.status,409);assert.equal(count().length,0);
});
await check('NEW: Custom old confirmation must not overwrite an artist replacement offer',async()=>{
 const a=seedCustom(A);let reached,release;const arrived=new Promise(r=>reached=r),resume=new Promise(r=>release=r);
 barrier=async()=>{reached();await resume;};
 const pending=call(workspace,A,{action:'book',id:a.id,slotId:'slot'});await arrived;
 const changed=await call(workspace,alex,{action:'offer_sessions',id:a.id,sessionOffer:{starts:[local('14:00')],address:'QA changed',message:'Replacement',prep:''}});assert.equal(changed.status,200,JSON.stringify(changed));
 barrier=undefined;release();const result=await pending;
 console.log('CUSTOM_STALE_OFFER_OBSERVED',JSON.stringify({clientStatus:result.status,appointment:result.data.project?.appointment?.start,reservations:count().length}));
 assert.equal(result.status,409,'Stale confirmation should be rejected after the artist has replaced the offer');
});
await check('NEW: paid Flash clients racing create one confirmed appointment without another screenshot',async()=>{
 const [a,b]=await pair();for(const p of [a,b]){const key='flash-booking:'+p.id;const row=sql('SELECT data FROM settings WHERE id=?',[key]).results[0];const record=JSON.parse(row.data);record.booking.paid=true;sql('UPDATE settings SET data=? WHERE id=?',[JSON.stringify(record),key]);}
 barrier=gate();const req=(p,who)=>call(flash,who,{action:'proof',id:p.id,start:p.slots[0],expires:p.expires});const results=await Promise.all([req(a,A),req(b,B)]);barrier=undefined;
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(count().length,1);assert.equal(count()[0].status,'confirmed');
});

await check('RUN3: Custom confirmation must reject a concurrently closed project',async()=>{
 const a=seedCustom(A);let reached,release;const arrived=new Promise(r=>reached=r),resume=new Promise(r=>release=r);
 barrier=async()=>{reached();await resume;};const pending=call(workspace,A,{action:'book',id:a.id,slotId:'slot'});await arrived;
 const closed=await call(workspace,A,{action:'close',id:a.id});assert.equal(closed.status,200);assert.equal(closed.data.project.status,'closed');
 barrier=undefined;release();const result=await pending;console.log('CLOSED_RACE',JSON.stringify({status:result.status,finalStatus:result.data.project?.status,reservations:count().length}));
 assert.equal(result.status,409,'A closed project must not be resurrected by stale booking');
});
await check('RUN3: Custom confirmation must reject a concurrently changed duration',async()=>{
 const a=seedCustom(A);let reached,release;const arrived=new Promise(r=>reached=r),resume=new Promise(r=>release=r);
 barrier=async()=>{reached();await resume;};const pending=call(workspace,A,{action:'book',id:a.id,slotId:'slot'});await arrived;
 const changed=await call(workspace,alex,{action:'session_duration',id:a.id,duration:180});assert.equal(changed.status,200);assert.equal(changed.data.project.duration,180);assert.equal(changed.data.project.sessionOffer,undefined);
 barrier=undefined;release();const result=await pending;console.log('DURATION_RACE',JSON.stringify({status:result.status,duration:result.data.project?.duration,end:result.data.project?.appointment?.end,reservations:count().length}));
 assert.equal(result.status,409,'The cleared offer and new duration must not be overwritten by stale booking');
});
await check('RUN3: closed Flash project rejects a paused old screenshot confirmation',async()=>{
 const a=await offer(await create(A)),id=asset(A);let reached,release;const arrived=new Promise(r=>reached=r),resume=new Promise(r=>release=r);
 barrier=async()=>{reached();await resume;};const pending=call(flash,A,{action:'proof',id:a.id,start:a.slots[0],expires:a.expires,proof:id,acceptTerms:true});await arrived;
 assert.equal((await call(flash,A,{action:'close',id:a.id})).status,200);barrier=undefined;release();assert.equal((await pending).status,409);assert.equal(count().length,0);
});

await check('RUN4: stale Custom booking must not erase a concurrent change to Seattle',async()=>{
 const a=seedCustom(A);let reached,release;const arrived=new Promise(r=>reached=r),resume=new Promise(r=>release=r);
 barrier=async()=>{reached();await resume;};const pending=call(workspace,A,{action:'book',id:a.id,slotId:'slot'});await arrived;
 const changed=await call(workspace,A,{action:'change_city',id:a.id,city:'Seattle'});assert.equal(changed.status,200);assert.equal(changed.data.project.city,'Seattle');assert.equal(changed.data.project.sessionOffer,undefined);
 barrier=undefined;release();const result=await pending;console.log('CITY_RACE',JSON.stringify({status:result.status,city:result.data.project?.city,appointmentCity:result.data.project?.appointment?.city,reservations:count().length}));
 assert.equal(result.status,409,'Stale Boston booking must not erase a successful city change');
});
await check('RUN4: stale Custom booking must not discard a newly uploaded sketch version',async()=>{
 const a=seedCustom(A);let reached,release;const arrived=new Promise(r=>reached=r),resume=new Promise(r=>release=r);
 barrier=async()=>{reached();await resume;};const pending=call(workspace,A,{action:'book',id:a.id,slotId:'slot'});await arrived;
 const id=asset(alex);const changed=await call(workspace,alex,{action:'version',id:a.id,asset:{id,name:'qa-v2.png',type:'image/png',size:100},text:'QA new sketch',sessionOffer:{starts:[local('14:00')],address:'QA new address',message:'QA',prep:'QA'}});
 assert.equal(changed.status,200,JSON.stringify(changed));assert.equal(changed.data.project.versions.length,2);assert.equal(changed.data.project.status,'review');assert.equal(changed.data.project.approvedVersion,undefined);
 barrier=undefined;release();const result=await pending;console.log('VERSION_RACE',JSON.stringify({status:result.status,versions:result.data.project?.versions?.length,approved:result.data.project?.approvedVersion,finalStatus:result.data.project?.status,reservations:count().length}));
 assert.equal(result.status,409,'A newly delivered sketch must survive an old approval/booking snapshot');
});
await check('RUN4: Flash confirm versus return payment: 8 synchronized races retain a consistent winner',async()=>{
 for(let i=0;i<8;i++){
  if(i)clear();const a=await offer(await create(A));ok(await proof(a,A));const before=emails.length;batchBarrier=gate();
  const yes=()=>call(flash,alex,{action:'confirmDeposit',id:a.id}),no=()=>call(flash,alex,{action:'returnProof',id:a.id,reason:'QA rejected'});
  const results=await Promise.all(i%2?[no(),yes()]:[yes(),no()]);batchBarrier=undefined;
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);const p=JSON.parse(sql('SELECT data FROM settings WHERE id=?',['flash-booking:'+a.id]).results[0].data).booking;
  if(p.status==='booked'){assert.equal(count().length,1);assert.equal(count()[0].status,'confirmed');assert.equal(p.paid,true);}else{assert.equal(p.status,'offered');assert.equal(count().length,0);assert.equal(p.proof,undefined);}
  assert.equal(emails.length-before,1,'Only the winning mutation should form a notification');
 }
});
await check('RUN4: Flash failed project write rolls the reservation back and allows retry',async()=>{
 const a=await offer(await create(A));sql("CREATE TRIGGER qa_reject_flash_update BEFORE UPDATE ON settings BEGIN SELECT RAISE(ABORT,'QA injected write failure'); END");
 let result;try{result=await proof(a,A);}finally{sql('DROP TRIGGER qa_reject_flash_update');}
 const stored=JSON.parse(sql('SELECT data FROM settings WHERE id=?',['flash-booking:'+a.id]).results[0].data).booking;
 console.log('FLASH_ROLLBACK',JSON.stringify({status:result.status,projectStatus:stored.status,reservations:count().length}));
 assert.equal(result.status,500);assert.equal(count().length,0);assert.equal(stored.status,'offered');assert.equal((await proof(a,A)).status,200);assert.equal(count().length,1);
});
await check('RUN4: Custom failed project write must not leave a phantom reservation',async()=>{
 const a=seedCustom(A);sql("CREATE TRIGGER qa_reject_custom_update BEFORE UPDATE ON projects BEGIN SELECT RAISE(ABORT,'QA injected write failure'); END");
 let result;try{result=await call(workspace,A,{action:'book',id:a.id,slotId:'slot'});}finally{sql('DROP TRIGGER qa_reject_custom_update');}
 const stored=JSON.parse(sql('SELECT data FROM projects WHERE id=?',[a.id]).results[0].data);assert.equal(count().length,0);const retry=await call(workspace,A,{action:'book',id:a.id,slotId:'slot'});
 const b=seedCustom(B);const second=await call(workspace,B,{action:'book',id:b.id,slotId:'slot'});assert.equal(second.status,409);assert.equal(retry.status,200);
 const read=await call(workspace,A,undefined,'http://local/api/workspace?project='+a.id);assert.equal(read.status,200);assert.equal(read.data.project.status,'booked');assert.ok(read.data.project.appointment);
 console.log('CUSTOM_PHANTOM',JSON.stringify({status:result.status,error:result.data.error,projectStatus:stored.status,appointment:stored.appointment??null,reservations:count().length,retry:retry.status,clientB:second.status,statusAfterReload:read.data.project.status}));
 assert.equal(count().length,1,'Only the successful retry must leave a reservation');
});
await check('Custom date offers expire at exactly 72 hours',async()=>{
 const observed=[];
 for(const elapsed of [72*3600000-1,72*3600000,72*3600000+1]){
  clear();const a=seedCustom(A);const sent=ok(await call(workspace,alex,{action:'offer_sessions',id:a.id,sessionOffer:{starts:[local('12:00')],address:'QA',message:'QA 72h',prep:'QA'}}));
  const slotId=sent.sessionOffer.slots[0].id;clock+=elapsed;const r=await call(workspace,A,{action:'book',id:a.id,slotId});observed.push({elapsed,status:r.status,reservations:count().length});
 }
 console.log('CUSTOM_72H_OBSERVED',JSON.stringify(observed));
 assert.deepEqual(observed.map(x=>x.status),[200,409,409],'Custom dates must expire at exactly 72 hours');
});

async function customMove(late=false){
 const a=seedCustom(A);ok(await call(workspace,A,{action:'book',id:a.id,slotId:'slot'}));
 if(late)clock=Date.parse('2027-02-28T15:00:00Z');
 ok(await call(workspace,A,{action:'request_reschedule',id:a.id,city:'Boston',from:day,to:'2027-03-02',...(late?{assetId:asset(A)}:{})}));
 const offered=ok(await call(workspace,alex,{action:'offer_reschedule',id:a.id,confirmFee:true,sessionOffer:{starts:[local('14:00')],address:'QA move',message:'QA',prep:'QA'}}));
 assert.equal(offered.reschedule.feeDue,late);return offered;
}
await check('RUN5: free Custom move failed project write must preserve original interval',async()=>{
 const a=await customMove(),before=a.appointment.start;sql("CREATE TRIGGER qa_fail_free_move BEFORE UPDATE ON projects BEGIN SELECT RAISE(ABORT,'QA free move write failure'); END");
 let r;try{r=await call(workspace,A,{action:'book_reschedule',id:a.id,slotId:a.reschedule.offer.slots[0].id});}finally{sql('DROP TRIGGER qa_fail_free_move');}
 const p=JSON.parse(sql('SELECT data FROM projects WHERE id=?',[a.id]).results[0].data),rows=count();const retry=await call(workspace,A,{action:'book_reschedule',id:a.id,slotId:a.reschedule.offer.slots[0].id});
 const b=seedCustom(B);const other=await call(workspace,B,{action:'book',id:b.id,slotId:'slot'});
 console.log('FREE_CUSTOM_MOVE_FAILURE',JSON.stringify({http:r.status,projectStart:p.appointment.start,reservationStart:rows[0]?.start,retry:retry.status,clientBOldSlot:other.status}));
 assert.equal(rows[0]?.start,before,'An unsuccessful free move must not move the calendar while the project retains its old appointment');
});
await check('RUN5: paid Custom move failure rolls back reservation and permits retry',async()=>{
 const a=await customMove(true);assert.equal(count().length,0);sql("CREATE TRIGGER qa_fail_paid_move BEFORE UPDATE ON projects BEGIN SELECT RAISE(ABORT,'QA paid move write failure'); END");
 let r;try{r=await call(workspace,A,{action:'book_reschedule',id:a.id,slotId:a.reschedule.offer.slots[0].id});}finally{sql('DROP TRIGGER qa_fail_paid_move');}
 assert.equal(r.status,400);assert.equal(count().length,0);
 const retry=await call(workspace,A,{action:'book_reschedule',id:a.id,slotId:a.reschedule.offer.slots[0].id});assert.equal(retry.status,200);assert.equal(count().length,1);assert.equal(count()[0].start,retry.data.project.appointment.start);
});
async function flashMove(){
 let a=await offer(await create(A));ok(await proof(a,A));a=ok(await call(flash,alex,{action:'confirmDeposit',id:a.id}));
 ok(await call(flash,A,{action:'reschedule',id:a.id,city:'Boston',from:day,to:'2027-03-02'}));
 a=ok(await call(flash,alex,{action:'offerMove',id:a.id,slots:[local('14:00')],address:'QA move'}));return a;
}
await check('RUN5: Flash move failure preserves original interval then permits retry',async()=>{
 const a=await flashMove(),old=a.appointment;sql("CREATE TRIGGER qa_fail_flash_move BEFORE UPDATE ON settings BEGIN SELECT RAISE(ABORT,'QA Flash move write failure'); END");
 let r;try{r=await call(flash,A,{action:'bookMove',id:a.id,start:a.move.slots[0]});}finally{sql('DROP TRIGGER qa_fail_flash_move');}
 assert.equal(r.status,500);assert.equal(count().length,1);assert.equal(count()[0].start,old);
 const p=JSON.parse(sql('SELECT data FROM settings WHERE id=?',['flash-booking:'+a.id]).results[0].data).booking;assert.equal(p.appointment,old);assert.ok(p.move);
 const retry=await call(flash,A,{action:'bookMove',id:a.id,start:a.move.slots[0]});assert.equal(retry.status,200);assert.equal(count().length,1);assert.equal(count()[0].start,retry.data.booking.appointment);
});
await check('RUN5: four Flash move versus new-client races keep adjacent old slot valid',async()=>{
 for(let i=0;i<4;i++){
  if(i)clear();const a=await flashMove(),b=await offer(await create(B),'14:00'),id=asset(B);barrier=gate();
  const move=()=>call(flash,A,{action:'bookMove',id:a.id,start:a.move.slots[0]});
  const take=()=>call(flash,B,{action:'proof',id:b.id,start:b.slots[0],expires:b.expires,proof:id,acceptTerms:true});
  const rs=await Promise.all(i%2?[take(),move()]:[move(),take()]);barrier=undefined;assert.deepEqual(rs.map(r=>r.status).sort(),[200,409]);
  const rows=count();assert.ok(rows.length===1||rows.length===2);for(let j=0;j<rows.length;j++)for(let k=j+1;k<rows.length;k++)assert.ok(!(rows[j].start<rows[k].end&&rows[j].end>rows[k].start),'No overlapping active intervals');
 }
});


await check('Custom offer deadline is fixed despite client messages',async()=>{
 const a=seedCustom(A);const sent=ok(await call(workspace,alex,{action:'offer_sessions',id:a.id,sessionOffer:{starts:[local('12:00')],address:'QA',message:'QA',prep:'QA'}}));
 const expiry=sent.sessionOffer.expires;clock+=48*3600000;const msg=ok(await call(workspace,A,{action:'client_message',id:a.id,text:'QA question'}));assert.equal(msg.sessionOffer.expires,expiry);
 clock+=24*3600000;const av=await call(availabilityApi,A,undefined,'http://local/api/availability?project='+a.id);assert.equal(av.data.slots[0].available,false);assert.match(av.data.slots[0].reason,/72/);assert.equal((await call(workspace,A,{action:'book',id:a.id,slotId:sent.sessionOffer.slots[0].id})).status,409);assert.equal(count().length,0);
});
await check('Both Custom and Flash move dates expire at 72 hours',async()=>{
 const a=await customMove();clock+=72*3600000;assert.equal((await call(workspace,A,{action:'book_reschedule',id:a.id,slotId:a.reschedule.offer.slots[0].id})).status,409);assert.equal(count()[0].start,a.appointment.start);
 clear();const f=await flashMove();clock+=72*3600000;const av=await call(availabilityApi,A,undefined,'http://local/api/availability?flash='+f.id+'&move=1');assert.equal(av.data.slots[0].available,false);assert.equal((await call(flash,A,{action:'bookMove',id:f.id,start:f.move.slots[0]})).status,409);assert.equal(count()[0].start,f.appointment);
});
await check('Custom double click creates one reservation',async()=>{
 const a=seedCustom(A);barrier=gate();const rs=await Promise.all([call(workspace,A,{action:'book',id:a.id,slotId:'slot'}),call(workspace,A,{action:'book',id:a.id,slotId:'slot'})]);barrier=undefined;assert.deepEqual(rs.map(r=>r.status).sort(),[200,409]);assert.equal(count().length,1);
});
await check('Submitted Flash proof holds the date beyond the original 72-hour deadline',async()=>{
 const a=await offer(await create(A));ok(await proof(a,A));clock+=72*3600000;const p=ok(await call(flash,alex,{action:'confirmDeposit',id:a.id}));assert.equal(p.status,'booked');assert.equal(count().length,1);assert.equal(count()[0].status,'confirmed');
});

assert.equal(outside.length,0);console.log(JSON.stringify({summary:checks,passed:checks.filter(c=>c.result==='PASS').length,failed:checks.filter(c=>c.result==='FAIL').length,externalNetworkCalls:outside.length,clockSimulation:true,dbFile},null,2));

if(checks.some(c=>c.result==='FAIL'))process.exitCode=1;

