import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('typescript'),React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
let state=[],cursor=0,refreshes=0,changes=0,postCount=0,pendingCheck,pendingPost,booking,backgroundRefresh;
const xhrs=[];
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const tick=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
class XHR{
  upload={};
  open(method,url){this.method=method;this.url=url;}
  send(body){this.body=body;xhrs.push(this);}
  progress(loaded,total){this.upload.onprogress({lengthComputable:true,loaded,total});}
  finish(status=200,data={id:'qa-proof'}){this.status=status;this.responseText=JSON.stringify(data);this.onload();}
}
class TestFormData{
  constructor(form){this.fields={...form?.fields};}
  append(name,value){this.fields[name]=value;}
  get(name){return this.fields[name];}
}
const fakeReact={...React,
  useState:init=>{const i=cursor++;if(!(i in state))state[i]=typeof init==='function'?init():init;return [state[i],v=>{state[i]=typeof v==='function'?v(state[i]):v;}];},
  useRef:init=>{const i=cursor++;return state[i]??=( {current:init});},useEffect:()=>{}};
function compile(file,imports,extra=''){
  const exports={};
  vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8')+extra,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:n=>n==='./legacy-english'?compile('app/legacy-english.ts',require):imports(n),console,Date,Intl,Map,Set,File,TypeError,FormData:TestFormData,XMLHttpRequest:XHR,fetch:async(url,options)=>{
    if(options?.method==='POST'){postCount++;pendingPost=deferred();return pendingPost.promise;}
    return {ok:true,json:async()=>({bookings:[{...booking,updated:'stale-response'}]})};
  }});return exports;
}
const model=compile('app/model.ts',require);
const feedback=compile('app/upload-feedback.tsx',require);
const start='2030-02-01T18:00:00Z';
const availability={slots:[{start,available:true}],checking:true,error:'',refresh:async()=>{refreshes++;if(pendingCheck)return pendingCheck.promise;return availability.slots;}};
const nullComponent=()=>null;
function imports(n){
  if(n==='react')return fakeReact;
  if(n==='./model')return model;
  if(n==='./upload-feedback')return feedback;
  if(n==='./offered-slot')return {OfferedSlot};
  if(n==='./flash-data')return {flashDesignLabel:design=>design.title+' №29',flashCatalog:[{id:'qa-design',title:'QA Flash'}],flashQuote:()=>450,flashStatus:{offered:"Choose a date",review:"Payment under review",priced:"Offer sent",proof_retry:"New payment screenshot needed"},requiresFlashSelection:()=>false};
  if(n==='./body-zones')return {findBodyZone:()=>({label:'Shoulder'})};
  if(n==='./calendar-client')return {useSlotAvailability:()=>availability};
  if(n==='./live-refresh')return {useLiveRefresh:callback=>{backgroundRefresh=callback;}};
  if(n==='./session-format')return {sessionTimeLabel:()=> '1–3 pm EST'};
  if(n==='./project-ui')return {date:()=> 'Feb 1. 2030 г.',time:()=> '1 pm EST',Modal:({children})=>React.createElement('section',{role:'dialog'},children),ProjectChat:nullComponent};
  if(n.startsWith('./'))return new Proxy({},{get:()=>nullComponent});
  return require(n);
}
const {OfferedSlot}=compile('app/offered-slot.tsx',imports);
const {BookingCard,upload}=compile('app/flash-client.tsx',imports,'\nexport {BookingCard,upload};');
const walk=tree=>Array.isArray(tree)?tree.flatMap(walk):tree&&typeof tree==='object'?[tree,...walk(tree.props?.children)]:[];
function render(){cursor=0;return BookingCard({booking,studio:false,calendar:[],onChange:p=>{changes++;booking=p;}});}
const nodes=()=>walk(render());
const submit=()=>nodes().find(n=>n.type==='button'&&n.props.className==='btn orange proof-submit');
const toast=()=>nodes().find(n=>n.type===feedback.ScreenshotSuccess);
const progress=()=>nodes().find(n=>n.type===feedback.UploadFeedback&&n.props.state)?.props.state;
const screenshot=new File(['QA screenshot'],'proof.png',{type:'image/png'});
function reset(status='offered'){
  state=[];cursor=refreshes=changes=postCount=0;xhrs.length=0;pendingCheck=pendingPost=undefined;
  availability.slots=[{start,available:true}];availability.checking=true;availability.error='';
  booking={id:'qa',designId:'qa-design',city:'Boston',status,name:'QA Client',size:4,region:'shoulder',side:'front',total:450,deposit:100,duration:120,slots:[start],expires:'2030-01-31T18:00:00Z',updated:'2030-01-01',paid:false,history:[]};
}
async function prepare(){
  reset();
  nodes().find(n=>n.type===OfferedSlot).props.onChoose();await tick();
  nodes().find(n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});
  nodes().find(n=>n.type?.name==='ProofPicker').props.onSelect(screenshot);
  assert.equal(submit().props.disabled,false,'Background availability checks must not disable the confirmation button');
  availability.checking=false;assert.equal(submit().props.disabled,false);
  availability.checking=true;assert.equal(submit().props.disabled,false);
}
await prepare();
pendingCheck=deferred();const button=submit();button.props.onClick();button.props.onClick();await tick();
assert.equal(refreshes,2,'One choose check plus one submit check, even on a rapid double click');
assert.equal(submit().props.disabled,true);assert.equal(submit().props['aria-busy'],true);assert.equal(progress().stage,'checking');
pendingCheck.resolve([{start,available:true}]);await tick();
assert.equal(xhrs.length,1);assert.equal(progress().stage,'uploading');assert.equal(progress().percent,0);
xhrs[0].progress(5,10);assert.equal(progress().percent,50);
let html=renderToStaticMarkup(React.createElement(feedback.UploadFeedback,{state:progress()}));assert.match(html,/50%/);assert.match(html,/value="50"/);
xhrs[0].progress(10,10);assert.ok(!toast(),'Transferred bytes are not proof that the order was updated');
xhrs[0].finish();await tick();
assert.equal(progress().stage,'saving');assert.equal(postCount,1);assert.equal(changes,0);assert.ok(!toast());assert.equal(submit().props.disabled,true);
await backgroundRefresh();assert.equal(changes,0,'A background response must not overwrite the in-flight operation');
pendingPost.resolve({ok:true,json:async()=>({booking:{...booking,status:'review',selected:start,proof:'qa-proof',accepted:'2030-01-01'}})});await tick();
assert.equal(changes,1);assert.equal(booking.status,'review');assert.equal(progress(),undefined);assert.ok(toast());
assert.ok(!nodes().some(n=>n.props?.role==='dialog'||n.type?.name==='Modal'));
assert.ok(nodes().some(n=>n.type==='section'&&n.props.className==='screenshot-receipt'));
html=renderToStaticMarkup(render());assert.match(html,/Your screenshot was uploaded successfully/);assert.match(html,/Payment screenshot sent/);assert.match(html,/Your appointment will be booked after the payment is checked and confirmed/);
toast().props.onClose();assert.ok(!toast());assert.ok(nodes().some(n=>n.props?.className==='screenshot-receipt'),'Receipt stays after the notification is dismissed');

await prepare();pendingCheck=deferred();submit().props.onClick();pendingCheck.resolve([{start,available:false}]);await tick();
assert.equal(xhrs.length,0);assert.equal(postCount,0);assert.ok(!toast());assert.ok(nodes().some(n=>n.props?.role==='alert'&&n.props.children.includes("This time has been taken")));
assert.equal(submit().props.disabled,false,'A failed check releases the submit lock for another choice');

await prepare();submit().props.onClick();await tick();xhrs[0].onerror();await tick();
assert.equal(postCount,0);assert.ok(!toast());assert.equal(submit().props.disabled,false);assert.ok(nodes().some(n=>n.type?.name==='ProofPicker'&&n.props.file===screenshot),'Keep the selected file on failure');
assert.ok(nodes().some(n=>n.props?.role==='alert'&&n.props.children.includes('File not uploaded')));

await prepare();submit().props.onClick();await tick();xhrs[0].finish();await tick();
pendingPost.resolve({ok:false,json:async()=>({error:"This time has been taken."})});await tick();
assert.equal(changes,0);assert.ok(!toast());assert.equal(submit().props.disabled,false);assert.ok(nodes().some(n=>n.props?.role==='alert'&&n.props.children==="This time has been taken."));

await prepare();submit().props.onClick();await tick();xhrs[0].finish();await tick();pendingPost.reject(new TypeError('Failed to fetch'));await tick();
assert.ok(!toast());assert.equal(changes,0);assert.equal(submit().props.disabled,false);assert.ok(nodes().some(n=>n.props?.role==='alert'&&n.props.children.includes('Check your connection and request status')));

await prepare();pendingCheck=deferred();submit().props.onClick();pendingCheck.resolve(null);await tick();
assert.equal(xhrs.length,0);assert.ok(!toast());assert.equal(submit().props.disabled,false);assert.ok(nodes().some(n=>n.props?.role==='alert'&&n.props.children.includes('Could not check availability')));

reset('proof_retry');nodes().find(n=>n.type?.name==='ProofPicker').props.onSelect(screenshot);
nodes().find(n=>n.type==='form'&&n.props.className==='note').props.onSubmit({preventDefault(){}});await tick();
assert.equal(progress().stage,'uploading');xhrs[0].finish();await tick();
pendingPost.resolve({ok:true,json:async()=>({booking:{...booking,status:'review',proof:'qa-proof'}})});await tick();assert.ok(toast(),'Retry screenshot flow uses the same success notification');

reset('booked');booking.paid=true;booking.appointment=new Date(Date.now()+86400000).toISOString();
nodes().find(n=>n.type==='button'&&n.props.children==="Reschedule my appointment").props.onClick();
nodes().find(n=>n.type?.name==='ProofPicker').props.onSelect(screenshot);
nodes().find(n=>n.type==='form'&&n.props.children?.some?.(c=>c?.props?.children==="Send request")).props.onSubmit({preventDefault(){},currentTarget:{fields:{from:'2030-02-01',to:'2030-02-02'}}});await tick();
assert.equal(progress().stage,'uploading');xhrs[0].finish();await tick();
pendingPost.resolve({ok:true,json:async()=>({booking:{...booking,move:{city:'Boston',from:'2030-02-01',to:'2030-02-02',feeDue:true}}})});await tick();assert.ok(toast(),'Late-reschedule screenshot uses the same progress and success path');

const failed=upload(screenshot,()=>{});xhrs.at(-1).onabort();await assert.rejects(failed,/File not uploaded/);
const css=readFileSync('app/globals.css','utf8');assert.match(css,/proof-submit\[aria-busy="true"\]:disabled\{opacity:1;cursor:progress\}/);
const studio=readFileSync('app/studio.tsx','utf8');assert.match(studio,/<ScreenshotSuccess/);assert.ok(studio.includes('fileUploadLock.current=true;workspaceRequest.current++'));
state=[];cursor=0;
const {CheckedSlotConfirm}=compile('app/client-slots.tsx',imports);
let confirmations=0;
const custom=()=>{cursor=0;return walk(CheckedSlotConfirm({projectId:'qa',start,move:false,busy:false,onConfirm:()=>{confirmations++;},children:"Yes"}));};
availability.slots=[{start,available:true}];availability.checking=true;pendingCheck=deferred();
let customButton=custom().find(n=>n.type==='button');assert.equal(customButton.props.disabled,false);
customButton.props.onClick();customButton.props.onClick();assert.equal(custom().find(n=>n.type==='button').props.disabled,true);
pendingCheck.resolve([{start,available:true}]);await tick();assert.equal(confirmations,1);
console.log('PASS: stable Flash/Custom confirmation during background polling, immediate double-click lock, selected-slot recheck, real upload progress, saving stage, delayed success until server acknowledgement, persistent receipt and toast, stale-response guard, occupied-slot recovery, upload/network errors, retained file and retry-proof flow.');
