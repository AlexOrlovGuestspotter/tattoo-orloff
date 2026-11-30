import assert from 'node:assert/strict';
import{readFileSync,readdirSync}from'node:fs';import{createRequire}from'node:module';import vm from'node:vm';import path from'node:path';
const root=process.cwd(),require=createRequire(root+'/package.json'),ts=require('typescript'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
function files(d){return readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(d,e.name)):[path.join(d,e.name)]);}
for(const f of files(root+'/app').filter(f=>/\.(tsx?|json)$/.test(f)&&!f.endsWith('legacy-english.ts'))){const source=readFileSync(f,'utf8'),sf=ts.createSourceFile(f,source,ts.ScriptTarget.Latest,true);assert.ok(!source.includes('ru-RU'),f);assert.ok(!/lang=["']ru["']/.test(source),f);function walk(n){if((ts.isStringLiteral(n)||ts.isJsxText(n)||ts.isTemplateHead(n)||ts.isTemplateMiddle(n)||ts.isTemplateTail(n)||ts.isNoSubstitutionTemplateLiteral(n))&&/[\u0400-\u04ff]/.test(n.text)){assert.ok(f.endsWith('/model.ts')&&ts.isPropertyAssignment(n.parent)&&n.parent.name===n,'Untranslated UI copy: '+f+' '+n.text);}ts.forEachChild(n,walk);}walk(sf);}
const cache=new Map();function load(file){if(cache.has(file))return cache.get(file);const exports={};cache.set(file,exports);vm.runInNewContext(ts.transpileModule(readFileSync(root+'/'+file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:n=>n.startsWith('.')?load(path.join(path.dirname(file),n)+(n.endsWith('.tsx')?'':'.ts')):require(n),Date,Intl,Map,Set});return exports;}
const legacy=load('app/legacy-english.ts'),model=load('app/model.ts');
assert.equal(legacy.englishSystemText('Скриншот Venmo отправлен'),'Payment under review');assert.equal(legacy.englishHistoryText('Я хочу татуировку на руке'),'Я хочу татуировку на руке');
for(const value of ['Запрошен раунд 1: add stars','Мастер подтвердил оплату разработки.','Алекс предложил даты для переноса.'])assert.doesNotMatch(legacy.englishHistoryText(value),/[\u0400-\u04ff]/);
assert.match(model.revisionChatText({kind:'revision',text:'Запрошен раунд 1: add stars'}),/Round requested: 2/);
assert.equal(model.statusLabel('Проверка депозита'),'Payment under review');assert.doesNotMatch(model.bookingConfirmation({start:'2030-02-01T18:00:00Z',end:'2030-02-01T20:00:00Z',city:'Boston',address:'QA Studio, 314 W 2nd St'}),/[\u0400-\u04ff]/);
assert.match(model.bookingConfirmation({start:'2030-02-01T18:00:00Z',end:'2030-02-01T20:00:00Z',city:'Boston'}),/Time: from 1\s*pm to 3\s*pm/);
const {ClientStage}=load('app/client-stage.tsx');for(const kind of ['flash','custom'])for(const status of Object.keys(model.statuses)){const html=renderToStaticMarkup(React.createElement(ClientStage,{kind,status}));assert.doesNotMatch(html,/[\u0400-\u04ff]/);}
console.log('PASS English-only application copy, dates, statuses, all client stages and historical system messages; user content preserved');

