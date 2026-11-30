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
const DB={prepare(query){let args=[];const q={bind(...values){args=values;return q},async first(){return sql(query,args).results[0]||null},async all(){return sql(query,args)},async run(){return sql(query,args)}};return q},async batch(items){const results=[];for(const item of items)results.push(await item.run());return results}};
const objects=new Map();const BUCKET={async put(id,stream){objects.set(id,new Uint8Array(await new Response(stream).arrayBuffer()))},async get(id){return objects.has(id)?{body:objects.get(id)}:null}};
const runtimeEnv={DB,BUCKET};
let currentUser=null;
function load(path){if(path.endsWith('.json'))return {default:JSON.parse(readFileSync(path,'utf8'))};const exports={};const code=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;const sandbox={exports,require(name){if(name.startsWith('node:'))return require(name);if(name==='cloudflare:workers')return{env:runtimeEnv};if(name.startsWith('.')&&!name.includes('chatgpt-auth'))return load(pathUtil.join(pathUtil.dirname(path),name+(name.endsWith('.json')?'':'.ts')));if(name.includes('chatgpt-auth'))return{getChatGPTUser:async()=>currentUser,isStudioOwner:user=>user.email==='artist@example.invalid'};throw Error(name)},Response,Request,File,FormData,Blob,URL,URLSearchParams,TextEncoder,crypto,console,fetch:()=>{throw Error('External calls must not occur in QA')}};vm.runInNewContext(code,sandbox,{filename:path});return exports;}
const route=load('app/api/workspace/route.ts'),assetRoute=load('app/api/assets/route.ts');
const {studioZoneLabel,bookingChatText,sketchPaymentReceipt,sketchPaymentChatText,localSessionTime:localTime}=load('app/model.ts');
const receiptExample="The artist confirmed your design payment. Next step: the artist will prepare and send your design by November 28, 2026.";
assert.equal(sketchPaymentReceipt('2026-11-28').replace(/\s/g,' '),receiptExample);
assert.equal(sketchPaymentChatText(receiptExample.replace('prepare and ','')+'.','2026-12-15'),receiptExample);
assert.equal(sketchPaymentChatText("The artist confirmed your design payment.",'2026-11-28').replace(/\s/g,' '),receiptExample);
const {afterSessionDay}=load('app/model.ts');
const novemberBooking={status:'booked',appointment:{city:'Boston',start:'2026-11-14T15:00:00Z',end:'2026-11-14T18:00:00Z'}};
assert.equal(afterSessionDay(novemberBooking,new Date('2026-11-15T04:59:59Z')),false);
assert.equal(afterSessionDay(novemberBooking,new Date('2026-11-15T05:00:00Z')),true);
assert.equal(afterSessionDay({...novemberBooking,status:'ready'},new Date('2026-11-15T05:00:00Z')),false);
for(const [city,zone] of [['Boston','E'],['Detroit','E'],['Indianapolis','E'],['Chicago','C'],['Denver','M'],['Salt Lake City','M'],['Seattle','P']]){
 assert.equal(studioZoneLabel(city,'2027-01-15T20:00:00Z'),zone+'ST');
 assert.equal(studioZoneLabel(city,'2027-07-15T20:00:00Z'),zone+'DT');
}
assert.equal(localTime('2027-07-15T13:00','Salt Lake City'),localTime('2027-07-15T15:00','Boston'));
assert.equal(bookingChatText("Time: from 10 am to 12 pm (Eastern Standard Time)"),"Time: from 10 am to 12 pm (EST)");
const owner={userId:'qa-artist',email:'artist@example.invalid'},client={userId:'qa-client',email:'client@example.invalid'},stranger={userId:'qa-other',email:'other@example.invalid'};
async function request(who,body){currentUser=who;const r=body?await route.POST(new Request('http://local/api/workspace',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})):await route.GET(new Request('http://local/api/workspace'));return{r,d:await r.json()};}
async function act(who,id,action,data={},status=200){const{r,d}=await request(who,{id,action,...data});assert.equal(r.status,status,JSON.stringify(d));return d.project||d;}
assert.equal((await request(null)).r.status,401);assert.equal((await request(stranger)).d.admin,false);assert.equal((await request(owner)).d.admin,true);
const form={name:'QA client',email:'client@example.invalid',title:'QA rabbit',idea:'A rabbit with folk flowers',city:'Boston',placement:'Outer upper arm',size:'4 inches',budget:'$600–800',dates:'Flexible',dateStart:new Date(Date.now()+30*86400000).toISOString().slice(0,10),dateEnd:new Date(Date.now()+60*86400000).toISOString().slice(0,10),sizeInches:4,bodyRegion:'arm-r',bodySide:'front',instagram:'@qa_client',terms:true,assets:[],reuse:false,marketing:false};
const invalid=await request(client,{action:'create',data:{...form,name:' ',email:'wrong-address',terms:false}});assert.equal(invalid.r.status,400);assert.deepEqual(Object.keys(invalid.d.fieldErrors).sort(),['email','name','terms']);
const reversedRange=await request(client,{action:'create',data:{...form,dateEnd:new Date(Date.parse(form.dateStart)-86400000).toISOString().slice(0,10)}});assert.equal(reversedRange.r.status,400);assert.ok(reversedRange.d.fieldErrors.dates);
const blocked=await request(client,{action:'create',data:{...form,bodyRegion:'hand-r'}});assert.equal(blocked.r.status,400);assert.ok(blocked.d.fieldErrors.placement);
const small=await request(client,{action:'create',data:{...form,sizeInches:0.5}});assert.equal(small.r.status,400);assert.ok(small.d.fieldErrors.size);
let p=await act(client,null,'create',{data:{...form,budget:undefined,dateStart:'',dateEnd:'',email:'  client@example.invalid  '}});assert.equal(p.instagram,'qa_client');assert.equal(p.email,'client@example.invalid');assert.equal(p.dateStart,'');assert.equal(p.bodyRegion,'arm-r');assert.ok(p.placementDetail.includes("Right"));assert.ok(p.size.includes('10.2'));
assert.equal(p.status,'submitted');assert.equal(p.mail[0].status,'draft');assert.match(p.orderNumber,/^\d{6}01$/);assert.ok(p.mail[0].text.includes(p.orderNumber));
const trackRequest=new Request('http://local/api/workspace?track='+p.orderNumber);
await act(client,p.id,'save_idea_translation',{text:'Чужое изменение'},403);
const translated=await act(owner,p.id,'save_idea_translation',{text:'Кролик с народными цветами'});
assert.equal(translated.idea,p.idea);
assert.equal(translated.ideaRu,'Кролик с народными цветами');
assert.equal((await request(client)).d.projects.find(project=>project.id===p.id).ideaRu,undefined);
const directRequest=new Request('http://local/api/workspace?project='+p.id);
assert.ok(p.mail[0].text.includes('?track='+p.orderNumber));
currentUser=client;assert.equal((await route.GET(trackRequest)).status,400);
assert.equal((await (await route.GET(directRequest)).json()).project.id,p.id);
currentUser=stranger;assert.equal((await route.GET(directRequest)).status,404);
currentUser=null;assert.equal((await route.GET(directRequest)).status,401);
const tracking={action:'track',track:p.orderNumber,email:' CLIENT@example.invalid '};
assert.equal((await request(client,tracking)).d.project.id,p.id);
assert.equal((await request(client,{...tracking,email:'wrong@example.invalid'})).r.status,404);
assert.equal((await request(stranger,tracking)).r.status,404);
await act(stranger,p.id,'client_message',{text:'not mine'},404);await act(client,p.id,'offer',{},403);await act(client,p.id,'approve',{},400);
const due=new Date(Date.now()+20*86400000).toISOString().slice(0,10),offerExpires=new Date(Date.now()+3*86400000).toISOString();
await act(owner,p.id,'offer',{fee:150,credit:50,deposit:100,duration:180,due:new Date(Date.now()+86400000).toISOString(),offerExpires,estimate:'$600–800'},400);
p=await act(owner,p.id,'offer',{fee:175,credit:50,deposit:100,duration:180,due,offerExpires,estimate:'$600–800',text:'I’d love to draw this.'});assert.equal(p.status,'offered');assert.equal(p.fee,175);assert.match(p.mail[0].text,/\$175/);
assert.equal(p.offerExpires,load('app/model.ts').shortOfferExpiry(Date.parse(p.history[0].created)));
await act(client,p.id,'checkout',{phase:'design'},503);
await act(client,p.id,'venmo_proof',{assetId:'missing'},400);
await act(client,p.id,'accept_venmo',{},400);
assert.equal((await request(client)).d.projects.find(project=>project.id===p.id).venmoAccepted,undefined);
await act(stranger,p.id,'venmo_proof',{assetId:'missing'},404);
const proofForm=new FormData();proofForm.append('file',new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jDioAAAAASUVORK5CYII=','base64')],{type:'image/png'}),'qa-proof.png');currentUser=client;
const {projectStatus,offerExpiry,localSessionTime,uniqueAttachments,fitsStudioHours,studioClock}=load('app/model.ts');
assert.equal(offerExpiry('2027-01-31'),'2027-04-30');
assert.equal(offerExpiry('2027-02-30'),'');
assert.equal(localSessionTime('2026-11-27T12:00','Boston'),'2026-11-27T17:00:00.000Z');
for(const city of ['Boston','Chicago','Denver','Seattle']){
 const at=t=>localSessionTime('2026-11-27T'+t,city);
 assert.equal(fitsStudioHours(at('08:00'),at('12:00'),city),true);
 assert.equal(fitsStudioHours(at('18:00'),at('22:00'),city),true);
 assert.equal(fitsStudioHours(at('07:59'),at('12:00'),city),false);
 assert.equal(fitsStudioHours(at('20:00'),at('22:01'),city),false);
 assert.match(studioClock(at('13:00'),city),/^1\s+pm$/);
 assert.match(studioClock(at('13:00'),city,true),/^1\s+pm [ECMP]ST$/);
}
assert.equal(uniqueAttachments([{id:'a',name:'pravki-eskiza.png',size:123},{id:'b',name:'pravki-eskiza.png',size:123}]).length,1);
assert.equal(projectStatus({...p,status:'offered',venmoAccepted:undefined}),"Offer sent");
const proof=await (await assetRoute.POST(new Request('http://local/api/assets',{method:'POST',body:proofForm}))).json();
p=await act(client,p.id,'accept_venmo',{assetId:proof.id});assert.equal(p.venmoProof.id,proof.id);assert.equal(projectStatus(p),"Payment under review");assert.equal(p.paid,false);assert.equal(p.status,'offered');assert.ok(p.venmoAccepted);assert.equal(load('app/project-inactivity.ts').applyOfferExpiry(p,Date.parse(p.offerExpires)),false);
await act(client,p.id,'confirm_payment',{phase:'design',reference:'not authorized'},403);
currentUser=owner;assert.equal((await assetRoute.GET(new Request('http://local/api/assets?id='+proof.id))).status,200);
const start=new Date(Date.now()+30*86400000).toISOString().slice(0,10)+'T12:00', proposal={starts:[start],address:'QA studio',message:'Choose a time',prep:'QA prep'};
p=await act(owner,p.id,'confirm_payment',{phase:'design'});assert.equal(p.status,'queued');assert.equal(projectStatus(p),"Design payment confirmed");
assert.equal(p.history[0].text,sketchPaymentReceipt(due));
assert.ok(p.mail[0].text.includes(sketchPaymentReceipt(due)));
assert.equal(p.sessionOffer,undefined);await act(owner,p.id,'offer_sessions',{sessionOffer:proposal},400);
const fd=new FormData();fd.append('file',new Blob([new Uint8Array([1,2,3])],{type:'image/png'}),'qa-design.png');currentUser=owner;const ur=await assetRoute.POST(new Request('http://local/api/assets',{method:'POST',body:fd}));assert.equal(ur.status,200);const asset=await ur.json();
p=await act(owner,p.id,'version',{asset,text:'First direction',sessionOffer:proposal});assert.equal(p.status,'review');assert.equal(p.versions.at(-1).asset.id,asset.id);currentUser=client;assert.equal((await assetRoute.GET(new Request('http://local/api/assets?id='+asset.id))).status,200);currentUser=stranger;assert.equal((await assetRoute.GET(new Request('http://local/api/assets?id='+asset.id))).status,403);
const firstSlot=p.sessionOffer.slots[0].id;assert.equal((await request(client)).d.projects.find(x=>x.id===p.id).sessionOffer,undefined);await act(client,p.id,'book',{slotId:firstSlot},400);
for(let round=1;round<=2;round++){p=await act(client,p.id,'revision',{text:'Collected changes '+round});assert.equal(p.rounds,round);if(round===1){const invalidFee=await act(owner,p.id,'propose_revision',{due,fee:12.5},400);assert.match(invalidFee.error,/whole dollar amount/);p=await act(owner,p.id,'propose_revision',{due,fee:25});p=await act(client,p.id,'answer_revision_proposal',{accept:false});p=await act(client,p.id,'revision',{text:'Clarified scope, same round'});assert.equal(p.rounds,1);assert.equal(p.versions.length,1);p=await act(owner,p.id,'propose_revision',{due,fee:25,text:'Updated scope'});assert.equal(p.revisionProposal.fee,25);await act(owner,p.id,'version',{asset,sessionOffer:proposal},400);p=await act(client,p.id,'answer_revision_proposal',{accept:true});assert.equal(p.revisionProposal,undefined);assert.equal(p.due,due);assert.doesNotMatch(p.history[0].text,/г\.\.$/);}p=await act(owner,p.id,'version',{asset,text:'Revision '+round,sessionOffer:proposal});assert.equal(p.status,'review');}
p=await act(client,p.id,'revision',{text:'Could we make another change?'});assert.equal(p.status,'extra_requested');p=await act(owner,p.id,'extra',{accept:false,text:'I prefer the current version. You can still approve it.'});assert.equal(p.status,'review');assert.equal(p.rounds,2);await act(client,p.id,'revision',{text:'Trying another 3rd-round request'},400);p=await act(client,p.id,'approve');assert.equal(p.status,'ready');assert.ok(p.approvedVersion);
assert.ok(p.sessionOffer?.slots[0]);assert.notEqual(p.sessionOffer.slots[0].id,firstSlot);
await act(client,p.id,'session_duration',{duration:120},403);
await act(owner,p.id,'session_duration',{duration:125},400);
p=await act(owner,p.id,'session_duration',{duration:120});
assert.equal(p.duration,120);
assert.equal(p.status,'ready');
assert.ok(p.approvedVersion);
p=await act(owner,p.id,'session_duration',{duration:180});
await act(client,p.id,'book',{slotId:'fit'},400);

await act(client,p.id,'offer_sessions',{sessionOffer:proposal},403);
await act(owner,p.id,'offer_sessions',{sessionOffer:{...proposal,starts:[start,start]}},400);
p=await act(owner,p.id,'offer_sessions',{sessionOffer:proposal});
p=await act(client,p.id,'slots_unavailable',{text:'Будни после обеда'});assert.equal(p.sessionOffer,undefined);p=await act(owner,p.id,'offer_sessions',{sessionOffer:proposal});
let fit=p.sessionOffer.slots[0].id;
await act(owner,p.id,'confirm_payment',{phase:'session',reference:'QA ONLY session'},400);await act(client,p.id,'book',{slotId:'short'},400);p=await act(client,p.id,'book',{slotId:fit});assert.equal(p.status,'booked');assert.equal(projectStatus(p),"Appointment booked");assert.equal(p.appointment.address,'QA studio');assert.equal(p.appointment.prep,'QA prep');assert.doesNotMatch(p.history[0].text,/QA prep/);await act(owner,p.id,'session_duration',{duration:120},400);assert.equal(Date.parse(p.appointment.end)-Date.parse(p.appointment.start),180*60000);await act(client,p.id,'book',{slotId:fit},400);await act(client,p.id,'close',{},400);
assert.match(p.history[0].text,/^You confirmed your appointment: [^\n]+\nTime: from [^\n]+\nAddress: QA studio\nWe look forward to seeing you!$/);
assert.doesNotMatch(p.history[0].text,/Если планы изменятся/);
let second=await act(client,null,'create',{data:{...form,title:'Second QA'}});assert.equal(second.orderNumber,p.orderNumber.slice(0,6)+'02');second={...second,status:'ready',approvedVersion:'qa',paid:true,duration:180,sessionOffer:{...proposal,slots:[{id:'other-fit',start:localSessionTime(start,'Boston')}]}};sql('UPDATE projects SET data=? WHERE id=?',[JSON.stringify(second),second.id]);await act(client,second.id,'book',{slotId:fit},400);await act(client,second.id,'book',{slotId:'other-fit'},409);
p=await act(owner,p.id,'reschedule_cancel',{reason:'early_cancel'});assert.equal(p.rebookingRequired,false);
p=await act(owner,p.id,'offer_sessions',{sessionOffer:proposal});fit=p.sessionOffer.slots[0].id;
p=await act(client,p.id,'book',{slotId:fit});
await act(owner,p.id,'reschedule_cancel',{reason:'no_show'},400);
const range={from:new Date(Date.now()+35*86400000).toISOString().slice(0,10),to:new Date(Date.now()+40*86400000).toISOString().slice(0,10)};
const oldAppointment=p.appointment.start;
await act(stranger,p.id,'request_reschedule',range,404);
p=await act(client,p.id,'request_reschedule',range);assert.equal(p.reschedule.feeDue,false);assert.equal(p.appointment.start,oldAppointment);
const moveStart=new Date(Date.now()+41*86400000).toISOString().slice(0,10)+'T12:00';
const conflictingStart=localSessionTime(moveStart,'Boston');
const mountainStart=localSessionTime(moveStart.slice(0,10)+'T17:00','Salt Lake City');
sql("INSERT INTO reservations(id,project_id,start,end,city,status) VALUES(?,?,?,?,?,'confirmed')",['other-city-test',second.id,mountainStart,new Date(Date.parse(mountainStart)+3600000).toISOString(),'Salt Lake City']);
const wrongCity=await act(owner,p.id,'offer_reschedule',{sessionOffer:{...proposal,starts:[moveStart]}},409);
assert.match(wrongCity.error,/Salt Lake City/);
sql("UPDATE reservations SET status='cancelled' WHERE id=?",['other-city-test']);
sql("INSERT INTO reservations(id,project_id,start,end,city,status) VALUES(?,?,?,?,?,'confirmed')",['existing-start-test',second.id,conflictingStart,new Date(Date.parse(conflictingStart)+3600000).toISOString(),p.city]);
await act(owner,p.id,'offer_reschedule',{sessionOffer:{...proposal,starts:[moveStart]}},409);
sql("UPDATE reservations SET status='cancelled' WHERE id=?",['existing-start-test']);
p=await act(owner,p.id,'offer_reschedule',{sessionOffer:{...proposal,starts:[moveStart]}});
const moveSlot=p.reschedule.offer.slots[0];
sql("INSERT INTO reservations(id,project_id,start,end,city,status) VALUES(?,?,?,?,?,'confirmed')",['overlapping-move-test',second.id,moveSlot.start,new Date(Date.parse(moveSlot.start)+3600000).toISOString(),p.city]);
await act(client,p.id,'book_reschedule',{slotId:moveSlot.id},409);
sql("UPDATE reservations SET status='cancelled' WHERE id=?",['overlapping-move-test']);
p=await act(client,p.id,'book_reschedule',{slotId:moveSlot.id});assert.equal(p.appointment.start,moveSlot.start);assert.equal(p.reschedule,undefined);
p.appointment.start=new Date(Date.now()+86400000).toISOString();p.appointment.end=new Date(Date.parse(p.appointment.start)+180*60000).toISOString();sql('UPDATE projects SET data=? WHERE id=?',[JSON.stringify(p),p.id]);
await act(client,p.id,'request_reschedule',range,400);
const moveProofForm=new FormData();moveProofForm.append('file',new Blob([new Uint8Array([1,2,3])],{type:'image/png'}),'qa-reschedule.png');currentUser=client;
const moveProof=await (await assetRoute.POST(new Request('http://local/api/assets',{method:'POST',body:moveProofForm}))).json();
p=await act(client,p.id,'request_reschedule',{...range,city:'Seattle',assetId:moveProof.id});assert.equal(p.reschedule.city,'Seattle');assert.equal(p.reschedule.feeDue,true);assert.equal(p.reschedule.feeConfirmed,false);
await act(owner,p.id,'offer_reschedule',{sessionOffer:{...proposal,starts:[moveStart]}},400);
await act(client,p.id,'offer_reschedule',{confirmFee:true,sessionOffer:{...proposal,starts:[moveStart]}},403);
assert.equal(sql("SELECT id FROM reservations WHERE project_id=? AND status='confirmed'",[p.id]).results.length,0);
await act(owner,p.id,'offer_reschedule',{confirmFee:true,sessionOffer:{...proposal,starts:[range.from+'T12:15']}},400);
p=await act(owner,p.id,'offer_reschedule',{confirmFee:true,sessionOffer:{...proposal,starts:[range.from+'T13:00']}});
assert.equal(p.reschedule.feeConfirmed,true);
await act(client,p.id,'slots_unavailable',{text:'Tomorrow'},409);
assert.ok(p.reschedule.offer.slots.length);
const legacySlot=p.reschedule.offer.slots[0];
sql("INSERT INTO reservations(id,project_id,start,end,city,status) VALUES(?,?,?,?,?,'confirmed')",['legacy-urgent',p.id,p.appointment.start,p.appointment.end,p.city]);
sql("INSERT INTO reservations(id,project_id,start,end,city,status) VALUES(?,?,?,?,?,'confirmed')",['urgent-conflict',second.id,legacySlot.start,new Date(Date.parse(legacySlot.start)+3600000).toISOString(),'Seattle']);
await act(client,p.id,'book_reschedule',{slotId:legacySlot.id},409);
assert.equal(sql("SELECT status FROM reservations WHERE id='legacy-urgent'").results[0].status,'confirmed');
sql("UPDATE reservations SET status='cancelled' WHERE id='urgent-conflict'");
p=await act(client,p.id,'book_reschedule',{slotId:legacySlot.id});
assert.equal(sql("SELECT status FROM reservations WHERE id='legacy-urgent'").results[0].status,'cancelled');
assert.equal(sql("SELECT start FROM reservations WHERE project_id=? AND status='confirmed'",[p.id]).results[0].start,legacySlot.start);
assert.equal(p.mail[0].subject,`Appointment rescheduled (Order #${p.orderNumber})`);
assert.equal(projectStatus(p),"Appointment booked");
assert.equal(projectStatus({...p,appointment:{...p.appointment,rescheduled:undefined}}),"Appointment booked");
assert.equal(projectStatus({...p,status:'review'}),"Design ready");
assert.equal(projectStatus({...p,status:'completed'}),"Appointment completed");
assert.equal(p.city,'Seattle');
assert.equal(p.appointment.city,'Seattle');
p.appointment.start=new Date(Date.now()+86400000).toISOString();
p.appointment.end=new Date(Date.parse(p.appointment.start)+180*60000).toISOString();
sql('UPDATE projects SET data=? WHERE id=?',[JSON.stringify(p),p.id]);
p=await act(owner,p.id,'reschedule_cancel',{reason:'late_cancel'});assert.equal(p.rebookingRequired,true);
await act(client,p.id,'book',{slotId:fit},400);
p=await act(client,p.id,'rebooking_proof',{assetId:proof.id});assert.equal(p.rebookingRequired,true);
p=await act(owner,p.id,'confirm_payment',{phase:'session',reference:'QA ONLY rebooking'});assert.equal(p.rebookingRequired,false);
p=await act(owner,p.id,'offer_sessions',{sessionOffer:proposal});fit=p.sessionOffer.slots[0].id;
p=await act(client,p.id,'book',{slotId:fit});assert.equal(p.status,'booked');
await act(owner,p.id,'complete',{},400);
p.appointment.start=new Date(Date.now()-5*3600000).toISOString();
p.appointment.end=new Date(Date.now()-2*3600000).toISOString();
sql('UPDATE projects SET data=? WHERE id=?',[JSON.stringify(p),p.id]);
p=await act(owner,p.id,'complete');
assert.equal(p.status,'completed');
p=await act(owner,p.id,'restore_completed');
assert.equal(p.status,'booked');
let paused=await act(client,null,'create',{data:{...form,title:'Pause QA'}});paused.status='review';paused.lastClientWait=new Date(Date.now()-8*86400000).toISOString();sql('UPDATE projects SET data=? WHERE id=?',[JSON.stringify(paused),paused.id]);paused=await act(owner,paused.id,'maintenance');assert.equal(paused.status,'frozen');paused=await act(client,paused.id,'resume');assert.equal(paused.status,'review');paused.status='frozen';paused.frozenAt=new Date(Date.now()-120*86400000).toISOString();sql('UPDATE projects SET data=? WHERE id=?',[JSON.stringify(paused),paused.id]);assert.equal((await request(client)).d.projects.find(p=>p.id===paused.id).status,'closed');await act(client,paused.id,'resume',{},409);await act(client,paused.id,'client_message',{text:'Too late'},409);
console.log('PASS: ownership and admin authorization, valid application, deadline limits, payment gate, private uploads, 2 revision rounds, rejected optional 3rd round leaves approval possible, slot duration, payment requirement, duplicate/overlap protection, pause reminder, free resume and return expiry. No external email or payments.');

const {sessionDurations}=load('app/model.ts');
let retry=await act(client,null,'create',{data:{...form,title:'Retry QA'}});
retry=await act(owner,retry.id,'offer',{fee:150,duration:180,due,estimate:'500'});
const oldDeadline=new Date(Date.now()-1000).toISOString();
sql('UPDATE projects SET data=? WHERE id=?',[JSON.stringify({...retry,venmoAccepted:retry.updated,offerExpires:oldDeadline}),retry.id]);
const seen=(await request(client)).d.projects.find(project=>project.id===retry.id);
assert.equal(seen.status,'offer_expired');assert.equal(seen.venmoAccepted,undefined);
assert.equal(seen.history.filter(x=>x.id.startsWith('offer-expired:')).length,1);
assert.equal(seen.lastClientWait,oldDeadline);
await act(client,retry.id,'accept_venmo',{assetId:proof.id},409);
const resubmitted=await act(client,retry.id,'resubmit_expired_offer',{idea:'Revised idea',region:'arm-r',side:'front',size:3.5,assetIds:[]});
assert.equal(resubmitted.status,'submitted');assert.equal(resubmitted.orderNumber,retry.orderNumber);assert.equal(resubmitted.idea,'Revised idea');assert.equal(resubmitted.sizeInches,3.5);
const {closureDeadline,applyFrozenExpiry,dayMs}=load('app/project-inactivity.ts');
const expiring={status:'frozen',frozenAt:'2027-01-31T18:00:00Z',city:'Boston',history:[]};
const closes=closureDeadline(expiring);
assert.equal(new Date(closes).toISOString(),'2027-04-30T18:00:00.000Z');
assert.equal(applyFrozenExpiry(expiring,closes-21*dayMs,true),null);
for(const days of [20,10,3]){
 const now=closes-days*dayMs;
 assert.match(applyFrozenExpiry(expiring,now,true).text,/April 30, 2027/);
 assert.equal(applyFrozenExpiry(expiring,now,true),null);
}
assert.equal(applyFrozenExpiry(expiring,closes).event,'closed');
assert.equal(expiring.status,'closed');
assert.equal(expiring.history.length,4);
assert.equal(sessionDurations.length,11);
const {cities,defaultStudioAddress}=load('app/model.ts');
assert.equal(defaultStudioAddress('Boston'),'Ink About It, 314 W 2nd St, Boston, MA 02127, USA');
for (const city of cities) assert.match(defaultStudioAddress(city), /, .+, USA$/,city);
assert.equal(defaultStudioAddress('San Francisco'),'Dynasty Design, 519 Bush St, San Francisco, CA 94108, USA');
assert.match(defaultStudioAddress('Portland'), /Portland, OR/);
assert.equal(defaultStudioAddress('Portland ME'),'');

let credit=await act(client,null,'create',{data:{...form,title:'Credit QA'}});
credit=await act(client,credit.id,'change_city',{city:'Seattle'});
assert.equal(credit.city,'Seattle');
credit=await act(owner,credit.id,'offer',{previouslyPaid:true,fee:10,duration:180,due,estimate:'500'});
assert.equal(credit.status,'queued');
assert.equal(credit.fee,150);
assert.equal(credit.paid,true);
let replacement=await act(client,null,'create',{data:{...form,title:'Replacement QA'}});
replacement=await act(owner,replacement.id,'offer',{fee:150,duration:180,due,estimate:'500'});
replacement=await act(client,replacement.id,'accept_venmo',{assetId:proof.id});
replacement=await act(owner,replacement.id,'reject_proof',{phase:'design',text:'Проверь сумму.'});
assert.equal(replacement.venmoProof,undefined);
assert.equal(replacement.history[0].kind,'system');
replacement=await act(client,replacement.id,'accept_venmo',{assetId:proof.id});
assert.ok(replacement.venmoProof);
console.log('PASS: payment carry-over, rejected proof replacement, city change, release on urgent reschedule and completion recovery.');

currentUser=client;
const emptyFile=new FormData();
emptyFile.append('file',new Blob([],{type:'image/png'}),'empty.png');
const emptyResponse=await assetRoute.POST(new Request('http://local/api/assets',{method:'POST',body:emptyFile}));
assert.equal(emptyResponse.status,400);
assert.equal((await emptyResponse.json()).error,"This file is empty. Try another file.");
assert.equal(projectStatus({status:'booked',reschedule:{offer:{slots:[{start:new Date(Date.now()-3600000).toISOString()}]}}}),"Rescheduling");
const flashApi=load('app/api/flash/route.ts');
const catalogForApi=JSON.parse(readFileSync('app/flash-catalog.json','utf8'));
currentUser=client;
for(const design of catalogForApi){
  const sizes=design.retired?[design.min_inches]:[design.min_inches-.5,design.max_inches+.5];
  for(const size of sizes){
    const response=await flashApi.POST(new Request('http://local/api/flash',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'create',designId:design.id,size,region:'arm-r',side:'front',city:'Boston',name:'QA',email:'client@example.invalid',id:crypto.randomUUID()})}));
    assert.equal(response.status,400,design.id+' invalid or retired selection');
  }
}
console.log('PASS: Flash API rejects all out-of-range sizes and all retired designs, including Plants 103.');
const adventureRequest={action:'create',designId:'adventure-time-set',size:4,region:'arm-r',side:'front',city:'Boston',name:'QA selection',email:'selection@example.invalid'};
async function selectAdventure(data){
 currentUser=client;
 return flashApi.POST(new Request('http://local/api/flash',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...adventureRequest,id:crypto.randomUUID(),...data})}));
}
assert.equal((await selectAdventure({motif:'Two characters'})).status,400);
assert.equal((await selectAdventure({mark:proof.id})).status,400);
assert.equal((await selectAdventure({selection:'missing-image'})).status,400);
const selectionForm=new FormData();selectionForm.append('file',new Blob([new Uint8Array([1,2,3])],{type:'image/png'}),'adventure-time-selection.png');
const selectedAsset=await (await assetRoute.POST(new Request('http://local/api/assets',{method:'POST',body:selectionForm}))).json();
const selectedResponse=await selectAdventure({selection:selectedAsset.id,mark:proof.id,motif:'Two circled characters'});
assert.equal(selectedResponse.status,200);
const selectedBooking=(await selectedResponse.json()).booking;
assert.equal(selectedBooking.selection,selectedAsset.id);assert.equal(selectedBooking.mark,proof.id);
assert.equal(selectedBooking.estimate,450);assert.equal(selectedBooking.motif,'Two circled characters');
currentUser=owner;
const studioSelection=await (await flashApi.GET(new Request('http://local/api/flash?studio=1&booking='+selectedBooking.id))).json();
assert.equal(studioSelection.bookings[0].selection,selectedAsset.id);
assert.equal((await assetRoute.GET(new Request('http://local/api/assets?id='+selectedAsset.id))).status,200);
currentUser=stranger;
assert.equal((await assetRoute.GET(new Request('http://local/api/assets?id='+selectedAsset.id))).status,403);
console.log('PASS: Adventure Time requires an owned selection image, preserves separate body marks, prices the whole composition, and delivers private annotations to the artist.');

const calendarApi=load('app/api/calendar/route.ts'),availabilityApi=load('app/api/availability/route.ts');
async function flashAction(who,id,action,data={},status=200){currentUser=who;const r=await flashApi.POST(new Request('http://local/api/flash',{method:'POST',body:JSON.stringify({id,action,...data})}));const result=await r.json();assert.equal(r.status,status,JSON.stringify(result));return result.booking||result;}
async function manualAction(who,data,status=200){currentUser=who;const r=await calendarApi.POST(new Request('http://local/api/calendar',{method:'POST',body:JSON.stringify(data)}));const result=await r.json();assert.equal(r.status,status,JSON.stringify(result));return result.event||result;}
async function availability(who,query,status=200){currentUser=who;const r=await availabilityApi.GET(new Request('http://local/api/availability?'+query));const result=await r.json();assert.equal(r.status,status);return result;}
const qaDay=new Date(Date.now()+400*86400000).toISOString().slice(0,10),at=t=>qaDay+'T'+t;
const manualData={action:'save',title:'DM booking',name:'QA DM client',city:'Boston',address:'QA studio',start:at('12:00'),duration:120,notes:'Offsite booking'};
await manualAction(client,manualData,403);
currentUser=client;assert.equal((await calendarApi.GET()).status,403);
await manualAction(owner,{...manualData,start:at('20:00'),duration:240},400);
let manual=await manualAction(owner,manualData);
assert.equal(manual.start,localTime(at('12:00'),'Boston'));
await manualAction(owner,{...manualData,start:at('13:00')},409);
await manualAction(owner,{...manualData,start:at('17:00'),city:'Seattle'},409);
let flashNew=await flashAction(owner,selectedBooking.id,'offer',{slots:[at('14:00'),at('16:00'),at('18:00')],duration:120,address:'QA studio',total:9999});
assert.equal(flashNew.total,450);assert.equal(flashNew.deposit,100);assert.equal(flashNew.status,'offered');assert.ok(!flashNew.paid);
await flashAction(owner,flashNew.id,'offer',{slots:[at('13:00')],duration:120,address:'QA studio'},409);
assert.equal((await availability(client,'flash='+flashNew.id)).slots.every(slot=>slot.available),true);
await availability(stranger,'flash='+flashNew.id,404);
await availability(null,'flash='+flashNew.id,401);
flashNew=await flashAction(client,flashNew.id,'newDates',{text:'Other dates please'});assert.equal(flashNew.status,'submitted');assert.equal(flashNew.slots.length,0);assert.match(flashNew.history[0].text,/Other dates/);
flashNew=await flashAction(owner,flashNew.id,'offer',{slots:[at('14:00'),at('16:00'),at('18:00')],duration:120,address:'QA studio'});
let lateDM=await manualAction(owner,{...manualData,start:at('14:00')});
const checked=await availability(client,'flash='+flashNew.id);
assert.equal(checked.slots[0].available,false);assert.equal(checked.slots[1].available,true);assert.deepEqual(Object.keys(checked.slots[0]).sort(),['available','reason','start']);
await flashAction(client,flashNew.id,'proof',{start:flashNew.slots[0],expires:flashNew.expires,proof:proof.id,acceptTerms:true},409);
await flashAction(client,flashNew.id,'proof',{start:flashNew.slots[1],expires:flashNew.expires,acceptTerms:true},400);
await flashAction(client,flashNew.id,'proof',{start:flashNew.slots[1],expires:flashNew.expires,proof:proof.id},400);
flashNew=await flashAction(client,flashNew.id,'proof',{start:flashNew.slots[1],expires:flashNew.expires,proof:proof.id,acceptTerms:true});
assert.equal(flashNew.status,'review');assert.ok(flashNew.selected);assert.ok(!flashNew.appointment);assert.ok(!flashNew.paid);
await manualAction(owner,{...manualData,start:at('17:00')},409);
await flashAction(client,flashNew.id,'confirmDeposit',{},409);
flashNew=await flashAction(owner,flashNew.id,'confirmDeposit');assert.equal(flashNew.status,'booked');assert.equal(flashNew.appointment,localTime(at('16:00'),'Boston'));assert.equal(flashNew.paid,true);assert.match(flashNew.history[0].text,/We look forward/);
await manualAction(owner,{...manualData,start:at('17:00')},409);
manual=await manualAction(owner,{...manualData,id:manual.id,start:at('08:00')});
assert.equal(manual.start,localTime(at('08:00'),'Boston'));
await manualAction(owner,{action:'cancel',id:lateDM.id});
const replacementManual=await manualAction(owner,{...manualData,start:at('14:00')});assert.ok(replacementManual.id);
currentUser=owner;const events=(await (await calendarApi.GET()).json()).events;assert.equal(events.some(e=>e.id===lateDM.id),false);assert.equal(events.some(e=>e.id===manual.id),true);
assert.equal(sql("SELECT status FROM reservations WHERE project_id=?",['flash-booking:'+flashNew.id]).results[0].status,'confirmed');
console.log('PASS: slots-first fixed-price Flash flow, terms and screenshot gate, fresh private availability, unrestricted date-round requests, manual calendar CRUD, working hours, city lock and shared overlap checks. No external email or payments.');

// Regression tests for the six issues found in the full booking audit.
{
const lifecycle=load('app/session-lifecycle.ts'),flashStore=load('app/flash-store.ts');
for(const [city,start,end,beforeMidnight,midnight] of [
 ['Boston','2026-11-14T15:00:00Z','2026-11-14T18:00:00Z','2026-11-15T04:59:59Z','2026-11-15T05:00:00Z'],
 ['Seattle','2027-07-14T17:00:00Z','2027-07-14T19:00:00Z','2027-07-15T06:59:59Z','2027-07-15T07:00:00Z'],
 ['Boston','2027-03-13T15:00:00Z','2027-03-13T18:00:00Z','2027-03-14T04:59:59Z','2027-03-14T05:00:00Z'],
]){
 const project={...p,status:'booked',reschedule:undefined,rebookingRequired:false,appointment:{start,end,city},history:[]};
 assert.equal(lifecycle.completePastProject(project,Date.parse(beforeMidnight)),false);
 assert.equal(lifecycle.completePastProject(project,Date.parse(midnight)),true);
 assert.equal(project.completedAt,new Date(midnight).toISOString());assert.equal(project.status,'completed');
 assert.equal(lifecycle.completePastProject(project,Date.parse(midnight)+1000),false);assert.equal(project.history.length,1);
 const fb={...flashNew,status:'booked',city,appointment:start,duration:(Date.parse(end)-Date.parse(start))/60000,move:undefined,history:[]};
 assert.equal(lifecycle.completePastFlash(fb,Date.parse(beforeMidnight)),false);
 assert.equal(lifecycle.completePastFlash(fb,Date.parse(midnight)),true);assert.equal(fb.completedAt,new Date(midnight).toISOString());
 assert.equal(lifecycle.completePastFlash(fb,Date.parse(midnight)+1000),false);assert.equal(fb.history.length,1);
}
const oldAppointment={start:'2026-01-10T15:00:00Z',end:'2026-01-10T18:00:00Z',city:'Boston'};
for(const status of ['ready','closed','declined','frozen','completed'])assert.equal(lifecycle.completePastProject({...p,status,appointment:oldAppointment}),false);
assert.equal(lifecycle.completePastProject({...p,status:'booked',appointment:oldAppointment,reschedule:{from:'2026-01-11',to:'2026-01-12'}}),false);
assert.equal(lifecycle.completePastFlash({...flashNew,status:'booked',appointment:oldAppointment.start,duration:180,move:{confirmed:true}}),false);
assert.equal(lifecycle.completePastFlash({...flashNew,status:'booked',appointment:'invalid',move:undefined}),false);
let oldProject={...p,id:crypto.randomUUID(),status:'booked',appointment:oldAppointment,reschedule:undefined,rebookingRequired:false,history:[],mail:[]};
sql('INSERT INTO projects(id,user_id,data,updated_at) VALUES(?,?,?,?)',[oldProject.id,client.userId,JSON.stringify(oldProject),oldProject.updated]);
assert.equal((await request(client)).d.projects.find(x=>x.id===oldProject.id).status,'completed');
assert.equal(JSON.parse(sql('SELECT data FROM projects WHERE id=?',[oldProject.id]).results[0].data).status,'completed');
await request(client);assert.equal(JSON.parse(sql('SELECT data FROM projects WHERE id=?',[oldProject.id]).results[0].data).history.length,1);
const recentStart=localTime(new Date(Date.now()-2*86400000).toISOString().slice(0,10)+'T12:00','Boston');
const recentEnd=new Date(Date.parse(recentStart)+120*60000).toISOString();
let reopened={...p,id:crypto.randomUUID(),status:'completed',completedAt:new Date(Date.now()-86400000).toISOString(),appointment:{start:recentStart,end:recentEnd,city:'Boston'},reschedule:undefined,history:[],mail:[]};
sql('INSERT INTO projects(id,user_id,data,updated_at) VALUES(?,?,?,?)',[reopened.id,client.userId,JSON.stringify(reopened),reopened.updated]);
reopened=await act(owner,reopened.id,'restore_completed');
assert.equal((await request(client)).d.projects.find(x=>x.id===reopened.id).status,'booked');
assert.equal(lifecycle.completePastProject({...reopened,appointment:oldAppointment},Date.now()),true);
const oldFlash={...flashNew,id:crypto.randomUUID(),status:'booked',appointment:oldAppointment.start,duration:180,move:undefined,history:[]};
sql('INSERT INTO settings(id,data) VALUES(?,?)',['flash-booking:'+oldFlash.id,JSON.stringify({owner:client.userId,booking:oldFlash})]);
assert.equal((await flashStore.numberedFlash(DB,'flash-booking:'+oldFlash.id,sql('SELECT data FROM settings WHERE id=?',['flash-booking:'+oldFlash.id]).results[0].data)).status,'completed');
assert.equal(JSON.parse(sql('SELECT data FROM settings WHERE id=?',['flash-booking:'+oldFlash.id]).results[0].data).booking.status,'completed');
const recentFlash={...oldFlash,id:crypto.randomUUID(),appointment:recentStart,status:'completed',completedAt:reopened.updated};
sql('INSERT INTO settings(id,data) VALUES(?,?)',['flash-booking:'+recentFlash.id,JSON.stringify({owner:client.userId,booking:recentFlash})]);
await flashAction(owner,recentFlash.id,'restore');currentUser=client;
assert.equal((await (await flashApi.GET(new Request('http://local/api/flash?booking='+recentFlash.id))).json()).bookings[0].status,'booked');
for(const paidFee of [false,true]){
 const moved={...flashNew,id:crypto.randomUUID(),status:'booked',move:{city:'Boston',from:qaDay,to:qaDay,feeDue:paidFee,confirmed:true,proof:paidFee?proof.id:undefined,slots:[localTime(at('18:00'),'Boston')],address:'QA studio'}};
 sql('INSERT INTO settings(id,data) VALUES(?,?)',['flash-booking:'+moved.id,JSON.stringify({owner:client.userId,booking:moved})]);
 const nextRound=await flashAction(client,moved.id,'newDates',{text:'Другие даты, пожалуйста'});
 assert.equal(nextRound.status,'booked');assert.equal(nextRound.appointment,moved.appointment);assert.equal(nextRound.paid,moved.paid);
 assert.equal(nextRound.move.confirmed,true);assert.equal(nextRound.move.proof,moved.move.proof);assert.equal(nextRound.move.feeDue,paidFee);assert.equal(nextRound.move.slots.length,0);
 assert.equal(nextRound.total,moved.total);assert.equal(nextRound.deposit,moved.deposit);
 await flashAction(client,moved.id,'bookMove',{start:moved.move.slots[0]},400);
}
const warnBooking={...flashNew,id:crypto.randomUUID(),status:'frozen',appointment:undefined,selected:undefined,move:undefined,frozenAt:'2027-01-31T18:00:00.000Z',waitSince:'2027-01-24T18:00:00.000Z',history:[]};
sql('INSERT INTO settings(id,data) VALUES(?,?)',['flash-booking:'+warnBooking.id,JSON.stringify({owner:client.userId,booking:warnBooking})]);
const warningTexts=[];
for(const days of [20,10,3]){
 const moment=Date.parse('2027-04-30T18:00:00Z')-days*86400000;
 const send=async(booking,subject,text)=>{if(booking.id===warnBooking.id)warningTexts.push(text)};
 await flashStore.advanceFlash(DB,moment,send);const count=warningTexts.length;await flashStore.advanceFlash(DB,moment,send);assert.equal(warningTexts.length,count);
}
assert.equal(warningTexts.length,3);for(const text of warningTexts)assert.match(text,/April 30, 2027/);
const newFixed=await (await selectAdventure({selection:selectedAsset.id})).json();
const beforeOverride=sql('SELECT data FROM settings WHERE id=?',['flash-booking:'+newFixed.booking.id]).results[0].data;
await flashAction(owner,newFixed.booking.id,'price',{total:1234},409);
assert.equal(sql('SELECT data FROM settings WHERE id=?',['flash-booking:'+newFixed.booking.id]).results[0].data,beforeOverride);
const {sessionTimeLabel}=load('app/session-format.ts');
for(const [city,winter,summer] of [['Boston','EST','EDT'],['Chicago','CST','CDT'],['Denver','MST','MDT'],['Seattle','PST','PDT']]){
 for(const [day,zone] of [['2027-01-20',winter],['2027-07-20',summer]]){
  const start=localTime(day+'T13:00',city);
  assert.equal(sessionTimeLabel(start,city,120).replace(/\s/g,' '),'from 1 pm to 3 pm '+zone);
  assert.equal(sessionTimeLabel(start,city).replace(/\s/g,' '),'1 pm '+zone);
 }
}
console.log('PASS: automatic completion and persistence, studio midnight and DST, explicit restoration and reschedule exceptions, new rounds of Flash move dates without recharging, exact closure dates with deduplication, fixed-price mutation blocked, and a single EST/EDT/CST/CDT/MST/MDT/PST/PDT label.');
}

// A second browser can access only the order it looks up, including its uploads.
sql(readFileSync('drizzle/0001_standalone_auth.sql','utf8').replaceAll('--> statement-breakpoint',''),[],true);
runtimeEnv.ORLOFF_DEPLOYMENT='preview';
const browserA={userId:'guest-browser-a',email:'guest-a@tattoo-orloff.invalid',role:'client'};
const browserB={userId:'guest-browser-b',email:'guest-b@tattoo-orloff.invalid',role:'client'};
const browserC={userId:'guest-browser-c',email:'guest-c@tattoo-orloff.invalid',role:'client'};
const guestCreated=await request(browserA,{action:'create',data:{...form,email:'returning-client@example.invalid'}});
assert.equal(guestCreated.r.status,200,JSON.stringify(guestCreated.d));
const guestProject=guestCreated.d.project;
assert.match(guestProject.orderNumber,/^[0-9]{8}$/);
assert.ok(guestProject.mail[0].subject.endsWith(`(Order #${guestProject.orderNumber})`));
const otherCreated=await request(browserA,{action:'create',data:{...form,email:'returning-client@example.invalid'}});
assert.equal(otherCreated.r.status,200);
assert.equal((await request(browserB,{action:'track',track:guestProject.orderNumber,email:'wrong@example.invalid'})).r.status,404);
assert.equal((await request(browserB,{action:'track',track:guestProject.orderNumber,email:' RETURNING-CLIENT@example.invalid '})).d.project.id,guestProject.id);
assert.equal((await request(browserB)).d.projects.length,1);
await act(browserB,otherCreated.d.project.id,'client_message',{text:'wrong project'},404);
await act(browserC,guestProject.id,'client_message',{text:'no lookup'},404);
await act(browserB,guestProject.id,'client_message',{text:'Returned without registering'});
const guestDue=new Date(Date.now()+20*86400000).toISOString().slice(0,10);
await act(owner,guestProject.id,'offer',{fee:150,deposit:100,duration:180,due:guestDue,estimate:'$600'});
const guestFile=new FormData();guestFile.append('file',new Blob([new Uint8Array([1,2,3])],{type:'image/png'}),'returning-proof.png');
currentUser=browserB;
const guestProof=await(await assetRoute.POST(new Request('http://local/api/assets',{method:'POST',body:guestFile}))).json();
await act(browserB,guestProject.id,'accept_venmo',{assetId:guestProof.id});
currentUser=browserA;assert.equal((await assetRoute.GET(new Request('http://local/api/assets?id='+guestProof.id))).status,200);
currentUser=browserC;assert.equal((await assetRoute.GET(new Request('http://local/api/assets?id='+guestProof.id))).status,403);
console.log('PASS guest Custom submission without email sign-in, cross-device lookup, project-only access, guest messages, Venmo screenshot upload and private file access');
const guestFlashApi=load('app/api/flash/route.ts');
const guestFlashData=load('app/flash-data.ts');
const guestDesign=guestFlashData.flashCatalog.find(d=>!d.retired&&d.price_usd!==null&&!guestFlashData.requiresFlashSelection(d));
const guestSize=guestFlashData.flashSizeBounds(guestDesign).min;
currentUser=browserA;
const guestFlashResponse=await guestFlashApi.POST(new Request('http://local/api/flash',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'create',id:crypto.randomUUID(),designId:guestDesign.id,name:'Guest Flash',email:'flash-guest@example.invalid',region:'arm-r',side:'front',size:guestSize,city:'Boston'})}));
const guestFlashPayload=await guestFlashResponse.json();
assert.equal(guestFlashResponse.status,200,JSON.stringify(guestFlashPayload));
const guestFlash=guestFlashPayload.booking;
assert.equal((await request(browserB,{action:'track',track:guestFlash.orderNumber,email:'flash-guest@example.invalid'})).d.flash,guestFlash.id);
currentUser=browserB;
const guestFlashRead=await guestFlashApi.GET(new Request('http://local/api/flash?booking='+guestFlash.id));
assert.equal(guestFlashRead.status,200);
currentUser=browserC;
assert.equal((await guestFlashApi.GET(new Request('http://local/api/flash?booking='+guestFlash.id))).status,404);
console.log('PASS guest Flash submission and cross-device order lookup with unrelated browser denied');
