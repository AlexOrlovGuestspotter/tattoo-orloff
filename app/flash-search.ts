import terms from './flash-search-keywords.json';
import {availableFlashCatalog,type FlashDesign} from './flash-data';

// Association strengths are editorial relevance, not confidence/probability.
// Keys are persistent IDs: gallery moves and renumbering cannot move the tags.
export const flashSearchKeywords=terms as Record<string,Record<string,number>>;
const singular=(word:string)=>{
  const irregular:Record<string,string>={leaves:'leaf',berries:'berry',children:'child',men:'man',feet:'foot',mice:'mouse',geese:'goose'};
  if(irregular[word])return irregular[word];
  if(word.length>4&&word.endsWith('ies'))return word.slice(0,-3)+'y';
  if(word.length>4&&/(ches|shes|sses|xes)$/.test(word))return word.slice(0,-2);
  if(word.length>3&&word.endsWith('s')&&!/(ss|us|is)$/.test(word))return word.slice(0,-1);
  return word;
};
const words=(value:string)=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  .replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim().split(/\s+/)
  .filter(token=>token&&!['the','a','an','and','of'].includes(token)).map(singular);
type Field={tokens:string[];phrase:string;weight:number};
const field=(text:string,weight:number):Field=>{const tokens=words(text);return {tokens,phrase:tokens.join(' '),weight};};
const titleCounts=new Map<string,number>();
for(const design of availableFlashCatalog)titleCounts.set(design.title,(titleCounts.get(design.title)||0)+1);
const index=new Map(availableFlashCatalog.map(design=>[design.id,[
  // A shared set title must not outrank the actual depicted subject: a beetle
  // is more relevant to "bug" than a fox merely belonging to the Bugs set.
  field(design.title,(titleCounts.get(design.title)||0)>1?80:110),
  field(design.collection.replace(/-/g,' '),85),
  ...Object.entries(flashSearchKeywords[design.id]||{}).map(([term,weight])=>field(term,weight)),
]]));

function oneEditAway(a:string,b:string){
  if(Math.abs(a.length-b.length)>1)return false;
  let i=0,j=0,edits=0;
  while(i<a.length&&j<b.length){
    if(a[i]===b[j]){i++;j++;continue;}
    if(++edits>1)return false;
    if(a.length>=b.length)i++;
    if(b.length>=a.length)j++;
  }
  return edits+(a.length-i)+(b.length-j)<=1;
}
function score(fields:Field[],query:string[],mode:'exact'|'prefix'|'fuzzy'){
  const phrase=query.join(' ');
  const matches=query.map(token=>{
    let best=0;
    for(const f of fields)for(const word of f.tokens){
      let quality=word===token?1:0;
      if(!quality&&mode==='prefix'&&token.length>=3&&word.startsWith(token)&&token.length/word.length>=.5)quality=.65;
      if(!quality&&mode==='fuzzy'&&token.length>=4&&word.length>=4&&oneEditAway(token,word))quality=.45;
      best=Math.max(best,f.weight*quality);
    }
    return best;
  });
  // All query words must match; a generic word must not hide an unrelated one.
  if(matches.some(value=>!value))return 0;
  const exactPhrase=Math.max(0,...fields.filter(f=>f.phrase===phrase).map(f=>f.weight));
  return matches.reduce((sum,n)=>sum+n,0)/matches.length+exactPhrase+(fields[0].phrase===phrase?40:0);
}

export function rankFlashDesigns(query:string,designs:readonly FlashDesign[]=availableFlashCatalog){
  const raw=query.trim().slice(0,120);
  if(!raw)return designs.map(design=>({design,score:0}));
  // Only the visible permanent number is searchable, never an old catalog ID.
  const numberMatch=/^plants\s+2$/i.test(raw)?null:raw.match(/(?:^|\s)(?:#|№|no\.?\s*)?(\d{1,3})(?=\s|$)/i);
  const number=numberMatch?Number(numberMatch[1]):undefined;
  const text=numberMatch?raw.replace(numberMatch[0],' '):raw;
  const queryWords=words(text);
  const candidates=number===undefined?designs:designs.filter(d=>d.design_number===number);
  if(!queryWords.length)return number===undefined?[]:candidates.map(design=>({design,score:300}));
  // Exact terms always win. Prefix/one-character typo matching is a fallback,
  // so "cat" cannot pull in every cartoon and "moth" cannot match "mother".
  for(const mode of ['exact','prefix','fuzzy'] as const){
    const results=candidates.map((design,position)=>({design,position,score:score(index.get(design.id)||[],queryWords,mode)}))
      .filter(result=>result.score>0).sort((a,b)=>b.score-a.score||a.position-b.position);
    if(results.length)return results.map(({design,score})=>({design,score}));
  }
  return [];
}

export const searchFlashDesigns=(query:string,designs:readonly FlashDesign[]=availableFlashCatalog)=>rankFlashDesigns(query,designs).map(result=>result.design);
