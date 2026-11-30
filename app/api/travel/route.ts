import {env} from 'cloudflare:workers';
import {getChatGPTUser,isStudioOwner} from '../../chatgpt-auth';
import {normalizeTravelPlans,visibleTravelPlans,travelSettingsId,travelReservationConflict,type TravelPlans,type TravelReservation} from '../../travel-plans';
import {cityName} from '../../model';
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
// The exact snapshot is checked again inside the write statement: a booking added,
// moved or cancelled during validation cannot slip through a read/write race.
const reservationSnapshot=`SELECT json_group_array(json_object('id',id,'city',city,'start',start,'end',end,'status',status)) AS snapshot FROM (SELECT id,city,start,end,status FROM reservations WHERE status IN ('confirmed','flash_hold') AND end>? ORDER BY id)`;
export async function GET(req:Request){
  const admin=new URL(req.url).searchParams.get('scope')==='admin';
  if(admin){const user=await getChatGPTUser();if(!user||!isStudioOwner(user))return reply({error:"Artist access only."},403);}
  const row=await env.DB!.prepare('SELECT data FROM settings WHERE id=?').bind(travelSettingsId).first<{data:string}>();
  const record=row?JSON.parse(row.data) as {plans:TravelPlans;revision:string}:{plans:{},revision:''};
  return reply({plans:admin?record.plans:visibleTravelPlans(record.plans),...(admin?{revision:record.revision}:{})});
}
export async function POST(req:Request){
  try{return await save(req);}catch{return reply({error:"Could not check the calendar and save the trips. Try again. Changes have not been confirmed."},503);}
}
async function save(req:Request){
  const user=await getChatGPTUser();if(!user||!isStudioOwner(user))return reply({error:"Artist access only."},403);
  if(req.headers.get('origin')!==new URL(req.url).origin)return reply({error:"Request rejected."},403);
  let body:{plans:unknown;revision:unknown};
  try{body=await req.json();if(!body||typeof body!=='object'||Array.isArray(body))throw Error();}catch{return reply({error:"Invalid request."},400);}
  let plans:TravelPlans;try{plans=normalizeTravelPlans(body.plans);}catch(e){return reply({error:(e as Error).message},400);}
  const db=env.DB!,row=await db.prepare('SELECT data FROM settings WHERE id=?').bind(travelSettingsId).first<{data:string}>();
  const previous=row?JSON.parse(row.data) as {revision:string}:null;
  if(typeof body.revision!=='string'||body.revision!==(previous?.revision||''))return reply({error:"The plan was changed in another window. Refresh before saving."},409);
  const now=new Date(),cutoff=now.toISOString();
  const snapshot=(await db.prepare(reservationSnapshot).bind(cutoff).first<{snapshot:string}>())?.snapshot;
  if(!snapshot)return reply({error:"Could not check the calendar. Trips have not been saved."},503);
  const conflict=travelReservationConflict(plans,JSON.parse(snapshot) as TravelReservation[],now);
  if(conflict){
    const day=new Date(conflict.day+'T12:00:00Z').toLocaleDateString('en-US',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
    return reply({error:`Cannot save this trip: ${cityName(conflict.city)}. On ${day} there is already a confirmed appointment or a deposit under review in another city: ${cityName(conflict.bookingCity)}. Change the trip dates or arrange to reschedule the existing booking first.`},409);
  }
  const revision=crypto.randomUUID(),data=JSON.stringify({plans,revision});
  const unchanged=`(${reservationSnapshot})=?`;
  const saved=row?await db.prepare(`UPDATE settings SET data=? WHERE id=? AND data=? AND ${unchanged}`).bind(data,travelSettingsId,row.data,cutoff,snapshot).run():await db.prepare(`INSERT INTO settings(id,data) SELECT ?,? WHERE ${unchanged} ON CONFLICT(id) DO NOTHING`).bind(travelSettingsId,data,cutoff,snapshot).run();
  return saved.meta.changes?reply({plans,revision}):reply({error:"The travel plan or calendar changed while saving. Check the details and try again."},409);
}
