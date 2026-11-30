'use client';
import {useId,useState,type ReactNode} from 'react';
import {CalendarDays,ChevronDown} from 'lucide-react';
import './period-disclosure.css';

export function PeriodDisclosure({children,hasSelection=false,error=false}:{children:ReactNode;hasSelection?:boolean;error?:boolean}){
  const [open,setOpen]=useState(false),id=useId();
  return <section className={'period-disclosure'+(open?' is-open':'')}>
    <button type="button" className="period-disclosure-toggle" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(value=>!value)}>
      <CalendarDays size={21} aria-hidden="true"/>
      <span><strong>When are you available?</strong><small>{open?"Hide calendar":hasSelection?"Change date range":"Choose date range"}</small></span>
      <ChevronDown className="period-disclosure-chevron" size={23} aria-hidden="true"/>
    </button>
    {error&&!open&&<p className="field-error" role="alert">Choose your preferred dates: open the calendar using the button above</p>}
    <div className="period-disclosure-panel" id={id} role="region" aria-label={"Preferred dates"} aria-hidden={!open} inert={!open}>
      <div className="period-disclosure-content"><div className="period-disclosure-body">{children}</div></div>
    </div>
  </section>;
}
