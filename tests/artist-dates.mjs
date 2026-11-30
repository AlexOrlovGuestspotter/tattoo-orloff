import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('typescript'),React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
function compile(file,imports,extra=''){
  const exports={};
  vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8')+extra,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:n=>n==='./legacy-english'?compile('app/legacy-english.ts',require):imports(n),Date,Intl,Map,Set});
  return exports;
}
const model=compile('app/model.ts',require);
const stages=compile('app/artist-stages.ts',n=>n==='./model'?model:require(n));
const now=Date.parse('2030-01-15T17:00:00Z'),due='2030-01-25',expires='2030-01-18T17:00:00Z';
const appointment={start:'2030-02-01T20:00:00Z',end:'2030-02-01T22:00:00Z',city:'Boston'};
const base={id:'qa',status:'submitted',city:'Boston',due,offerExpires:expires,paid:false,appointment};
const date=p=>stages.projectTableDeadline({...base,...p},now);
for(const status of ['submitted','questions','review','extra_requested','completed','closed','declined','frozen','expired','offer_expired','support']){
  assert.equal(date({status}),null,`${status}: do not fall back to an old deadline or appointment`);
}
assert.equal(date({status:'queued'}).label,"Design due");
assert.equal(date({status:'revision'}).value,due);
assert.equal(date({status:'queued',due:'invalid'}),null);
assert.equal(date({status:'booked'}).label,"Appointment");
assert.equal(date({status:'booked'}).value,appointment.start);
assert.equal(date({status:'booked',appointment:undefined}),null);
assert.equal(date({status:'offered'}).label,"Accept by");
assert.equal(date({status:'offered',offerExpires:'2029-12-01'}),null);
assert.equal(date({status:'offered',offerExpires:'2030-01-15'}).value,'2030-01-15','Legacy day-only deadline lasts through that Boston day');
assert.equal(date({status:'offered',venmoProof:{id:'qa-proof'}}),null,'Screenshot means acceptance; no payment deadline');
assert.equal(date({status:'offered',paid:true}),null);
assert.equal(date({status:'extra_requested',revisionProposal:{due:'2030-02-10'}}).label,"Proposed revision deadline");
const slots=[{id:'late',start:'2030-02-02T20:00:00Z'},{id:'bad',start:'invalid'},{id:'past',start:'2029-01-01T20:00:00Z'},{id:'first',start:appointment.start}];
assert.equal(date({status:'ready',sessionOffer:{slots}}).value,appointment.start);
assert.equal(date({status:'ready',sessionOffer:{slots}}).label,"First proposed time");
assert.equal(slots[0].id,'late','Do not mutate the proposal order');
assert.equal(date({status:'ready',sessionOffer:{slots:slots.slice(1,3)}}),null);

const flashStatuses={submitted:"New request",offered:"Choose a date",priced:"Offer sent",review:"Payment under review",proof_retry:"New payment screenshot needed",ready:"Finding a date",dates:"Finding a date",booked:"Appointment booked",completed:"Appointment completed",expired:"Offer expired",frozen:"Project paused",closed:"Project closed"};
const flashStore=compile('app/flash-store.ts',n=>n==='./flash-data'?{flashCatalog:[],flashStatus:flashStatuses}:n==='./model'?model:{});
const flash=extra=>flashStore.calendarProject({id:'qa',city:'Boston',name:'QA',email:'qa@example.invalid',designId:'qa',total:350,deposit:100,size:3,duration:120,slots:slots.filter(s=>s.id==='first'||s.id==='late').map(s=>s.start),expires,updated:'2030-01-15T12:00:00Z',status:'offered',...extra});
const fd=extra=>stages.projectTableDeadline(flash(extra),now);
assert.equal(flash({}).due,'','Never map an offer expiration to a sketch deadline');
assert.equal(fd({}).label,"Accept by");
assert.equal(fd({paid:true}).label,"First proposed time");
assert.equal(fd({status:'review',selected:appointment.start}).label,"Selected time · deposit under review");
assert.equal(fd({status:'review'}),null);
assert.equal(fd({status:'booked',appointment:appointment.start,paid:true}).label,"Appointment");
for(const status of ['submitted','ready','proof_retry','completed','expired','frozen','closed'])assert.equal(fd({status,appointment:appointment.start}),null,`Flash ${status}: no stale fallback`);
assert.equal(fd({status:'dates',paid:true}).label,"First proposed time");
assert.equal(fd({status:'ready',move:{city:'Seattle',feeDue:true}}),null,'Do not show slots from a superseded proposal during a move');

const dashboard=compile('app/artist-dashboard.tsx',n=>n==='./model'?model:n==='./artist-stages'?stages:n==='./artist-calendar'?{}:n==='./travel-ui'?{}:require(n),'\nexport {ProjectDeadline};');
const render=p=>renderToStaticMarkup(React.createElement(dashboard.ProjectDeadline,{project:p}));
assert.equal(render({...base,status:'completed'}),'—');
let html=render({...base,status:'queued',due:'2030-02-01',city:'Seattle'});
assert.match(html,/Design due/);assert.match(html,/Feb 1/);assert.ok(!html.includes('PST'),'Day-only deadlines do not shift in a western time zone');
html=render({...base,status:'booked',appointment:{...appointment,city:'Seattle'}});
assert.match(html,/Appointment/);assert.match(html,/12\s*pm PST/);assert.equal((html.match(/PST/g)||[]).length,1);
const travel=readFileSync('app/travel-ui.tsx','utf8');
assert.match(travel,/Selecting a range does not book an appointment\./);
assert.ok(!travel.includes('Выбор поездки не бронирует сеанс.'));
assert.match(readFileSync('app/artist-dashboard.tsx','utf8'),/DATE \/ DEADLINE/);
console.log('PASS: contextual Custom and Flash dates, terminal and stale states, proof versus booking, paid offers, future slots, legacy deadlines, timezone rendering and slot/trip copy.');
