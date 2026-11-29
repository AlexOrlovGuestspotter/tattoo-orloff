import {useState} from 'react';
import {ArtistCalendar} from './artist-calendar';
import {addCalendarOffer} from './calendar-picking';
import type {Project} from './model';

export function OfferCalendar({projects,city,duration,excludeId,slots,onChange}:{projects:Project[];city:string;duration:number;excludeId:string;slots:string[];onChange:(slots:string[])=>void}){
  const [open,setOpen]=useState(false);
  return <>
    <button type="button" className="btn light" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Скрыть календарь':'Открыть календарь'}</button>
    {open&&<div className="artist-calendar-panel"><ArtistCalendar projects={projects} city={city} duration={duration} excludeId={excludeId} onPick={value=>{
      const result=addCalendarOffer(slots,value);
      if(result.error)return result.error;
      onChange(result.slots);
    }}/></div>}
  </>;
}
