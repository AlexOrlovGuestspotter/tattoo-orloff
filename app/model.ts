import {englishSystemText} from './legacy-english';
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
export const statuses:Record<string,string>={submitted:"New request",questions:"Alex has a question",offered:"Offer sent",offer_expired:"Offer expired",queued:"Design payment confirmed",review:"Design ready",revision:"Revisions in progress",extra_requested:"Additional round requested",ready:"Choose a date",booked:"Appointment booked",completed:"Appointment completed",frozen:"Project paused",closed:"Project closed",declined:"Request declined",support:"Support request"};
// Presentation-only aliases: keep stored workflow states and calendar/filter keys unchanged.
export const commonStatusLabels={submitted:"New request",offered:"Offer sent",paymentReview:"Payment under review",paymentRequired:"Awaiting payment",proofRetry:"New payment screenshot needed",dateChoice:"Choose a date",scheduling:"Finding a date",reschedule:"Rescheduling",booked:"Appointment booked",completed:"Appointment completed",expired:"Offer expired",frozen:"Project paused",closed:"Project closed"} as const;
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
export const statusLabel=(label:string)=>statusLabelAliases[label]||englishSystemText(label);
export function projectStatus(p:Parameters<typeof rawProjectStatus>[0]){return statusLabel(rawProjectStatus(p));}
function rawProjectStatus(p:Pick<Project,'flashStatus'|'status'|'venmoAccepted'|'venmoProof'|'rebookingRequired'|'rebookingProof'|'paid'|'reschedule'|'revisionProposal'|'appointment'|'mail'|'sessionOffer'>){
  if(p.flashStatus)return p.flashStatus;
  if(p.revisionProposal)return "Revision terms awaiting approval";
  if(p.status==='booked'&&p.reschedule){
    const offer=p.reschedule.offer;
    if(offer)return offer.slots.some(slot=>Date.parse(slot.start)>Date.now())?"Rescheduling":"Rescheduling";
    return "Rescheduling";
  }
  if(p.status==='booked'&&p.appointment){
    const {appointment}=p;
    // Older orders only recorded the kind of booking in the notification history.
    const rescheduled=appointment.rescheduled??(englishSystemText(p.mail?.find(entry=>
      englishSystemText(entry.subject)==="Appointment rescheduled"||englishSystemText(entry.subject)==="Your appointment is booked"
    )?.subject||'')==="Appointment rescheduled");
    if(rescheduled)return "Appointment booked";
  }
  if(p.status==='offered'&&!p.paid){
    if(p.venmoProof)return "Payment under review";
  }
  if(p.status==='ready'&&p.rebookingRequired){
    return p.rebookingProof?"Payment under review":"Awaiting payment";
  }
  if(p.status==='ready')return p.sessionOffer?.slots.some(slot=>Date.parse(slot.start)>Date.now())?commonStatusLabels.dateChoice:commonStatusLabels.scheduling;
  return statuses[p.status]||p.status;
}
export const declineReply="Thank you for sharing your idea! Unfortunately, I won't be able to take on this project.";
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
 return Number.isFinite(d)?new Intl.DateTimeFormat('en-US',{dateStyle:'long',timeZone:studioZone(city)}).format(d)+', '+studioClock(new Date(d),city,true):'';
}
export function uniqueAttachments(assets:Asset[]=[]){
  return [...new Map(assets.map(a=>[a.name==='pravki-eskiza.png'?'marker:'+a.size:a.id,a])).values()];
}
export const sessionDurations: readonly number[]=[60,90,120,150,180,210,240,300,360,420,480];
export const rescheduleFeeDue=(remaining:number)=>remaining<=7*86400000;
export function durationLabel(minutes:number){return new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(minutes/60)+" hr";}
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
  return englishSystemText(prep||'')==="Get a good night's sleep, eat before your appointment and wear comfortable clothing that gives access to the tattoo area."?'':englishSystemText(prep?.trim()||'');
}
const usZoneAbbreviations:Record<string,string>={
 'Eastern Standard Time':'EST','Eastern Daylight Time':'EDT',
 'Central Standard Time':'CST','Central Daylight Time':'CDT',
 'Mountain Standard Time':'MST','Mountain Daylight Time':'MDT',
 'Pacific Standard Time':'PST','Pacific Daylight Time':'PDT',
};
export function bookingChatText(text:string, prep?:string){
  text=englishSystemText(text);
  text=text.replace(/^(?:Адрес|Address): (.+)$/gm,(_,address:string)=>"Address: "+formatStudioAddress(address));
  text=text.replace(/\b(?:Eastern|Central|Mountain|Pacific) (?:Standard|Daylight) Time\b/g, label=>usZoneAbbreviations[label]||label);
  if(!text.startsWith("You confirmed your appointment: "))return text;
  const footer="If your plans change, message Alex. See you soon!";
  if(!text.endsWith(footer))return text;
  const details=text.slice(0,-footer.length).trimEnd();
  const legacyPrep="Get a good night's sleep, eat before your appointment and wear comfortable clothing that gives access to the tattoo area.";
  const repeated=[prep?.trim(),legacyPrep].find(note=>note&&details.endsWith('. '+note));
  return repeated?details.slice(0,-repeated.length).trimEnd():details;
}
const sketchPaymentConfirmed="The artist confirmed your design payment.";
export function sketchPaymentReceipt(due?:string){
  const deadline=due?" by "+sketchDueDate(due).replace(/\.+$/,''):'';
  return sketchPaymentConfirmed+" Next step: the artist will prepare and send your design"+deadline+'.';
}
export function sketchPaymentChatText(text:string,due?:string){
  text=englishSystemText(text);
  if(text===sketchPaymentConfirmed)return sketchPaymentReceipt(due);
  return text.startsWith(sketchPaymentConfirmed+" Next step: the artist will send your design")
    ?text.replace("the artist will send your design","the artist will prepare and send your design").replace(/\.{2,}$/,'.')
    :text;
}
export function sketchDueDate(value:string){
  const d=new Date(value);
  return Number.isFinite(+d)?new Intl.DateTimeFormat('en-US',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(d):value;
}
export const sketchDueSentence=(value:string)=>sketchDueDate(value).replace(/\.*$/,'.');
export const designRoundNumber=(revisionRound:number)=>revisionRound+1;
export function revisionChatText(entry:Pick<Entry,'kind'|'text'|'roundNumber'>){
  if(entry.kind!=='revision'||entry.roundNumber!==undefined)return englishSystemText(entry.text);
  // Historical revision counters excluded the initial design; leave stored counters intact.
  return englishSystemText(entry.text.replace(/^(Запрошен раунд |Уточнены пожелания для раунда |Round requested: |Updated requests for round )(\d+)/,(_,prefix:string,round:string)=>prefix+designRoundNumber(Number(round)))
    .replace(/^(?:Запрошен дополнительный (\d+)-й раунд|Additional round requested: (\d+))/,(_,old:string,current:string)=>"Additional round requested: "+designRoundNumber(Number(old||current))));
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
  const date=new Intl.DateTimeFormat('en-US',{dateStyle:'long',timeZone}).format(start);
  const raw=formatStudioAddress(appointment.address);
  const parts=raw.match(/^(.+?)(?:\s+[—–]\s+|,\s*(?=\d)|\s+(?=\d+\s))(.+)$/);
  return ["You confirmed your appointment: "+date,"Time: from "+studioClock(start,appointment.city)+" to "+studioClock(end,appointment.city)+' ('+studioZoneLabel(appointment.city,start)+')',parts?"Studio: "+parts[1]:null,raw?"Address: "+(parts?.[2]||raw):null,"We look forward to seeing you!"].filter(Boolean).join('\n');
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
export const studioHoursError="Appointments must start no earlier than 8 am and end no later than 10 pm in the studio's local time.";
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
export const rules={design:"Custom design development costs $150. This is a one-time, non-refundable fee and is not included in the tattoo price.",reuse:"Alex may reuse the design in future Flash collections and tattoos for other people. This may significantly reduce the design fee.",freeze:"If you do not reply for 7 days, your project is paused. A reminder is sent on day 6. You can return within 3 months of the pause without paying again, with a newly agreed deadline.",booking:"The full tattoo price is due at your appointment. The fee for a no-show or cancellation less than 7 days before is $100. Rescheduling 7 days or less before costs $100. This fee is non-refundable and does not count toward the tattoo price. Rescheduling more than 7 days before is free, subject to availability. For Flash, the $100 deposit counts toward the tattoo price; it is forfeited for a no-show. Rebooking requires a new $100 deposit, which counts toward the new appointment's price."};

const cityNames:Record<string,string>={"Boston":"Boston, MA","Providence":"Providence, RI","Albany":"Albany, NY","New York":"New York City, NY","Philadelphia":"Philadelphia, PA","Washington DC":"Washington, DC","Pittsburgh":"Pittsburgh, PA","Columbus":"Columbus, OH","Cincinnati":"Cincinnati, OH","Detroit":"Detroit, MI","Chicago":"Chicago, IL","Denver":"Denver, CO","Salt Lake City":"Salt Lake City, UT","Seattle":"Seattle, WA","Portland":"Portland, OR","San Francisco":"San Francisco, CA"};
export const cityName=(value:string)=>cityNames[value]||value;
const placementNames:Record<string,string>={'Outer upper arm':"Outer upper arm",'Inner bicep':"Inner bicep",Forearm:"Forearm",Shoulder:"Shoulder",Thigh:"Thigh",'Calf / shin':"Calf / shin",'Side / ribs':"Side / ribs",'Back / torso':"Back / torso",Neck:"Neck",'Other — explain below':"Other — explain below"};
export const placements=Object.keys(placementNames);
export const placementName=(value:string)=>placementNames[value]||value;
