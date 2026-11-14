import {env} from 'cloudflare:workers';
import {getChatGPTUser,isStudioOwner} from '../../chatgpt-auth';
import {findBodyZone} from '../../body-zones';
import {cities,localSessionTime,fitsStudioHours,studioDay} from '../../model';
import {flashCatalog,flashQuote,flashDeposit,type FlashBooking} from '../../flash-data';

const prefix='flash-booking:';
const reject=(error:string,status=400)=>Response.json({error},{status});
const respond=(data:unknown)=>Response.json(data,{headers:{'Cache-Control':'private, no-store'}});
type RecordRow={id:string;data:string};
type Stored={owner:string;booking:FlashBooking};
const params=(value:unknown,max:number)=>typeof value==='string'?value.trim().slice(0,max):'';

export async function GET(req:Request){
  const user=await getChatGPTUser();
  if(!user)return reject('Войди, чтобы посмотреть записи.',401);
  const admin=isStudioOwner(user);
  const db=env.DB!;
  const studio=admin&&new URL(req.url).searchParams.get('studio')==='1';
  const query=studio
    ?"SELECT id,data FROM settings WHERE id GLOB 'flash-booking:*'"
    :"SELECT id,data FROM settings WHERE id GLOB 'flash-booking:*' AND json_extract(data,'$.owner')=?";
  const statement=db.prepare(query);
  const rows=await (studio?statement:statement.bind(user.userId)).all<RecordRow>();
  const bookings=rows.results.map(r=>(JSON.parse(r.data) as Stored).booking).sort((a,b)=>b.updated.localeCompare(a.updated));
  return respond({bookings,admin});
}

async function notify(booking:FlashBooking,subject:string,body:string){
  const e=env as unknown as {RESEND_API_KEY?:string;EMAIL_FROM?:string};
  if(!e.RESEND_API_KEY||!e.EMAIL_FROM)return;
  try{
    const result=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+e.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({
      from:e.EMAIL_FROM,to:[booking.email],subject,text:body+'\n\nМои записи: https://tattoo-orloff.alexorlove27.chatgpt.site/flash?bookings=1',
    })});
    if(!result.ok)console.warn('Flash email could not be sent',result.status);
  }catch{console.warn('Flash email could not be sent');}
}

export async function POST(req:Request){
  const origin=req.headers.get('origin');
  if(origin&&origin!==new URL(req.url).origin)return reject('Запрос отклонён.',403);
  const user=await getChatGPTUser();
  if(!user)return reject('Войди, чтобы продолжить запись.',401);
  const admin=isStudioOwner(user),db=env.DB!;
  try{
    const b=await req.json() as Record<string,unknown>;
    if(b.action==='create'){
      const design=flashCatalog.find(d=>d.id===b.designId);
      const side=b.side==='back'?'back':'front';
      const region=params(b.region,60),zone=findBodyZone(region,side);
      const size=Number(b.size),city=params(b.city,100),name=params(b.name,100),email=params(b.email,254);
      const motif=params(b.motif,300);
      if(!design||!zone||zone.policy==='unavailable'||!cities.includes(city)||!name||!/^\S+@[^\s@]+\.\S+$/.test(email)||!Number.isFinite(size)||size<1||size>20||Math.round(size*2)!==size*2)return reject('Проверь размер, участок, город и контактные данные.');
      const base=design.size_inches??7;
      if(design.size_rule==='maximum'?size>base:size<base)return reject('Размер вне диапазона этого дизайна.');
      if(design.kind==='choose_one'&&!motif)return reject('Укажи выбранный мотив из листа.');
      const id=params(b.id,80);
      if(!/^[\da-f-]{36}$/.test(id))return reject('Не удалось создать заявку. Попробуй ещё раз.');
      const mark=params(b.mark,80);
      if(mark&&!await ownedImage(db,mark,user.userId))return reject('Отметка на схеме не найдена.');
      const total=flashQuote(design,size,region,side);
      const booking:FlashBooking={id,designId:design.id,name,email,city,size,region,side,detail:params(b.detail,1600),motif,total,deposit:total===null?null:flashDeposit(total),status:total===null?'quote':'deposit',slots:[],updated:new Date().toISOString(),...(mark?{mark}:{})};
      const storageKey=prefix+id;
      const inserted=await db.prepare('INSERT INTO settings(id,data) VALUES (?,?) ON CONFLICT(id) DO NOTHING').bind(storageKey,JSON.stringify({owner:user.userId,booking})).run();
      if(inserted.meta.changes)return respond({booking});
      const prior=await db.prepare('SELECT data FROM settings WHERE id=?').bind(storageKey).first<RecordRow>();
      const stored=prior&&JSON.parse(prior.data) as Stored;
      return stored&&stored.owner===user.userId?respond({booking:stored.booking}):reject('Заявка уже существует.',409);
    }
    const key=prefix+params(b.id,80);
    const row=await db.prepare('SELECT data FROM settings WHERE id=?').bind(key).first<RecordRow>();
    if(!row)return reject('Заявка не найдена.',404);
    const stored=JSON.parse(row.data) as Stored,p=stored.booking,client=stored.owner===user.userId;
    if(!client&&!admin)return reject('Заявка не найдена.',404);
    let emailMessage:[string,string]|undefined;
    if(b.action==='proof'&&client&&p.status==='deposit'){
      const id=params(b.proof,80);
      if(!await ownedImage(db,id,user.userId))return reject('Загрузи изображение подтверждения оплаты.');
      p.proof=id;p.status='review';
    }else if(b.action==='quote'&&admin&&p.status==='quote'){
      const total=Number(b.total);
      if(!Number.isInteger(total)||total<100||total>20000)return reject('Укажи стоимость в долларах.');
      p.total=total;p.deposit=flashDeposit(total);p.status='deposit';
      emailMessage=['Стоимость татуировки Flash',`Ориентировочная стоимость — $${total}. Депозит за запись — $${p.deposit}, он входит в стоимость.`];
    }else if(b.action==='confirmDeposit'&&admin&&p.status==='review'){
      p.status='dates';
      emailMessage=['Депозит Flash получен','Алекс подтвердил депозит. Следующий шаг — выбор даты.'];
    }else if(b.action==='returnProof'&&admin&&p.status==='review'){
      p.status='deposit';delete p.proof;
      emailMessage=['Проверь подтверждение депозита Flash','Алекс попросил повторно отправить подтверждение оплаты.'];
    }else if(b.action==='offer'&&admin&&(p.status==='dates'||p.status==='offered')){
      const duration=Number(b.duration),address=params(b.address,500);
      if(!Array.isArray(b.slots)||!Number.isInteger(duration)||duration<30||duration>480||!address||b.slots.length<1||b.slots.length>4)return reject('Укажи от одной до четырёх дат, длительность и адрес.');
      const slots:string[]=[];
      for(const local of b.slots){
        if(typeof local!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local))return reject('Проверь дату и время.');
        const start=localSessionTime(local,p.city);
        if(!Number.isFinite(Date.parse(start))||Date.parse(start)<=Date.now())return reject('Выбери будущую дату.');
        const end=new Date(Date.parse(start)+duration*60000).toISOString();
        if(!fitsStudioHours(start,end,p.city))return reject('Время выходит за рабочие часы студии.');
        if(await conflict(db,start,end,p.city))return reject('Одна из дат пересекается с подтверждённой записью.',409);
        slots.push(start);
      }
      p.duration=duration;p.address=address;p.slots=[...new Set(slots)].sort();p.status='offered';
      emailMessage=['Алекс предложил даты для Flash','Открой запись Flash и выбери удобное время.'];
    }else if(b.action==='book'&&client&&p.status==='offered'){
      const start=params(b.start,80);
      if(!p.slots.includes(start)||Date.parse(start)<=Date.now()||!p.duration)return reject('Выбери дату из актуального предложения.');
      const end=new Date(Date.parse(start)+p.duration*60000).toISOString();
      const day=cityDay(start,p.city);
      p.status='booked';p.appointment=start;p.updated=new Date().toISOString();
      const nextData=JSON.stringify(stored);
      const before=row.data;
      const insert=db.prepare(`INSERT INTO reservations(id,project_id,start,end,city,status)
        SELECT ?,?,?,?,?,'confirmed' WHERE EXISTS(SELECT 1 FROM settings WHERE id=? AND data=?)
        AND NOT EXISTS(SELECT 1 FROM reservations WHERE status='confirmed' AND
        (project_id=? OR (start < ? AND end > ?) OR (city<>? AND start>=? AND start<?)))`)
        .bind(key,key,start,end,p.city,key,before,key,end,start,p.city,day.start,day.end);
      const write=db.prepare("UPDATE settings SET data=? WHERE id=? AND data=? AND EXISTS(SELECT 1 FROM reservations WHERE id=? AND start=?)").bind(nextData,key,before,key,start);
      const [reserved,updated]=await db.batch([insert,write]);
      if(!reserved.meta.changes||!updated.meta.changes)return reject('Время уже занято или предложение изменилось. Обнови запись.',409);
      await notify(p,'Сеанс Flash подтверждён','Твой сеанс подтверждён. Адрес: '+p.address);
      return respond({booking:p});
    }else return reject('Этот шаг сейчас недоступен. Обнови запись.',409);
    p.updated=new Date().toISOString();
    const updated=await db.prepare('UPDATE settings SET data=? WHERE id=? AND data=?').bind(JSON.stringify(stored),key,row.data).run();
    if(!updated.meta.changes)return reject('Заявка была обновлена. Загрузи её снова.',409);
    if(emailMessage)await notify(p,...emailMessage);
    return respond({booking:p});
  }catch(e){
    console.error('Flash booking failed',e instanceof Error?e.message:e);
    return reject('Не удалось сохранить запись. Попробуй снова.',500);
  }
}
async function ownedImage(db:D1Database,id:string,owner:string){
  if(!id)return false;
  return !!await db.prepare("SELECT 1 FROM assets WHERE id=? AND user_id=? AND type IN ('image/png','image/jpeg','image/webp')").bind(id,owner).first();
}
function cityDay(start:string,city:string){
  const day=studioDay(new Date(start),city);
  const tomorrow=new Date(Date.parse(day)+86400000).toISOString().slice(0,10);
  return {start:localSessionTime(day+'T00:00',city),end:localSessionTime(tomorrow+'T00:00',city)};
}
async function conflict(db:D1Database,start:string,end:string,city:string){
  const day=cityDay(start,city);
  return db.prepare("SELECT 1 FROM reservations WHERE status='confirmed' AND ((start < ? AND end > ?) OR (city<>? AND start>=? AND start<?)) LIMIT 1").bind(end,start,city,day.start,day.end).first();
}
