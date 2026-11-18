import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import path from 'node:path';
const require=createRequire(import.meta.url),ts=require('typescript'),cache=new Map();
function load(file){
 if(cache.has(file))return cache.get(file);
 if(file.endsWith('.json'))return JSON.parse(readFileSync(file,'utf8'));
 const exports={};cache.set(file,exports);
 const code=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 vm.runInNewContext(code,{exports,require(name){if(!name.startsWith('.'))throw Error(name);return load(path.join(path.dirname(file),name)+(name.endsWith('.json')?'':'.ts'));},Intl,Date,Number,Map,Set},{filename:file});
 return exports;
}
const {availableFlashCatalog:catalog,flashCatalog}=load('app/flash-data.ts');
const {searchFlashDesigns:search,rankFlashDesigns:rank,flashSearchKeywords:terms}=load('app/flash-search.ts');
const numbers=q=>Array.from(search(q),d=>d.design_number);
const includes=(q,...ns)=>ns.forEach(n=>assert.ok(numbers(q).includes(n),q+' includes '+n));
assert.equal(Object.keys(terms).length,240);
for(const d of catalog){
 const entries=Object.entries(terms[d.id]||{});
 assert.ok(entries.length>=5&&entries.length<=25,d.id+' keyword coverage');
 for(const [term,weight] of entries){assert.match(term,/^[a-z0-9 ,'-]+$/);assert.ok(weight>0&&weight<=100);}
 assert.equal(numbers('#'+d.design_number)[0],d.design_number);
 assert.equal(search('#'+d.design_number).length,1);
}
assert.deepEqual(Array.from(search(''),d=>d.id),Array.from(catalog,d=>d.id));
assert.deepEqual(Array.from(search('   '),d=>d.id),Array.from(catalog,d=>d.id));
assert.ok([12,124,206].includes(numbers('frog')[0]));
includes('frog',12,124,206);
assert.ok(rank('frog').find(d=>d.design.design_number===12).score>rank('amphibian').find(d=>d.design.design_number===12).score);
assert.ok(rank('frog').find(d=>d.design.design_number===12).score>rank('toad').find(d=>d.design.design_number===12).score);
includes('circle',1,2,3,4,5,6,64,87);
includes('yin-yang',1,2,3);
includes('petroglyph',4,5,6);
includes('snail',11);includes('mollusk',11);includes('gastropod',11);
for(const q of ['Pennsylvania Deutsch','Pennsylvania Dutch','Penn Dutch','Penn Deutsch','Pennsylvania German'])assert.deepEqual(numbers(q),Array.from({length:20},(_,i)=>i+7));
includes('moth',28,36,38,51,61,233,234);
assert.ok(!numbers('butterfly').includes(28));
assert.ok(!numbers('moth').includes(232),'moth is not mother');
assert.ok(!numbers('cat').includes(143),'cat is not cartoon');
assert.ok(rank('bug').find(d=>d.design.design_number===29).score>rank('bug').find(d=>d.design.design_number===27).score,'depicted beetle outranks fox in Bugs set');
assert.equal(numbers('paper moth')[0],28);
assert.equal(numbers('twenty plume moth')[0],38);
assert.equal(numbers('tumbleweed')[0],108);
assert.equal(numbers('jellyfish')[0],213);
assert.equal(numbers('bionics')[0],215);
assert.equal(numbers('Mentat')[0],200);includes('Mentat',201,202);
assert.equal(numbers('Paul Atreides')[0],201);includes('Paul Atreides',200,202);
assert.equal(numbers('Fremen')[0],202);includes('Fremen',200,201);
includes('rabbit',44,123,203,204);
assert.equal(numbers('The Magic Pike')[0],205);
includes('fish',205);includes('magic fish',205);
assert.equal(numbers('Ice King')[0],146);includes('Ice King',142);
assert.equal(numbers('Lumpy Space Princess')[0],143);
includes('Adventure Times',142,143,144,145,146,147,148,149,150);
assert.equal(numbers('pansy')[0],23);
assert.equal(numbers('dragonfly')[0],21);
assert.equal(numbers('Princess Mononoke')[0],221);
assert.equal(numbers('Jewish folklore')[0],218);
assert.equal(numbers('chest tattoo').length,6);includes('khokhloma',235,236,237,238,239,240);
assert.deepEqual(numbers('plants 2'),[210,211,212]);
assert.deepEqual(numbers('Bugs #27'),[27]);
assert.deepEqual(numbers('Penn Dutch №7'),[7]);
assert.deepEqual(numbers('Floral design 236'),[236]);
assert.deepEqual(numbers('frog #27'),[]);
assert.deepEqual(numbers('999'),[]);
assert.deepEqual(numbers('unrelated refrigerator spaceship'),[]);
assert.deepEqual(numbers('frog spaceship'),[]);
assert.deepEqual(numbers('!!!'),[]);
assert.equal(numbers('firefy')[0],230,'one-letter typo fallback');
includes('rabbi',44,123,203,204);
includes('fro',12,124,206);
assert.deepEqual(numbers('FROGS'),numbers('frog'));
assert.deepEqual(numbers('BERRIES'),numbers('berry'));
const filtered=catalog.filter(d=>d.tier==='medium-3');
assert.ok(search('frog',filtered).every(d=>d.tier==='medium-3'));
assert.deepEqual(Array.from(search('frog',catalog.filter(d=>d.design_number===206)),d=>d.design_number),[206]);
assert.ok(search('frog',[]).length===0);
assert.ok(search('plant').every(d=>!d.retired));
assert.ok(flashCatalog.filter(d=>d.retired).every(d=>!terms[d.id]));
const client=readFileSync('app/flash-client.tsx','utf8');
assert.match(client,/type="search"/);assert.match(client,/aria-label="Clear search"/);assert.match(client,/aria-live="polite"/);
assert.ok(!client.includes('Search in English'),'unnecessary language instruction removed');
assert.ok(!client.includes('Best matches appear first'),'unnecessary ranking instruction removed');
assert.ok(!client.includes('flash-search-hint'),'removed hint leaves no dangling aria reference');
const css=readFileSync('app/flash.css','utf8');
assert.match(css,/\.flash-search\{[^}]*max-width:420px/);
assert.match(css,/\.flash-search-field input\{[^}]*height:44px/);
const queryCases=[
 ['forest spirit',8],['paper moth',1],['blackwork chest tattoo',6],['frog flowers',0],
 ['I want a frog tattoo',0],['I cannot upload my screenshot, please help',0],
 ['Where is my refund?',0],['My payment failed and I need help',0],
 ['Can you reschedule my appointment?',0],['I want to cancel my appointment #27',0],
 ['frog moon',0],['moon plant',4],['folk art flower',67],
 ['purple refrigerator from another galaxy',0],['asdfghjkl qwerty',0],
 ['<script>alert(1)</script>',0],['!!!',0],['🦋',0],['лягушка',0],
];
for(const [query,count] of queryCases){
 const found=search(query);
 if(count!==null)assert.equal(found.length,count,query);
 else assert.ok(found.length>0,query);
 assert.ok(new Set(found.map(d=>d.id)).size===found.length,query+' no duplicates');
}
assert.ok(search('x'.repeat(10000)).length===0,'very long input bounded safely');
console.log('Flash search: all 240 designs covered; weighted ranking, aliases, numbers, filters and gallery order passed.');
