import {nextOrderNumber} from '../../order-number';
import {notify} from '../../flash-notifications';
import {env} from 'cloudflare:workers';
import {getChatGPTUser,isStudioOwner} from '../../chatgpt-auth';
import {findBodyZone} from '../../body-zones';
import {shortOfferExpiry,sessionOfferExpired,cities,localSessionTime,studioDay,bookingConfirmation,validDay,sessionDurations,formatStudioAddress,rescheduleFeeDue} from '../../model';
import {flashCatalog,flashQuote,flashDeposit,flashSizeBounds,requiresFlashSelection,type FlashBooking} from '../../flash-data';

import {prefix,listFlash,numberedFlash,readFlash,type FlashRecord} from '../../flash-store';
import {otherCityOnDay,sessionConflict} from '../../session-conflict';
import {reopenedAppointment} from '../../session-lifecycle';
const reject=(error:string,status=400)=>Response.json({error},{status});
const respond=(data:unknown)=>Response.json(data,{headers:{'Cache-Control':'private, no-store'}});
type RecordRow={id:string;data:string};
const params=(value:unknown,max:number)=>typeof value==='string'?value.trim().slice(0,max):'';

export async function GET(req:Request){
  const user=await getChatGPTUser();
  if(!user)return reject('Войди, чтобы посмотреть записи.',401);
  const admin=isStudioOwner(user);
  const db=env.DB!;
  const studio=admin&&new URL(req.url).searchParams.get('studio')==='1';
  const id=new URL(req.url).searchParams.get('booking');
  if(id){
    const row=await db.prepare('SELECT data FROM settings WHERE id=?').bind(prefix+id).first<RecordRow>();
    if(!row||readFlash(row.data).owner!==user.userId&&!studio)return reject('Заявка не найдена.',404);
    return respond({bookings:row?[await numberedFlash(db,prefix+id,row.data)]:[],admin});
  }
  return respond({bookings:await listFlash(db,studio?undefined:user.userId),admin});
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
      const design=flashCatalog.find(d=>d.id===b.designId&&!d.retired);
      const side=b.side==='back'?'back':'front';
      const region=params(b.region,60),zone=findBodyZone(region,side);
      const size=Number(b.size),city=params(b.city,100),name=params(b.name,100),email=params(b.email,254);
      const motif=params(b.motif,300);
      if(!design||!zone||zone.policy==='unavailable'||!cities.includes(city)||!name||!/^\S+@[^\s@]+\.\S+$/.test(email)||!Number.isFinite(size)||Math.round(size*2)!==size*2)return reject('Проверь размер, участок, город и контактные данные.');
      const {min,max}=flashSizeBounds(design);
      if(size<min||size>max)return reject('Размер вне диапазона этого дизайна.');
      if(design.kind==='choose_one'&&!motif)return reject('Укажи выбранный мотив из листа.');
      const id=params(b.id,80);
      if(!/^[\da-f-]{36}$/.test(id))return reject('Не удалось создать заявку. Попробуй ещё раз.');
      const mark=params(b.mark,80),photo=params(b.photo,80),selection=params(b.selection,80);
      if(requiresFlashSelection(design)&&!selection)return reject('Обведи выбранных персонажей и сохрани обводку.');
      for(const id of [mark,photo,selection])if(id&&!await ownedImage(db,id,user.userId))return reject('Вложение недоступно. Загрузи изображение заново.');
      const dateStart=params(b.dateStart,10),dateEnd=params(b.dateEnd,10);
      if((dateStart||dateEnd)&&(!validDay(dateStart)||!validDay(dateEnd)||dateStart<studioDay(new Date(),city)||dateEnd<dateStart))return reject('Укажи корректный диапазон будущих дат.');
      const total=flashQuote(design,size,region,side);
      if(total===null)return reject('Для этого дизайна пока недоступен автоматический расчёт.');
      const booking:FlashBooking={id,designId:design.id,name,email,city,size,region,side,detail:params(b.detail,1600),motif,estimate:total,total,deposit:flashDeposit(total),status:'submitted',slots:[],updated:new Date().toISOString(),...(mark?{mark}:{}),...(photo?{photo}:{}),...(selection?{selection}:{}),...(dateStart?{dateStart,dateEnd}:{})};
      const storageKey=prefix+id;
      const existing=await db.prepare('SELECT data FROM settings WHERE id=?').bind(storageKey).first<RecordRow>();
      if(existing){
        const saved=readFlash(existing.data);
        return saved.owner===user.userId?respond({booking:saved.booking}):reject('Заявка уже существует.',409);
      }
      booking.orderNumber=await nextOrderNumber(db,new Date());
      const inserted=await db.prepare('INSERT INTO settings(id,data) VALUES (?,?) ON CONFLICT(id) DO NOTHING').bind(storageKey,JSON.stringify({owner:user.userId,booking})).run();
      if(inserted.meta.changes){await notify(booking,"Новый запрос Flash","Новая заявка на "+design.title+".","a.bolotskih@gmail.com",true);return respond({booking});}
      const prior=await db.prepare('SELECT data FROM settings WHERE id=?').bind(storageKey).first<RecordRow>();
      const stored=prior&&JSON.parse(prior.data) as FlashRecord;
      return stored&&stored.owner===user.userId?respond({booking:stored.booking}):reject('Заявка уже существует.',409);
    }
    const key=prefix+params(b.id,80);
    const row=await db.prepare('SELECT data FROM settings WHERE id=?').bind(key).first<RecordRow>();
    if(!row)return reject('Заявка не найдена.',404);
    const stored=readFlash(row.data),p=stored.booking,client=stored.owner===user.userId;
    if(!client&&!admin)return reject('Заявка не найдена.',404);
    const now=new Date().toISOString();
    p.updated=now;
    const add=(kind:string,text:string)=>{
      p.history??=[];
      p.history.unshift({id:crypto.randomUUID(),kind,text,created:now});
    };
    const notice=(subject:string,body:string,to?:string,studio?:boolean)=>()=>notify(p,subject,body,to,studio);
    let send:(()=>Promise<void>)|undefined;
    let reservation:D1PreparedStatement|undefined;
    let condition='';
    let conditionArgs:string[]=[];
    const updateReservation=(from:string,to:string)=>db.prepare(
      'UPDATE reservations SET status=? WHERE project_id=? AND status=? AND EXISTS (SELECT 1 FROM settings WHERE id=? AND data=?)'
    ).bind(to,key,from,key,row.data);

    if(b.action==='price'&&admin){
      return reject('Стоимость флеша рассчитывается сайтом. Укажи длительность и предложи даты, не изменяя цену.',409);
    }else if(b.action==='proof'&&client&&['priced','proof_retry'].includes(p.status)){
      if(b.expires!==p.expires)return reject('Цена обновилась. Открой предложение заново.',409);
      const proof=params(b.proof,80);
      if(!await ownedImage(db,proof,user.userId))return reject('Приложи скриншот оплаты.');
      if(p.status==='priced'&&Date.parse(p.expires||'')<=Date.now())return reject('Предложение истекло. Запроси новое предложение.',409);
      p.proof=proof;p.accepted=now;p.status='review';delete p.rejection;
      add('client','Клиент подтвердил цену, размер и расположение и отправил скриншот депозита.');
      send=notice('Скриншот депозита Flash','Клиент подтвердил условия. Проверь депозит и предложи даты.','a.bolotskih@gmail.com',true);
    }else if(b.action==='offer'&&admin&&['submitted','priced','proof_retry','expired','offered','ready','dates'].includes(p.status)){
      const design=flashCatalog.find(d=>d.id===p.designId);
      const total=p.paid?p.total:design?flashQuote(design,p.size,p.region,p.side):p.total;
      const duration=Number(b.duration),address=formatStudioAddress(params(b.address,500));
      if(total===null||!Number.isSafeInteger(total)||total<100||total>20000)return reject('Укажи итоговую цену в долларах.');
      if(!sessionDurations.includes(duration)||!address)return reject('Укажи длительность и адрес.');
      const slots=parseSlots(b.slots,p.city);
      if(!slots)return reject('Выбери от одной до трёх будущих дат с интервалом 10 минут.');
      const issue=await sessionConflict(db,{slots:slots.map(start=>({id:start,start})),address,message:'',prep:''},duration,key,p.city);
      if(issue)return reject(issue,409);
      Object.assign(p,{total,deposit:flashDeposit(total),duration,address,slots,status:'offered',expires:shortOfferExpiry(Date.now())});
      delete p.waitSince;
      add('artist','Алекс готов выполнить татуировку и отправил варианты времени. Длительность: '+duration+' мин. Стоимость татуировки: $'+total+'.');
      send=notice('Алекс предложил даты для Flash','Открой заявку, выбери время и отправь скриншот депозита в течение 72 часов.');
    }else if(b.action==='proof'&&client&&p.status==='offered'){
      if(b.expires!==p.expires)return reject('Предложение обновилось. Открой заявку заново.',409);
      const start=params(b.start,80),proof=params(b.proof,80);
      if(!p.slots.includes(start)||Date.parse(start)<=Date.now()||!p.duration)return reject('Выбери доступное время из предложения.',409);
      if(!p.paid&&!await ownedImage(db,proof,user.userId))return reject('Приложи скриншот оплаты.');
      if(!p.paid&&b.acceptTerms!==true)return reject('Подтверди согласие с условиями записи перед отправкой скриншота.');
      if(Date.parse(p.expires||'')<=Date.now())return reject('Предложение истекло. Запроси новые даты.',409);
      const end=new Date(Date.parse(start)+p.duration*60000).toISOString();
      const status=p.paid?'confirmed':'flash_hold';
      reservation=reserve(db,key,row.data,start,end,p.city,status);
      condition=' AND EXISTS (SELECT 1 FROM reservations WHERE id=? AND status=?)';
      conditionArgs=[key,status];
      if(p.paid){
        p.appointment=start;p.status='booked';
        add('booking',confirmation(p,start));
        send=notice('Сеанс Flash забронирован',confirmation(p,start));
      }else{
        p.proof=proof;p.selected=start;p.accepted=now;p.status='review';
        delete p.rejection;
        add('client','Скриншот получен. Алекс проверит депозит. Сеанс пока не забронирован.');
        send=notice('Скриншот депозита Flash','Клиент выбрал время и прикрепил скриншот. Проверь депозит.','a.bolotskih@gmail.com',true);
      }
    }else if(b.action==='confirmDeposit'&&admin&&p.status==='review'&&p.selected&&p.proof){
      if(Date.parse(p.selected)<=Date.now())return reject('Выбранное время прошло. Отклони подтверждение с пояснением, чтобы предложить новые даты.',409);
      reservation=updateReservation('flash_hold','confirmed');
      condition=" AND EXISTS (SELECT 1 FROM reservations WHERE id=? AND status='confirmed')";
      conditionArgs=[key];
      p.status='booked';p.paid=true;p.appointment=p.selected;
      add('booking',confirmation(p,p.selected));
      send=notice('Сеанс Flash забронирован',confirmation(p,p.selected));
    }else if(b.action==='confirmDeposit'&&admin&&p.status==='review'&&!p.selected&&p.proof){
      // Earlier Flash requests received deposits before sending dates.
      p.paid=true;p.status='ready';
      add('artist','Алекс подтвердил получение депозита. Следующий шаг — выбор даты.');
      send=notice('Депозит Flash получен','Алекс подтвердил депозит и предложит даты без повторной оплаты.');
    }else if(b.action==='returnProof'&&admin&&p.status==='review'){
      const reason=params(b.reason,1600);
      if(!reason)return reject('Укажи причину и что клиенту сделать дальше.');
      if(p.selected)reservation=updateReservation('flash_hold','cancelled');
      p.rejection=reason;p.status=p.selected?'offered':'proof_retry';
      if(p.selected)p.expires=shortOfferExpiry(Date.now());
      delete p.selected;delete p.proof;delete p.accepted;
      add('artist',reason);
      send=notice('Подтверждение депозита Flash отклонено',reason+' Прикрепи новый скриншот в карточке заявки.'+(reservation?' Удержание времени снято.':''));
    }else if(b.action==='newDates'&&client&&p.status==='booked'&&p.move?.confirmed&&p.move.slots?.length){
      p.move.slots=[];
      add('client','Предложенные даты переноса не подходят. Клиент запросил новые варианты.'+(params(b.text,1600)?' Пожелания: '+params(b.text,1600):''));
      send=notice('Новый раунд дат переноса Flash','Предложи от одного до трёх новых вариантов. Оплата переноса остаётся подтверждённой.','a.bolotskih@gmail.com',true);
    }else if(b.action==='newDates'&&client&&['offered','expired','ready','frozen'].includes(p.status)){
      p.status=p.paid?'ready':'submitted';
      p.slots=[];
      delete p.waitSince;delete p.frozenAt;delete p.expires;
      add('client','Ни один вариант не подходит. Клиент запросил новые даты.'+(params(b.text,1600)?' Пожелания: '+params(b.text,1600):''));
      send=notice('Клиент Flash запросил новые даты','Открой заявку и предложи свободные даты.','a.bolotskih@gmail.com',true);
    }else if(b.action==='reschedule'&&client&&p.status==='booked'&&p.appointment&&!p.move){
      const remaining=Date.parse(p.appointment)-Date.now(),city=params(b.city,100),from=params(b.from,10),to=params(b.to,10);
      if(remaining<=0||!cities.includes(city)||!validDay(from)||!validDay(to)||from<studioDay(new Date(),city)||to<from)return reject('Укажи город и корректный диапазон будущих дат.');
      const feeDue=rescheduleFeeDue(remaining),proof=params(b.proof,80);
      if(feeDue&&!await ownedImage(db,proof,user.userId))return reject('Приложи скриншот оплаты переноса $100.');
      if(feeDue)reservation=updateReservation('confirmed','cancelled');
      p.move={city,from,to,feeDue,confirmed:!feeDue,...(feeDue?{proof}:{})};
      add('client','Клиент запросил перенос сеанса.');
      send=notice('Запрос на перенос Flash','Клиент запросил новые даты сеанса.','a.bolotskih@gmail.com',true);
    }else if(b.action==='offerMove'&&admin&&p.status==='booked'&&p.move){
      const move=p.move,slots=parseSlots(b.slots,move.city),address=formatStudioAddress(params(b.address,500));
      if(!slots||!address||!p.duration)return reject('Укажи даты и адрес.');
      const issue=await sessionConflict(db,{slots:slots.map(start=>({id:start,start})),address,message:'',prep:''},p.duration,key,move.city);
      if(issue)return reject(issue,409);
      if(!move.confirmed&&b.confirmed!==true)return reject('Сначала подтвердите оплату переноса.');
      Object.assign(move,{slots,address,confirmed:true,expires:shortOfferExpiry(Date.now())});
      add('artist','Алекс предложил даты для переноса.');
      send=notice('Новые даты для Flash','Открой заявку и подтверди новую дату.');
    }else if(b.action==='bookMove'&&client&&p.status==='booked'&&p.move?.confirmed&&p.duration){
      const start=params(b.start,80),move=p.move;
      if(sessionOfferExpired({expires:move.expires,slots:[],address:'',message:'',prep:''},JSON.parse(row.data).booking.updated))return reject('Срок предложения истёк (72 часа). Запроси новые даты.',409);
      if(!move.slots?.includes(start)||Date.parse(start)<=Date.now())return reject('Выбери доступную дату.');
      const end=new Date(Date.parse(start)+p.duration*60000).toISOString();
      reservation=reserve(db,key,row.data,start,end,move.city,'confirmed');
      condition=" AND EXISTS (SELECT 1 FROM reservations WHERE id=? AND start=? AND status='confirmed')";
      conditionArgs=[key,start];
      p.city=move.city;p.address=move.address;p.appointment=start;delete p.move;
      add('booking',confirmation(p,start));
      send=notice('Сеанс Flash перенесён',confirmation(p,start));
    }else if(b.action==='decline'&&admin&&p.status==='submitted'){
      const reason=params(b.reason,1600);
      if(!reason)return reject('Укажи причину отказа.');
      p.status='closed';add('artist',reason);
      send=notice('Ответ на заявку Flash',reason);
    }else if(b.action==='close'&&client&&p.status!=='closed'&&!p.appointment&&!p.paid&&p.status!=='review'){
      p.status='closed';add('client','Клиент закрыл проект.');
    }else if(b.action==='cancel'&&admin&&p.status==='booked'&&p.appointment&&!p.move){
      const reason=params(b.reason,1600);
      if(!reason)return reject('Укажи причину отмены.');
      reservation=updateReservation('confirmed','cancelled');
      delete p.appointment;delete p.selected;delete p.expires;
      p.slots=[];p.status='ready';add('artist',reason);
      send=notice('Сеанс Flash отменён',reason+' Алекс сможет предложить новые даты.');
    }else if(b.action==='restore'&&admin&&p.status==='completed'&&p.appointment&&p.completedAt&&Date.now()-Date.parse(p.completedAt)<7*86400000){
      p.completionReopenedFor=reopenedAppointment(p.appointment,new Date(Date.parse(p.appointment)+(p.duration||0)*60000).toISOString());
      p.status='booked';delete p.completedAt;add('system','Мастер отменил отметку о завершении сеанса.');
    }else if(b.action==='complete'&&admin&&p.status==='booked'&&!p.move&&p.appointment&&p.duration&&Date.parse(p.appointment)+p.duration*60000<=Date.now()){
      p.status='completed';p.completedAt=now;add('artist','Сеанс завершён.');
    }else if(b.action==='message'&&p.status!=='closed'){
      const message=params(b.text,4000);
      if(!message)return reject('Напиши сообщение.');
      const fromStudio=admin&&b.studio===true;
      add(fromStudio?'artist':'client',message);
      send=notice('Новое сообщение в заявке Flash','Открой переписку по заявке Flash.',fromStudio?undefined:'a.bolotskih@gmail.com',!fromStudio);
    }else return reject('Этот шаг сейчас недоступен. Обнови запись.',409);

    p.orderNumber??=await nextOrderNumber(db,new Date(p.created||p.updated));
    const update=db.prepare('UPDATE settings SET data=? WHERE id=? AND data=?'+condition).bind(JSON.stringify(stored),key,row.data,...conditionArgs);
    if(reservation){
      const [reserved,wrote]=await db.batch([reservation,update]);
      if(!reserved.meta.changes||!wrote.meta.changes)return reject('Время уже занято или заявка изменилась. Обнови запись.',409);
    }else if(!(await update.run()).meta.changes)return reject('Заявка изменилась. Обнови запись.',409);
    if(send)await send();
    return respond({booking:p});
  }catch(e){
    console.error('Flash booking failed',e instanceof Error?e.message:e);
    return reject('Не удалось сохранить запись. Попробуй снова.',500);
  }
}

function reserve(db:D1Database,key:string,before:string,start:string,end:string,city:string,status:string){
  const other=otherCityOnDay(start,city,key);
  return db.prepare(`INSERT INTO reservations(id,project_id,start,end,city,status)
    SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM settings WHERE id=? AND data=?)
    AND NOT EXISTS(SELECT 1 FROM reservations WHERE status IN ('confirmed','flash_hold') AND project_id<>? AND start<? AND end>?)
    AND NOT EXISTS(${other.query})
    ON CONFLICT(id) DO UPDATE SET start=excluded.start,end=excluded.end,city=excluded.city,status=excluded.status`)
    .bind(key,key,start,end,city,status,key,before,key,end,start,...other.args);
}

function parseSlots(value:unknown,city:string){
  if(!Array.isArray(value)||value.length<1||value.length>3)return null;
  const slots=value.map(local=>typeof local==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:[0-5]0$/.test(local)?localSessionTime(local,city):'');
  if(slots.some(start=>!(Date.parse(start)>Date.now()))||new Set(slots).size!==slots.length)return null;
  return slots.sort();
}

function confirmation(p:FlashBooking,start:string){
  const end=new Date(Date.parse(start)+p.duration!*60000).toISOString();
  return bookingConfirmation({start,end,city:p.city,address:p.address})+' Остаток к оплате: $'+(p.total!-p.deposit!)+'.';
}

async function ownedImage(db:D1Database,id:string,owner:string){
  if(!id)return false;
  return !!await db.prepare("SELECT 1 FROM assets WHERE id=? AND user_id=? AND type IN ('image/png','image/jpeg','image/webp') AND size>0").bind(id,owner).first();
}
