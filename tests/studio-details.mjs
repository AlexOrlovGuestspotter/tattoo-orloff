import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('typescript'),React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
function compile(file,imports,globals={}){
  const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:imports,Date,Intl,Map,Set,...globals});return exports;
}
const model=compile('app/model.ts',require),zones=compile('app/body-zones.ts',require);
const {PlacementPreview}=compile('app/placement-preview.tsx',n=>n==='./body-zones'?zones:require(n));
const asset={id:'qa-image',name:'placement.png',type:'image/png',size:100};
let html=renderToStaticMarkup(React.createElement(PlacementPreview,{region:'arm-l',side:'front',detail:'Левое плечо снаружи · спереди',body:asset}));
assert.match(html,/Пожелания по расположению/);assert.match(html,/Левое плечо снаружи/);assert.match(html,/placement-silhouette/);
assert.equal((html.match(/data-selected="true"/g)||[]).length,1);
const path=html.match(/<path[^>]*data-selected="true"[^>]*>/)?.[0];assert.match(path,/transform="translate\(360 0\) scale\(-1 1\)"/);assert.ok(path.includes(zones.findBodyZone('arm-l','front').path));
assert.match(html,/fill="#f36736"/);assert.match(html,/src="\/api\/assets\?id=qa-image"/);assert.match(html,/target="_blank"/);assert.ok(!html.includes('role="button"'),'The diagram is read-only');
html=renderToStaticMarkup(React.createElement(PlacementPreview,{region:'arm-r',side:'back'}));assert.match(html,/вид сзади/);assert.equal((html.match(/data-selected="true"/g)||[]).length,1);
assert.ok(!html.includes('client-placement-image'));
assert.equal(renderToStaticMarkup(React.createElement(PlacementPreview,{})),'','Do not invent a location in legacy orders');
html=renderToStaticMarkup(React.createElement(PlacementPreview,{detail:'Old placement description',body:asset}));assert.match(html,/Old placement description/);assert.match(html,/qa-image/);assert.ok(!html.includes('placement-silhouette'));

assert.equal(model.statuses.submitted,'Новый запрос');
assert.equal(model.statuses.submitted,readFileSync('app/flash-data.ts','utf8').match(/submitted:'([^']+)'/)[1]);
const week=7*86400000;
assert.equal(model.rescheduleFeeDue(week-1),true);assert.equal(model.rescheduleFeeDue(week),true);assert.equal(model.rescheduleFeeDue(week+1),false);assert.equal(model.rescheduleFeeDue(8*86400000),false);
assert.match(model.rules.booking,/Перенос более чем за 7 дней бесплатный/);assert.match(model.rules.booking,/Перенос за 7 дней или меньше стоит \$100/);
for(const file of ['app/studio.tsx','app/flash-client.tsx','app/api/workspace/route.ts','app/api/flash/route.ts'])assert.match(readFileSync(file,'utf8'),/rescheduleFeeDue\(/,file);
const studio=readFileSync('app/studio.tsx','utf8');
assert.match(studio,/view==='artist-project'&&<PlacementPreview region=\{p.bodyRegion\} side=\{p.bodySide\} detail=\{p.placementDetail\} body=\{p.body\}/);
assert.ok(studio.includes("{view==='project'&&<button className=\"text-link\" onClick={()=>setModal('rules')}>Процесс и условия"));
assert.match(studio,/min="50" max="100000" step="50" value=\{previouslyPaid\?150:offer.fee/);
assert.ok(studio.includes("p.body&&view!=='artist-project'?[p.body]:[]"),'Do not duplicate the original placement image among references in the artist view');
assert.ok(!model.rules.booking.includes('Перенос не менее чем'));
assert.ok(!readFileSync('app/flash-client.tsx','utf8').includes('Перенос не менее чем'));

let ref,cleanup,mounted=false,now=0,serial=0;
const timers=new Map();
const window={setTimeout:(run,delay)=>{const id=++serial;timers.set(id,{run,at:now+delay});return id;},clearTimeout:id=>timers.delete(id)};
const fakeReact={...React,useRef:value=>ref??={current:value},useEffect:run=>{if(!mounted){cleanup=run();mounted=true;}}};
const {ScreenshotSuccess}=compile('app/upload-feedback.tsx',n=>n==='react'?fakeReact:require(n),{window});
let first=0,latest=0;
const props={children:'Uploaded',onClose:()=>first++};
ScreenshotSuccess(props);assert.equal(timers.size,1);assert.equal([...timers.values()][0].at,10000);
now=5000;ScreenshotSuccess({...props,onClose:()=>latest++});assert.equal(timers.size,1);assert.equal([...timers.values()][0].at,10000,'Polling/rerenders must not restart the ten-second timer');
now=9999;assert.equal(first+latest,0);
now=10000;for(const [id,timer] of timers)if(timer.at<=now){timers.delete(id);timer.run();}
assert.equal(first,0);assert.equal(latest,1,'Use the latest dismissal callback');cleanup();
ref=undefined;mounted=false;now=0;timers.clear();
const tree=ScreenshotSuccess(props);tree.props.children[2].props.onClick();cleanup();assert.equal(first,1);assert.equal(timers.size,0,'Manual dismissal/unmount clears the timer');
console.log('PASS: shared new-request status, client-only process link, readonly selected body geometry and original placement image, $50 spinner alignment, exact seven-day reschedule boundary, and ten-second screenshot toast with stable timer and cleanup.');
