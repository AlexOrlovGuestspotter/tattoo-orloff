import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('typescript'),React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
function compile(file,imports,globals={}){const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:imports,Date,Intl,...globals});return exports;}
const walk=tree=>Array.isArray(tree)?tree.flatMap(walk):tree&&typeof tree==='object'?[tree,...walk(tree.props?.children)]:[];
let open,selection=false,error=false;
const fakeReact={...React,useState:init=>{open??=init;return [open,v=>{open=typeof v==='function'?v(open):v;}];},useId:()=> 'qa-period'};
const {PeriodDisclosure}=compile('app/period-disclosure.tsx',n=>n==='react'?fakeReact:n.endsWith('.css')?{}:require(n));
const disclosure=()=>PeriodDisclosure({hasSelection:selection,error,children:'Calendar'});
const toggle=()=>walk(disclosure()).find(n=>n.type==='button');
assert.equal(toggle().props['aria-expanded'],false);
selection=true;assert.equal(toggle().props['aria-expanded'],false,'Selecting a trip does not open the calendar');
assert.match(renderToStaticMarkup(disclosure()),/Изменить период/);
toggle().props.onClick();assert.equal(toggle().props['aria-expanded'],true);
selection=false;assert.equal(toggle().props['aria-expanded'],true,'Editing a range never changes disclosure state');
toggle().props.onClick();assert.equal(toggle().props['aria-expanded'],false);
error=true;assert.equal(toggle().props['aria-expanded'],false,'Only the explicit button opens the calendar');
assert.match(renderToStaticMarkup(disclosure()),/открой календарь кнопкой выше/);
open=undefined;selection=true;error=false;assert.equal(toggle().props['aria-expanded'],false,'A saved selection starts collapsed too');

const {clientStage,ClientStage}=compile('app/client-stage.tsx',require);
let stage=clientStage({kind:'flash',status:'offered'});
assert.match(stage[1],/Алекс готов выполнить татуировку/);assert.match(stage[1],/Выбери подходящий слот/);assert.match(stage[1],/После проверки оплаты Алекс подтвердит запись/);
assert.match(clientStage({kind:'flash',status:'offered',paid:true})[1],/Подтверждённая оплата сохраняется/);
assert.ok(!clientStage({kind:'flash',status:'offered',paid:true})[1].includes('прикрепи скриншот'));
assert.match(clientStage({kind:'flash',status:'review',hasSelected:true})[1],/Ты выбрал время/);
assert.match(clientStage({kind:'flash',status:'review'})[1],/он предложит время/);
assert.match(clientStage({kind:'custom',status:'ready',hasSlots:true})[1],/Ты утвердил эскиз, и Алекс отправил варианты/);
assert.match(clientStage({kind:'custom',status:'ready',hasSlots:false})[1],/Алекс пришлёт варианты/);
assert.match(clientStage({kind:'custom',status:'offered',hasProof:true})[1],/Алекс проверит оплату/);
assert.match(clientStage({kind:'flash',status:'booked',moving:true,hasSlots:true})[1],/подтверди перенос/);
for(const kind of ['flash','custom'])for(const status of ['submitted','offered','review','ready','booked','completed','frozen','closed']){
  const html=renderToStaticMarkup(React.createElement(ClientStage,{kind,status}));
  assert.match(html,/Что происходит с проектом/);assert.ok(!clientStage({kind,status})[0].endsWith('.'));
}
const flash=readFileSync('app/flash-client.tsx','utf8'),studio=readFileSync('app/studio.tsx','utf8');
assert.match(flash,/\{studio&&!hasBookedSession&&p.dateStart&&p.dateEnd&&<p>Удобный период:/,'Initial requested range is artist-only and hidden after the first booking');
assert.ok(flash.indexOf('<ClientStage kind="flash"')<flash.indexOf('<div className={\'project-columns\''),'Context precedes price and date selection');
assert.match(studio,/view==='project'&&<><ProjectProgress[^]*?<ClientStage kind="custom"/);
assert.match(studio,/\["Желаемые сроки",view==='artist-project'\?p.dates:''\]/,'Keep requested dates for the artist, not the client');
assert.match(studio,/\["Комментарий к срокам",view==='artist-project'\?p.timingNotes\|\|'':''\]/);

const model=compile('app/model.ts',require),zones=compile('app/body-zones.ts',require),intake=compile('app/intake.ts',n=>n==='./model'?model:n==='./body-zones'?zones:require(n));
let plans={Albany:[{start:'2027-01-12',end:'2027-01-15'}]},picked;
const travelReact={...React,useState:init=>[typeof init==='object'?plans:typeof init==='boolean'?true:init,()=>{}],useEffect:()=>{}};
const {TravelChoices}=compile('app/travel-ui.tsx',n=>n==='react'?travelReact:n==='./model'?model:n==='./intake'?intake:n==='./travel-plans'||n.endsWith('.css')?{}:require(n));
let travel=TravelChoices({city:'Albany',start:'',end:'',onChange:(...values)=>{picked=values;}});
assert.match(renderToStaticMarkup(travel),/Запланированные поездки Алекса в Олбани, NY/);
walk(travel).find(n=>n.type==='button').props.onClick();assert.deepEqual(picked,['2027-01-12','2027-01-15']);
travel=TravelChoices({city:'Albany',start:picked[0],end:picked[1],onChange:()=>{}});
assert.equal(walk(travel).find(n=>n.type==='button').props['aria-pressed'],true,'The trip remains visibly selected without opening the calendar');

// Inspect all source-defined headings, including nested JSX and conditional labels.
function files(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(dir+'/'+e.name):[dir+'/'+e.name]);}
for(const file of files('app').filter(f=>f.endsWith('.tsx'))){
 const text=readFileSync(file,'utf8'),ast=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 function check(n){if(ts.isJsxText(n))assert.ok(!/[.。]\s*$/.test(n.text),file+': '+n.text);if(ts.isStringLiteral(n))assert.ok(!/[.。]$/.test(n.text),file+': '+n.text);ts.forEachChild(n,check);}
 function visit(n){if(ts.isJsxAttribute(n)&&n.name.getText(ast)==='title'&&n.initializer&&ts.isStringLiteral(n.initializer))assert.ok(!/[.。]$/.test(n.initializer.text),file+': modal title');if(ts.isJsxElement(n)&&/^h[1-6]$/.test(n.openingElement.tagName.getText(ast)))check(n);else ts.forEachChild(n,visit);}visit(ast);
}
const css=readFileSync('app/globals.css','utf8');assert.match(css,/\.screenshot-success\{opacity:1;transition:opacity \.4s ease\}/);assert.match(css,/\.screenshot-success.is-leaving\{opacity:0;pointer-events:none\}/);assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{\.screenshot-success\{transition:none\}\}/);
console.log('PASS: explicit-only calendar disclosure, selected trip retained, corrected city wording, artist-only requested range, stage context before choices, all source headings without trailing periods, and accessible screenshot fade styles.');
