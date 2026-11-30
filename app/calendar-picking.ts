import {localSessionTime,studioDay,type Project} from './model';
import {slotTimeIssue,validSlotTime} from './slot-validation';

export const calendarBooking=(p:Project)=>!!p.appointment&&(['booked','completed'].includes(p.status)||p.flashStatus==="Payment under review");
export function calendarSlotIssue(value:string,duration:number,city:string,projects:Project[],excludeId='',now=Date.now()){
  const issue=slotTimeIssue(value,duration,city,now);
  if(issue)return issue;
  if(!validSlotTime(value,duration,city,now))return "Choose a date and time.";
  const start=Date.parse(localSessionTime(value,city)),end=start+duration*60000;
  if(start<=now)return "This time has already passed. Choose a future date.";
  for(const p of projects){
    if(p.id===excludeId||!calendarBooking(p))continue;
    const a=p.appointment!;
    if(a.city!==city&&studioDay(new Date(a.start),a.city)===value.slice(0,10))return "There is already a booking in another city on this date.";
    if(Date.parse(a.start)<end&&Date.parse(a.end)>start)return "This appointment overlaps another booking. Choose a different time.";
  }
  return '';
}
export function addCalendarOffer(slots:string[],value:string){
  if(slots.includes(value))return {slots,error:"This time has already been added to the offer."};
  const empty=slots.findIndex(s=>!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s));
  if(empty>=0)return {slots:slots.map((s,i)=>i===empty?value:s),error:''};
  if(slots.length>=3)return {slots,error:"Three options have already been added. Remove or change one."};
  return {slots:[...slots,value],error:''};
}
export function removeOfferSlot(slots:string[],index:number){
  if(!Number.isInteger(index)||index<0||index>=slots.length)return slots;
  const remaining=slots.filter((_,i)=>i!==index);
  return remaining.length?remaining:[''];
}
