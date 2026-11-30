import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('typescript'),React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
function compile(file,imports){const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:n=>n==='./legacy-english'?compile('app/legacy-english.ts',require):imports(n),Date,Intl,Map,Set});return exports;}
const model=compile('app/model.ts',require),zones=compile('app/body-zones.ts',require);
const intake=compile('app/intake.ts',n=>n==='./model'?model:n==='./body-zones'?zones:require(n));
const {BodyMap}=compile('app/intake-controls.tsx',n=>n==='./model'?model:n==='./body-zones'?zones:n==='./intake'?intake:require(n));
const {projectStatus,statusLabel,commonStatusLabels:labels}=model;
const custom=(status,extra={})=>projectStatus({status,paid:false,...extra});
const flash=label=>projectStatus({status:'offered',flashStatus:label});
const pairs=[
 ["New request",custom('submitted'),labels.submitted],
 ["Offer sent",custom('offered'),labels.offered],
 ["Payment under review",custom('offered',{venmoProof:{id:'qa-proof'}}),labels.paymentReview],
 ["Choose a date",custom('ready',{sessionOffer:{slots:[{start:'2099-01-01T18:00:00Z'}]}}),labels.dateChoice],
 ["Finding a date",custom('ready'),labels.scheduling],
 ["Appointment booked",custom('booked'),labels.booked],
 ["Appointment completed",custom('completed'),labels.completed],
 ["Offer expired",custom('offer_expired'),labels.expired],
 ["Project paused",custom('frozen'),labels.frozen],
 ["Project closed",custom('closed'),labels.closed],
 ["Awaiting payment",custom('ready',{rebookingRequired:true}),labels.paymentRequired],
 ["Rescheduling",custom('booked',{reschedule:{}}),labels.reschedule],
];
for(const [legacy,actual,wanted] of pairs){assert.equal(actual,wanted);assert.equal(flash(legacy),actual,legacy);assert.equal(statusLabel(statusLabel(legacy)),actual,'Formatting is idempotent');}
assert.equal(custom('ready',{rebookingRequired:true,rebookingProof:{id:'proof'}}),labels.paymentReview);
assert.equal(custom('booked',{appointment:{rescheduled:true}}),labels.booked);
assert.equal(custom('booked',{reschedule:{offer:{slots:[{start:'2099-01-01'}]}}}),labels.reschedule);
assert.equal(custom('booked',{reschedule:{offer:{slots:[{start:'2000-01-01'}]}}}),labels.reschedule);
for(const [status,label] of [['queued',"Design payment confirmed"],['review',"Design ready"],['revision',"Revisions in progress"],['extra_requested',"Additional round requested"]])assert.equal(custom(status),label,'Keep Custom-only design stages distinct');
assert.equal(custom('revision',{revisionProposal:{}}),"Revision terms awaiting approval");
assert.equal(statusLabel('A future status'),'A future status','Unknown status text is not lost');
const original={status:'offered',paid:false,venmoProof:{id:'qa'},mail:[]};const snapshot=JSON.stringify(original);projectStatus(original);assert.equal(JSON.stringify(original),snapshot,'Status formatting must never modify stored projects');
const flashData=readFileSync('app/flash-data.ts','utf8');assert.match(flashData,/review:["']Payment under review["']/,'Retain internal calendar/filter keys');
const flashClient=readFileSync('app/flash-client.tsx','utf8');assert.match(flashClient,/Flash · \{statusLabel\(p.move\?["']Rescheduling["']:flashStatus\[phase\]\)\}/,'Flash headers share the same display formatter as badges, lists and exports');
assert.match(flashClient,/<h3>\{statusLabel\(flashStatus.review\)\}<\/h3>/);

const coef=zones.bodyZones('front').find(z=>z.policy==='coefficient');
const body=flash=>renderToStaticMarkup(React.createElement(BodyMap,{region:coef.id,side:'front',flash,onChange(){}}));
const customBody=body(false),flashBody=body(true);
assert.equal(customBody.match(/<div class="map-legend">(.*?)<\/div>/)?.[1],flashBody.match(/<div class="map-legend">(.*?)<\/div>/)?.[1],'Identical body-map legend in both directions');
for(const html of [customBody,flashBody]){assert.match(html,/A little more expensive/);assert.doesNotMatch(html,/коэффициент/i);assert.ok(!html.includes('Сложный участок'));assert.ok(!html.includes('сложный участок'));assert.ok(!html.includes('НЕДОСТУПНЫЙ УЧАСТОК'));assert.ok(!html.includes('ВЫБЕРИ УЧАСТОК'));}
assert.match(customBody,/I will include the exact price in your offer/);assert.match(flashBody,/The extra cost is already included in the price/);assert.ok(!flashBody.includes('×1,2–1,5'),'Do not falsely promise a percentage-based Flash price; keep its existing fixed adjustment');
const noop=()=>null;
const {Application}=compile('app/application.tsx',n=>n==='./model'?model:n==='./intake'?intake:n==='./intake-controls'?{BodyMap,CityPicker:noop,SizePicker:noop,PeriodCalendar:noop}:n.startsWith('./')?new Proxy({},{get:()=>noop}):require(n));
const form={city:'Boston',assets:[],sizeInches:3,bodySide:'front',name:'',email:'',instagram:'',bodyRegion:'',placement:'',reuse:false,marketing:false,terms:false};
for(let step=0;step<5;step++){
 const html=renderToStaticMarkup(React.createElement(Application,{form,update(){},step,setStep(){},errors:{},busy:false,uploadProgress:null,authMissing:false,onNext(){},onSubmit(){},onFiles(){},onMarker(){},jumpTo(){},onHome(){}}));
 assert.ok(!html.includes('Всё начинается'));assert.ok(!html.includes('Не спеши'));assert.ok(!html.includes('На этом устройстве сохраняются'));
 assert.match(html,/LET&#x27;S CREATE YOUR TATTOO/);assert.match(html,/class="steps"/);assert.match(html,/form-progress/);assert.match(html,/Continue|Submit request/);
}
console.log('PASS: unified Flash/Custom status captions, payment/booking/completion and reschedule aliases, unchanged internal keys and Custom-only design stages, identical coefficient legends with truthful existing pricing, and removed intro/draft copy across all five intake steps.');
