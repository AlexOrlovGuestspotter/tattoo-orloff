import {env} from 'cloudflare:workers';
import {getChatGPTUser,isStudioOwner} from '../../chatgpt-auth';
import {normalizeTravelPlans,visibleTravelPlans,travelSettingsId,type TravelPlans} from '../../travel-plans';
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(req:Request){
  const admin=new URL(req.url).searchParams.get('scope')==='admin';
  if(admin){const user=await getChatGPTUser();if(!user||!isStudioOwner(user))return reply({error:'Доступ только мастеру.'},403);}
  const row=await env.DB!.prepare('SELECT data FROM settings WHERE id=?').bind(travelSettingsId).first<{data:string}>();
  const record=row?JSON.parse(row.data) as {plans:TravelPlans;revision:string}:{plans:{},revision:''};
  return reply({plans:admin?record.plans:visibleTravelPlans(record.plans),...(admin?{revision:record.revision}:{})});
}
export async function POST(req:Request){
  const user=await getChatGPTUser();if(!user||!isStudioOwner(user))return reply({error:'Доступ только мастеру.'},403);
  if(req.headers.get('origin')!==new URL(req.url).origin)return reply({error:'Запрос отклонён.'},403);
  let body:{plans:unknown;revision:unknown};
  try{body=await req.json();}catch{return reply({error:'Некорректный запрос.'},400);}
  let plans:TravelPlans;try{plans=normalizeTravelPlans(body.plans);}catch(e){return reply({error:(e as Error).message},400);}
  const db=env.DB!,row=await db.prepare('SELECT data FROM settings WHERE id=?').bind(travelSettingsId).first<{data:string}>();
  const previous=row?JSON.parse(row.data) as {revision:string}:null;
  if(typeof body.revision!=='string'||body.revision!==(previous?.revision||''))return reply({error:'План изменён в другом окне. Обнови данные перед сохранением.'},409);
  const revision=crypto.randomUUID(),data=JSON.stringify({plans,revision});
  const saved=row?await db.prepare('UPDATE settings SET data=? WHERE id=? AND data=?').bind(data,travelSettingsId,row.data).run():await db.prepare('INSERT INTO settings(id,data) VALUES(?,?) ON CONFLICT(id) DO NOTHING').bind(travelSettingsId,data).run();
  return saved.meta.changes?reply({plans,revision}):reply({error:'План изменился. Обнови данные.'},409);
}
