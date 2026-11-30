import {fitsStudioHours,localSessionTime,studioDay,studioHoursError,validDay} from './model';

const completeTime=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
export const pastSlotError="This time has already passed. Choose a future date and time.";
export function slotTimeIssue(value:string,duration:number,city:string,now=Date.now(),allowPast=false){
  const day=value.split('T')[0];
  if(!allowPast&&validDay(day)&&day<studioDay(new Date(now),city))return pastSlotError;
  // Do not show an error while the artist is still choosing the date or time.
  if(!completeTime.test(value))return '';
  if(!/:[0-5]0$/.test(value))return "Choose minutes in 10-minute increments.";
  const start=localSessionTime(value,city);
  if(!start)return "Choose a valid date and time in the studio's time zone.";
  if(!allowPast&&Date.parse(start)<=now)return pastSlotError;
  if(!Number.isFinite(duration)||duration<10||duration>840)return "Enter an appointment duration from 10 to 840 minutes.";
  const end=new Date(Date.parse(start)+duration*60000).toISOString();
  return fitsStudioHours(start,end,city)?'':studioHoursError;
}
export const validSlotTime=(value:string,duration:number,city:string,now=Date.now(),allowPast=false)=>completeTime.test(value)&&!slotTimeIssue(value,duration,city,now,allowPast);
