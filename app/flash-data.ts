import catalog from './flash-catalog.json';
import {findBodyZone, type BodySide} from './body-zones';

export type FlashDesign = (typeof catalog)[number];
export const flashCatalog = catalog;
export const flashTiers: Record<string,string> = {
  'simple-3':'Simple · 3″','medium-3':'Medium · 3″','medium-4':'Medium · от 4″',
  'complex-4':'Complex · от 4″','complex-4-5':'Complex · 4½–5″',
  'complex-5':'Complex · от 5″','complex-6':'Complex · от 6″','complex-7':'Complex from Seven',
};
export function flashQuote(design:FlashDesign,size:number,region:string,side:BodySide){
  if(design.price_usd===null||design.size_inches===null)return null;
  const zone=findBodyZone(region,side);
  const extra=design.size_rule==='maximum'?0:Math.max(0,size-design.size_inches)*100;
  const area=zone?.policy==='coefficient'?(design.price_usd>=500?100:50):0;
  return design.price_usd+extra+area;
}
export const flashDeposit=(total:number)=>total>800?150:100;
export const flashStatus={
  quote:'Нужна оценка',deposit:'Ожидается депозит',review:'Проверка депозита',
  dates:'Подбор даты',offered:'Даты предложены',booked:'Запись подтверждена',
} as const;
export type FlashBooking={
  id:string; designId:string; name:string; email:string; city:string; size:number;
  region:string; side:BodySide; detail:string; motif:string; mark?:string;
  total:number|null; deposit:number|null; proof?:string;
  status:keyof typeof flashStatus; slots:string[]; address?:string;
  duration?:number; appointment?:string; updated:string;
};
