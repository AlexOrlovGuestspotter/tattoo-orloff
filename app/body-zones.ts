export type BodySide='front'|'back';
export type BodyZone={id:string;label:string;placement:string;policy:'standard'|'coefficient'|'unavailable';path:string;mirror?:boolean};
// Preliminary geometry and policies. Alex will provide the final boundaries.
export function bodyZones(side:BodySide):BodyZone[]{
 const back=side==='back';
 const zones:BodyZone[]=[
  {id:'neck',label:'Шея',placement:'Neck',policy:'coefficient',path:'M164 82H196L199 106H161Z'},
  {id:'torso-upper',label:back?'Верх спины':'Грудь',placement:'Back / torso',policy:'coefficient',path:'M149 107L161 102H199L211 107L215 165L209 191H151L145 165Z'},
  {id:'torso-lower',label:back?'Низ спины':'Живот',placement:'Back / torso',policy:'coefficient',path:'M151 191H209L205 205L210 281H150L155 205Z'},
  {id:'ribs-r',label:back?'Левый бок / рёбра':'Правый бок / рёбра',placement:'Side / ribs',policy:'coefficient',path:'M145 165L157 173L162 218L155 258L149 278L150 209Z'},
  {id:'ribs-l',label:back?'Правый бок / рёбра':'Левый бок / рёбра',placement:'Side / ribs',policy:'coefficient',path:'M145 165L157 173L162 218L155 258L149 278L150 209Z',mirror:true},
 ];
 for(const mirror of [false,true]){
  const suffix=mirror?'l':'r';const limb=mirror!==back?'Левая':'Правая';const neuter=mirror!==back?'Левое':'Правое';const masc=mirror!==back?'Левый':'Правый';
  const add=(id:string,label:string,placement:string,policy:BodyZone['policy'],path:string)=>zones.push({id:id+'-'+suffix,label,placement,policy,path,mirror});
  add('shoulder',neuter+' плечо','Shoulder','standard','M149 107Q125 99 115 119L110 137L135 147L148 129Z');
  add('arm',neuter+' плечо снаружи','Outer upper arm','standard','M110 139L132 150L125 181L101 184Z');
  if(!back)add('bicep','Внутренняя сторона бицепса — '+(mirror?'слева':'справа'),'Inner bicep','coefficient','M136 146L146 137L144 163L134 188L125 181Z');
  add('elbow',masc+' локоть / сгиб','', 'unavailable','M100 186L126 184L131 202L123 211L98 205Z');
  add('forearm',neuter+' предплечье','Forearm','standard','M98 208L122 215L111 264L98 289L83 284L90 246Z');
  add('wrist','Сгиб запястья — '+(mirror?'слева':'справа'),'','unavailable','M82 285L98 291L95 301L79 296Z');
  add('hand',limb+' кисть и пальцы','','unavailable','M78 298L95 303L95 325L84 343Q78 347 76 337L69 332L72 312Z');
  add('thigh',neuter+' бедро','Thigh','standard','M151 284L177 298L176 348L169 409L140 409L139 347L142 307Z');
  add('knee',neuter+(back?' колено / сгиб':' колено'),'','unavailable','M140 412H169L166 438L139 440Z');
  add('calf',(back?limb+' икра':limb+' голень'),'Calf / shin','standard','M139 443L165 442L168 484L161 535L158 547H139L136 499Z');
  add('foot',limb+' стопа','','unavailable','M138 550H158L168 561L170 571L130 573L128 565Z');
 }
 zones.push({id:'intimate',label:'Интимная зона',placement:'',policy:'unavailable',path:'M153 282H207L204 303L180 328L156 303Z'});
 return zones;
}
export function findBodyZone(id?:string,side?:string){if(!id||(side!=='front'&&side!=='back'))return;return bodyZones(side).find(z=>z.id===id);}
