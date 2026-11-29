import {offerDeadline,projectStatus,type Project} from './model';

export const stages=[
  ['all','Все проекты'],['submitted','Новые запросы'],['dialog','Текущие диалоги'],
  ['proof','Скриншоты оплаты'],['design','Работа над эскизом'],
  ['revision','Запросы на новый раунд'],['ready','Согласование даты'],
  ['reschedule','Запросы на перенос'],['booked','Даты утверждены'],['completed','Законченные проекты'],['other','Прочие'],
] as const;
export type Stage=(typeof stages)[number][0];
export function projectTableDeadline(p:Project,now=Date.now()){
  if(['closed','declined','completed','frozen','offer_expired','expired'].includes(p.status))return null;
  const date=(label:string,value:string,city=p.city)=>Number.isFinite(Date.parse(value))?{label,value,city}:null;
  const acceptance=()=>offerDeadline(p.offerExpires)>now?date('Принять до',p.offerExpires):null;
  const firstSlot=()=>{
    const slot=p.sessionOffer?.slots.filter(s=>Date.parse(s.start)>now).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start))[0];
    return slot?date('Первый предложенный слот',slot.start):null;
  };
  if(p.status==='booked'&&p.appointment)return date('Сеанс',p.appointment.start,p.appointment.city);
  if(p.flashStatus){
    // Flash has no sketch deadline. A selected slot is not a confirmed booking.
    if(p.flashStatus==='Проверка депозита')return p.appointment?date('Выбранный слот · депозит на проверке',p.appointment.start,p.appointment.city):null;
    if(p.status==='offered'&&['Цена и даты предложены','Цена предложена'].includes(p.flashStatus))return p.paid?firstSlot():acceptance();
    if(p.status==='ready')return firstSlot();
    return null;
  }
  if(p.revisionProposal)return date('Предложенный срок правок',p.revisionProposal.due);
  if(p.status==='offered')return !p.paid&&!p.venmoProof?acceptance():null;
  if(p.status==='ready')return firstSlot();
  return ['queued','revision'].includes(p.status)?date('Эскиз до',p.due):null;
}
export function artistStage(p:Project):Exclude<Stage,'all'>{
  if(p.flashStatus==='Перенос сеанса')return 'reschedule';
  if(p.flashStatus==='Проверка депозита')return 'proof';
  if(p.status==='booked'&&p.reschedule)return 'reschedule';
  if(p.status==='offered'&&!p.paid&&p.venmoProof||p.status==='ready'&&p.rebookingRequired&&p.rebookingProof)return 'proof';
  switch(p.status){
    case 'submitted':return 'submitted';
    case 'questions':case 'offered':return 'dialog';
    case 'queued':case 'review':return 'design';
    case 'revision':case 'extra_requested':return 'revision';
    case 'ready':return 'ready';
    case 'booked':return 'booked';
    case 'completed':return 'completed';
    default:return 'other';
  }
}

function csvCell(value:string|number){
  const text=String(value);
  const safe=/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(text)?"'"+text:text;
  return '"'+safe.replace(/"/g,'""')+'"';
}
export function artistCsv(projects:Project[]){
  const rows:(string|number)[][]=[['Проект','Имя клиента','Email','Этап','Статус','Стоимость татуировки','Оплата эскиза, USD','Плата за повторную запись, USD','Тип']];
  for(const p of projects)rows.push([
    p.title||'Идея без названия',p.name,p.email,stages.find(([key])=>key===artistStage(p))![1],projectStatus(p),
    p.estimate||'',p.offerExpires&&!p.flashStatus?p.fee:'',p.rebookingRequired?p.deposit:'',p.flashStatus?'Flash':'Кастом',
  ]);
  return '\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n');
}
