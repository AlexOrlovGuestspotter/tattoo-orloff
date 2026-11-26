import {projectStatus,type Project} from './model';

export const stages=[
  ['all','Все проекты'],['submitted','Новые запросы'],['dialog','Текущие диалоги'],
  ['proof','Скриншоты оплаты'],['design','Работа над эскизом'],
  ['revision','Запросы на новый раунд'],['ready','Согласование даты'],
  ['reschedule','Запросы на перенос'],['booked','Даты утверждены'],['completed','Законченные проекты'],['other','Прочие'],
] as const;
export type Stage=(typeof stages)[number][0];
export function projectTableDeadline(p:Project){
  if(['closed','declined'].includes(p.status))return null;
  if(p.appointment&&['booked','completed'].includes(p.status))return {value:p.appointment.start,city:p.appointment.city};
  if(p.status==='offered'&&p.offerExpires)return {value:p.offerExpires,city:p.city};
  if(p.status==='ready'&&p.sessionOffer?.slots.length){const slot=[...p.sessionOffer.slots].sort((a,b)=>a.start.localeCompare(b.start))[0];return {value:slot.start,city:p.city};}
  return p.due?{value:p.due,city:p.city}:null;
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
