import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('typescript');
let user=null,mode='ok',calls=[];
const env={RESEND_API_KEY:'re_test_not_real',EMAIL_FROM:'Tattoo Orloff <update@tattoo-orloff.com>'};
const fetch=async(url,options)=>{calls.push({url,...options});if(mode==='network')throw Error('network');return Response.json(mode==='bad-body'?{}:{id:'test-email-id'},{status:mode==='reject'?403:200});};
function load(file){const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,{exports,require(name){if(name==='cloudflare:workers')return{env};if(name.endsWith('chatgpt-auth'))return{getChatGPTUser:async()=>user,isStudioOwner:u=>u.email==='artist@example.invalid'};throw Error(name);},fetch,Response,Request,FormData,URL,crypto,encodeURIComponent,console});return exports;}
const route=load('app/email-test/route.ts');
const id=crypto.randomUUID(),owner={email:'artist@example.invalid'};
const request=(origin='https://tattoo-orloff.com',value=id)=>new Request('https://tattoo-orloff.com/email-test',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({id:value,to:'someone-else@example.invalid'})});
assert.equal((await route.GET()).status,403);assert.equal((await route.POST(request())).status,403);
user={email:'client@example.invalid'};assert.equal((await route.POST(request())).status,403);
user=owner;assert.equal((await route.GET()).status,200);assert.equal(calls.length,0);
assert.equal((await route.POST(request('https://other.invalid'))).status,403);
assert.equal((await route.POST(request('https://tattoo-orloff.com','bad-id'))).status,400);
delete env.RESEND_API_KEY;assert.equal((await route.POST(request())).status,503);env.RESEND_API_KEY='re_test_not_real';
assert.equal(calls.length,0);
const accepted=await route.POST(request());assert.equal(accepted.status,200);assert.equal((await accepted.json()).accepted,true);
assert.deepEqual(JSON.parse(calls.at(-1).body).to,[owner.email]);assert.equal(calls.at(-1).headers['Idempotency-Key'],'orloff-email-test/'+id);
await route.POST(request());assert.equal(calls.at(-1).headers['Idempotency-Key'],calls.at(-2).headers['Idempotency-Key']);
for(const failure of ['reject','network','bad-body']){mode=failure;assert.equal((await route.POST(request())).status,502);}mode='ok';
const flash=load('app/flash-notifications.ts'),booking={id:'booking-test',email:'client@example.invalid',orderNumber:'11290001'};
await flash.notify(booking,'Test','Body');assert.ok(JSON.parse(calls.at(-1).body).text.includes('https://tattoo-orloff.com/?track='+booking.orderNumber));assert.equal(JSON.parse(calls.at(-1).body).subject,'Test (Order #'+booking.orderNumber+')');
await flash.notify(booking,'Test','Body',owner.email,true);assert.match(JSON.parse(calls.at(-1).body).text,/\/flash\/studio\?booking=booking-test/);
const before=calls.length;delete env.RESEND_API_KEY;await flash.notify(booking,'Test','Body');assert.equal(calls.length,before);
for(const file of ['app/api/workspace/route.ts','app/mcp/route.ts','app/flash-notifications.ts']){const s=readFileSync(file,'utf8');assert.ok(!s.includes('tattoo-orloff.alexorlove27.chatgpt.site'));assert.ok(s.includes('https://tattoo-orloff.com'));}
console.log('PASS email diagnostics: owner-only, CSRF, fixed recipient, missing config, provider failure, network failure, malformed response, stable retry idempotency; Flash links and all notification domains. All delivery requests intercepted; no real emails.');
