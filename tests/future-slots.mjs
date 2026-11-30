import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('typescript'),React=require('react');
let clock=Date.parse('2026-11-29T17:25:00Z');
class FixedDate extends Date{constructor(...args){super(...(args.length?args:[clock]));}static now(){return clock;}}
let state=[],cursor=0;
const fakeReact={...React,useState:init=>{const i=cursor++;if(!(i in state))state[i]=typeof init==='function'?init():init;return [state[i],value=>{state[i]=typeof value==='function'?value(state[i]):value;}];},useEffect:()=>{}};
function compile(file,imports,extra=''){
  const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8')+extra,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:n=>n==='./legacy-english'?compile('app/legacy-english.ts',require):imports(n),Date:FixedDate,Intl,Map,Set});return exports;
}
const model=compile('app/model.ts',require);
const validation=compile('app/slot-validation.ts',n=>n==='./model'?model:require(n));
const picking=compile('app/calendar-picking.ts',n=>n==='./model'?model:n==='./slot-validation'?validation:require(n));
const {slotTimeIssue,validSlotTime,pastSlotError}=validation;
const {SlotTime}=compile('app/project-ui.tsx',n=>n==='react'?fakeReact:n==='./model'?model:n==='./slot-validation'?validation:require(n));
const walk=tree=>Array.isArray(tree)?tree.flatMap(walk):tree&&typeof tree==='object'?[tree,...walk(tree.props?.children)]:[];
assert.equal(slotTimeIssue('2026-11-21T14:00',120,'Boston'),pastSlotError);
assert.equal(slotTimeIssue('2026-11-18T:',120,'Boston'),pastSlotError,'A past day is invalid even while choosing the hour');
assert.equal(slotTimeIssue('2026-11-29T12:20',120,'Boston'),pastSlotError);
assert.equal(slotTimeIssue('2026-11-29T12:30',120,'Boston'),'');
assert.equal(validSlotTime('2026-12-24T11:00',120,'Boston'),true);
assert.equal(validSlotTime('2026-11-21T14:00',120,'Boston'),false);
assert.equal(picking.calendarSlotIssue('2026-11-21T14:00',120,'Boston',[], '',clock),pastSlotError);

let value='2026-12-24T11:00',city='Boston',changes=0,allowPast=false;
const picker=()=>{cursor=0;return walk(SlotTime({value,city,allowPast,onChange:next=>{changes++;value=next;}}));};
const dateInput=()=>picker().find(n=>n.type==='input'&&n.props.type==='date');
const select=label=>picker().find(n=>n.type==='select'&&n.props['aria-label']===label);
assert.equal(dateInput().props.min,'2026-11-29');
dateInput().props.onChange({target:{value:'2026-11-21'}});assert.equal(changes,0);assert.equal(value,'2026-12-24T11:00');
assert.ok(picker().some(n=>n.props?.role==='alert'&&n.props.children===pastSlotError),'Reject keyboard/paste bypass with visible feedback');
dateInput().props.onChange({target:{value:'2026-11-29'}});assert.equal(value,'2026-11-29T:','Clear the old 11 am when changing to today at 12:25 pm');
let hours=walk(select("Hours")).filter(n=>n.type==='option');
assert.equal(hours.find(n=>n.props.value==='11').props.disabled,true);assert.equal(hours.find(n=>n.props.value==='12').props.disabled,false);
select("Hours").props.onChange({target:{value:'11'}});assert.equal(value,'2026-11-29T:');
select("Hours").props.onChange({target:{value:'12'}});assert.equal(value,'2026-11-29T12:30','Choose the first future ten-minute step in the current hour');
let minutes=walk(select("Minutes")).filter(n=>n.type==='option');
assert.equal(minutes.find(n=>n.props.value==='20').props.disabled,true);assert.equal(minutes.find(n=>n.props.value==='30').props.disabled,false);
select("Minutes").props.onChange({target:{value:'20'}});assert.equal(value,'2026-11-29T12:30');
select("Minutes").props.onChange({target:{value:'40'}});assert.equal(value,'2026-11-29T12:40');
clock=Date.parse('2026-11-29T02:00:00Z');state=[];city='Seattle';value='2026-11-28T19:00';
assert.equal(dateInput().props.min,'2026-11-28','Use the studio day, not the UTC or execution-host day');
assert.equal(validSlotTime('2026-11-28T18:10',60,'Seattle'),true);assert.equal(validSlotTime('2026-11-28T17:50',60,'Seattle'),false);
allowPast=true;assert.equal(dateInput().props.min,undefined,'Keep historical manual-event editing available when explicitly requested by its form');allowPast=false;

const original=['a','b','c'];
assert.equal(JSON.stringify(picking.removeOfferSlot(original,0)),JSON.stringify(['b','c']));
assert.equal(JSON.stringify(picking.removeOfferSlot(original,1)),JSON.stringify(['a','c']));
assert.equal(JSON.stringify(picking.removeOfferSlot(original,2)),JSON.stringify(['a','b']));
assert.equal(JSON.stringify(picking.removeOfferSlot(['a'],0)),JSON.stringify(['']));
assert.equal(JSON.stringify(original),JSON.stringify(['a','b','c']),'Removal must not mutate existing draft data');
assert.equal(picking.removeOfferSlot(original,99),original);

function imports(n){
  if(n==='react')return fakeReact;
  if(n==='./model')return model;
  if(n==='./slot-validation')return validation;
  if(n==='./calendar-picking')return picking;
  if(n==='./calendar-client')return {useManualCalendar:()=>({projects:calendar})};
  if(n==='./project-ui')return {SlotTime};
  if(n.startsWith('./'))return new Proxy({},{get:()=>()=>null});
  return require(n);
}
const {OfferForm}=compile('app/flash-client.tsx',imports,'\nexport {OfferForm};');
clock=Date.parse('2026-11-29T17:25:00Z');state=[];let sent=0,cleared=0,error="Option 1: старая ошибка";
const local=v=>model.localSessionTime(v,'Boston');
const booking={id:'qa',city:'Boston',slots:[local('2026-11-21T14:00'),local('2026-12-24T11:00')],duration:120,address:'QA Studio'};
const calendar=[{id:'other',status:'booked',appointment:{city:'Boston',start:local('2026-11-21T13:00'),end:local('2026-11-21T17:00')}}];
const form=()=>{cursor=0;return OfferForm({booking,calendar:[],busy:false,error,onClearError:()=>{cleared++;error='';},onSend:()=>sent++});};
const formNodes=()=>walk(form());
assert.ok(formNodes().some(n=>n.props?.role==='alert'&&n.props.children===pastSlotError),'Past-date feedback takes precedence over a real old appointment overlap');
assert.equal(formNodes().filter(n=>n.props?.['aria-label']?.startsWith("Remove option")).length,2);
formNodes().find(n=>n.props?.['aria-label']==="Remove option 1").props.onClick();
assert.equal(cleared,1);assert.equal(error,'');assert.equal(formNodes().filter(n=>n.type===SlotTime).length,1);
assert.equal(formNodes().find(n=>n.type===SlotTime).props.value,'2026-12-24T11:00');
assert.equal(formNodes().find(n=>n.type==='button'&&n.props.className==='btn full').props.disabled,false);
form().props.onSubmit({preventDefault(){}});assert.equal(sent,1);
formNodes().find(n=>n.props?.['aria-label']==="Remove option 1").props.onClick();
assert.equal(formNodes().find(n=>n.type===SlotTime).props.value,'');assert.equal(formNodes().find(n=>n.type==='button'&&n.props.className==='btn full').props.disabled,true);
formNodes().find(n=>n.type===SlotTime).props.onChange('2026-11-29T12:30');
const staleForm=form();clock=Date.parse('2026-11-29T17:35:00Z');staleForm.props.onSubmit({preventDefault(){}});assert.equal(sent,1,'Recheck current time at submit, even without an intervening render');
assert.ok(formNodes().some(n=>n.props?.role==='alert'&&n.props.children===pastSlotError));
const calendarControl=formNodes().find(n=>n.props?.onChange&&n.props?.excludeId==='qa');calendarControl.props.onChange(['2026-12-24T11:00']);
assert.ok(!formNodes().some(n=>n.props?.role==='alert'));form().props.onSubmit({preventDefault(){}});assert.equal(sent,2);

const studio=readFileSync('app/studio.tsx','utf8');
assert.match(studio,/city=\{slotCity\}/);assert.match(studio,/starts:removeOfferSlot\(d.starts,i\)/);assert.ok(!studio.includes('i>0&&<button className="btn light"'));
assert.match(readFileSync('app/flash-client.tsx','utf8'),/setSlots\(x=>removeOfferSlot\(x,i\)\)/);
console.log('PASS: native date minimum in studio time zone, rejected past-date input, disabled elapsed hours/minutes, current-hour rounding, past-before-conflict feedback, deletion of first/middle/last or sole option, cleared stale errors, and submit-time expiry recheck.');
