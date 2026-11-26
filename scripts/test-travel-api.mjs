import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url),{build}=require(require.resolve('esbuild',{paths:[require.resolve('vite')]}));
const dir=await mkdtemp(join(tmpdir(),'orloff-travel-api-test-'));
let stored=null;
globalThis.__travelTestDB={prepare(sql){assert.match(sql,/settings/);assert.doesNotMatch(sql,/reservations|projects/);let args=[];return {bind(...values){args=values;return this;},async first(){return stored===null?null:{data:stored};},async run(){let changed=0;if(sql.startsWith('INSERT')&&stored===null){stored=args[1];changed=1;}if(sql.startsWith('UPDATE')&&stored===args[2]){stored=args[0];changed=1;}return {meta:{changes:changed}};}};}};
try{
 const out=join(dir,'route.mjs');
 await build({entryPoints:['app/api/travel/route.ts'],bundle:true,platform:'node',format:'esm',outfile:out,plugins:[{name:'isolated-test-bindings',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));b.onResolve({filter:/chatgpt-auth$/},()=>({path:'auth',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},({path})=>({contents:path==='env'?'export const env={get DB(){return globalThis.__travelTestDB}};':'export async function getChatGPTUser(){return globalThis.__travelTestUser};export function isStudioOwner(u){return u?.owner===true};',loader:'js'}));}}]});
 const {GET,POST}=await import(pathToFileURL(out));
 const origin='https://test.invalid',get=scope=>GET(new Request(origin+'/api/travel'+(scope?'?scope=admin':'')));
 const post=(body,source=origin)=>POST(new Request(origin+'/api/travel',{method:'POST',headers:{origin:source,'Content-Type':'application/json'},body:JSON.stringify(body)}));
 let count=0;async function check(name,fn){await fn();count++;console.log('PASS '+name);}
 await check('anonymous public read',async()=>assert.deepEqual(await (await get()).json(),{plans:{}}));
 await check('anonymous admin read denied',async()=>assert.equal((await get(true)).status,403));
 await check('anonymous write denied',async()=>assert.equal((await post({plans:{},revision:''})).status,403));
 globalThis.__travelTestUser={owner:false};
 await check('client write denied',async()=>assert.equal((await post({plans:{},revision:''})).status,403));
 globalThis.__travelTestUser={owner:true};
 await check('cross-origin write denied',async()=>assert.equal((await post({plans:{},revision:''},'https://other.invalid')).status,403));
 let revision='';
 await check('owner save and reload',async()=>{const r=await post({plans:{Seattle:[{start:'2090-01-01',end:'2090-01-03'}]},revision:''});assert.equal(r.status,200);const data=await r.json();revision=data.revision;assert.equal((await (await get(true)).json()).revision,revision);});
 await check('stale overwrite denied',async()=>assert.equal((await post({plans:{},revision:''})).status,409));
 await check('invalid range rejected',async()=>assert.equal((await post({plans:{Seattle:[{start:'2090-02-30',end:'2090-03-03'}]},revision})).status,400));
 await check('public response only journeys',async()=>{const data=await (await get()).json();assert.deepEqual(Object.keys(data),['plans']);assert.equal(data.plans.Seattle.length,1);});
 await check('delete plan leaves bookings untouched',async()=>{assert.equal((await post({plans:{},revision})).status,200);assert.deepEqual(await (await get()).json(),{plans:{}});});
 console.log(`${count} API checks passed; only isolated in-memory settings used`);
}finally{delete globalThis.__travelTestDB;delete globalThis.__travelTestUser;await rm(dir,{recursive:true,force:true});}
