import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import path from 'node:path';
const require=createRequire(import.meta.url),ts=require('typescript');
function load(file){
 if(file.endsWith('.json'))return JSON.parse(readFileSync(file,'utf8'));
 const exports={};
 const code=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 vm.runInNewContext(code,{exports,require(name){if(!name.startsWith('.'))throw Error(name);return load(path.join(path.dirname(file),name)+(name.endsWith('.json')?'':'.ts'));},Intl,Date,Number,Map,Set},{filename:file});
 return exports;
}
const {flashCatalog,availableFlashCatalog,flashSizeBounds,flashBreakdown,flashQuote,flashDeposit,flashDesignLabel}=load('app/flash-data.ts');
const rules=[[38,56,2,7,"Penn Dutch"],[57,59,1,3,"Abstraction"],[60,62,2,7,"Abstraction"],[63,63,3,8,"Floral design"],[64,64,2,6,"Koschei’s Hare"],[65,88,1,4,"Medallions"],[89,116,2,8,"Plants"],[117,122,2,8,"Ornaments"],[123,131,1,4,"Stamps"],[136,142,2,5,"Pyrex small"],[143,154,1,4,"Squares and birds"],[156,177,1,4,"Emblems"],[178,189,2,5,"Duna"],[190,190,2,4,"Mr. Twig"],[191,191,2,5,"Penn Dutch"],[192,192,2,5,"Bee"],[193,193,3,5,"Mentat"],[194,194,3,5,"Paul Atreides"],[195,195,3,5,"Fremen"],[196,196,3,5,"Dune"],[197,197,3,5,"The Frog Princess"],[199,201,3,7,"Mushrooms"],[202,202,4,6,"Forest Shedim"],[203,205,3,8,"Plants2"],[206,208,3,6,"Snakes"],[209,209,4,10,"Floral design"],[210,216,3,7,"Pyrex medium"],[217,217,4,6,"Jackalope"],[218,218,4,6,"Flowers carrier"],[219,226,4,6,"AdvTime Combinations"],[227,227,4.5,6.5,"Baba Yaga"],[228,228,4.5,6.5,"Dryad"],[229,229,4.5,6.5,"Firefly Boy"],[230,230,4.5,6.5,"Kikimora"],[231,231,4,6,"Mother Poppy&Daughter"],[232,232,5,8,"Huldra"],[233,233,5,8,"Queen of the Night"],[234,234,5,8,"Shishigami"],[235,235,5,8,"Koschei the Deathless"],[236,236,5,8,"Satyr Warlock"],[237,237,5,8,"Bulbous Girl"],[238,239,5,8,"Mothman"],[240,240,6,8,"Elena and the Grey Wolf"],[241,241,6,8,"Zmey Gorynych"],[242,245,7,12,"Floral design"]];
assert.equal(flashCatalog.length,246);assert.equal(availableFlashCatalog.length,240);
assert.equal(new Set(flashCatalog.map(d=>d.id)).size,flashCatalog.length);
assert.equal(new Set(flashCatalog.map(d=>d.catalog_number)).size,flashCatalog.length);
assert.deepEqual(flashCatalog.filter(d=>d.retired).map(d=>d.catalog_number),[103,132,133,134,135,198]);
const expectedOrder=[57,58,59,60,61,62,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,191,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,104,105,106,107,108,109,110,111,112,113,114,115,116,117,118,119,120,121,122,123,124,125,126,127,128,129,130,131,143,144,145,146,147,148,149,150,151,152,153,154,155,219,220,221,222,223,224,225,226,156,157,158,159,160,161,162,163,164,165,166,167,168,169,170,171,172,173,174,175,176,177,136,137,138,139,140,141,142,210,211,212,213,214,215,216,178,179,180,181,182,183,184,185,186,187,188,189,196,193,194,195,217,64,246,197,206,207,208,203,204,205,199,200,201,218,192,202,190,237,234,232,241,235,227,236,240,228,233,229,230,231,238,239,63,209,242,243,244,245];
const galleryOrder=[...expectedOrder.slice(26,63),...expectedOrder.slice(0,26),...expectedOrder.slice(63)];
assert.deepEqual(availableFlashCatalog.map(d=>d.catalog_number),galleryOrder);
assert.deepEqual(availableFlashCatalog.map(d=>d.design_number),galleryOrder.map(n=>expectedOrder.indexOf(n)+1));
assert.deepEqual([...availableFlashCatalog].sort((a,b)=>a.design_number-b.design_number).map(d=>d.catalog_number),expectedOrder);
assert.equal(new Set(availableFlashCatalog.map(d=>d.id)).size,240);
const rawCatalog=load('app/flash-catalog.json');
for(const d of flashCatalog){
 const {design_number:displayNumber,...settings}=d;
 const {design_number:oldNumber,...originalSettings}=rawCatalog.find(x=>x.id===d.id);
 assert.deepEqual(settings,originalSettings,d.id+' settings unchanged');
 if(!d.retired)assert.equal(flashDesignLabel(d),d.title+' №'+d.design_number);
}
for(const d of flashCatalog){
 assert.ok(existsSync('public'+d.png),d.id+' image');
 const b=flashSizeBounds(d);
 assert.ok(b.min>=1&&b.max<=12&&b.min<=b.max,d.id);
 assert.ok(d.title&&flashDesignLabel(d).includes('№'));
 if(d.collection==='bugs'){assert.equal(b.min,1);assert.equal(b.max,4);}
 else {
  const r=rules.find(([a,z])=>d.catalog_number>=a&&d.catalog_number<=z);
  if(r){assert.equal(b.min,r[2],d.id);assert.equal(b.max,r[3],d.id);}
 }
 if(b.min<3)for(let size=b.min;size<=3;size+=.5)assert.equal(flashQuote(d,size,'arm-r','front'),flashQuote(d,3,'arm-r','front'),d.id+' sub-3 price');
}
for(const n of [242,243,244,245]){
 const d=flashCatalog.find(d=>d.catalog_number===n),base=n===242?750:800;
 assert.equal(d.title,'Floral design');assert.equal(flashQuote(d,7,'arm-r','front'),base);
 assert.equal(flashQuote(d,7.5,'arm-r','front'),base+50);
 assert.equal(flashQuote(d,8,'arm-r','front'),base+100);
 assert.equal(flashQuote(d,12,'arm-r','front'),base+500);
}
for(const id of ['bugs-27','pennsylvania-dutch-01']){
 const d=flashCatalog.find(d=>d.id===id);assert.equal(flashQuote(d,4,'arm-r','front'),450);
}
assert.equal(flashDeposit(800),100);assert.equal(flashDeposit(801),150);
const zones=load('app/body-zones.ts').bodyZones('front');
const hard=zones.find(z=>z.policy==='coefficient');
assert.ok(hard);
const pike=flashCatalog.find(d=>d.id==='the-magic-pike');
assert.equal(pike.title,'The Magic Pike');assert.equal(pike.catalog_number,246);
assert.equal(pike.min_inches,5);assert.equal(pike.max_inches,7);
assert.ok(availableFlashCatalog.includes(pike));
for(const [size,price] of [[5,600],[5.5,650],[6,700],[6.5,750],[7,800]]){
 assert.equal(flashQuote(pike,size,'arm-r','front'),price);
 assert.equal(flashQuote(pike,size,hard.id,'front'),price+100);
}
for(const n of [38,191,227,242]){
 const d=flashCatalog.find(d=>d.catalog_number===n),size=Math.max(3,d.min_inches);
 const ordinary=flashQuote(d,size,'arm-r','front');
 assert.equal(flashBreakdown(d,size,hard.id,'front').area,ordinary>=500?100:50);
}
const floral209=flashCatalog.find(d=>d.catalog_number===209);
assert.equal(flashQuote(floral209,9,'arm-r','front'),950);
assert.equal(flashQuote(floral209,9,hard.id,'front'),1050);
assert.equal(flashQuote(floral209,4,'arm-r','front'),450);
assert.equal(flashQuote(floral209,4,hard.id,'front'),500);
assert.equal(flashQuote(floral209,4.5,'arm-r','front'),500);
assert.equal(flashQuote(floral209,4.5,hard.id,'front'),600);
for(const d of availableFlashCatalog){
 for(let size=d.min_inches;size<=d.max_inches;size+=.5){
  const ordinary=flashQuote(d,size,'arm-r','front'),complex=flashBreakdown(d,size,hard.id,'front');
  if(ordinary===null){assert.equal(complex,null);continue;}
  assert.equal(complex.area,ordinary>=500?100:50,d.id+' threshold at '+size);
  assert.equal(complex.total,ordinary+complex.area,d.id+' total at '+size);
 }
}
const adventure=flashCatalog.find(d=>d.catalog_number===155);
assert.equal(adventure.design_number,142);assert.equal(adventure.kind,'choose_many');
assert.equal(adventure.min_inches,2);assert.equal(adventure.max_inches,5);
for(const [size,price] of [[2,350],[2.5,350],[3,350],[3.5,400],[4,450],[5,550]])assert.equal(flashQuote(adventure,size,'arm-r','front'),price);
assert.ok(readFileSync('app/api/flash/route.ts','utf8').includes('d.id===b.designId&&!d.retired'));
console.log('PASS: Bugs 27-63 first, unchanged design numbers 1-26 next, Medallions 64 onward unchanged; all 240 IDs, titles, pricing, bounds, deposits and images preserved.');
