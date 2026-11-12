import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {readFileSync,rmSync} from 'node:fs';
import vm from 'node:vm';
import pathUtil from 'node:path';
const require=createRequire(import.meta.url),ts=require('typescript');
const dbFile='/tmp/orloff-workflow-qa.sqlite';rmSync(dbFile,{force:true});
const sqlRunner=`import sqlite3,json,sys\nx=json.load(sys.stdin)\nc=sqlite3.connect(x['db'])\nc.row_factory=sqlite3.Row\nif x.get('script'):\n c.executescript(x['sql']); r={'results':[]}\nelse:\n k=c.execute(x['sql'],x.get('args',[])); r={'results':[dict(v) for v in k.fetchall()] if k.description else [],'meta':{'changes':max(k.rowcount,0)}}\nc.commit()\nprint(json.dumps(r))`;
function sql(query,args=[],script=false){return JSON.parse(execFileSync('python3',['-c',sqlRunner],{input:JSON.stringify({db:dbFile,sql:query,args,script})}).toString());}
sql(readFileSync('drizzle/0000_warm_starfox.sql','utf8').replaceAll('--> statement-breakpoint',''),[],true);
const DB={prepare(query){let args=[];const q={bind(...values){args=values;return q},async first(){return sql(query,args).results[0]||null},async all(){return sql(query,args)},async run(){return sql(query,args)}};return q},async batch(items){return Promise.all(items.map(x=>x.run()))}};
const objects=new Map();const BUCKET={async put(id,stream){objects.set(id,new Uint8Array(await new Response(stream).arrayBuffer()))},async get(id){return objects.has(id)?{body:objects.get(id)}:null}};
let currentUser=null;
function load(path){const exports={};const code=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;const sandbox={exports,require(name){if(name==='cloudflare:workers')return{env:{DB,BUCKET}};if(name.startsWith('.')&&!name.includes('chatgpt-auth'))return load(pathUtil.join(pathUtil.dirname(path),name+'.ts'));if(name.includes('chatgpt-auth'))return{getChatGPTUser:async()=>currentUser,isStudioOwner:user=>user.email==='artist@example.invalid'};throw Error(name)},Response,Request,File,FormData,Blob,URL,URLSearchParams,TextEncoder,crypto,console,fetch:()=>{throw Error('External calls must not occur in QA')}};vm.runInNewContext(code,sandbox,{filename:path});return exports;}
const route=load('app/api/workspace/route.ts'),assetRoute=load('app/api/assets/route.ts');
const owner={userId:'qa-artist',email:'artist@example.invalid'},client={userId:'qa-client',email:'client@example.invalid'},stranger={userId:'qa-other',email:'other@example.invalid'};
async function request(who,body){currentUser=who;const r=body?await route.POST(new Request('http://local/api/workspace',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})):await route.GET(new Request('http://local/api/workspace'));return{r,d:await r.json()};}
async function act(who,id,action,data={},status=200){const{r,d}=await request(who,{id,action,...data});assert.equal(r.status,status,JSON.stringify(d));return d.project||d;}
assert.equal((await request(null)).r.status,401);assert.equal((await request(stranger)).d.admin,false);assert.equal((await request(owner)).d.admin,true);
const form={name:'QA client',email:'client@example.invalid',title:'QA rabbit',idea:'A rabbit with folk flowers',city:'Boston',placement:'Outer upper arm',size:'4 inches',budget:'$600–800',dates:'Flexible',dateStart:new Date(Date.now()+30*86400000).toISOString().slice(0,10),dateEnd:new Date(Date.now()+60*86400000).toISOString().slice(0,10),sizeInches:4,bodyRegion:'arm-r',bodySide:'front',instagram:'@qa_client',terms:true,assets:[],reuse:false,marketing:false};
const invalid=await request(client,{action:'create',data:{...form,name:' ',email:'wrong-address',terms:false}});assert.equal(invalid.r.status,400);assert.deepEqual(Object.keys(invalid.d.fieldErrors).sort(),['email','name','terms']);
const noRange=await request(client,{action:'create',data:{...form,dateEnd:form.dateStart}});assert.equal(noRange.r.status,400);assert.ok(noRange.d.fieldErrors.dates);
const blocked=await request(client,{action:'create',data:{...form,bodyRegion:'hand-r'}});assert.equal(blocked.r.status,400);assert.ok(blocked.d.fieldErrors.placement);
const small=await request(client,{action:'create',data:{...form,sizeInches:0.5}});assert.equal(small.r.status,400);assert.ok(small.d.fieldErrors.size);
let p=await act(client,null,'create',{data:{...form,budget:undefined,dateStart:'',dateEnd:'',email:'  client@example.invalid  '}});assert.equal(p.instagram,'qa_client');assert.equal(p.email,'client@example.invalid');assert.equal(p.dateStart,'');assert.equal(p.bodyRegion,'arm-r');assert.ok(p.placementDetail.includes('Правое'));assert.ok(p.size.includes('10,2'));
assert.equal(p.status,'submitted');assert.equal(p.mail[0].status,'draft');assert.match(p.orderNumber,/^\d{6}01$/);assert.ok(p.mail[0].text.includes(p.orderNumber));
const trackRequest=new Request('http://local/api/workspace?track='+p.orderNumber);
currentUser=client;assert.equal((await (await route.GET(trackRequest)).json()).project.id,p.id);
currentUser=stranger;assert.equal((await route.GET(trackRequest)).status,404);
currentUser=null;assert.equal((await route.GET(trackRequest)).status,401);
await act(stranger,p.id,'client_message',{text:'not mine'},404);await act(client,p.id,'offer',{},403);await act(client,p.id,'approve',{},400);
const due=new Date(Date.now()+20*86400000).toISOString(),offerExpires=new Date(Date.now()+3*86400000).toISOString();
await act(owner,p.id,'offer',{fee:150,credit:50,deposit:100,duration:180,due:new Date(Date.now()+200*86400000).toISOString(),offerExpires,estimate:'$600–800'},400);
p=await act(owner,p.id,'offer',{fee:150,credit:50,deposit:100,duration:180,due,offerExpires,estimate:'$600–800',text:'I’d love to draw this.'});assert.equal(p.status,'offered');
await act(client,p.id,'checkout',{phase:'design'},503);
await act(client,p.id,'venmo_proof',{assetId:'missing'},400);
p=await act(client,p.id,'accept_venmo');
assert.ok(p.venmoAccepted);
await act(stranger,p.id,'venmo_proof',{assetId:'missing'},404);
const proofForm=new FormData();proofForm.append('file',new Blob([new Uint8Array([1,2,3])],{type:'image/png'}),'qa-proof.png');currentUser=client;
const proof=await (await assetRoute.POST(new Request('http://local/api/assets',{method:'POST',body:proofForm}))).json();
p=await act(client,p.id,'venmo_proof',{assetId:proof.id});assert.equal(p.venmoProof.id,proof.id);assert.equal(p.paid,false);assert.equal(p.status,'offered');
await act(client,p.id,'confirm_payment',{phase:'design',reference:'not authorized'},403);
currentUser=owner;assert.equal((await assetRoute.GET(new Request('http://local/api/assets?id='+proof.id))).status,200);
p=await act(owner,p.id,'confirm_payment',{phase:'design',reference:'QA ONLY — no money moved'});assert.equal(p.status,'queued');
const fd=new FormData();fd.append('file',new Blob([new Uint8Array([1,2,3])],{type:'image/png'}),'qa-design.png');currentUser=owner;const ur=await assetRoute.POST(new Request('http://local/api/assets',{method:'POST',body:fd}));assert.equal(ur.status,200);const asset=await ur.json();
p=await act(owner,p.id,'version',{asset,text:'First direction'});assert.equal(p.status,'review');currentUser=client;assert.equal((await assetRoute.GET(new Request('http://local/api/assets?id='+asset.id))).status,200);currentUser=stranger;assert.equal((await assetRoute.GET(new Request('http://local/api/assets?id='+asset.id))).status,403);
for(let round=1;round<=2;round++){p=await act(client,p.id,'revision',{text:'Collected changes '+round});assert.equal(p.rounds,round);p=await act(owner,p.id,'version',{asset,text:'Revision '+round});assert.equal(p.status,'review');}
p=await act(client,p.id,'revision',{text:'Could we make another change?'});assert.equal(p.status,'extra_requested');p=await act(owner,p.id,'extra',{accept:false,text:'I prefer the current version. You can still approve it.'});assert.equal(p.status,'review');assert.equal(p.rounds,2);await act(client,p.id,'revision',{text:'Trying another 3rd-round request'},400);p=await act(client,p.id,'approve');assert.equal(p.status,'ready');assert.ok(p.approvedVersion);
await act(client,p.id,'book',{slotId:'fit'},400);
const start=new Date(Date.now()+30*86400000).toISOString(),shortEnd=new Date(Date.parse(start)+120*60000).toISOString(),end=new Date(Date.parse(start)+240*60000).toISOString();await act(owner,null,'settings',{data:{slots:[{id:'short',city:'Boston',start,end:shortEnd,location:'QA studio'},{id:'fit',city:'Boston',start,end,location:'QA studio'}],visits:[]}});
p=await act(owner,p.id,'confirm_payment',{phase:'session',reference:'QA ONLY session'});await act(client,p.id,'book',{slotId:'short'},400);p=await act(client,p.id,'book',{slotId:'fit'});assert.equal(p.status,'booked');assert.equal(Date.parse(p.appointment.end)-Date.parse(p.appointment.start),180*60000);await act(client,p.id,'book',{slotId:'fit'},400);await act(client,p.id,'close',{},400);
let second=await act(client,null,'create',{data:{...form,title:'Second QA'}});assert.equal(second.orderNumber,p.orderNumber.slice(0,6)+'02');second={...second,status:'ready',approvedVersion:'qa',depositPaid:true,duration:180};sql('UPDATE projects SET data=? WHERE id=?',[JSON.stringify(second),second.id]);await act(client,second.id,'book',{slotId:'fit'},409);
let paused=await act(client,null,'create',{data:{...form,title:'Pause QA'}});paused.status='review';paused.lastClientWait=new Date(Date.now()-8*86400000).toISOString();sql('UPDATE projects SET data=? WHERE id=?',[JSON.stringify(paused),paused.id]);paused=await act(owner,paused.id,'maintenance');assert.equal(paused.status,'frozen');paused=await act(client,paused.id,'resume');assert.equal(paused.status,'questions');paused.status='frozen';paused.frozenAt=new Date(Date.now()-120*86400000).toISOString();sql('UPDATE projects SET data=? WHERE id=?',[JSON.stringify(paused),paused.id]);await act(client,paused.id,'resume',{},400);
console.log('PASS: ownership and admin authorization, valid application, deadline limits, payment gate, private uploads, 2 revision rounds, rejected optional 3rd round leaves approval possible, slot duration, payment requirement, duplicate/overlap protection, pause reminder, free resume and return expiry. No external email or payments.');
