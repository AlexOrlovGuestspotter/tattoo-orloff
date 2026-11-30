import catalog from './flash-catalog.json';
import displayOrder from './flash-display-order.json';
import {findBodyZone, type BodySide} from './body-zones';

// Keep persistent catalog IDs and booking references separate from display numbering.
const displayNumbers=new Map(displayOrder.map((number,index)=>[number,index+1]));
export const flashCatalog=catalog.map(design=>({...design,
  design_number:displayNumbers.get(design.catalog_number)??design.design_number??design.catalog_number,
}));
export type FlashDesign = (typeof flashCatalog)[number];
// Gallery placement is independent of the permanent design numbers.
const galleryPosition=(design:FlashDesign)=>design.design_number<=26?design.design_number+37:design.design_number<=63?design.design_number-26:design.design_number;
export const availableFlashCatalog=flashCatalog.filter(design=>!design.retired)
  .sort((a,b)=>galleryPosition(a)-galleryPosition(b));
export const flashDesignLabel=(design:FlashDesign)=>design.title+' №'+(design.design_number??design.catalog_number);
export const requiresFlashSelection=(design:FlashDesign)=>design.id==='adventure-time-set';
export function flashSizeBounds(design:FlashDesign){
  return {min:design.min_inches,max:design.max_inches};
}
export const flashTiers: Record<string,string> = {
  'simple-3':'Simple · 3″','medium-3':'Medium · 3″','medium-4':"Medium · from 4″",
  'complex-4':"Complex · from 4″",'complex-4-5':'Complex · 4½–5″',
  'complex-5':"Complex · from 5″",'complex-6':"Complex · from 6″",'complex-7':'Complex from Seven',
};
export function flashBreakdown(design:FlashDesign,size:number,region:string,side:BodySide){
  if(design.price_usd===null||design.size_inches===null)return null;
  const zone=findBodyZone(region,side);
  const extra=design.size_rule==='maximum'?0:Math.max(0,Math.max(3,size)-Math.max(3,design.size_inches))*100;
  const area=zone?.policy==='coefficient'?(design.price_usd+extra>=500?100:50):0;
  return {base:design.price_usd,extra,area,total:design.price_usd+extra+area};
}
export const flashQuote=(...args:Parameters<typeof flashBreakdown>)=>flashBreakdown(...args)?.total??null;
export const flashDeposit=(total:number)=>total>800?150:100;
export const flashStatus={
  proof_retry:"New payment screenshot needed",priced:"Offer sent",submitted:"New request",offered:"Choose a date",review:"Payment under review",
  expired:"Offer expired",ready:"Finding a date",booked:"Appointment booked",
  completed:"Appointment completed",frozen:"Project paused",closed:"Project closed",
  quote:"Quote needed",deposit:"Awaiting payment",dates:"Finding a date",
} as const;
export type FlashBooking={
  id:string; orderNumber?:string; designId:string; name:string; email:string; city:string; size:number;
  region:string; side:BodySide; detail:string; motif:string; mark?:string; photo?:string; selection?:string; dateStart?:string; dateEnd?:string;
  estimate?:number|null; total:number|null; deposit:number|null; proof?:string; paid?:boolean;
  status:keyof typeof flashStatus; slots:string[]; address?:string;
  duration?:number; appointment?:string; completedAt?:string; completionReopenedFor?:string; updated:string; expires?:string;
  selected?:string; accepted?:string; rejection?:string; created?:string;
  history?:import('./model').Project['history'];
  frozenAt?:string; waitSince?:string;
  move?:{expires?:string;city:string;from:string;to:string;feeDue:boolean;proof?:string;confirmed:boolean;slots?:string[];address?:string};
};
