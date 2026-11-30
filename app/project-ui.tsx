import {useEffect,useState,type ReactNode} from 'react';
import {ArrowUpRight,X} from 'lucide-react';
import {studioZone,studioClock,studioDay,localSessionTime,uniqueAttachments,bookingConfirmation,bookingChatText,sketchPaymentChatText,revisionChatText,type Project,type Asset} from './model';
import {englishHistoryText,englishSystemText} from './legacy-english';
import {pastSlotError} from './slot-validation';
const assetUrl=(a:Asset)=>a.id==='example'?'/artwork/pennsylvania-bird.png':`/api/assets?id=${encodeURIComponent(a.id)}`;
export const date=(s:string,city='Boston')=>s?new Date(s.length===10?s+'T12:00:00Z':s).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:s.length===10?'UTC':studioZone(city)}):"To be arranged";
export const time=(s:string,city:string)=>studioClock(s,city,true);
export function Modal({title,children,onClose}:{title:string;children:ReactNode;onClose:()=>void}){return <div className="overlay" onClick={onClose}><section className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={e=>e.stopPropagation()}><div className="modal-head"><h2>{title}</h2><button className="icon" onClick={onClose} aria-label={"Close window"}><X/></button></div>{children}</section></div>}
export function ProjectChat({p,artist}:{p:Pick<Project,'history'|'name'|'city'|'appointment'|'due'|'versions'>;artist:boolean}){
 const selectedHistory=p.history.map(h=>({...h,text:englishHistoryText(h.text)}));
 return <div className="timeline project-chat"><h3>Conversation</h3><div className="chat-thread">{selectedHistory.map((h,index)=>{const sender=h.kind==='artist'?'artist':['client','revision'].includes(h.kind)?'client':'system';const own=sender===(artist?'artist':'client');const label=sender==='artist'?"Alex":sender==='client'?p.name:({payment:"Payment",booking:"Booking",reminder:"Reminder"} as Record<string,string>)[h.kind]||"Update";return <article className={'chat-bubble '+(sender==='system'?'system':own?'mine':'theirs')+(index===0?' latest-message':'')} key={h.id}><div className="chat-meta"><strong>{label}</strong>{index===0&&<span className="chat-latest-label">Latest</span>}<small>{date(h.created,p.city)}</small></div><p>{h.kind==='revision'?revisionChatText(h):h.kind==='booking'?p.appointment&&h.id===selectedHistory.find(entry=>entry.kind==='booking'&&/^You confirmed/.test(entry.text))?.id&&h.text.startsWith("You confirmed")?bookingConfirmation(p.appointment):bookingChatText(h.text,p.appointment?.prep):h.kind==='payment'?sketchPaymentChatText(h.text,p.due):h.kind==='artist'&&h.text==="Your next design version is ready."&&p.versions.length===1?"Your design is ready.":h.text}</p>{uniqueAttachments(h.assets).map(a=><a key={a.id} href={assetUrl(a)} target="_blank" rel="noreferrer">{a.name} <ArrowUpRight size={13}/></a>)}</article>})}</div></div>;
}

export function SlotTime({value,onChange,city='Boston',allowPast=false}:{value:string;onChange:(value:string)=>void;city?:string;allowPast?:boolean}){
 const [day='',clock='']=value.split('T'),[hour='',minute='']=clock.split(':');
 const [inputIssue,setInputIssue]=useState('');
 useEffect(()=>{setInputIssue('');},[value,city]);
 const minutes=['00','10','20','30','40','50'],today=studioDay(new Date(),city),now=Date.now();
 function past(candidate:string,at=Date.now()){
  const start=localSessionTime(candidate,city);
  return !!start&&Date.parse(start)<=at;
 }
 return <div className="slot-time-inputs">
  <input aria-label={"Appointment date"} type="date" min={allowPast?undefined:today} value={day} aria-invalid={!!inputIssue||!allowPast&&!!day&&day<today} onChange={e=>{
    const next=e.target.value;
    if(!allowPast&&next&&next<studioDay(new Date(),city)){setInputIssue(pastSlotError);return;}
    setInputIssue('');
    onChange(!allowPast&&past(next+'T'+hour+':'+minute)?next+'T:':next+'T'+hour+':'+minute);
  }}/>
  <select aria-label={"Hours"} value={hour} onChange={e=>{
    const next=e.target.value,available=minutes.filter(m=>allowPast||!past(day+'T'+next+':'+m));
    if(next&&!available.length){setInputIssue(pastSlotError);return;}
    setInputIssue('');onChange(day+'T'+next+':'+(available.includes(minute)?minute:available[0]||''));
  }}><option value="">Hour</option>{Array.from({length:14},(_,i)=>i+8).map(h=>{const v=String(h).padStart(2,'0');return <option key={h} value={v} disabled={!allowPast&&!!day&&minutes.every(m=>past(day+'T'+v+':'+m,now))}>{h%12||12} {h<12?'am':'pm'}</option>;})}</select>
  <select aria-label={"Minutes"} value={minute} onChange={e=>{
    const next=day+'T'+hour+':'+e.target.value;
    if(!allowPast&&past(next)){setInputIssue(pastSlotError);return;}
    setInputIssue('');onChange(next);
  }}><option value="">Min</option>{minute&&!/^[0-5]0$/.test(minute)&&<option value={minute} disabled>{minute} (choose a new increment)</option>}{minutes.map(m=><option key={m} value={m} disabled={!allowPast&&!!day&&!!hour&&past(day+'T'+hour+':'+m,now)}>{m}</option>)}</select>
  {inputIssue&&<p className="slot-error slot-input-error" role="alert">{inputIssue}</p>}
 </div>;
}
