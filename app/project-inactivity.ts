import type {Project} from './model';
export const dayMs=86400000;
export function inactivityAge(p:Project,now=Date.now()){
 if(p.demo||p.appointment||!['questions','offered','review','ready'].includes(p.status)||!p.lastClientWait||(p.venmoProof&&p.status==='offered'))return -1;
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
