import {cities,studioZone,studioDay} from './model';
export type TravelPeriod={start:string;end:string};
export type TravelPlans=Record<string,TravelPeriod[]>;
export const travelSettingsId='artist-travel-plans:v1';
export type TravelReservation={id:string;city:string;start:string;end:string;status:string};
// Compare calendar days in the booking's original city, not in the artist's device zone.
export function travelReservationConflict(plans:TravelPlans,reservations:TravelReservation[],now=new Date()){
  const upcoming=visibleTravelPlans(plans,now);
  for(const booking of reservations){
    if(!['confirmed','flash_hold'].includes(booking.status)||!Number.isFinite(Date.parse(booking.start))||!Number.isFinite(Date.parse(booking.end))||Date.parse(booking.end)<=+now)continue;
    const first=studioDay(new Date(booking.start),booking.city),last=studioDay(new Date(Date.parse(booking.end)-1),booking.city);
    for(const [city,periods] of Object.entries(upcoming)){
      if(city===booking.city)continue;
      for(const period of periods)if(first<=period.end&&last>=period.start)return {city,bookingCity:booking.city,day:first<period.start?period.start:first};
    }
  }
  return null;
}
export function cityToday(city:string,now=new Date()){
  return new Intl.DateTimeFormat('en-CA',{timeZone:studioZone(city),year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}
export function validTravelDay(value:unknown):value is string{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(value+'T12:00:00Z');
  return Number.isFinite(+date)&&date.toISOString().slice(0,10)===value;
}
export function normalizeTravelPlans(input:unknown):TravelPlans{
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Некорректный план поездок.');
  const result:TravelPlans={};
  for(const [city,periods] of Object.entries(input)){
    if(!cities.includes(city)||!Array.isArray(periods)||periods.length>3)throw Error('Для каждого города можно указать до трёх поездок.');
    result[city]=periods.map(p=>{
      if(!p||!validTravelDay(p.start)||!validTravelDay(p.end)||p.end<p.start)throw Error('Укажи начало и конец поездки. Конец не может быть раньше начала.');
      return {start:p.start,end:p.end};
    }).sort((a,b)=>a.start.localeCompare(b.start));
    for(let i=1;i<result[city].length;i++)if(result[city][i].start<=result[city][i-1].end)throw Error('Поездки в один город не должны пересекаться.');
  }
  const all=Object.entries(result).flatMap(([city,periods])=>periods.map(p=>({...p,city})));
  for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++)if(all[i].city!==all[j].city&&all[i].start<=all[j].end&&all[j].start<=all[i].end)throw Error('На одни даты запланированы разные города. Раздели периоды поездок.');
  return result;
}
export function visibleTravelPlans(plans:TravelPlans,now=new Date()):TravelPlans{
  return Object.fromEntries(Object.entries(plans).map(([city,periods])=>[city,periods.filter(p=>p.end>=cityToday(city,now)).map(p=>({...p,start:p.start<cityToday(city,now)?cityToday(city,now):p.start}))]).filter(([,periods])=>(periods as TravelPeriod[]).length));
}
