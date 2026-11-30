import {offerDeadline,studioZone,type Project} from './model';
export const dayMs=86400000;
export function applyOfferExpiry(p:Project,now=Date.now()){
 if(p.demo||p.status!=='offered'||p.paid||p.venmoProof||p.appointment)return false;
 const deadline=offerDeadline(p.offerExpires);
 if(!Number.isFinite(deadline)||now<deadline)return false;
 p.status='offer_expired';p.venmoAccepted=undefined;p.lastClientWait=new Date(deadline).toISOString();
 p.history.unshift({id:'offer-expired:'+p.offerExpires,kind:'system',created:p.lastClientWait,text:"This offer expired without a design payment screenshot. You can update the description, size or placement, add references and send your request to Alex for another review. The price may be lower. If the idea has changed significantly, submit a new request instead."});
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
 const date=new Intl.DateTimeFormat('en-US',{dateStyle:'long',timeZone:studioZone(p.city)}).format(deadline);
 const text=closed?"Project closed: 3 months have passed since it was paused. You can still view the history. Submit a new request to continue.":"This project will close on "+date+". If you would like to continue, open your project and resume it before that date.";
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
 const text=event==='freeze'?"Project paused: we have not received a reply or next action for 7 days.":"If you do not reply or complete the next step, your project will be paused tomorrow.";
 p.history.unshift({id,kind:'reminder',text,created:new Date(now).toISOString()});
 if(event==='freeze'){p.statusBeforeFreeze=p.status;p.status='frozen';p.frozenAt=new Date(Date.parse(p.lastClientWait!)+7*dayMs).toISOString();}
 return {id,text,event};
}
