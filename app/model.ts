export type Asset={id:string;name:string;type:string;size:number};
export type Version={id:string;asset:Asset;note:string;created:string;round:number};
export type Entry={id:string;kind:string;text:string;created:string;assets?:Asset[];roundNumber?:number};
export type Mail={id:string;subject:string;text:string;created:string;status:string};
export type Project={id:string;flashStatus?:string;completedAt?:string;completionReopenedFor?:string; revisionToClarify?:number; revisionProposal?:{due:string;fee:number;text:string;resumeStatus:string}; reschedule?:{city?:string;from:string;to:string;feeDue:boolean;feeConfirmed:boolean;proof?:Asset;offer?:SessionOffer};sessionOffer?:SessionOffer;venmoAccepted?:string;venmoProof?:Asset;rebookingRequired?:boolean;rebookingProof?:Asset;orderNumber?:string;name:string;email:string;instagram?:string;dateStart?:string;dateEnd?:string;timingNotes?:string;bodyRegion?:string;bodySide?:'front'|'back';placementDetail?:string;sizeInches?:number;title:string;idea:string;ideaRu?:string;meaning:string;composition:string;keep:string;avoid:string;links:string;examples:string;city:string;placement:string;size:string;budget:string;dates:string;otherArtist:boolean;artistDetails:string;reuse:boolean;marketing:boolean;assets:Asset[];body?:Asset;status:string;created:string;updated:string;fee:number;credit:number;estimate:string;deposit:number;due:string;offerExpires:string;duration:number;rounds:number;extraAllowed:boolean;extraDenied?:boolean;delivery?:Asset;paid:boolean;depositPaid:boolean;versions:Version[];approvedVersion?:string;history:Entry[];mail:Mail[];lastClientWait?:string;frozenAt?:string;statusBeforeFreeze?:string;appointment?:{start:string;end:string;city:string;rescheduled?:boolean;address?:string;prep?:string};support:boolean;demo?:boolean};
export const studioDay=(d:Date,city:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:studioZone(city),year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
export function afterSessionDay(p:Pick<Project,'status'|'appointment'>,now=new Date()){
 const a=p.appointment;
 return p.status==='booked'&&!!a&&Number.isFinite(Date.parse(a.end))&&studioDay(new Date(a.end),a.city)<studioDay(now,a.city);
}
export const validDay=(s:unknown):s is string=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export type Slot={id:string;city:string;start:string;end:string;location:string};
export const statuses:Record<string,string>={submitted:"Новый запрос",questions:"Алекс задал вопрос",offered:"Предложение отправлено",offer_expired:"Срок предложения истёк",queued:"Оплата эскиза подтверждена",review:"Эскиз готов",revision:"Вносим изменения",extra_requested:"Запрошен дополнительный раунд",ready:"Можно выбрать сеанс",booked:"Сеанс забронирован",completed:"Татуировка получена",frozen:"Проект заморожен",closed:"Проект закрыт",declined:"Заявка отклонена",support:"Обращение в поддержку"};
// Presentation-only aliases: keep stored workflow states and calendar/filter keys unchanged.
export const commonStatusLabels={submitted:'Новый запрос',offered:'Предложение отправлено',paymentReview:'Проверка оплаты',paymentRequired:'Ожидается оплата',proofRetry:'Нужен новый скриншот оплаты',dateChoice:'Выбор даты',scheduling:'Подбор даты',reschedule:'Перенос сеанса',booked:'Сеанс забронирован',completed:'Сеанс завершён',expired:'Срок предложения истёк',frozen:'Проект заморожен',closed:'Проект закрыт'} as const;
const statusLabelAliases:Record<string,string>={
  'Новый запрос':commonStatusLabels.submitted,
  'Предложение отправлено':commonStatusLabels.offered,'Цена предложена':commonStatusLabels.offered,
  'Проверка депозита':commonStatusLabels.paymentReview,'Скриншот Venmo отправлен':commonStatusLabels.paymentReview,'Скриншот повторной оплаты отправлен':commonStatusLabels.paymentReview,
  'Ожидается депозит':commonStatusLabels.paymentRequired,'Ожидается оплата повторной записи':commonStatusLabels.paymentRequired,
  'Нужен новый скриншот депозита':commonStatusLabels.proofRetry,
  'Цена и даты предложены':commonStatusLabels.dateChoice,'Можно выбрать сеанс':commonStatusLabels.dateChoice,
  'Нужны новые даты':commonStatusLabels.scheduling,
  'Новые варианты отправлены':commonStatusLabels.reschedule,'Нужны новые даты переноса':commonStatusLabels.reschedule,'Клиент просит перенести сеанс':commonStatusLabels.reschedule,
  'Сеанс забронирован на новую дату':commonStatusLabels.booked,'Татуировка получена':commonStatusLabels.completed,
};
export const statusLabel=(label:string)=>statusLabelAliases[label]||label;
export function projectStatus(p:Parameters<typeof rawProjectStatus>[0]){return statusLabel(rawProjectStatus(p));}
function rawProjectStatus(p:Pick<Project,'flashStatus'|'status'|'venmoAccepted'|'venmoProof'|'rebookingRequired'|'rebookingProof'|'paid'|'reschedule'|'revisionProposal'|'appointment'|'mail'|'sessionOffer'>){
  if(p.flashStatus)return p.flashStatus;
  if(p.revisionProposal)return 'Условия правок на согласовании';
  if(p.status==='booked'&&p.reschedule){
    const offer=p.reschedule.offer;
    if(offer)return offer.slots.some(slot=>Date.parse(slot.start)>Date.now())?'Новые варианты отправлены':'Нужны новые даты переноса';
    return 'Клиент просит перенести сеанс';
  }
  if(p.status==='booked'&&p.appointment){
    const {appointment}=p;
    // Older orders only recorded the kind of booking in the notification history.
    const rescheduled=appointment.rescheduled??p.mail?.find(entry=>
      entry.subject==='Сеанс перенесён'||entry.subject==='Твой сеанс забронирован'
    )?.subject==='Сеанс перенесён';
    if(rescheduled)return 'Сеанс забронирован на новую дату';
  }
  if(p.status==='offered'&&!p.paid){
    if(p.venmoProof)return 'Скриншот Venmo отправлен';
  }
  if(p.status==='ready'&&p.rebookingRequired){
    return p.rebookingProof?'Скриншот повторной оплаты отправлен':'Ожидается оплата повторной записи';
  }
  if(p.status==='ready')return p.sessionOffer?.slots.some(slot=>Date.parse(slot.start)>Date.now())?commonStatusLabels.dateChoice:commonStatusLabels.scheduling;
  return statuses[p.status]||p.status;
}
export const declineReply='Спасибо, что поделился своей идеей! К сожалению, я не смогу взяться за этот проект.';
export function offerExpiry(due:string){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(due))return '';
  const d=new Date(due+'T12:00:00Z');
  if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==due)return '';
  const day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+3);
  const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
  d.setUTCDate(Math.min(day,last));return d.toISOString().slice(0,10);
}
export function offerExpired(value:string){
  if(/^\d{4}-\d{2}-\d{2}$/.test(value)){
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    return today>value;
  }
  return !(Date.parse(value)>Date.now());
}
export const shortOfferExpiry=(sentAt:number)=>new Date(sentAt+72*3600000).toISOString();
export function offerDeadline(value:string){
 if(validDay(value)){const next=new Date(Date.parse(value)+86400000).toISOString().slice(0,10);return Date.parse(localSessionTime(next+'T00:00','Boston'));}
 return Date.parse(value);
}
export function offerDeadlineLabel(value:string,city:string){
 if(validDay(value))return sketchDueDate(value);
 const d=offerDeadline(value);
 return Number.isFinite(d)?new Intl.DateTimeFormat('ru-RU',{dateStyle:'long',timeZone:studioZone(city)}).format(d)+', '+studioClock(new Date(d),city,true):'';
}
export function uniqueAttachments(assets:Asset[]=[]){
  return [...new Map(assets.map(a=>[a.name==='pravki-eskiza.png'?'marker:'+a.size:a.id,a])).values()];
}
export const sessionDurations: readonly number[]=[60,90,120,150,180,210,240,300,360,420,480];
export const rescheduleFeeDue=(remaining:number)=>remaining<=7*86400000;
export function durationLabel(minutes:number){return new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(minutes/60)+' ч';}
export function sessionOfferExpired(offer:SessionOffer|undefined,fallback='',now=Date.now()){
 if(!offer)return false;
 const deadline=Date.parse(offer.expires||'')||Date.parse(fallback)+72*3600000;
 return !Number.isFinite(deadline)||now>=deadline;
}
export type SessionOffer={expires?:string;message:string;address:string;prep:string;slots:{id:string;start:string}[]};
const studioAddresses = new Map([
  ['Boston', 'Ink About It — 314 W 2nd St, Boston, MA 02127, USA'],
  ['Providence', 'Angels Collective — 11 Aleppo St, Providence, RI 02909, USA'],
  ['Albany', 'Make Your Mark Tattoo — 1314A Central Ave, Albany, NY 12205, USA'],
  ['New York', 'Heeya Studio — 325 W 38th St, Rm 1105, New York, NY 10018, USA'],
  ['Philadelphia', 'Central Studio — 301 Spring Garden St, 2nd Floor, Philadelphia, PA 19123, USA'],
  ['Washington DC', 'ELSWAD — 2124 8th St NW, Washington, DC 20001, USA'],
  ['Pittsburgh', 'Somewhere Good Tattoo — 5786 Butler St, Pittsburgh, PA 15201, USA'],
  ['Columbus', 'Hollow Earth — 3240 W. Henderson Rd, Columbus, OH, USA'],
  ['Cincinnati', 'White Whale Tattoo — 722 Main St, Cincinnati, OH 45202, USA'],
  ['Detroit', '13th Hour Studio — 26065 Gratiot Ave, Roseville, MI 48066, USA'],
  ['Chicago', 'Consulting Group Studio — 2233 S Throop St, Chicago, IL 60608, USA'],
  ['Denver', 'Title Tattoo Studios — 8006 E Arapahoe Rd, Centennial, CO 80112, USA'],
  ['Salt Lake City', 'The Garden Electric — 353 E 200 S, Suite 200, Salt Lake City, UT 84111, USA'],
  ['Seattle', 'Yoosa Tattoo Studio — 3100 Airport Way S, Bldg 8, Unit 215, Seattle, WA 98134, USA'],
  ['Portland', 'Tattoo Kadō — 4414 SE Hawthorne Blvd, Portland, OR 97215, USA'],
  ['San Francisco', 'Dynasty Design — 519 Bush St, San Francisco, CA 94108, USA'],
]);
export function formatStudioAddress(value?:string){return (value||'').trim().replace(/\s+[—–]\s+/g,', ');}
export function defaultStudioAddress(city:string){return formatStudioAddress(studioAddresses.get(city));}
export const defaultSessionPrep='';
export const sessionPreparationGuide=[
  'Avoid alcohol before your session. Get a good night’s sleep and have a hearty breakfast. Feel free to bring some light snacks and a regular soda.',
  'Wear comfortable, loose-fitting clothes, or bring a change of clothes. Alex needs easy access to the tattoo area and about 2–3 inches around it, without tight waistbands or fabric in the way. If you’re getting a chest tattoo, please bring nipple covers and a stretchy shirt.',
];
export function additionalSessionPrep(prep?:string){
  return prep==='Перед сеансом выспись, поешь и надень удобную одежду, открывающую место татуировки.'?'':prep?.trim()||'';
}
const usZoneAbbreviations:Record<string,string>={
 'Eastern Standard Time':'EST','Eastern Daylight Time':'EDT',
 'Central Standard Time':'CST','Central Daylight Time':'CDT',
 'Mountain Standard Time':'MST','Mountain Daylight Time':'MDT',
 'Pacific Standard Time':'PST','Pacific Daylight Time':'PDT',
};
export function bookingChatText(text:string, prep?:string){
  text=text.replace(/^Адрес: (.+)$/gm,(_,address:string)=>'Адрес: '+formatStudioAddress(address));
  text=text.replace(/\b(?:Eastern|Central|Mountain|Pacific) (?:Standard|Daylight) Time\b/g, label=>usZoneAbbreviations[label]||label);
  if(!text.startsWith('Ты подтвердил(а) сеанс: '))return text;
  const footer='Если планы изменятся, напиши Алексу. До встречи!';
  if(!text.endsWith(footer))return text;
  const details=text.slice(0,-footer.length).trimEnd();
  const legacyPrep='Перед сеансом выспись, поешь и надень удобную одежду, открывающую место татуировки.';
  const repeated=[prep?.trim(),legacyPrep].find(note=>note&&details.endsWith('. '+note));
  return repeated?details.slice(0,-repeated.length).trimEnd():details;
}
const sketchPaymentConfirmed='Мастер подтвердил оплату разработки.';
export function sketchPaymentReceipt(due?:string){
  const deadline=due?' до '+sketchDueDate(due).replace(/\.+$/,''):'';
  return sketchPaymentConfirmed+' Следующий шаг: мастер подготовит и отправит эскиз'+deadline+'.';
}
export function sketchPaymentChatText(text:string,due?:string){
  if(text===sketchPaymentConfirmed)return sketchPaymentReceipt(due);
  return text.startsWith(sketchPaymentConfirmed+' Следующий шаг: мастер отправит эскиз')
    ?text.replace('мастер отправит эскиз','мастер подготовит и отправит эскиз').replace(/\.{2,}$/,'.')
    :text;
}
export function sketchDueDate(value:string){
  const d=new Date(value);
  return Number.isFinite(+d)?new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(d):value;
}
export const sketchDueSentence=(value:string)=>sketchDueDate(value).replace(/\.*$/,'.');
export const designRoundNumber=(revisionRound:number)=>revisionRound+1;
export function revisionChatText(entry:Pick<Entry,'kind'|'text'|'roundNumber'>){
  if(entry.kind!=='revision'||entry.roundNumber!==undefined)return entry.text;
  // Historical revision counters excluded the initial design; leave stored counters intact.
  return entry.text.replace(/^(Запрошен раунд |Уточнены пожелания для раунда )(\d+)/,(_,prefix:string,round:string)=>prefix+designRoundNumber(Number(round)))
    .replace(/^Запрошен дополнительный (\d+)-й раунд/,(_,round:string)=>'Запрошен дополнительный '+designRoundNumber(Number(round))+'-й раунд');
}
export function revisionClarificationRound(p:Project){
  if(p.status!=='review')return undefined;
  if(p.revisionToClarify)return p.revisionToClarify;
  // The previous version did not store an explicit flag for a declined proposal.
  const lastVersion=p.versions.at(-1);
  if(!p.extraDenied&&lastVersion&&p.rounds>lastVersion.round)return p.rounds;
  return undefined;
}
export function bookingConfirmation(appointment:NonNullable<Project['appointment']>){
  const timeZone=studioZone(appointment.city);
  const start=new Date(appointment.start),end=new Date(appointment.end);
  const date=new Intl.DateTimeFormat('ru-RU',{dateStyle:'long',timeZone}).format(start);
  const raw=formatStudioAddress(appointment.address);
  const parts=raw.match(/^(.+?)(?:\s+[—–]\s+|,\s*(?=\d)|\s+(?=\d+\s))(.+)$/);
  return ['Вы подтвердили сеанс: '+date,'Время: с '+studioClock(start,appointment.city)+' до '+studioClock(end,appointment.city)+' ('+studioZoneLabel(appointment.city,start)+')',parts?'Студия: '+parts[1]:null,raw?'Адрес: '+(parts?.[2]||raw):null,'С нетерпением ждём встречи!'].filter(Boolean).join('\n');
}
export function studioZone(city:string){return ({Portland:'America/Los_Angeles',Seattle:'America/Los_Angeles','San Francisco':'America/Los_Angeles','Los Angeles':'America/Los_Angeles',Chicago:'America/Chicago',Denver:'America/Denver','Salt Lake City':'America/Denver',Indianapolis:'America/Indiana/Indianapolis',Detroit:'America/Detroit'} as Record<string,string>)[city]||'America/New_York';}
export function studioClock(value:string|Date,city:string,withZone=false){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:studioZone(city),hour:'numeric',minute:'2-digit',hour12:true}).formatToParts(new Date(value));
 return parts.map(p=>p.type==='dayPeriod'?p.value.toLowerCase():p.value).join('').replace(/:00(?=\s)/,'')+(withZone?' '+studioZoneLabel(city,value):'');
}
export function studioZoneLabel(city:string,value:string|Date){
 const label=new Intl.DateTimeFormat('en-US',{timeZone:studioZone(city),timeZoneName:'long'}).formatToParts(new Date(value)).find(p=>p.type==='timeZoneName')?.value;
 return (label&&usZoneAbbreviations[label])||new Intl.DateTimeFormat('en-US',{timeZone:studioZone(city),timeZoneName:'short'}).formatToParts(new Date(value)).find(p=>p.type==='timeZoneName')?.value||studioZone(city);
}
export const studioHoursError='Сеанс должен начинаться не раньше 8 am и заканчиваться не позже 10 pm по местному времени студии.';
export function fitsStudioHours(start:string,end:string,city:string){
 const a=new Date(start),b=new Date(end);
 if(!Number.isFinite(+a)||!(+b>+a))return false;
 const d=studioDay(a,city);
 return start>=localSessionTime(d+'T08:00',city)&&end<=localSessionTime(d+'T22:00',city);
}
export function localSessionTime(value:string,city:string){
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return '';
 const target=Date.parse(value+'Z');if(!Number.isFinite(target))return '';
 const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:studioZone(city),year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const local=(v:number)=>{const p=Object.fromEntries(fmt.formatToParts(new Date(v)).map(p=>[p.type,p.value]));return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;};
 let t=target;for(let i=0;i<3;i++)t+=target-Date.parse(local(t)+'Z');
 return local(t)===value?new Date(t).toISOString():'';
}
export const cities=["Boston","Providence","Albany","New York","Philadelphia","Washington DC","Pittsburgh","Columbus","Cincinnati","Detroit","Chicago","Denver","Salt Lake City","Seattle","Portland","San Francisco"];
export const rules={design:"Разработка индивидуального эскиза стоит $150. Оплата разовая, не возвращается и не входит в стоимость татуировки.",reuse:"Алекс сможет использовать рисунок в будущих флеш-сетах и татуировках для других людей. Это может значительно снизить стоимость эскиза.",freeze:"Если ты не отвечаешь 7 дней, проект приостанавливается. На 6-й день предусмотрено напоминание. В течение 3 месяцев со дня заморозки можно вернуться без повторной оплаты — с новым согласованным сроком.",booking:"Полная стоимость татуировки оплачивается на сеансе. Плата за неявку или отмену менее чем за 7 дней — $100. Перенос за 7 дней или меньше стоит $100. Эта плата не возвращается и не вычитается из цены татуировки. Перенос более чем за 7 дней бесплатный при наличии свободного времени. Для флеша депозит $100 входит в цену татуировки; при неявке он сгорает, а для новой записи нужен новый депозит $100, который входит в цену нового сеанса."};

const cityNames:Record<string,string>={"Boston":"Бостон, MA","Providence":"Провиденс, RI","Albany":"Олбани, NY","New York":"Нью-Йорк-Сити, NY","Philadelphia":"Филадельфия, PA","Washington DC":"Вашингтон, DC","Pittsburgh":"Питтсбург, PA","Columbus":"Колумбус, OH","Cincinnati":"Цинциннати, OH","Detroit":"Детройт, MI","Chicago":"Чикаго, IL","Denver":"Денвер, CO","Salt Lake City":"Солт-Лейк-Сити, UT","Seattle":"Сиэтл, WA","Portland":"Портленд, OR","San Francisco":"Сан-Франциско, CA"};
export const cityName=(value:string)=>cityNames[value]||value;
const placementNames:Record<string,string>={'Outer upper arm':'Плечо снаружи','Inner bicep':'Внутренняя сторона бицепса',Forearm:'Предплечье',Shoulder:'Плечевой сустав',Thigh:'Бедро','Calf / shin':'Икра / голень','Side / ribs':'Бок / рёбра','Back / torso':'Спина / корпус',Neck:'Шея','Other — explain below':'Другое — поясни ниже'};
export const placements=Object.keys(placementNames);
export const placementName=(value:string)=>placementNames[value]||value;
