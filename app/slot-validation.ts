import {fitsStudioHours,localSessionTime,studioDay,studioHoursError,validDay} from './model';

const completeTime=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
export const pastSlotError='Это время уже прошло. Выбери будущую дату и время.';
export function slotTimeIssue(value:string,duration:number,city:string,now=Date.now(),allowPast=false){
  const day=value.split('T')[0];
  if(!allowPast&&validDay(day)&&day<studioDay(new Date(now),city))return pastSlotError;
  // Do not show an error while the artist is still choosing the date or time.
  if(!completeTime.test(value))return '';
  if(!/:[0-5]0$/.test(value))return 'Выбери минуты с шагом 10 минут.';
  const start=localSessionTime(value,city);
  if(!start)return 'Выбери существующую дату и время в часовом поясе студии.';
  if(!allowPast&&Date.parse(start)<=now)return pastSlotError;
  if(!Number.isFinite(duration)||duration<10||duration>840)return 'Укажи длительность сеанса от 10 до 840 минут.';
  const end=new Date(Date.parse(start)+duration*60000).toISOString();
  return fitsStudioHours(start,end,city)?'':studioHoursError;
}
export const validSlotTime=(value:string,duration:number,city:string,now=Date.now(),allowPast=false)=>completeTime.test(value)&&!slotTimeIssue(value,duration,city,now,allowPast);
