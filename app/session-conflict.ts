import {cities,cityName,studioZone,studioDay,localSessionTime,fitsStudioHours,studioHoursError,type SessionOffer} from './model';
export function otherCityOnDay(start:string,city:string,projectId:string){
 const day=studioDay(new Date(start),city);
 const next=new Date(Date.parse(day)+86400000).toISOString().slice(0,10);
 const clauses:string[]=[], args:string[]=[projectId,city];
 const zones=new Map<string,string[]>();
 for(const name of cities){const zone=studioZone(name);zones.set(zone,[...(zones.get(zone)||[]),name]);}
 for(const names of zones.values()){
  clauses.push(`(city IN (${names.map(()=>'?').join(',')}) AND start >= ? AND start < ?)`);
  args.push(...names,localSessionTime(day+'T00:00',names[0]),localSessionTime(next+'T00:00',names[0]));
 }
 return {query:`SELECT city FROM reservations WHERE status IN ('confirmed','flash_hold') AND project_id<>? AND city<>? AND (${clauses.join(' OR ')})`,args};
}
export async function sessionConflict(db:D1Database,proposal:SessionOffer,duration:number,projectId:string,city:string){
 for(const [i,slot] of proposal.slots.entries()){
  const end=new Date(Date.parse(slot.start)+duration*60000).toISOString();
  if(!fitsStudioHours(slot.start,end,city))return "Option "+(i+1)+'. '+studioHoursError;
  const other=otherCityOnDay(slot.start,city,projectId);
  const reserved=await db.prepare(other.query+' LIMIT 1').bind(...other.args).first<{city:string}>();
  if(reserved)return "Option "+(i+1)+". There is already a confirmed appointment in another city on this date: "+cityName(reserved.city)+". Choose a different date.";
  const conflict=await db.prepare("SELECT 1 FROM reservations WHERE status IN ('confirmed','flash_hold') AND project_id<>? AND start < ? AND end > ? LIMIT 1").bind(projectId,end,slot.start).first();
  if(conflict)return "Option "+(i+1)+" overlaps another confirmed appointment. Choose a different time.";
 }
 return '';
}
