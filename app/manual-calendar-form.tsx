import {useState} from 'react';
import {cities,cityName,defaultStudioAddress,formatStudioAddress,studioZone,studioZoneLabel,localSessionTime} from './model';
import {Modal,SlotTime} from './project-ui';
import type {ManualEvent} from './manual-calendar';
import {slotTimeIssue,validSlotTime} from './slot-validation';
function local(start:string,city:string){const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:studioZone(city),year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(start));return parts.replace(' ','T');}
const studioAddress=defaultStudioAddress;
export function ManualCalendarForm({event,day,onClose,onSaved}:{event?:ManualEvent;day:string;onClose:()=>void;onSaved:()=>void}){
  const [city,setCity]=useState(event?.city||'Boston'),[title,setTitle]=useState(event?.title||''),[name,setName]=useState(event?.name||''),[address,setAddress]=useState(formatStudioAddress(event?.address)||studioAddress('Boston'));
  const [start,setStart]=useState(event?local(event.start,event.city):day+'T12:00'),[duration,setDuration]=useState(event?(Date.parse(event.end)-Date.parse(event.start))/60000:120),[notes,setNotes]=useState(event?.notes||'');
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[cancel,setCancel]=useState(false);
  const allowPast=!!event&&Date.parse(event.start)<=Date.now();
  const timeIssue=slotTimeIssue(start,duration,city,Date.now(),allowPast),validTime=validSlotTime(start,duration,city,Date.now(),allowPast);
  async function save(action:string){if(action==='save'&&!validTime)return;setBusy(true);setError('');try{const r=await fetch('/api/calendar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id:event?.id,title,name,city,address,start,duration,notes})});const d=await r.json() as {error?:string};if(!r.ok)throw Error(d.error);onSaved();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  return <Modal title={event?'Запись вне сайта':'Добавить запись в календарь'} onClose={()=>{if(!busy)onClose();}}><form onSubmit={e=>{e.preventDefault();void save('save');}}>
    <p>Для клиентов из DM и других записей вне сайта. Запись учитывается при проверке свободного времени. Письма клиенту не отправляются.</p>
    <label className="field">Название проекта<input required maxLength={300} value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <label className="field">Имя клиента<input required maxLength={300} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label className="field">Город и часовой пояс<select value={city} onChange={e=>{setCity(e.target.value);setAddress(studioAddress(e.target.value));}}>{cities.map(c=><option key={c} value={c}>{cityName(c)} · {studioZoneLabel(c,localSessionTime(start,c)||new Date())}</option>)}</select></label>
    <label className="field">Начало сеанса{timeIssue&&<span className="slot-error" role="alert">{timeIssue}</span>}<SlotTime value={start} city={city} allowPast={allowPast} onChange={setStart}/></label>
    <label className="field">Длительность, минуты<input type="number" required min={10} max={840} step={10} value={duration} onChange={e=>setDuration(Number(e.target.value))}/></label>
    <label className="field">Студия и адрес<input required maxLength={500} value={address} onChange={e=>setAddress(e.target.value)}/></label>
    <label className="field">Примечание<textarea maxLength={4000} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
    {error&&<p className="slot-error" role="alert">{error}</p>}
    <button className="btn orange" disabled={busy||!validTime}>Сохранить запись</button>
    {event&&!cancel&&<button type="button" className="btn light" disabled={busy} onClick={()=>setCancel(true)}>Отменить запись</button>}
    {cancel&&<div className="note"><p>Отменить эту запись и освободить время?</p><button type="button" className="btn light" disabled={busy} onClick={()=>setCancel(false)}>Нет</button><button type="button" className="btn light" disabled={busy} onClick={()=>void save('cancel')}>Да, отменить запись</button></div>}
  </form></Modal>;
}
