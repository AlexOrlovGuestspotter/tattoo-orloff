import {localSessionTime,studioDay,type Project} from './model';
import {slotTimeIssue,validSlotTime} from './slot-validation';

export const calendarBooking=(p:Project)=>!!p.appointment&&(['booked','completed'].includes(p.status)||p.flashStatus==='Проверка депозита');
export function calendarSlotIssue(value:string,duration:number,city:string,projects:Project[],excludeId='',now=Date.now()){
  const issue=slotTimeIssue(value,duration,city,now);
  if(issue)return issue;
  if(!validSlotTime(value,duration,city,now))return 'Выбери дату и время.';
  const start=Date.parse(localSessionTime(value,city)),end=start+duration*60000;
  if(start<=now)return 'Это время уже прошло. Выбери будущую дату.';
  for(const p of projects){
    if(p.id===excludeId||!calendarBooking(p))continue;
    const a=p.appointment!;
    if(a.city!==city&&studioDay(new Date(a.start),a.city)===value.slice(0,10))return 'На эту дату уже есть запись в другом городе.';
    if(Date.parse(a.start)<end&&Date.parse(a.end)>start)return 'Сеанс пересекается с другой записью. Выбери другое время.';
  }
  return '';
}
export function addCalendarOffer(slots:string[],value:string){
  if(slots.includes(value))return {slots,error:'Это время уже добавлено в предложение.'};
  const empty=slots.findIndex(s=>!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s));
  if(empty>=0)return {slots:slots.map((s,i)=>i===empty?value:s),error:''};
  if(slots.length>=3)return {slots,error:'Уже добавлены три варианта. Удали или измени один из них.'};
  return {slots:[...slots,value],error:''};
}
export function removeOfferSlot(slots:string[],index:number){
  if(!Number.isInteger(index)||index<0||index>=slots.length)return slots;
  const remaining=slots.filter((_,i)=>i!==index);
  return remaining.length?remaining:[''];
}
