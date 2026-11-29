import {env} from 'cloudflare:workers';
import {getChatGPTUser,isStudioOwner} from '../../chatgpt-auth';
import {readFlash,prefix} from '../../flash-store';
import {sessionConflict} from '../../session-conflict';
import {sessionOfferExpired} from '../../model';
import type {Project} from '../../model';
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export async function GET(req:Request){
  const user=await getChatGPTUser();
  if(!user)return reply({error:'Войди, чтобы проверить время.'},401);
  const q=new URL(req.url).searchParams,db=env.DB!,admin=isStudioOwner(user),move=q.get('move')==='1';
  let id='',city='',duration=0,starts:string[]=[];
  if(q.has('flash')){
    id=prefix+q.get('flash');
    const row=await db.prepare('SELECT data FROM settings WHERE id=?').bind(id).first<{data:string}>();
    if(!row)return reply({error:'Заявка не найдена.'},404);
    const record=readFlash(row.data),p=record.booking;
    if(!admin&&record.owner!==user.userId)return reply({error:'Заявка не найдена.'},404);
    city=move?p.move?.city||p.city:p.city;duration=p.duration||0;
    starts=move?p.move?.slots||[]:p.status==='offered'?p.slots:[];
    if(move&&p.move?.slots?.length&&sessionOfferExpired({expires:p.move.expires,slots:[],address:'',message:'',prep:''},JSON.parse(row.data).booking.updated))return reply({slots:starts.map(start=>({start,available:false,reason:'Срок предложения истёк (72 часа). Запроси новые даты.'}))});
  }else{
    id=q.get('project')||'';
    const row=await db.prepare('SELECT user_id,data FROM projects WHERE id=?').bind(id).first<{user_id:string;data:string}>();
    if(!row||!admin&&row.user_id!==user.userId)return reply({error:'Заявка не найдена.'},404);
    const p=JSON.parse(row.data) as Project;
    if(!admin&&p.status!=='ready'&&!move)return reply({slots:[]});
    city=move?p.reschedule?.city||p.city:p.city;duration=move&&p.appointment?(Date.parse(p.appointment.end)-Date.parse(p.appointment.start))/60000:p.duration;
    const offer=move?p.reschedule?.offer:p.sessionOffer;
    if(sessionOfferExpired(offer,p.lastClientWait||p.updated))return reply({slots:(offer?.slots||[]).map(s=>({start:s.start,available:false,reason:'Срок предложения истёк (72 часа). Запроси новые даты.'}))});
    starts=offer?.slots.map(slot=>slot.start)||[];
  }
  const slots=[];
  for(const start of starts){
    const issue=await sessionConflict(db,{slots:[{id:start,start}],address:'',message:'',prep:''},duration,id,city);
    slots.push({start,available:Date.parse(start)>Date.now()&&!issue,reason:issue?'Этот слот уже заняли. Выбери другое время.':Date.parse(start)<=Date.now()?'Это время уже прошло.':''});
  }
  return reply({slots,checkedAt:new Date().toISOString()});
}
