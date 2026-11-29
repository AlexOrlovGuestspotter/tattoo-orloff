'use client';
import {useId,useState,type ReactNode} from 'react';
import {CalendarDays,ChevronDown} from 'lucide-react';
import './period-disclosure.css';

export function PeriodDisclosure({children,hasSelection=false,error=false}:{children:ReactNode;hasSelection?:boolean;error?:boolean}){
  const [open,setOpen]=useState(false),id=useId();
  return <section className={'period-disclosure'+(open?' is-open':'')}>
    <button type="button" className="period-disclosure-toggle" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(value=>!value)}>
      <CalendarDays size={21} aria-hidden="true"/>
      <span><strong>Когда тебе удобно?</strong><small>{open?'Скрыть календарь':hasSelection?'Изменить период':'Выбрать период'}</small></span>
      <ChevronDown className="period-disclosure-chevron" size={23} aria-hidden="true"/>
    </button>
    {error&&!open&&<p className="field-error" role="alert">Выбери удобный период: открой календарь кнопкой выше</p>}
    <div className="period-disclosure-panel" id={id} role="region" aria-label="Удобный период" aria-hidden={!open} inert={!open}>
      <div className="period-disclosure-content"><div className="period-disclosure-body">{children}</div></div>
    </div>
  </section>;
}
