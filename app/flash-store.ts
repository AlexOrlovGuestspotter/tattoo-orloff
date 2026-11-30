import {ensureGuestSchema} from './guest-access';
import {nextOrderNumber} from './order-number';
import {flashCatalog,flashQuote,flashStatus,type FlashBooking} from './flash-data';
import {closureDeadline,dayMs} from './project-inactivity';
import type {Project} from './model';
import {completePastFlash} from './session-lifecycle';
import {studioZone} from './model';

export const prefix='flash-booking:';
export type FlashRecord={owner:string;booking:FlashBooking};

export function readFlash(data:string,now=Date.now()):FlashRecord{
  const record=JSON.parse(data) as FlashRecord;
  const p=record.booking;
  const design=flashCatalog.find(d=>d.id===p.designId);
  p.estimate??=design?flashQuote(design,p.size,p.region,p.side):null;
  if(['quote','deposit'].includes(p.status)&&!p.expires){
    p.status='submitted';
    p.total=p.deposit=null;
  }
  if(p.status==='offered'&&!p.expires){
    p.paid=true;
    p.status='ready';
  }
  if(p.status==='dates')p.paid=true;
  if(p.status==='booked')p.paid=true;
  if(p.paid&&p.proof&&!p.accepted)p.accepted=p.updated;
  if(!p.paid&&p.rejection&&p.total!=null&&p.deposit!=null&&['ready','submitted'].includes(p.status))p.status='proof_retry';
  if(['offered','priced'].includes(p.status)&&Date.parse(p.expires||'')<=now){
    p.status='expired';
    p.waitSince=p.expires;
  }
  const wait=Date.parse(p.waitSince||'');
  if(p.status==='expired'&&now-wait>=7*dayMs){
    p.status='frozen';
    p.frozenAt=new Date(wait+7*dayMs).toISOString();
  }
  if(p.status==='frozen'&&now>=closureDeadline(p))p.status='closed';
  completePastFlash(p,now);
  return record;
}

export async function numberedFlash(db:D1Database,key:string,data:string){
  const saved=JSON.parse(data) as FlashRecord;
  if(!saved.booking.orderNumber){
    const number=await nextOrderNumber(db,new Date());
    const row=await db.prepare("UPDATE settings SET data=json_set(data,'$.booking.orderNumber',?) WHERE id=? AND json_extract(data,'$.booking.orderNumber') IS NULL RETURNING data").bind(number,key).first<{data:string}>();
    if(row)data=row.data;
    else{
      const current=await db.prepare('SELECT data FROM settings WHERE id=?').bind(key).first<{data:string}>();
      if(current)data=current.data;
    }
  }
  let original=data;
  for(let attempt=0;attempt<2;attempt++){
    const record=readFlash(original),p=record.booking;
    if(p.status!=='completed'||JSON.parse(original).booking.status==='completed')return p;
    const wrote=await db.prepare('UPDATE settings SET data=? WHERE id=? AND data=?').bind(JSON.stringify(record),key,original).run();
    if(wrote.meta.changes)return p;
    const row=await db.prepare('SELECT data FROM settings WHERE id=?').bind(key).first<{data:string}>();
    if(!row)return readFlash(original).booking;
    original=row.data;
  }
  return readFlash(original).booking;
}

export async function listFlash(db:D1Database,owner?:string,grants=false){
  const base="SELECT id,data FROM settings WHERE id GLOB 'flash-booking:*'";
  if(grants)await ensureGuestSchema(db);
  const query=owner?db.prepare(base+(grants?" AND (json_extract(data,'$.owner')=? OR 'flash:'||json_extract(data,'$.booking.id') IN (SELECT project_id FROM project_access WHERE user_id=?))":" AND json_extract(data,'$.owner')=?")).bind(...(grants?[owner,owner]:[owner])):db.prepare(base);
  const rows=await query.all<{id:string;data:string}>();
  const bookings:FlashBooking[]=[];
  for(const row of rows.results)bookings.push(await numberedFlash(db,row.id,row.data));
  return bookings.sort((a,b)=>b.updated.localeCompare(a.updated));
}

export function calendarProject(p:FlashBooking):Project{
  const title=flashCatalog.find(d=>d.id===p.designId)?.title||"Design";
  const start=p.move?.feeDue?undefined:p.appointment||p.selected;
  const appointment=start&&p.duration?{start,end:new Date(Date.parse(start)+p.duration*60000).toISOString(),city:p.city,address:p.address}:undefined;
  const status=['review','priced','proof_retry'].includes(p.status)?'offered':p.status==='ready'||p.status==='dates'?'ready':p.status;
  return {
    id:p.id,orderNumber:p.orderNumber,title:'Flash · '+title,name:p.name,email:p.email,city:p.city,status,
    flashStatus:p.move?"Rescheduling":flashStatus[p.status],appointment,
    due:'',created:p.created||p.updated,updated:p.updated,
    sessionOffer:!p.move&&['offered','dates'].includes(p.status)?{message:'',address:p.address||'',prep:'',slots:p.slots.map((start,index)=>({id:String(index),start}))}:undefined,
    estimate:p.total!==null?String(p.total):p.estimate!=null?String(p.estimate):'',
    deposit:p.deposit||0,offerExpires:p.expires||'',duration:p.duration||120,
    idea:'',meaning:'',composition:'',keep:'',avoid:'',links:'',examples:'',
    placement:'',size:String(p.size),budget:'',dates:'',otherArtist:false,artistDetails:'',
    reuse:false,marketing:false,assets:[],fee:0,credit:0,rounds:0,extraAllowed:false,
    paid:!!p.paid,depositPaid:!!p.paid,versions:[],history:[],mail:[],support:false,
  };
}
export async function flashDashboardProjects(db:D1Database){
  return (await listFlash(db)).map(calendarProject);
}

export async function advanceFlash(db:D1Database,now:number,send:(booking:FlashBooking,subject:string,text:string)=>Promise<void>){
  const rows=await db.prepare("SELECT id,data FROM settings WHERE id GLOB 'flash-booking:*' AND json_extract(data,'$.booking.status') IN ('offered','priced','expired','frozen','booked')").all<{id:string;data:string}>();
  let changed=0;
  for(const row of rows.results){
    const record=readFlash(row.data,now),p=record.booking;
    const previous=(JSON.parse(row.data) as FlashRecord).booking.status;
    if(previous==='booked'&&p.status==='completed'){
      const result=await db.prepare('UPDATE settings SET data=? WHERE id=? AND data=?').bind(JSON.stringify(record),row.id,row.data).run();
      if(result.meta.changes)changed++;
      continue;
    }
    const wait=Date.parse(p.waitSince||'');
    const closes=closureDeadline(p);
    const warning=[3,10,20].find(days=>now>=closes-days*dayMs);
    const event=p.status==='closed'?'closed':p.status==='frozen'&&previous!=='frozen'?'frozen':p.status==='frozen'&&warning?'closing-'+warning:p.status==='expired'&&now>=wait+6*dayMs?'reminder':p.status==='expired'&&previous!=='expired'?'expired':null;
    if(!event)continue;
    const id='flash-inactivity:'+event+':'+p.waitSince;
    if(p.history?.some(h=>h.id===id))continue;
    const text=event==='closed'?"Project closed: 3 months have passed since it was paused.":
      event==='frozen'?"Project paused after 7 days without a reply. You can resume it in your project.":
      event.startsWith('closing')?"This project will close on "+new Intl.DateTimeFormat('en-US',{dateStyle:'long',timeZone:studioZone(p.city)}).format(closes)+". Resume it before this date if you would like to continue.":
      event==='reminder'?"Your project will be paused tomorrow. Request new dates if you would like to continue.":
      "This offer has expired. You can request new dates in your project.";
    p.history??=[];
    p.history.unshift({id,kind:'reminder',text,created:new Date(now).toISOString()});
    const result=await db.prepare('UPDATE settings SET data=? WHERE id=? AND data=?').bind(JSON.stringify(record),row.id,row.data).run();
    if(result.meta.changes){changed++;await send(p,"Flash request status",text);}
  }
  return changed;
}

export async function trackFlash(db:D1Database,owner:string,number:string,email:string){
  const row=await db.prepare("SELECT data FROM settings WHERE id GLOB 'flash-booking:*' AND json_extract(data,'$.owner')=? AND json_extract(data,'$.booking.orderNumber')=? AND lower(trim(json_extract(data,'$.booking.email')))=? LIMIT 1").bind(owner,number,email).first<{data:string}>();
  return row?numberedFlash(db,prefix+(JSON.parse(row.data) as FlashRecord).booking.id,row.data):null;
}
