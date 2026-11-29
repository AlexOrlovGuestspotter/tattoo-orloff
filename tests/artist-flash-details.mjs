import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('typescript'),React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
function compile(file,imports,extra=''){
 const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8')+extra,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:imports,Date,Intl,Map,Set});return exports;
}
const model=compile('app/model.ts',require),zones=compile('app/body-zones.ts',require);
const validation=compile('app/slot-validation.ts',n=>n==='./model'?model:require(n));
const ui=compile('app/project-ui.tsx',n=>n==='./model'?model:n==='./slot-validation'?validation:require(n));
const placement=compile('app/placement-preview.tsx',n=>n==='./body-zones'?zones:require(n));
const stage=compile('app/client-stage.tsx',require),noop=()=>null;
const imports=n=>{
 if(n==='./model')return model;
 if(n==='./body-zones')return zones;
 if(n==='./placement-preview')return placement;
 if(n==='./client-stage')return stage;
 if(n==='./session-format')return compile('app/session-format.ts',name=>name==='./model'?model:require(name));
 if(n==='./project-ui')return {...ui,ProjectChat:noop};
 if(n==='./flash-data')return {flashCatalog:[{id:'qa-design',title:'QA Flash',png:'/qa-design.png'}],flashQuote:()=>350,requiresFlashSelection:()=>false,flashStatus:{booked:'Сеанс забронирован',completed:'Сеанс завершён',review:'Проверка депозита',submitted:'Новый запрос'}};
 if(n==='./calendar-client')return {useSlotAvailability:()=>({slots:[],refresh:async()=>[]})};
 if(n==='./live-refresh')return {useLiveRefresh:()=>{}};
 if(n.startsWith('./'))return new Proxy({},{get:()=>noop});
 return require(n);
};
const {BookingCard}=compile('app/flash-client.tsx',imports,'\nexport {BookingCard};');
const booking={id:'qa',designId:'qa-design',name:'QA',email:'qa@example.invalid',city:'Boston',size:3,region:'arm-l',side:'front',detail:'Place toward the outer shoulder',motif:'',total:350,deposit:100,paid:true,status:'booked',slots:[],duration:120,appointment:'2030-02-01T18:00:00Z',address:'QA Studio — 314 W 2nd St',updated:'2030-01-01',accepted:'2030-01-01',photo:'qa-body-photo',mark:'qa-mark'};
const card=(studio,extra={})=>renderToStaticMarkup(React.createElement(BookingCard,{booking:{...booking,...extra},studio,calendar:[],onChange(){}}));
for(const status of ['booked','completed']){
 const artist=card(true,{status});
 assert.match(artist,/artist-booking-details/);assert.match(artist,/Подтверждённый сеанс/);
 assert.match(artist,/1 февр\. 2030 г\./);assert.match(artist,/1\s*pm/);assert.match(artist,/QA Studio, 314 W 2nd St/);
 assert.ok(!artist.includes('class="booked-info"'),'No green client confirmation panel in the artist card');
 assert.ok(!artist.includes('How to prepare for your tattoo session'));assert.ok(!artist.includes('Avoid alcohol'));assert.ok(!artist.includes('напиши Алексу'));
 assert.match(artist,/Депозит входит в стоимость · получен/);assert.match(artist,/\$250/,'Keep operational price/deposit/balance information');
 assert.match(artist,/placement-silhouette/);assert.equal((artist.match(/data-selected="true"/g)||[]).length,1);
 const selected=artist.match(/<path[^>]*data-selected="true"[^>]*>/)?.[0];assert.ok(selected.includes(zones.findBodyZone('arm-l','front').path));assert.match(selected,/fill="#f36736"/);assert.match(selected,/transform="translate\(360 0\) scale\(-1 1\)"/);
 assert.match(artist,/вид спереди/);assert.match(artist,/Place toward the outer shoulder/);
 assert.match(artist,/class="flash-placement-overview"/);assert.match(artist,/class="flash-placement-pair"/);
 assert.ok(artist.indexOf('placement-silhouette')<artist.indexOf('Итоговая стоимость'));
 assert.ok(artist.indexOf('class="flash-chosen-design"')<artist.indexOf('Итоговая стоимость'));
 assert.ok(artist.indexOf('class="flash-chosen-design"')<artist.indexOf('class="conversation"'),'Design and mannequin come before the conversation');
 assert.equal((artist.match(/<img[^>]*src="\/qa-design.png"/g)||[]).length,1,'The actual design is shown exactly once, not duplicated below the chat');
 assert.ok(!artist.includes('class="project-aside"'));assert.match(artist,/project-columns flash-artist-columns/);
 assert.match(artist,/qa-body-photo/);assert.match(artist,/qa-mark/,'Retain the original client photo and placement mark');
 const client=card(false,{status});assert.match(client,/class="booked-info"/);assert.match(client,/How to prepare for your tattoo session/);assert.match(client,/Avoid alcohol/);
 assert.ok(!client.includes('placement-silhouette'),'The added read-only mannequin is artist-only');
}
const back=card(true,{region:'arm-r',side:'back',status:'submitted',appointment:undefined,paid:false});assert.match(back,/вид сзади/);assert.equal((back.match(/data-selected="true"/g)||[]).length,1);
const selection=card(true,{selection:'qa-selected-characters'});assert.match(selection,/Выбранные персонажи/);assert.equal((selection.match(/<img[^>]*src="\/api\/assets\?id=qa-selected-characters"/g)||[]).length,1);assert.ok(!selection.includes('src="/qa-design.png"'),'Show the client’s actual selected characters rather than the full sheet');
const review=card(true,{status:'review',appointment:undefined,selected:booking.appointment,proof:'qa-proof',paid:false});assert.match(review,/Подтвердить получение депозита/);assert.ok(!review.includes('screenshot-receipt'));assert.ok(!review.includes('client-stage'));

const initialRange={dateStart:'2026-12-02',dateEnd:'2026-12-04'};
assert.match(card(true,{...initialRange,status:'submitted',appointment:undefined,paid:false}),/Удобный период/);
assert.ok(!card(false,{...initialRange,status:'submitted',appointment:undefined,paid:false}).includes('Удобный период'));
for(const feeDue of [true,false]){
 const moving=card(true,{...initialRange,move:{city:'Boston',from:'2027-02-21',to:'2027-03-06',feeDue,confirmed:!feeDue}});
 assert.ok(!moving.includes('Удобный период'),'Do not repeat the initial range during a reschedule');
 assert.match(moving,/Перенос сеанса/);assert.match(moving,/21 февр\. 2027 г\./);assert.match(moving,/6 мар\. 2027 г\./);
 assert.ok(!moving.includes('2027-02-21'));assert.ok(!moving.includes('2027-03-06'));
}
assert.ok(!card(true,{...initialRange}).includes('Удобный период'));
const offeredMove=card(true,{...initialRange,move:{city:'Boston',from:'2030-02-10',to:'2030-02-12',feeDue:false,confirmed:true,slots:['2030-02-10T18:00:00Z','2030-02-11T20:00:00Z']}});
assert.match(offeredMove,/Удобный для клиента период/);assert.match(offeredMove,/Предложенные даты/);
assert.equal((offeredMove.match(/Предложена дата:/g)||[]).length,2);
assert.match(offeredMove,/10 февр\. 2030 г\./);assert.match(offeredMove,/11 февр\. 2030 г\./);
assert.match(offeredMove,/1\s*pm/);assert.match(offeredMove,/3\s*pm/);assert.match(offeredMove,/Предложить новое время/);
assert.ok(!card(true,{...initialRange,status:'ready',appointment:undefined,history:[{id:'qa-booked',kind:'booking',text:'Booked earlier',created:'2026-11-29'}]}).includes('Удобный период'),'The initial range must not return after cancellation');

const studio=readFileSync('app/studio.tsx','utf8'),dashboard=readFileSync('app/artist-dashboard.tsx','utf8');
assert.match(dashboard,/<h1>Кабинет мастера<\/h1>/);assert.ok(!dashboard.includes('Моя студия'));
assert.match(studio,/const artistView=view==='artist'\|\|view==='artist-project'\|\|view==='artist-flash'/,'One shared header covers the list, Custom and Flash');
const header=studio.slice(studio.indexOf('return <><header'),studio.indexOf('</header>'));
assert.match(header,/\{artistView&&<div className="artist-header-actions"><strong className="artist-header-title">Кабинет мастера<\/strong>/);
assert.match(header,/>На сайт<\/button><\/div>/,'Keep the exit action');
assert.ok(!header.includes('>Кабинет мастера</button>'),'The header title must not become another public studio-entry button');
const css=readFileSync('app/globals.css','utf8');assert.match(css,/\.artist-booking-details\{[^}]*background:transparent/);assert.match(css,/\.artist-header-actions\{[^}]*margin-left:auto/);assert.match(css,/@media\(max-width:700px\)\{\.artist-header/);
const flashCss=readFileSync('app/flash.css','utf8');assert.match(flashCss,/\.flash-placement-pair\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);assert.match(flashCss,/@media\(max-width:700px\)\{[^\n]*\.flash-placement-pair\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/,'Keep two columns on narrow mobile screens');assert.match(flashCss,/\.flash-chosen-design img\{[^}]*object-fit:contain/,'Do not crop the original artwork');
console.log('PASS: artist header and booking details, unchanged client confirmation, front/back mannequin beside actual selected Flash in one top block, no duplicate image below chat, two-column mobile styles without cropping, retained photos/marks, pricing and deposit controls.');
