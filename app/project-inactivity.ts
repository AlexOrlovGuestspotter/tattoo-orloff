import {offerDeadline,studioZone,type Project} from './model';
export const dayMs=86400000;
export function applyOfferExpiry(p:Project,now=Date.now()){
 if(p.demo||p.status!=='offered'||p.paid||p.venmoProof||p.appointment)return false;
 const deadline=offerDeadline(p.offerExpires);
 if(!Number.isFinite(deadline)||now<deadline)return false;
 p.status='offer_expired';p.venmoAccepted=undefined;p.lastClientWait=new Date(deadline).toISOString();
 p.history.unshift({id:'offer-expired:'+p.offerExpires,kind:'system',created:p.lastClientWait,text:'Срок предложения истёк. Скриншот оплаты эскиза не получен. Можно изменить описание, размер или расположение татуировки, добавить референсы и отправить заявку Алексу на повторное рассмотрение. Стоимость может стать ниже. Если идея существенно изменилась, лучше отправить новую заявку.'});
 return true;
}
export function closureDeadline(p:Pick<Project,'frozenAt'>){
 const d=new Date(p.frozenAt||'');
 if(!Number.isFinite(+d))return NaN;
 const day=d.getUTCDate();
 d.setUTCDate(1);
 d.setUTCMonth(d.getUTCMonth()+3);
 const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
 d.setUTCDate(Math.min(day,last));
 return +d;
}
export function applyFrozenExpiry(p:Project,now=Date.now(),warn=false){
 if(p.demo||p.status!=='frozen'||p.appointment)return null;
 const deadline=closureDeadline(p);
 if(!Number.isFinite(deadline))return null;
 const closed=now>=deadline;
 const days=[3,10,20].find(d=>now>=deadline-d*dayMs);
 if(!closed&&(!warn||days===undefined))return null;
 const id='inactivity:'+(closed?'closed':'closing-'+days)+':'+p.frozenAt;
 if(!closed&&p.history.some(h=>h.id===id))return null;
 const date=new Intl.DateTimeFormat('ru-RU',{dateStyle:'long',timeZone:studioZone(p.city)}).format(deadline);
 const text=closed?'Проект закрыт: истекли 3 месяца после заморозки. История доступна для просмотра. Чтобы продолжить, отправь новую заявку.':'Проект будет закрыт '+date+'. Если хочешь продолжить, открой карточку и разморозь проект до этой даты.';
 p.history.unshift({id,kind:'reminder',text,created:new Date(closed?deadline:now).toISOString()});
 if(closed){p.status='closed';p.statusBeforeFreeze=undefined;p.lastClientWait=undefined;p.sessionOffer=undefined;}
 return {id,text,event:closed?'closed' as const:'closing' as const};
}
export function inactivityAge(p:Project,now=Date.now()){
 if(p.demo||p.appointment||!['questions','offer_expired','review','ready'].includes(p.status)||!p.lastClientWait)return -1;
 return now-Date.parse(p.lastClientWait);
}
export function applyInactivity(p:Project,now=Date.now()){
 const age=inactivityAge(p,now),event=age>=7*dayMs?'freeze':age>=6*dayMs?'reminder':null;
 if(!event)return null;
 const id='inactivity:'+event+':'+p.lastClientWait;
 if(p.history.some(h=>h.id===id))return null;
 const text=event==='freeze'?'Проект заморожен: мы не получили ответа или следующего действия за 7 дней.':'Если ты не ответишь или не выполнишь следующий шаг, завтра проект будет заморожен.';
 p.history.unshift({id,kind:'reminder',text,created:new Date(now).toISOString()});
 if(event==='freeze'){p.statusBeforeFreeze=p.status;p.status='frozen';p.frozenAt=new Date(Date.parse(p.lastClientWait!)+7*dayMs).toISOString();}
 return {id,text,event};
}
