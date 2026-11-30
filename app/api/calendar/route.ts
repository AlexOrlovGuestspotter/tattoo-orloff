import {env} from 'cloudflare:workers';
import {getChatGPTUser,isStudioOwner} from '../../chatgpt-auth';
import {cities,localSessionTime,fitsStudioHours,studioHoursError,formatStudioAddress} from '../../model';
import {manualPrefix,type ManualEvent} from '../../manual-calendar';
import {listFlash,calendarProject} from '../../flash-store';
import type {Project} from '../../model';
import {currentProject} from '../../session-lifecycle';
import {otherCityOnDay,sessionConflict} from '../../session-conflict';
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export async function GET(){
  const user=await getChatGPTUser();
  if(!user||!isStudioOwner(user))return reply({error:"Artist access only."},403);
  const rows=await env.DB!.prepare("SELECT data FROM settings WHERE id GLOB 'manual-calendar:*'").all<{data:string}>();
  const custom=await env.DB!.prepare('SELECT data FROM projects').all<{data:string}>();
  return reply({events:rows.results.map(row=>JSON.parse(row.data) as ManualEvent).filter(event=>event.status==='confirmed'),bookings:[...await Promise.all(custom.results.map(row=>currentProject(env.DB!,row.data))),...(await listFlash(env.DB!)).map(calendarProject)]});
}
export async function POST(req:Request){
  const user=await getChatGPTUser();
  if(!user||!isStudioOwner(user))return reply({error:"Artist access only."},403);
  if(req.headers.get('origin')&&req.headers.get('origin')!==new URL(req.url).origin)return reply({error:"Request rejected."},403);
  try{
    const b=await req.json() as Record<string,unknown>,db=env.DB!;
    const text=(key:string,max=300)=>typeof b[key]==='string'?(b[key] as string).trim().slice(0,max):'';
    const supplied=text('id',100);
    if(supplied&&!/^manual-calendar:[\da-f-]{36}$/.test(supplied))return reply({error:"Booking not found."},404);
    const id=supplied||manualPrefix+crypto.randomUUID();
    const row=await db.prepare('SELECT data FROM settings WHERE id=?').bind(id).first<{data:string}>();
    if(supplied&&!row)return reply({error:"Booking not found."},404);
    const previous=row?JSON.parse(row.data) as ManualEvent:undefined;
    if(b.action==='cancel'){
      if(!previous)return reply({error:"Booking not found."},404);
      const event={...previous,status:'cancelled',updated:new Date().toISOString()};
      const results=await db.batch([
        db.prepare("UPDATE reservations SET status='cancelled' WHERE project_id=? AND EXISTS(SELECT 1 FROM settings WHERE id=? AND data=?)").bind(id,id,row!.data),
        db.prepare('UPDATE settings SET data=? WHERE id=? AND data=?').bind(JSON.stringify(event),id,row!.data),
      ]);
      return results[1].meta.changes?reply({event}):reply({error:"This booking has changed. Refresh the calendar."},409);
    }
    if(b.action!=='save')return reply({error:"Unknown action."},400);
    const city=text('city'),title=text('title'),name=text('name'),address=formatStudioAddress(text('address',500)),local=text('start',16),duration=Number(b.duration);
    const start=/^\d{4}-\d{2}-\d{2}T\d{2}:[0-5]0$/.test(local)?localSessionTime(local,city):'';
    if(!cities.includes(city)||!title||!name||!address||!Number.isFinite(Date.parse(start))||!Number.isSafeInteger(duration)||duration<10||duration>840||duration%10)return reply({error:"Enter a title, client, city, address, time and duration in 10-minute increments."},400);
    if((!previous||previous.start!==start)&&Date.parse(start)<=Date.now())return reply({error:"This time has already passed. Choose a future date."},400);
    const end=new Date(Date.parse(start)+duration*60000).toISOString();
    if(!fitsStudioHours(start,end,city))return reply({error:studioHoursError},400);
    const issue=await sessionConflict(db,{slots:[{id:start,start}],address,message:'',prep:''},duration,id,city);
    if(issue)return reply({error:issue},409);
    const now=new Date().toISOString(),event:ManualEvent={id,title,name,city,address,start,end,notes:text('notes',4000),created:previous?.created||now,updated:now,status:'confirmed'};
    const other=otherCityOnDay(start,city,id);
    const guard=row?'EXISTS(SELECT 1 FROM settings WHERE id=? AND data=?)':'NOT EXISTS(SELECT 1 FROM settings WHERE id=?)';
    const reservation=db.prepare(`INSERT INTO reservations(id,project_id,start,end,city,status) SELECT ?,?,?,?,?,'confirmed' WHERE ${guard}
      AND NOT EXISTS(SELECT 1 FROM reservations WHERE status IN ('confirmed','flash_hold') AND project_id<>? AND start<? AND end>?)
      AND NOT EXISTS(${other.query}) ON CONFLICT(id) DO UPDATE SET start=excluded.start,end=excluded.end,city=excluded.city,status=excluded.status`)
      .bind(id,id,start,end,city,id,...(row?[row.data]:[]),id,end,start,...other.args);
    const saved=db.prepare(`INSERT INTO settings(id,data) SELECT ?,? WHERE ${guard} AND EXISTS(SELECT 1 FROM reservations WHERE id=? AND start=? AND end=? AND city=? AND status='confirmed') ON CONFLICT(id) DO UPDATE SET data=excluded.data`)
      .bind(id,JSON.stringify(event),id,...(row?[row.data]:[]),id,start,end,city);
    const result=await db.batch([reservation,saved]);
    if(!result[0].meta.changes||!result[1].meta.changes)return reply({error:"This time is taken or the booking has changed. Refresh the calendar."},409);
    return reply({event});
  }catch{return reply({error:"Could not save the booking. Please try again."},500);}
}
