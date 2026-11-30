import {afterSessionDay,localSessionTime,studioDay,type Project} from './model';
import type {FlashBooking} from './flash-data';

const appointmentKey=(start:string,end:string)=>start+'/'+end;
function nextStudioDay(end:string,city:string){
  const day=studioDay(new Date(end),city);
  const next=new Date(Date.parse(day+'T12:00:00Z')+86400000).toISOString().slice(0,10);
  return localSessionTime(next+'T00:00',city);
}
export function completePastProject(p:Project,now=Date.now()){
  const a=p.appointment;
  if(p.demo||!a||p.reschedule||p.rebookingRequired||p.completionReopenedFor===appointmentKey(a.start,a.end)||!afterSessionDay(p,new Date(now)))return false;
  p.status='completed';p.completedAt=nextStudioDay(a.end,a.city);p.updated=new Date(now).toISOString();
  const id='auto-completed:'+appointmentKey(a.start,a.end);
  if(!p.history.some(entry=>entry.id===id))p.history.unshift({id,kind:'system',text:"The appointment was automatically marked completed after the end of its scheduled day.",created:p.completedAt});
  return true;
}
export function completePastFlash(p:FlashBooking,now=Date.now()){
  if(p.status!=='booked'||!p.appointment||!Number.isFinite(p.duration)||!p.duration||p.move||!Number.isFinite(Date.parse(p.appointment)))return false;
  const start=p.appointment,end=new Date(Date.parse(start)+p.duration*60000).toISOString();
  if(p.completionReopenedFor===appointmentKey(start,end)||!afterSessionDay({status:p.status,appointment:{start,end,city:p.city}},new Date(now)))return false;
  p.status='completed';p.completedAt=nextStudioDay(end,p.city);p.updated=new Date(now).toISOString();
  p.history??=[];
  const id='auto-completed:'+appointmentKey(start,end);
  if(!p.history.some(entry=>entry.id===id))p.history.unshift({id,kind:'system',text:"The appointment was automatically marked completed after the end of its scheduled day.",created:p.completedAt});
  return true;
}
export const reopenedAppointment=(start:string,end:string)=>appointmentKey(start,end);

// The compare-and-swap protects a concurrent cancellation or reschedule from a stale read.
export async function currentProject(db:D1Database,data:string,now=Date.now()):Promise<Project>{
  let original=data;
  for(let attempt=0;attempt<2;attempt++){
    const p=JSON.parse(original) as Project;
    if(!completePastProject(p,now))return p;
    const wrote=await db.prepare('UPDATE projects SET data=?,updated_at=? WHERE id=? AND data=?').bind(JSON.stringify(p),p.updated,p.id,original).run();
    if(wrote.meta.changes)return p;
    const row=await db.prepare('SELECT data FROM projects WHERE id=?').bind(p.id).first<{data:string}>();
    if(!row)return JSON.parse(original) as Project;
    original=row.data;
  }
  return JSON.parse(original) as Project;
}
export async function completeDueProjects(db:D1Database,now=Date.now()){
  const rows=await db.prepare("SELECT data FROM projects WHERE json_extract(data,'$.status')='booked'").all<{data:string}>();
  let count=0;
  for(const row of rows.results){const before=JSON.parse(row.data) as Project;const after=await currentProject(db,row.data,now);if(before.status!==after.status&&after.status==='completed')count++;}
  return count;
}
