'use client';
import {useEffect,useState,useCallback} from 'react';
import {manualProject,type ManualEvent} from './manual-calendar';
import type {Project} from './model';
export function useManualCalendar(){
  const [events,setEvents]=useState<ManualEvent[]>([]),[bookings,setBookings]=useState<Project[]>([]),[error,setError]=useState('');
  const refresh=useCallback(async()=>{
    try{const r=await fetch('/api/calendar',{cache:'no-store'});if(!r.ok)throw Error('Не удалось обновить календарь.');const data=await r.json() as {events:ManualEvent[];bookings:Project[]};setEvents(data.events);setBookings(data.bookings);setError('');}catch(e){setError((e as Error).message);}
  },[]);
  useEffect(()=>{void refresh();const timer=setInterval(()=>{if(!document.hidden)void refresh();},10000);window.addEventListener('focus',refresh);return()=>{clearInterval(timer);window.removeEventListener('focus',refresh);};},[refresh]);
  return {events,projects:[...bookings,...events.map(manualProject)],refresh,error};
}
export type SlotAvailability={start:string;available:boolean;reason:string};
export function useSlotAvailability(query:string,enabled=true){
  const [slots,setSlots]=useState<SlotAvailability[]>([]),[error,setError]=useState(''),[checking,setChecking]=useState(false);
  const refresh=useCallback(async()=>{
    setChecking(true);
    try{const r=await fetch('/api/availability?'+query,{cache:'no-store'});const data=await r.json() as {error?:string;slots:SlotAvailability[]};if(!r.ok)throw Error(data.error||'Не удалось проверить время.');setSlots(data.slots);setError('');return data.slots;}
    catch{setError('Не удалось проверить свободное время. Проверь соединение и попробуй снова.');return null;}
    finally{setChecking(false);}
  },[query]);
  useEffect(()=>{if(!enabled)return;void refresh();const timer=setInterval(()=>{if(!document.hidden)void refresh();},5000);window.addEventListener('focus',refresh);return()=>{clearInterval(timer);window.removeEventListener('focus',refresh);};},[refresh,enabled]);
  return {slots,refresh,error,checking};
}
