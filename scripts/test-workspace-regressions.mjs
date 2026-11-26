import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url),{build}=require(require.resolve('esbuild',{paths:[require.resolve('vite')]}));
const dir=await mkdtemp(join(tmpdir(),'orloff-workspace-test-'));
try{
 const out=join(dir,'stages.mjs');await build({entryPoints:['app/artist-stages.ts'],bundle:true,platform:'node',format:'esm',outfile:out});
 const {projectTableDeadline:deadline}=await import(pathToFileURL(out));
 const project={status:'booked',city:'Boston',due:'2026-11-21',offerExpires:'2026-11-20T12:00:00Z',appointment:{city:'Seattle',start:'2027-03-23T20:00:00Z',end:'2027-03-23T22:00:00Z'}};
 let count=0;const check=(name,fn)=>{fn();count++;console.log('PASS '+name);};
 check('booked custom uses appointment, not sketch deadline',()=>assert.equal(deadline(project).value,project.appointment.start));
 check('booked flash uses appointment, not old offer expiry',()=>assert.equal(deadline({...project,flashStatus:'Сеанс забронирован'}).value,project.appointment.start));
 check('appointment city timezone retained',()=>assert.equal(deadline(project).city,'Seattle'));
 check('rescheduled appointment immediately updates list date',()=>assert.equal(deadline({...project,appointment:{...project.appointment,start:'2027-04-15T20:00:00Z'}}).value,'2027-04-15T20:00:00Z'));
 check('completed event uses actual session date',()=>assert.equal(deadline({...project,status:'completed'}).value,project.appointment.start));
 check('closed project has no upcoming deadline',()=>assert.equal(deadline({...project,status:'closed'}),null));
 check('offer uses payment deadline',()=>assert.equal(deadline({...project,status:'offered',appointment:undefined}).value,project.offerExpires));
 check('ready project uses earliest proposed slot',()=>assert.equal(deadline({...project,status:'ready',appointment:undefined,sessionOffer:{slots:[{start:'2027-05-01T20:00:00Z'},{start:'2027-04-15T20:00:00Z'}]}}).value,'2027-04-15T20:00:00Z'));
 const source=await readFile('app/studio.tsx','utf8');
 check('removed support instruction absent',()=>assert.ok(!source.includes('обратись в поддержку')));
 check('sketch deadline sentence strips duplicate full stop',()=>{const date='2 дек. 2026 г.';assert.equal(date.replace(/[.。]+$/,'')+'.','2 дек. 2026 г.');assert.ok(source.includes("date(p.due,p.city).replace(/[.。]+$/,'')+'.'"));});
 console.log(`${count} workspace regression checks passed`);
}finally{await rm(dir,{recursive:true,force:true});}
