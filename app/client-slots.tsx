import {useRef,useState,type ReactNode} from 'react';
import {CalendarDays} from 'lucide-react';
import {useSlotAvailability} from './calendar-client';
import {date,time} from './project-ui';
import {studioClock,type SessionOffer} from './model';
export function ClientSlots({projectId,slots,city,duration,busy,move=false,onChoose}:{projectId:string;slots:SessionOffer['slots'];city:string;duration:number;busy:boolean;move?:boolean;onChoose:(id:string)=>void}){
  const availability=useSlotAvailability('project='+encodeURIComponent(projectId)+(move?'&move=1':''));
  const [error,setError]=useState('');
  async function choose(id:string,start:string){const checked=await availability.refresh();if(!checked)return;if(!checked.find(s=>s.start===start)?.available){setError('Этот слот уже заняли. Выбери другой вариант или запроси новые даты.');return;}setError('');onChoose(id);}
  return <><div className="slot-options">{slots.map(slot=>{const taken=availability.slots.find(s=>s.start===slot.start)?.available===false;return <button key={slot.id} className={taken?'slot-taken':''} disabled={busy||taken} onClick={()=>void choose(slot.id,slot.start)}><CalendarDays size={18}/><span>{date(slot.start,city)} · с {studioClock(slot.start,city)} до {time(new Date(Date.parse(slot.start)+duration*60000).toISOString(),city)}{taken&&<small>Этот слот уже заняли</small>}</span></button>;})}</div>{(error||availability.error)&&<p className="slot-error" role="alert">{error||availability.error}</p>}</>;
}
export function CheckedSlotConfirm({projectId,start,move,busy,onConfirm,children}:{projectId:string;start:string;move:boolean;busy:boolean;onConfirm:()=>void;children:ReactNode}){
  const availability=useSlotAvailability('project='+encodeURIComponent(projectId)+(move?'&move=1':''));
  const [error,setError]=useState('');
  const [submitting,setSubmitting]=useState(false),lock=useRef(false);
  const taken=availability.slots.find(s=>s.start===start)?.available===false;
  async function confirm(){if(lock.current||busy)return;lock.current=true;setSubmitting(true);setError('');try{const checked=await availability.refresh();if(!checked)return;if(!checked.find(s=>s.start===start)?.available){setError('Этот слот уже заняли. Выбери другой вариант или запроси новые даты.');return;}await onConfirm();}finally{lock.current=false;setSubmitting(false);}}
  return <>{(taken||error||availability.error)&&<p className="slot-error" role="alert">{error||availability.error||'Этот слот уже заняли. Выбери другое время.'}</p>}<button className="btn orange proof-submit" aria-busy={busy||submitting} disabled={busy||taken||submitting} onClick={()=>void confirm()}>{submitting?'Проверяем время…':busy?'Сохраняем…':children}</button></>;
}
