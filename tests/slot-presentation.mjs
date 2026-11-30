import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('typescript'),React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
function compile(file,imports,extra=''){
  const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8')+extra,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:n=>n==='./legacy-english'?compile('app/legacy-english.ts',require):imports(n),Date,Intl,Map,Set});return exports;
}
const model=compile('app/model.ts',require);
const validation=compile('app/slot-validation.ts',n=>n==='./model'?model:require(n));
const ui=compile('app/project-ui.tsx',n=>n==='./model'?model:n==='./slot-validation'?validation:require(n));
const sessionFormat=compile('app/session-format.ts',n=>n==='./model'?model:require(n));
const {OfferedSlot}=compile('app/offered-slot.tsx',n=>n==='./project-ui'?ui:n==='./session-format'?sessionFormat:require(n));
const start='2030-02-01T18:00:00Z';
let clicks=0;
const props={start,city:'Boston',duration:120,onChoose:()=>clicks++};
let button=OfferedSlot(props),html=renderToStaticMarkup(button);
assert.equal(button.type,'button');assert.equal(button.props.type,'button');assert.equal(button.props.disabled,false);
assert.match(html,/offered-slot-icon/);assert.match(html,/offered-slot-date/);assert.match(html,/offered-slot-time/);assert.match(html,/Choose this time/);
assert.match(html,/Feb 1, 2030/);assert.match(html,/from 1\s*pm to 3\s*pm EST/);
assert.match(button.props['aria-label'],/^Choose a time:/);button.props.onClick();assert.equal(clicks,1);
button=OfferedSlot({...props,taken:true});html=renderToStaticMarkup(button);
assert.equal(button.props.disabled,true);assert.match(html,/slot-taken/);assert.match(html,/This time has been taken/);assert.ok(!html.includes("Choose this time"));button.props.onClick();assert.equal(clicks,1);
button=OfferedSlot({...props,busy:true});assert.equal(button.props.disabled,true);button.props.onClick();assert.equal(clicks,1);
html=renderToStaticMarkup(OfferedSlot({...props,city:'Seattle'}));assert.match(html,/from 10\s*am to 12\s*pm PST/);assert.equal((html.match(/PST/g)||[]).length,2,'Timezone is present once in visible time and once in accessible label');

for(const city of model.cities){const address=model.defaultStudioAddress(city);assert.ok(!/[—–]/.test(address));assert.match(address,/, .+, USA$/,city);}
assert.equal(model.defaultStudioAddress('Boston'),'Ink About It, 314 W 2nd St, Boston, MA 02127, USA');
assert.equal(model.formatStudioAddress('  QA Studio — 314 W 2nd St  '),'QA Studio, 314 W 2nd St');
assert.equal(model.formatStudioAddress('QA Studio – 314 W 2nd St'),'QA Studio, 314 W 2nd St');
assert.equal(model.formatStudioAddress('QA Studio, 314-316 W 2nd St'),'QA Studio, 314-316 W 2nd St');
assert.equal(model.formatStudioAddress('QA Studio, 314–316 W 2nd St'),'QA Studio, 314–316 W 2nd St','Keep a range within a street number');
assert.equal(model.formatStudioAddress(undefined),'');
const appointment={start,end:'2030-02-01T20:00:00Z',city:'Boston',address:'QA Studio — 314 W 2nd St'};
const confirmation=model.bookingConfirmation(appointment);assert.ok(!confirmation.includes(' — '));assert.match(confirmation,/Studio: QA Studio/);assert.match(confirmation,/Address: 314 W 2nd St/);
assert.match(model.bookingChatText("Appointment подтверждён.\nAddress: QA Studio — 314 W 2nd St"),/Address: QA Studio, 314 W 2nd St/);

const flash=readFileSync('app/flash-client.tsx','utf8'),custom=readFileSync('app/studio.tsx','utf8'),clientSlots=readFileSync('app/client-slots.tsx','utf8');
assert.equal((flash.match(/<OfferedSlot /g)||[]).length,2,'Flash initial offers and reschedules share the date-card component');
assert.match(clientSlots,/<OfferedSlot /);assert.match(flash,/className="slot-alternative"/);assert.match(custom,/className="slot-alternative"/);
const flashHeader=flash.slice(flash.indexOf('<header'),flash.indexOf('</header>'));
assert.ok(!flashHeader.includes('/flash/studio'));assert.ok(!flashHeader.includes('Студия Flash'));
const customHeader=custom.slice(custom.indexOf('return <><header'),custom.indexOf('</header>'));
assert.match(customHeader,/\{artistView&&<div className="artist-header-actions"><strong className="artist-header-title">Artist workspace<\/strong>/,'The workspace name is an artist-only label, not another public entry button');
const footer=custom.slice(custom.indexOf('<footer>'),custom.indexOf('</footer>'));
assert.match(footer,/admin&&view==='home'&&<button/);assert.match(footer,/Artist workspace/);assert.equal((custom.match(/>Artist workspace<\/button>/g)||[]).length,1);
const css=readFileSync('app/globals.css','utf8');
assert.match(css,/\.slot-options>button\.offered-slot\{[^}]*background:var\(--orange\)/);
assert.match(css,/\.slot-options>button\.offered-slot:not\(:disabled\):hover\{/);assert.match(css,/\.slot-options>button\.offered-slot:focus-visible\{/);
assert.match(css,/button\.slot-alternative\{[^}]*background:transparent;[^}]*font-size:13px/);assert.match(css,/@media\(max-width:700px\).*offered-slot/);assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
for(const file of ['app/api/flash/route.ts','app/api/workspace/route.ts','app/api/calendar/route.ts'])assert.match(readFileSync(file,'utf8'),/address[=:]formatStudioAddress\(/,file);
console.log('PASS: primary offered dates and secondary alternatives, hover/focus and mobile styles, occupied and busy states, timezone labels, comma-separated new/legacy addresses and unified footer-only studio entry.');
