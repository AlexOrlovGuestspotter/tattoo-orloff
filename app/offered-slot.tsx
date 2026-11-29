import {ArrowRight} from 'lucide-react';
import {date} from './project-ui';
import {sessionTimeLabel} from './session-format';

export function OfferedSlot({start,city,duration,busy=false,taken=false,onChoose}:{start:string;city:string;duration?:number;busy?:boolean;taken?:boolean;onChoose:()=>void}){
  const day=date(start,city),hours=sessionTimeLabel(start,city,duration);
  return <button type="button" className={'offered-slot'+(taken?' slot-taken':'')} disabled={busy||taken}
    aria-label={`${taken?'Этот слот уже заняли':'Выбрать время'}: ${day}, ${hours}`}
    onClick={()=>{if(!busy&&!taken)onChoose();}}>
    <ArrowRight className="offered-slot-icon" size={26} aria-hidden="true"/>
    <span className="offered-slot-content"><strong className="offered-slot-date">{day}</strong><span className="offered-slot-time">{hours}</span><span className="offered-slot-action">{taken?'Этот слот уже заняли':'Выбрать это время'}</span></span>
  </button>;
}
