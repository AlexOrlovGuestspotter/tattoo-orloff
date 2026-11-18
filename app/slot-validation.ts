import {fitsStudioHours,localSessionTime,studioHoursError} from './model';

const completeTime=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
export function slotTimeIssue(value:string,duration:number,city:string){
  // Do not show an error while the artist is still choosing the date or time.
  if(!completeTime.test(value))return '';
  if(!/:[0-5]0$/.test(value))return 'Выбери минуты с шагом 10 минут.';
  const start=localSessionTime(value,city);
  if(!start)return 'Выбери существующую дату и время в часовом поясе студии.';
  if(!Number.isFinite(duration)||duration<10||duration>840)return 'Укажи длительность сеанса от 10 до 840 минут.';
  const end=new Date(Date.parse(start)+duration*60000).toISOString();
  return fitsStudioHours(start,end,city)?'':studioHoursError;
}
export const validSlotTime=(value:string,duration:number,city:string)=>completeTime.test(value)&&!slotTimeIssue(value,duration,city);
