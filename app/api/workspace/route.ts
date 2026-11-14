import {env} from 'cloudflare:workers';
import {applyOfferExpiry,applyInactivity,applyFrozenExpiry,closureDeadline} from '../../project-inactivity';
import {getChatGPTUser,isStudioOwner} from '../../chatgpt-auth';
import {cities,cityName,projectStatus, shortOfferExpiry, offerDeadlineLabel, offerExpired, declineReply, uniqueAttachments, sessionDurations, durationLabel, studioZone, defaultSessionPrep, localSessionTime,type SessionOffer,type Project,type Mail,type Asset} from '../../model';
import {validateIntake,normalizeInstagram,sizeLabel,rangeLabel} from '../../intake';
import {findBodyZone} from '../../body-zones';
import {afterSessionDay,bookingConfirmation,sketchPaymentReceipt,sketchDueDate,sketchDueSentence,revisionClarificationRound,studioDay,validDay,fitsStudioHours,studioHoursError} from '../../model';
export const dynamic='force-dynamic';
function otherCityOnDay(start:string,city:string,projectId:string){
 const day=studioDay(new Date(start),city);
 const next=new Date(Date.parse(day)+86400000).toISOString().slice(0,10);
 const clauses:string[]=[], args:string[]=[projectId,city];
 const zones=new Map<string,string[]>();
 for(const name of cities){const zone=studioZone(name);zones.set(zone,[...(zones.get(zone)||[]),name]);}
 for(const names of zones.values()){
  clauses.push(`(city IN (${names.map(()=>'?').join(',')}) AND start >= ? AND start < ?)`);
  args.push(...names,localSessionTime(day+'T00:00',names[0]),localSessionTime(next+'T00:00',names[0]));
 }
 return {query:`SELECT city FROM reservations WHERE status='confirmed' AND project_id<>? AND city<>? AND (${clauses.join(' OR ')})`,args};
}
async function sessionConflict(db:D1Database,proposal:SessionOffer,duration:number,projectId:string,city:string){
 for(const [i,slot] of proposal.slots.entries()){
  const end=new Date(Date.parse(slot.start)+duration*60000).toISOString();
  if(!fitsStudioHours(slot.start,end,city))return 'Вариант '+(i+1)+'. '+studioHoursError;
  const other=otherCityOnDay(slot.start,city,projectId);
  const reserved=await db.prepare(other.query+' LIMIT 1').bind(...other.args).first<{city:string}>();
  if(reserved)return 'Вариант '+(i+1)+'. На эту дату уже есть подтверждённый сеанс в другом городе: '+cityName(reserved.city)+'. Выбери другую дату.';
  const conflict=await db.prepare("SELECT 1 FROM reservations WHERE status='confirmed' AND project_id<>? AND start < ? AND end > ? LIMIT 1").bind(projectId,end,slot.start).first();
  if(conflict)return 'Вариант '+(i+1)+' пересекается с другим подтверждённым сеансом. Выберите другое время.';
 }
 return '';
}
const bindings=()=>env as unknown as {DB:D1Database;BUCKET:R2Bucket;STRIPE_SECRET_KEY?:string;RESEND_API_KEY?:string;EMAIL_FROM?:string};
const fail=(message:string,status=400)=>Response.json({error:message},{status});
async function context(){const user=await getChatGPTUser();if(!user)throw Error("Войди, чтобы открыть проект.");return{user,e:bindings(),admin:isStudioOwner(user)};}
async function nextOrderNumber(db:D1Database, date:Date){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'2-digit',day:'2-digit',year:'2-digit'}).formatToParts(date);
 const prefix=['month','day','year'].map(k=>parts.find(p=>p.type===k)!.value).join('');
 const row=await db.prepare("INSERT INTO settings(id,data) VALUES (?, '1') ON CONFLICT(id) DO UPDATE SET data=CAST(CAST(settings.data AS INTEGER)+1 AS TEXT) WHERE CAST(settings.data AS INTEGER)<99 RETURNING data").bind('order-counter:'+prefix).first<{data:string}>();
 if(!row)throw Error("На сегодня приём новых заявок закрыт. Попробуй завтра.");
 return prefix+row.data.padStart(2,'0');
}
async function mail(p:Project,subject:string,text:string){const e=bindings();if(p.orderNumber)text+=`\n\nНомер заказа: ${p.orderNumber}\nПроверить статус: https://tattoo-orloff.alexorlove27.chatgpt.site/?project=${p.id}`;const m:Mail={id:crypto.randomUUID(),subject,text,created:new Date().toISOString(),status:'draft'};if(e.RESEND_API_KEY&&e.EMAIL_FROM&&!p.demo){try{const res=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${e.RESEND_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({from:e.EMAIL_FROM,to:[p.email],subject,text})});m.status=res.ok?'sent':'failed';}catch{m.status='failed';}}p.mail.unshift(m);}
async function put(p:Project,userId:string){p.updated=new Date().toISOString();await bindings().DB.prepare('INSERT INTO projects(id,user_id,data,updated_at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at').bind(p.id,userId,JSON.stringify(p),p.updated).run();}
function visibleProject(p:Project,admin:boolean){applyOfferExpiry(p);applyInactivity(p);applyFrozenExpiry(p);if(!admin){const {ideaRu: _translation,...publicProject}=p;p=publicProject;}return admin||(p.status==='ready'&&p.approvedVersion&&p.approvedVersion===p.versions.at(-1)?.id&&!p.rebookingRequired)?p:{...p,sessionOffer:undefined};}
export async function GET(req:Request){try{const{user,e,admin}=await context();const params=new URL(req.url).searchParams;const project=params.get('project');if(params.has('track'))return fail('Для поиска заказа укажи номер и email из заявки.');if(project!==null){const row=await e.DB.prepare('SELECT data FROM projects WHERE user_id=? AND id=? LIMIT 1').bind(user.userId,project).first<{data:string}>();if(!row)return fail('Заказ не найден в твоём аккаунте.',404);return Response.json({project:visibleProject(JSON.parse(row.data),false)},{headers:{'Cache-Control':'private, no-store'}});}const rows=await e.DB.prepare(admin?'SELECT * FROM projects ORDER BY updated_at DESC':'SELECT * FROM projects WHERE user_id=? ORDER BY updated_at DESC').bind(...(admin?[]:[user.userId])).all<{user_id:string;data:string}>();const projects=rows.results.map(row=>visibleProject(JSON.parse(row.data),admin));const settings=await e.DB.prepare('SELECT data FROM settings WHERE id=?').bind('studio').first<{data:string}>();const reservations=await e.DB.prepare("SELECT * FROM reservations WHERE status='confirmed'").all();return Response.json({projects,admin,settings:settings?JSON.parse(settings.data):{slots:[],visits:[]},reservations:admin?reservations.results:[],paymentsReady:!!e.STRIPE_SECRET_KEY,emailReady:!!(e.RESEND_API_KEY&&e.EMAIL_FROM)});}catch(x){return fail(x instanceof Error?x.message:"Не удалось загрузить проекты.",401);}}
export async function POST(req:Request){try{if(req.headers.get('origin')&&new URL(req.url).origin!==req.headers.get('origin'))return fail("Запрос с этого адреса не разрешён.",403);const{user,e,admin}=await context();const b=await req.json() as any;
if(b.action==='track'){const track=typeof b.track==='string'?b.track.trim():'';const email=typeof b.email==='string'?b.email.trim().toLowerCase():'';if(!/^\d{8}$/.test(track)||!email||email.length>254)return fail('Укажи номер заказа и email из заявки.');const row=await e.DB.prepare("SELECT data FROM projects WHERE user_id=? AND json_extract(data,'$.orderNumber')=? AND lower(trim(json_extract(data,'$.email')))=? LIMIT 1").bind(user.userId,track,email).first<{data:string}>();if(!row)return fail('Заказ не найден. Проверь номер и email из заявки.',404);return Response.json({project:visibleProject(JSON.parse(row.data),false)},{headers:{'Cache-Control':'private, no-store'}});}
if(b.action==='settings'){if(!admin)return fail("Доступно только мастеру.",403);await e.DB.prepare('INSERT INTO settings(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('studio',JSON.stringify(b.data)).run();return Response.json({ok:true});}
if(b.action==='create'){const d=b.data||{};delete d.ideaRu;const fieldErrors=validateIntake(d);if(Object.keys(fieldErrors).length)return Response.json({error:'Проверь отмеченные поля.',fieldErrors},{status:400});const zone=findBodyZone(d.bodyRegion,d.bodySide)!;Object.assign(d,{name:d.name.trim(),email:d.email.trim(),instagram:normalizeInstagram(d.instagram||''),size:sizeLabel(d.sizeInches),dates:rangeLabel(d.dateStart,d.dateEnd),placement:zone.placement,placementDetail:`${zone.label} · ${d.bodySide==='front'?'спереди':'сзади'}`});if(JSON.stringify(d).length>100000)return fail("Пожалуйста, сократи текст заявки.");const ids=[...((Array.isArray(d.assets)?d.assets:[]) as Asset[]).map(a=>a?.id),...(d.body?[d.body.id]:[])];if(ids.length>13||ids.some(id=>typeof id!=='string'))return fail('Проверь вложения заявки.');const assets=new Map<string,Asset>();for(const id of new Set(ids)){const asset=await e.DB.prepare('SELECT id,name,type,size FROM assets WHERE id=? AND user_id=? AND project_id IS NULL').bind(id,user.userId).first<Asset>();if(!asset)return fail('Одно из вложений черновика недоступно. Удали его и загрузи заново.');assets.set(id,asset);}d.assets=(Array.isArray(d.assets)?d.assets:[]).map((a:Asset)=>assets.get(a.id));if(d.body)d.body=assets.get(d.body.id);const now=new Date().toISOString();const orderNumber=await nextOrderNumber(e.DB,new Date(now));const p:Project={...d,orderNumber,id:crypto.randomUUID(),status:'submitted',created:now,updated:now,fee:150,credit:0,estimate:'',deposit:100,due:'',offerExpires:'',duration:180,rounds:0,extraAllowed:false,paid:false,depositPaid:false,versions:[],history:[{id:crypto.randomUUID(),kind:'client',text:"Заявка получена. Алекс рассмотрит её в течение 14 дней.",created:now}],mail:[],support:false};await put(p,user.userId);for(const id of assets.keys())await e.DB.prepare("UPDATE assets SET project_id=? WHERE id=? AND user_id=? AND project_id IS NULL").bind(p.id,id,user.userId).run();await mail(p,"Твоя заявка получена","Твоя заявка на индивидуальный эскиз получена. Алекс рассмотрит её в течение 14 дней. Заявка не бронирует сеанс и не обязывает к оплате.");await put(p,user.userId);return Response.json({project:p});}
const row=await e.DB.prepare('SELECT * FROM projects WHERE id=?').bind(b.id).first<{user_id:string;data:string}>();if(!row||(!admin&&row.user_id!==user.userId))return fail("Проект не найден.",404);let p=JSON.parse(row.data) as Project;if(b.action==='save_idea_translation'){
 if(!admin)return fail('Доступно только мастеру.',403);
 const translation=typeof b.text==='string'?b.text.trim():'';
 if(!translation||translation.length>16000)return fail('Введи русский перевод, до 16 000 символов.');
 const updated=await e.DB.prepare("UPDATE projects SET data=json_set(data,'$.ideaRu',?) WHERE id=? RETURNING data").bind(translation,p.id).first<{data:string}>();
 if(!updated)return fail('Проект не найден.',404);
 return Response.json({project:visibleProject(JSON.parse(updated.data),true)});
}applyOfferExpiry(p);applyInactivity(p);applyFrozenExpiry(p);if(p.status==='closed')return fail('Проект закрыт. Чтобы продолжить, отправь новую заявку.',409);if(afterSessionDay(p)&&!p.reschedule&&['request_reschedule','book_reschedule','offer_reschedule','confirm_reschedule_fee'].includes(b.action))return fail('Этот сеанс уже завершён.');const parseSessionOffer=(city=p.city):SessionOffer|null=>{
 const o=b.sessionOffer;
 if(!Array.isArray(o?.starts)||o.starts.length<1||o.starts.length>3||!sessionDurations.includes(p.duration)||typeof o.address!=='string'||!o.address.trim()||o.address.length>500)return null;
 const starts=o.starts.map((v:unknown)=>typeof v==='string'&&/T\d{2}:[0-5]0$/.test(v)?localSessionTime(v,city):'');
 if(starts.some((v:string)=>!v||Date.parse(v)<=Date.now())||new Set(starts).size!==starts.length)return null;
 return {address:o.address.trim(),message:typeof o.message==='string'?o.message.trim().slice(0,2000):'',prep:(typeof o.prep==='string'?o.prep.trim().slice(0,2000):'')||defaultSessionPrep,slots:starts.map((start:string)=>({id:crypto.randomUUID(),start}))};
 };const oldStatus=p.status, oldMailCount=p.mail.length;const now=new Date().toISOString();const add=(kind:string,text:string,assets?:any[])=>p.history.unshift({id:crypto.randomUUID(),kind,text,created:now,assets});
if(b.action==='accept_venmo'||b.action==='venmo_proof'){
 if(row.user_id!==user.userId||p.demo)return fail('Действие недоступно.',403);
 if(p.status!=='offered'||p.paid||p.venmoProof||offerExpired(p.offerExpires))return fail('Это предложение больше не принимает скриншоты. Обнови проект.',409);
 if(typeof b.assetId!=='string')return fail('Прикрепи скриншот оплаты.');
 const proof=await e.DB.prepare('SELECT id,name,type,size FROM assets WHERE id=? AND user_id=?').bind(b.assetId,user.userId).first<Asset>();
 if(!proof||!['image/png','image/jpeg','image/webp'].includes(proof.type)||proof.size<1)return fail('Загрузи свой скриншот в JPG, PNG или WebP.');
 if(offerExpired(p.offerExpires))return fail('Срок предложения истёк. Обнови проект.',409);
 p.venmoAccepted=now;p.venmoProof=proof;p.lastClientWait=undefined;p.updated=now;
 add('client','Предложение принято. Скриншот получен. Алекс проверит поступление.');
 const write=await e.DB.prepare('UPDATE projects SET data=?,updated_at=? WHERE id=? AND data=?').bind(JSON.stringify(p),now,p.id,row.data).run();
 if(!write.meta.changes)return fail('Проект обновился. Открой его заново.',409);
 return Response.json({project:visibleProject(p,admin)});
}
else if(b.action==='resubmit_expired_offer'){
 if(row.user_id!==user.userId||p.demo||p.status!=='offer_expired')return fail('Повторная отправка недоступна.',403);
 const idea=typeof b.idea==='string'?b.idea.trim():'', zone=findBodyZone(b.region,b.side), size=b.size;
 if(!idea||idea.length>16000||!['front','back'].includes(b.side)||!zone||zone.policy==='unavailable'||!Number.isFinite(size)||size<1||size>12||size*2%1!==0)return fail('Проверь описание, место и размер татуировки.');
 if(!Array.isArray(b.assetIds)||b.assetIds.length>12||b.assetIds.some((id:unknown)=>typeof id!=='string'))return fail('Можно добавить до 12 файлов.');
 const assets:Asset[]=[];
 for(const id of new Set<string>(b.assetIds)){
  const asset=await e.DB.prepare('SELECT id,name,type,size FROM assets WHERE id=? AND user_id=?').bind(id,user.userId).first<Asset>();
  if(!asset||asset.size<1)return fail('Не удалось найти один из файлов.');
  assets.push(asset);
 }
 if(idea!==p.idea)p.ideaRu=undefined;
 Object.assign(p,{idea,bodyRegion:zone.id,bodySide:b.side,placement:zone.placement,placementDetail:zone.label+' · '+(b.side==='front'?'спереди':'сзади'),sizeInches:size,size:sizeLabel(size),assets:uniqueAttachments([...p.assets,...assets]),status:'submitted',offerExpires:'',estimate:'',due:'',lastClientWait:undefined,updated:now});
 add('client','Заявка обновлена и отправлена Алексу на повторное рассмотрение.',assets);
 const write=await e.DB.prepare('UPDATE projects SET data=?,updated_at=? WHERE id=? AND data=?').bind(JSON.stringify(p),now,p.id,row.data).run();
 if(!write.meta.changes)return fail('Проект обновился. Открой его заново.',409);
 return Response.json({project:visibleProject(p,admin)});
}
else if(b.action==='rebooking_proof'){
 if(row.user_id!==user.userId||p.status!=='ready'||!p.rebookingRequired||p.demo)return fail('Сейчас плата за повторную запись не требуется.',403);
 if(typeof b.assetId!=='string')return fail('Прикрепи скриншот оплаты.');
 const proof=await e.DB.prepare('SELECT id,name,type,size FROM assets WHERE id=? AND user_id=?').bind(b.assetId,user.userId).first<NonNullable<Project['rebookingProof']>>();
 if(!proof||!['image/png','image/jpeg','image/webp'].includes(proof.type)||proof.size<1)return fail('Загрузи свой скриншот в JPG, PNG или WebP.');
 p.rebookingProof=proof;add('client','Скриншот оплаты повторной записи получен. Алекс проверит поступление.');
}
else if(b.action==='client_message'&&p.status!=='frozen'){if(['closed','declined','completed'].includes(p.status))return fail("Проект закрыт. Можно отправить новую заявку.");if(!b.text?.trim())return fail("Напиши сообщение.");add('client',b.text,uniqueAttachments(b.assets));if(p.status!=='offer_expired')p.lastClientWait=undefined;}
else if(b.action==='change_city'){
 if(row.user_id!==user.userId||!['submitted','questions','offered','queued','review','revision','extra_requested','ready','offer_expired'].includes(p.status)||p.appointment||!cities.includes(b.city))return fail('Сейчас город можно изменить только через перенос записи.',409);
 if(p.city!==b.city){p.city=b.city;p.sessionOffer=undefined;p.lastClientWait=undefined;add('system','Клиент изменил город: '+cityName(p.city)+'. Алекс предложит время в новом городе.');}
}
else if(b.action==='slots_unavailable'){
 if(row.user_id!==user.userId)return fail('Действие доступно только клиенту.',403);
 const text=typeof b.text==='string'?b.text.trim().slice(0,2000):'';
 if(!text)return fail('Укажи, когда тебе удобно.');
 if(p.status==='ready'&&p.sessionOffer){p.sessionOffer=undefined;p.lastClientWait=undefined;}
 else if(p.status==='booked'&&p.reschedule?.offer&&!p.reschedule.feeDue){p.reschedule.offer=undefined;}
 else return fail('Сейчас запрос других дат недоступен.',409);
 add('client','Ни один вариант не подходит. Удобное время: '+text);
}
else if(b.action==='answer_revision_proposal'){
 const proposal=p.revisionProposal;
 if(row.user_id!==user.userId||!proposal||!['revision','extra_requested'].includes(p.status)||typeof b.accept!=='boolean')return fail('Предложение недоступно.',409);
 if(b.accept&&proposal.due<studioDay(new Date(),p.city))return fail('Срок уже прошёл. Попроси Алекса обновить предложение.');
 if(b.accept){p.due=proposal.due;if(proposal.resumeStatus==='extra_requested')p.rounds=3;p.status='revision';}
 else {p.status='review';p.revisionToClarify=proposal.resumeStatus==='extra_requested'?3:p.rounds;}
 p.revisionProposal=undefined;p.lastClientWait=undefined;
 add('client',b.accept?'Клиент принял условия правок: доплата $'+proposal.fee+', срок '+sketchDueSentence(proposal.due):'Клиент отклонил встречное предложение. Текущая версия эскиза доступна в проекте.');
}
else if(b.action==='approve'){if(!['review','ready'].includes(p.status)||!p.versions.length)return fail("Пока нет эскиза, который можно утвердить.");p.approvedVersion=p.versions.at(-1)!.id;p.revisionToClarify=undefined;p.status='ready';p.lastClientWait=p.sessionOffer?.slots.some(s=>Date.parse(s.start)>Date.now())?now:undefined;add('client',"Эскиз утверждён. Можно выбрать сеанс.");await mail(p,"Твой эскиз утверждён","Эскиз утверждён. Если Алекс уже предложил время, выбери и подтверди один из вариантов в проекте.");}
else if(b.action==='revision'){
 if(!['review','ready'].includes(p.status)||!p.versions.length)return fail('На этом этапе запрос правок недоступен.');
 if(!b.text?.trim())return fail('Собери пожелания по изменениям в одном сообщении.');
 const clarification=revisionClarificationRound(p);
 if(p.extraDenied&&!clarification)return fail('Дополнительный раунд для этого проекта недоступен.');
 if(p.rounds>=3&&!clarification)return fail('Все раунды правок использованы.');
 const round=clarification??p.rounds+1;
 p.revisionToClarify=undefined;
 p.approvedVersion=undefined;
 p.lastClientWait=undefined;
 if(round===3){p.status='extra_requested';}
 else {p.rounds=round;p.status='revision';}
 const label=clarification?`Уточнены пожелания для раунда ${round}`:round===3?'Запрошен дополнительный 3-й раунд':`Запрошен раунд ${round}`;
 add('revision',label+': '+b.text,uniqueAttachments(b.assets));
}
else if(b.action==='resume'||(b.action==='client_message'&&p.status==='frozen')){
 if(p.status!=='frozen'||row.user_id!==user.userId)return fail("Разморозить может только клиент проекта.",403);
 const expires=closureDeadline(p);
 if(!Number.isFinite(expires)||Date.now()>=expires)return fail("3 месяца для возвращения истекли. Отправь новую заявку.");
 const message=typeof b.text==='string'?b.text.trim():'';
 if(b.action==='client_message'&&!message)return fail('Напиши сообщение.');
 p.status=p.statusBeforeFreeze||'questions';p.frozenAt=undefined;p.statusBeforeFreeze=undefined;p.lastClientWait=message?undefined:now;
 add('client',message?'Клиент разморозил проект. '+message:'Клиент разморозил проект и вернулся к предыдущему шагу.');
}
else if(b.action==='close'){if(p.appointment)return fail("Напиши Алексу в переписке проекта, чтобы отменить запись на сеанс.");p.status='closed';p.lastClientWait=undefined;add('client',"Клиент закрыл проект.");}
else if(b.action==='checkout'){
 if(b.phase==='session')return fail('Первый сеанс бронируется без предварительной оплаты.');
 if(!e.STRIPE_SECRET_KEY)return fail('Онлайн-оплата ещё не подключена. Деньги не списывались.',503);
 if(row.user_id!==user.userId||p.demo||p.status!=='offered'||offerExpired(p.offerExpires))return fail('Перед оплатой попроси Алекса обновить предложение.');
 const body=new URLSearchParams({mode:'payment',locale:'ru',success_url:new URL('/?payment=received',req.url).href,cancel_url:new URL('/',req.url).href,'line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':String(Math.round(p.fee*100)),'line_items[0][price_data][product_data][name]':'Tattoo Orloff — Разработка эскиза','line_items[0][quantity]':'1','metadata[project]':p.id,'metadata[phase]':'design','customer_email':p.email});
 const response=await fetch('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers:{Authorization:`Bearer ${e.STRIPE_SECRET_KEY}`,'Content-Type':'application/x-www-form-urlencoded'},body});
 const data=await response.json() as {url?:string};
 if(!response.ok||!data.url)return fail('Платёжный сервис недоступен. Свяжись с Алексом.',502);
 return Response.json({url:data.url});
}
else if(b.action==='request_reschedule'){
 if(row.user_id!==user.userId)return fail('Только клиент может отправить запрос.',403);
 const remaining=Date.parse(p.appointment?.start||'')-Date.now();
 if(p.status!=='booked'||!p.approvedVersion||!(remaining>0)||p.reschedule)return fail('Нет активной записи, доступной для переноса.');
 const city=b.city??p.city;
 if(!cities.includes(city))return fail('Выбери город из списка.');
 const today=studioDay(new Date(),city);
 if(!validDay(b.from)||!validDay(b.to)||b.from<today||b.to<b.from)return fail('Укажи корректный диапазон дат.');
 const feeDue=remaining<7*86400000;
 const proof=feeDue&&typeof b.assetId==='string'?await e.DB.prepare('SELECT id,name,type,size FROM assets WHERE id=? AND user_id=? AND project_id IS NULL').bind(b.assetId,user.userId).first<NonNullable<Project['rebookingProof']>>():null;
 if(feeDue&&(!proof||!['image/png','image/jpeg','image/webp'].includes(proof.type)||proof.size<1))return fail('Приложи скриншот оплаты $100.');
 if(proof)await e.DB.prepare('UPDATE assets SET project_id=? WHERE id=?').bind(p.id,proof.id).run();
 p.reschedule={city,from:b.from,to:b.to,feeDue,feeConfirmed:!feeDue,proof:proof||undefined};
 if(feeDue)await e.DB.prepare("UPDATE reservations SET status='cancelled' WHERE project_id=? AND status='confirmed'").bind(p.id).run();
 add('client','Запрос на перенос: с '+sketchDueDate(b.from)+' по '+sketchDueSentence(b.to)+(' Город: '+cityName(city)+'.')+(feeDue?' Скриншот оплаты приложен. Старая запись освобождена.':''));
}
else if(b.action==='book_reschedule'){
 if(row.user_id!==user.userId)return fail('Только клиент может подтвердить перенос.',403);
 const q=p.reschedule,prev=p.appointment,offer=q?.offer;
 if(p.status!=='booked'||!prev||!q?.feeConfirmed||!offer)return fail('Нет вариантов для переноса.');
 const slot=offer.slots.find(s=>s.id===b.slotId);if(!slot||Date.parse(slot.start)<=Date.now())return fail('Этот вариант недоступен.');
 const end=new Date(Date.parse(slot.start)+Date.parse(prev.end)-Date.parse(prev.start)).toISOString();
 const city=q.city||p.city;
 if(!fitsStudioHours(slot.start,end,city))return fail(studioHoursError);
 const other=otherCityOnDay(slot.start,city,p.id);
 const free="SELECT 1 FROM reservations WHERE status='confirmed' AND project_id<>? AND start < ? AND end > ?";
 if(q.feeDue){
  const reservationId=crypto.randomUUID();
  p.city=city;p.appointment={...prev,city,start:slot.start,end,address:offer.address,prep:offer.prep,rescheduled:true};p.reschedule=undefined;p.updated=now;
  const confirmation=bookingConfirmation(p.appointment);
  add('booking',confirmation);
  const booked=JSON.stringify(p);
  // Some older transfers still have a confirmed reservation. Replace it only
  // after allocating the new slot, in the same database transaction.
  const [reservation]=await e.DB.batch([
   e.DB.prepare("INSERT INTO reservations(id,project_id,start,end,city,status) SELECT ?,?,?,?,?,'confirmed' WHERE NOT EXISTS("+free+") AND NOT EXISTS("+other.query+") AND EXISTS(SELECT 1 FROM projects WHERE id=? AND data=?)").bind(reservationId,p.id,slot.start,end,city,p.id,end,slot.start,...other.args,p.id,row.data),
   e.DB.prepare("UPDATE reservations SET status='cancelled' WHERE project_id=? AND id<>? AND status='confirmed' AND EXISTS(SELECT 1 FROM reservations WHERE id=?)").bind(p.id,reservationId,reservationId),
   e.DB.prepare("UPDATE projects SET data=?,updated_at=? WHERE id=? AND EXISTS(SELECT 1 FROM reservations WHERE id=?)").bind(booked,now,p.id,reservationId)
  ]);
  if(!reservation.meta.changes)return fail('Этот вариант больше недоступен. Выбери другое время или напиши Алексу.',409);
  await mail(p,'Сеанс перенесён',confirmation);
  await e.DB.prepare("UPDATE projects SET data=? WHERE id=? AND data=?").bind(JSON.stringify(p),p.id,booked).run();
  return Response.json({project:visibleProject(p,admin)});
 }
 const result=await e.DB.prepare("UPDATE reservations SET start=?,end=?,city=? WHERE project_id=? AND status='confirmed' AND start=? AND end=? AND NOT EXISTS("+free+") AND NOT EXISTS("+other.query+")").bind(slot.start,end,city,p.id,prev.start,prev.end,p.id,end,slot.start,...other.args).run();
 if(!result.meta.changes)return fail('Этот вариант больше недоступен. Выбери другое время или напиши Алексу.',409);
 p.city=city;p.appointment={...prev,city,start:slot.start,end,address:offer.address,prep:offer.prep,rescheduled:true};p.reschedule=undefined;
 const confirmation=bookingConfirmation(p.appointment);add('booking',confirmation);await put(p,row.user_id);await mail(p,'Сеанс перенесён',confirmation);
}
else if(b.action==='book'){if(p.status!=='ready'||!p.approvedVersion||!p.paid||p.rebookingRequired)return fail("Сначала утверди оплаченный эскиз и, если требуется, оплати повторную запись.");if(row.user_id!==user.userId)return fail('Подтвердить может только клиент проекта.',403);const slot=p.sessionOffer?.slots.find(s=>s.id===b.slotId);if(!slot)return fail('Выбери один из вариантов, предложенных Алексом.');const start=new Date(slot.start),end=new Date(+start+p.duration*60000);if(+start<=Date.now()||!Number.isFinite(+end))return fail("Это окно слишком короткое или уже прошло.");if(!fitsStudioHours(start.toISOString(),end.toISOString(),p.city))return fail(studioHoursError);const other=otherCityOnDay(slot.start,p.city,p.id);const result=await e.DB.prepare("INSERT INTO reservations(id,project_id,start,end,city,status) SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM reservations WHERE status='confirmed' AND start < ? AND end > ?) AND NOT EXISTS(SELECT 1 FROM reservations WHERE status='confirmed' AND project_id=?) AND NOT EXISTS("+other.query+")").bind(crypto.randomUUID(),p.id,start.toISOString(),end.toISOString(),p.city,'confirmed',end.toISOString(),start.toISOString(),p.id,...other.args).run();if(!result.meta.changes)return fail("Это время уже занято. Выбери другой вариант или напиши Алексу.",409);p.appointment={start:start.toISOString(),end:end.toISOString(),city:p.city,rescheduled:false,address:p.sessionOffer!.address,prep:p.sessionOffer!.prep};p.sessionOffer=undefined;p.status='booked';const confirmation=bookingConfirmation(p.appointment);add('booking',confirmation);await put(p,row.user_id);await mail(p,'Твой сеанс забронирован',[confirmation,p.appointment.prep,'Если планы изменятся, напиши Алексу. До встречи!'].filter(Boolean).join(' '));}
else{if(!admin)return fail("Доступно только мастеру.",403);
if(b.action==='offer'){if(!['submitted','questions','offered'].includes(p.status)||p.paid||p.venmoProof)return fail('Предложение на этом этапе недоступно.');const fee=b.previouslyPaid===true?150:b.fee===undefined?p.fee:Number(b.fee),credit=0,deposit=100,duration=Number(b.duration);if(!Number.isSafeInteger(fee)||fee<1||fee>100000||!Number.isFinite(credit)||credit<0||credit>fee||!Number.isFinite(deposit)||deposit<1||!sessionDurations.includes(duration))return fail("Проверь суммы и длительность сеанса.");const deadline=new Date(b.due),limit=new Date();p.city==='Boston'?limit.setMonth(limit.getMonth()+3):limit.setFullYear(limit.getFullYear()+1);if(!Number.isFinite(+deadline)||+deadline<=Date.now()||+deadline>+limit)return fail("Выбери будущий срок: в пределах 3 месяцев для Бостона или 1 года для других городов.");const offerExpires=shortOfferExpiry(Date.parse(now));if(!validDay(b.due)||Date.parse(localSessionTime(b.due+'T00:00',p.city))<=Date.parse(offerExpires))return fail('Дата готовности эскиза должна быть позже срока оплаты (72 часа после отправки).');if(!b.estimate?.trim()||!offerExpires)return fail("Укажи примерную цену татуировки и дату готовности.");Object.assign(p,{fee,credit,deposit,duration,due:b.due,offerExpires,estimate:b.estimate,status:'offered',venmoAccepted:undefined,lastClientWait:now});const sketchDate=new Intl.DateTimeFormat('ru-RU',{dateStyle:'long',timeZone:'UTC'}).format(deadline);const estimate=/^\d+(?:[.,]\d+)?$/.test(p.estimate.trim())?'$'+p.estimate.trim():p.estimate.trim();const summary=[b.text?.trim()||'Алекс подготовил предложение по стоимости и срокам.', 'Разработка эскиза: $'+fee+'.', 'Примерная цена татуировки: '+estimate+'.', 'Срок готовности эскиза: '+sketchDate.replace(/\.*$/,'.'), 'Дату сеанса можно выбрать после утверждения эскиза.'].join('\n');add('artist',summary);if(b.previouslyPaid===true){p.paid=true;p.status='queued';p.lastClientWait=undefined;const receipt=sketchPaymentReceipt(p.due);add('payment',receipt);await mail(p,'Оплата эскиза подтверждена',summary+'\n'+receipt);}else await mail(p,"Предложение по разработке эскиза",summary+'\nПредложение действительно до '+offerDeadlineLabel(offerExpires,p.city)+'.');}
else if(b.action==='question'){if(!b.text?.trim())return fail("Напиши свои вопросы.");p.status='questions';p.lastClientWait=now;add('artist',b.text);await mail(p,"Вопрос о твоей идее",b.text);}
else if(b.action==='decline'){if(!['submitted','questions'].includes(p.status)||p.paid)return fail('На этом этапе отказ недоступен.');const reply=typeof b.text==='string'&&b.text.trim()||declineReply;p.status='declined';p.lastClientWait=undefined;add('artist',reply);await mail(p,"О твоей идее татуировки",reply);}
else if(b.action==='offer_reschedule'){
 const q=p.reschedule;
 if(p.status!=='booked'||!p.appointment||!q)return fail('Нет активного запроса на перенос.');
 if(q.feeDue&&!q.feeConfirmed&&(!q.proof||b.confirmFee!==true))return fail('Проверь поступление платы за перенос перед отправкой вариантов.');
 const city=q.city||p.city;
 const proposal=parseSessionOffer(city);if(!proposal)return fail('Укажи от 1 до 3 разных будущих вариантов времени и адрес студии.');
 const collision=await sessionConflict(e.DB,proposal,(Date.parse(p.appointment.end)-Date.parse(p.appointment.start))/60000,p.id,city);if(collision)return fail(collision,409);
 if(!q.feeConfirmed){q.feeConfirmed=true;add('payment','Алекс подтвердил плату за перенос.');}
 q.offer=proposal;add('artist','Алекс предложил новое время. Выбери вариант в проекте.');await mail(p,'Варианты переноса сеанса',p.history[0].text);
}
else if(b.action==='offer_sessions'){if(!p.paid||p.appointment||p.status!=='ready'||!p.approvedVersion)return fail('Предложить время можно после утверждения эскиза и до записи.');const proposal=parseSessionOffer();if(!proposal)return fail('Укажи от 1 до 3 разных будущих дат и адрес студии.');const collision=await sessionConflict(e.DB,proposal,p.duration,p.id,p.city);if(collision)return fail(collision,409);p.sessionOffer=proposal;p.lastClientWait=now;const msg=(proposal.message||'Вот варианты времени для твоего сеанса.')+' Выбери и подтверди время в проекте после утверждения эскиза.';add('artist',msg);await mail(p,'Варианты записи на сеанс',msg);}
else if(b.action==='reject_proof'){
 const repeat=b.phase==='session';
 if(repeat?!(p.status==='ready'&&p.rebookingRequired):!(p.status==='offered'&&!p.paid))return fail('На этом этапе скриншот не проверяется.');
 if(repeat)p.rebookingProof=undefined;
 else {p.venmoProof=undefined;p.venmoAccepted=undefined;p.offerExpires=shortOfferExpiry(Date.parse(now));p.lastClientWait=now;}
 const text=typeof b.text==='string'?b.text.trim().slice(0,2000):'';
 add('system',['Алекс не смог подтвердить оплату по скриншоту. Пришли актуальный скриншот в карточке проекта.',text].filter(Boolean).join(' '));
}
else if(b.action==='propose_revision'){
 if(!p.paid||!['revision','extra_requested'].includes(p.status) )return fail('Встречное предложение доступно во время раунда правок.');
 if(!Number.isSafeInteger(b.fee)||b.fee<0||b.fee>100000)return fail('Укажи целое число долларов от 0 до 100 000, без запятых и точек.');
 if(!validDay(b.due)||b.due<studioDay(new Date(),p.city))return fail('Укажи новый срок готовности эскиза.');
 const text=typeof b.text==='string'?b.text.trim().slice(0,2000):'';
 p.revisionProposal={due:b.due,fee:b.fee,text,resumeStatus:p.status};
 add('artist',['Новые условия правок: доплата $'+b.fee+', срок '+sketchDueSentence(b.due),text].filter(Boolean).join(' '));
}
else if(b.action==='confirm_payment'){if(b.sessionOffer)return fail('Варианты добавляются при отправке эскиза.');if(p.paid&&b.phase!=='session')return fail('Оплата эскиза уже подтверждена.');const reference=typeof b.reference==='string'?b.reference.trim():'';if(b.phase==='session'){if((!p.rebookingRequired||p.status!=='ready'))return fail('Плата за повторную запись не требуется.');p.rebookingRequired=false;}else{if(p.status!=='offered')return fail("Сначала отправь предложение.");p.paid=true;p.status='queued';p.lastClientWait=undefined;}const receipt=b.phase==='session'?'Мастер подтвердил плату за повторную запись.':sketchPaymentReceipt(p.due);add('payment',receipt);await mail(p,"Оплата подтверждена",receipt);}
else if(b.action==='version'){if(p.revisionProposal||!p.paid||!['queued','revision','review','ready'].includes(p.status))return fail("Нужен активный проект с подтверждённой оплатой разработки.");const proposal=parseSessionOffer();if(!proposal)return fail('Добавь от 1 до 3 разных будущих дат и адрес студии.');const collision=await sessionConflict(e.DB,proposal,p.duration,p.id,p.city);if(collision)return fail(collision,409);if(!b.asset?.id)return fail("Прикрепи изображение эскиза.");const asset=await e.DB.prepare('SELECT id FROM assets WHERE id=? AND user_id=?').bind(b.asset.id,user.userId).first();if(!asset)return fail("Загруженный файл не найден.");await e.DB.prepare('UPDATE assets SET project_id=? WHERE id=?').bind(p.id,b.asset.id).run();p.sessionOffer=proposal;p.revisionToClarify=undefined;p.versions.push({id:crypto.randomUUID(),asset:b.asset,note:b.text||'',created:now,round:p.rounds});p.status='review';p.approvedVersion=undefined;p.lastClientWait=now;const heading=p.versions.length===1?'Ваш эскиз готов.':'Готов '+(p.versions.length===2?'второй':p.versions.length===3?'третий':'новый')+' вариант эскиза.';const readyText=[heading,b.text?.trim()].filter(Boolean).join('\n');add('artist',readyText);await mail(p,"Эскиз готов к просмотру",readyText);}
else if(b.action==='extra'){if(p.revisionProposal)return fail('Дождись ответа на встречное предложение.');if(p.status!=='extra_requested')return fail("Запроса на дополнительный раунд нет.");if(b.accept){p.rounds=3;p.status='revision';p.approvedVersion=undefined;p.extraAllowed=true;}else{p.status='review';p.extraDenied=true;p.lastClientWait=now;}add('artist',b.text||(b.accept?"Я готов сделать этот финальный раунд правок.":"Я рассмотрел запрос и решил оставить текущий вариант без дополнительных изменений."));await mail(p,"О дополнительном раунде правок",p.history[0].text);}
else if(b.action==='session_duration'){if(p.status!=='ready'||!p.paid||!p.approvedVersion||p.appointment)return fail('Длительность можно изменить после утверждения эскиза и до записи.');const duration=Number(b.duration);if(!sessionDurations.includes(duration))return fail('Выбери длительность из списка.');if(duration!==p.duration){p.duration=duration;p.sessionOffer=undefined;add('artist','Длительность сеанса обновлена: '+durationLabel(duration)+'.');}}
else if(b.action==='session_details'){if(!p.paid)return fail("Сначала подтверди оплату разработки.");const duration=Number(b.duration),deposit=100;if(!b.estimate?.trim()||!sessionDurations.includes(duration)||!Number.isFinite(deposit)||deposit<1)return fail("Проверь цену татуировки и длительность.");p.estimate=b.estimate;p.duration=duration;p.deposit=deposit;add('artist',`Итоговая цена татуировки: ${p.estimate}. Сеанс с подготовкой: ${p.duration} мин.`);await mail(p,"Детали твоего сеанса",p.history[0].text);}
else if(b.action==='deadline'){const deadline=new Date(b.due);if(!Number.isFinite(+deadline)||+deadline<=Date.now())return fail("Выбери будущую дату готовности.");p.due=b.due;if(p.frozenAt){p.status=p.versions.length?'review':'queued';p.frozenAt=undefined;}add('artist',['Алексу нужно немного больше времени, чтобы подготовить '+(p.versions.length?'обновлённый эскиз.':'эскиз.'),'Новый срок: '+sketchDueSentence(p.due),b.text?.trim()].filter(Boolean).join(' '));await mail(p,"Обновление сроков проекта",p.history[0].text);}
else if(b.action==='reschedule_cancel'){
 if(p.status!=='booked'||!p.appointment)return fail('Нет активной записи.');
 if(!['late_cancel','no_show','artist','early_cancel'].includes(b.reason))return fail('Выбери причину отмены.');
 const remaining=Date.parse(p.appointment.start)-Date.now();
 if(b.reason==='no_show'&&remaining>0)return fail('Сеанс ещё не начался.');
 if(b.reason==='early_cancel'&&remaining<7*86400000)return fail('До сеанса меньше 7 дней.');
 if(b.reason==='late_cancel'&&remaining<=0)return fail('Если время сеанса уже наступило, выбери неявку.');
 if(b.reason==='late_cancel'&&remaining>=7*86400000)return fail('До сеанса не менее 7 дней. Отметь своевременный перенос.');
 await e.DB.prepare("UPDATE reservations SET status='cancelled' WHERE project_id=? AND status='confirmed'").bind(p.id).run();
 p.appointment=undefined;p.sessionOffer=undefined;p.status='ready';p.reschedule=undefined;p.rebookingProof=undefined;p.rebookingRequired=b.reason==='late_cancel'||b.reason==='no_show';
 add('artist',p.rebookingRequired?'Запись отменена. Перед новой записью нужно внести невозвратную плату $100. Она не входит в цену татуировки.':'Запись отменена. Можно выбрать новое время при наличии мест в твоём городе.');
}
else if(b.action==='unbook'){await e.DB.prepare("UPDATE reservations SET status='cancelled' WHERE project_id=?").bind(p.id).run();p.appointment=undefined;p.reschedule=undefined;p.status='revision';p.approvedVersion=undefined;add('artist',b.text||"Запись освобождена. Новую дату согласуем после доработки эскиза.");}
else if(b.action==='maintenance'){applyInactivity(p);}
else if(b.action==='complete'){if(p.status!=='booked'||!p.appointment||p.reschedule||!Number.isFinite(Date.parse(p.appointment.end))||Date.parse(p.appointment.end)>Date.now())return fail('Сеанс можно отметить завершённым после окончания записи.');p.completedAt=now;p.status='completed';p.reschedule=undefined;add('artist',"Сеанс завершён.");await mail(p,"Спасибо за доверие","Черновик рекомендаций по уходу: следуй инструкциям по повязке, которые получил на сеансе. Держи татуировку в чистоте, избегай замачивания и прямого солнца, пока она заживает. Если возникнут вопросы, напиши Алексу.");}
else if(b.action==='restore_completed'){
 if(p.status!=='completed'||!p.appointment||!p.completedAt||Date.now()-Date.parse(p.completedAt)>=7*86400000)return fail('Срок восстановления истёк или восстановление недоступно.');
 p.status='booked';p.completedAt=undefined;add('system','Мастер отменил отметку о завершении сеанса.');
}
else return fail("Неизвестное действие.");}
if(p.status!==oldStatus&&p.mail.length===oldMailCount){await put(p,row.user_id);await mail(p,"Статус заказа обновился",`Текущий этап: ${projectStatus(p)}.`);}await put(p,row.user_id);return Response.json({project:visibleProject(p,admin)});}catch(x){return fail(x instanceof Error?x.message:"Не удалось сохранить изменения.");}}
