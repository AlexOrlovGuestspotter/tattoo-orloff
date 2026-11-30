import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('typescript'),React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
function compile(file,imports,extra=''){
 const exports={};
 vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8')+extra,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:n=>n==='./legacy-english'?compile('app/legacy-english.ts',require):imports(n),console,URL,Date,Intl});
 return exports;
}
const model=compile('app/model.ts',require);
const validation=compile('app/slot-validation.ts',name=>name==='./model'?model:require(name));
const {slotTimeIssue,validSlotTime}=validation;
for(const city of model.cities){
 for(const day of ['2027-01-15','2027-07-15','2027-03-14','2027-11-07']){
  assert.equal(slotTimeIssue(day+'T08:00',840,city),'');
  assert.equal(validSlotTime(day+'T08:00',840,city),true);
  assert.equal(slotTimeIssue(day+'T20:00',120,city),'');
  assert.equal(slotTimeIssue(day+'T21:50',10,city),'');
  assert.equal(slotTimeIssue(day+'T20:00',240,city),model.studioHoursError);
  assert.equal(slotTimeIssue(day+'T21:50',20,city),model.studioHoursError);
  assert.equal(slotTimeIssue(day+'T07:50',60,city),model.studioHoursError);
 }
}
for(const partial of ['','2027-01-15T:','2027-01-15T20:','T20:00']){
 assert.equal(slotTimeIssue(partial,120,'Boston'),'');
 assert.equal(validSlotTime(partial,120,'Boston'),false);
}
for(const value of ['2027-02-30T12:00','2027-01-15T20:01','2027-01-15T24:00'])assert.notEqual(slotTimeIssue(value,120,'Boston'),'');
for(const duration of [0,5,-1,NaN,Infinity,900])assert.equal(validSlotTime('2027-01-15T12:00',duration,'Boston'),false);
const mockReact={...React,useState:initial=>[typeof initial==='function'?initial():initial,()=>{}]};
let calendar=[];
function imports(name){
 if(name==='react')return mockReact;
 if(name==='react/jsx-runtime')return require(name);
 if(name==='./model')return model;
 if(name==='./slot-validation')return validation;
 if(name==='./calendar-client')return {useManualCalendar:()=>({projects:[]})};
 if(name==='./project-ui')return {SlotTime:()=>React.createElement('div',{'data-slot-time':true}),Modal:({children})=>React.createElement('section',null,children)};
 return new Proxy({},{get:()=>()=>null});
}
const {OfferForm}=compile('app/flash-client.tsx',imports,'\nexport {OfferForm};');
const {ManualCalendarForm}=compile('app/manual-calendar-form.tsx',imports);
const local=(value)=>model.localSessionTime(value,'Boston');
function offer(slots,duration=120,extra={}){
 let calls=0;
 const booking={id:'qa',city:'Boston',slots:slots.map(local),duration,address:'QA Studio'};
 const tree=OfferForm({booking,calendar,busy:false,error:'',onSend:()=>calls++,...extra});
 const html=renderToStaticMarkup(tree);
 tree.props.onSubmit({preventDefault(){}});
 return {html,calls};
}
const disabled=html=>/disabled=""[^>]*>Send/.test(html);
let result=offer(['2027-01-15T20:00'],240);
assert.equal(result.calls,0);assert.equal(disabled(result.html),true);
assert.match(result.html,/class="slot-error" role="alert"/);
assert.ok(result.html.indexOf(model.studioHoursError)<result.html.indexOf('data-slot-time'));
result=offer(['2027-01-15T20:00'],120);assert.equal(result.calls,1);assert.equal(disabled(result.html),false);
result=offer(['2027-01-15T12:00','2027-01-15T21:00'],120);assert.equal(result.calls,0);assert.equal(disabled(result.html),true);
calendar=[{id:'other',status:'booked',appointment:{city:'Boston',start:local('2027-01-15T12:00'),end:local('2027-01-15T14:00')}}];
result=offer(['2027-01-15T13:00']);assert.equal(result.calls,0);assert.equal(disabled(result.html),true);assert.match(result.html,/class="slot-error" role="alert"/);
assert.ok(result.html.indexOf('This option overlaps')<result.html.indexOf('data-slot-time'));
result=offer(['2027-01-15T14:00']);assert.equal(result.calls,1);
const moving={id:'qa',city:'Boston',duration:240,move:{city:'Seattle',slots:[model.localSessionTime('2027-07-15T20:00','Seattle')]}};
result=offer([],240,{booking:moving,move:true});assert.equal(result.calls,0);assert.match(result.html,/no later than 10 pm/);
const manual=renderToStaticMarkup(ManualCalendarForm({day:'2027-01-15',event:{city:'Boston',start:local('2027-01-15T20:00'),end:local('2027-01-16T00:00')},onClose(){},onSaved(){}}));
assert.match(manual,/class="slot-error" role="alert"/);assert.match(manual,/disabled=""[^>]*>Save booking/);
const studio=readFileSync('app/studio.tsx','utf8');
assert.ok(studio.includes('validSlotTime(v,slotDuration,slotCity)'));
assert.ok(studio.includes('slotTimeIssue(value,slotDuration,slotCity)'));
assert.ok(studio.includes("Alex is revising your design"));
assert.ok(!studio.includes('Продолжаю работать над эскизом.'));
console.log('PASS: immediate slot validation in all studio time zones, DST, 8 am / 10 pm boundaries, duration changes, red per-slot errors, blocked form submissions, adjacent slots, Flash moves, manual appointments and neutral revision copy.');
