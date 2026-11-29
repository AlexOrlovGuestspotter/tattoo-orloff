import {useState,useRef,useEffect} from 'react';
import {defaultStudioAddress,formatStudioAddress,durationLabel,studioDay,studioZone,studioClock,studioZoneLabel,localSessionTime,cityName,type Project} from './model';
import {useManualCalendar} from './calendar-client';
import {ManualCalendarForm} from './manual-calendar-form';
import {manualPrefix,type ManualEvent} from './manual-calendar';
import {Modal} from './project-ui';
import {calendarBooking,calendarSlotIssue} from './calendar-picking';

const monthTitle=new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric',timeZone:'UTC'});
const dayTitle=new Intl.DateTimeFormat('ru-RU',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const iso=(d:Date)=>d.toISOString().slice(0,10);
const monthAt=(base:string,offset=0)=>new Date(Date.UTC(Number(base.slice(0,4)),Number(base.slice(5,7))-1+offset,1));
type Entry={project:Project;appointment:NonNullable<Project['appointment']>;start:number;end:number;label:string};

export function ArtistCalendar({projects,onOpen,onPick,editable=false,city='Boston',duration=120,excludeId=''}:{projects:Project[];onOpen?:(project:Project)=>void;onPick?:(value:string)=>string|void;editable?:boolean;city?:string;duration?:number;excludeId?:string}){
  const today=studioDay(new Date(),'Boston');
  const [month,setMonth]=useState(today),[day,setDay]=useState('');
  const manual=useManualCalendar();
  const [editing,setEditing]=useState<ManualEvent|true>();
  const [picked,setPicked]=useState(''),[pickError,setPickError]=useState(''),[pickedNotice,setPickedNotice]=useState(''),[detail,setDetail]=useState<Project>();
  const confirmRef=useRef<HTMLButtonElement>(null);
  useEffect(()=>{if(picked)confirmRef.current?.focus();},[picked]);
  const open=(project:Project)=>{if(project.id.startsWith(manualPrefix)&&editable)setEditing(manual.events.find(e=>e.id===project.id));else if(onOpen&&!project.id.startsWith(manualPrefix))onOpen(project);else setDetail(project);};
  const editor=editing&&<ManualCalendarForm event={editing===true?undefined:editing} day={day||today} onClose={()=>setEditing(undefined)} onSaved={()=>{setEditing(undefined);void manual.refresh();}}/>;
  const details=detail?.appointment&&<Modal title={detail.title||'Запись в календаре'} onClose={()=>setDetail(undefined)}><p>{detail.name}</p><p>{studioClock(detail.appointment.start,detail.appointment.city)}–{studioClock(detail.appointment.end,detail.appointment.city)} · {studioZoneLabel(detail.appointment.city,detail.appointment.start)} · {durationLabel((Date.parse(detail.appointment.end)-Date.parse(detail.appointment.start))/60000)}</p><p>{cityName(detail.appointment.city)} · {formatStudioAddress(detail.appointment.address)||defaultStudioAddress(detail.appointment.city)}</p>{!detail.id.startsWith(manualPrefix)&&<a className="text-link" href={!!detail.flashStatus?'/?studio=1&flash='+encodeURIComponent(detail.id):'/?studio=1&project='+encodeURIComponent(detail.id)} target="_blank" rel="noreferrer">Открыть карточку клиента</a>}</Modal>;
  const allProjects=[...new Map([...projects,...manual.projects].map(project=>[project.id,project])).values()];
  const grouped=new Map<string,Entry[]>();
  for(const project of allProjects){
    const appointment=project.appointment;
    if(!appointment||!calendarBooking(project))continue;
    const startDate=new Date(appointment.start),endDate=new Date(appointment.end);
    if(!Number.isFinite(+startDate)||!(+endDate>+startDate))continue;
    const key=studioDay(startDate,appointment.city);
    const fmt=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:studioZone(appointment.city)});
    const from=fmt.format(startDate),to=fmt.format(endDate);
    const minute=(s:string)=>Number(s.slice(0,2))*60+Number(s.slice(3,5));
    const start=minute(from),end=studioDay(endDate,appointment.city)===key?Math.max(start+15,minute(to)):1440;
    const entries=grouped.get(key)||[];
    entries.push({project,appointment,start,end,label:studioClock(startDate,appointment.city)+'–'+studioClock(endDate,appointment.city)+' · '+studioZoneLabel(appointment.city,startDate)});
    grouped.set(key,entries);
  }
  for(const entries of grouped.values())entries.sort((a,b)=>a.start-b.start||a.end-b.end);
  if(!day)return <>
    {editable&&<button type="button" className="btn light" onClick={()=>setEditing(true)}>Добавить запись</button>}{manual.error&&<p role="alert">{manual.error}</p>}{editor}{details}
    <div className="cal-tools">
      <button type="button" className="btn light" onClick={()=>setMonth(iso(monthAt(month,-1)))} aria-label="Предыдущий месяц">‹</button>
      <button type="button" className="btn light" onClick={()=>setMonth(iso(monthAt(month,1)))} aria-label="Следующий месяц">›</button>
    </div>
    <div className="cal-months">{[0,1].map(offset=>{
      const first=monthAt(month,offset),prefix=iso(first).slice(0,7);
      const lead=(first.getUTCDay()+6)%7,count=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
      return <section className="cal-month" key={prefix}>
        <h2>{monthTitle.format(first)}</h2>
        <div className="cal-grid">
          {['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(weekday=><span className="cal-weekday" key={weekday}>{weekday}</span>)}
          {Array.from({length:42},(_,i)=>{
            const n=i-lead+1;
            if(n<1||n>count)return <span key={i} className="cal-blank" aria-hidden="true"/>;
            const key=prefix+'-'+String(n).padStart(2,'0'), entries=grouped.get(key)||[];
            return <button type="button" key={i} className="cal-day" aria-current={key===today?'date':undefined}
              aria-label={dayTitle.format(new Date(key+'T12:00:00Z'))+'. Сеансов: '+entries.length} onClick={()=>{setDay(key);setPicked('');setPickedNotice('');}}>
              <span>{n}</span>
              {entries.slice(0,4).map(({project})=><i key={project.id} aria-hidden="true"/>)}
              {entries.length>4&&<small aria-hidden="true">+{entries.length-4}</small>}
            </button>;
          })}
        </div>
      </section>;
    })}</div>
  </>;
  const entries=grouped.get(day)||[];
  const zones=[...new Set(entries.map(({appointment})=>studioZoneLabel(appointment.city,appointment.start)))];
  if(onPick&&!zones.length)zones.push(studioZoneLabel(city,day+'T12:00:00Z'));
  const firstHour=8,lastHour=22;
  const timelineEntries=entries.filter(e=>e.start>=480&&e.end<=1320);
  const lanes:number[]=[];
  const positioned=timelineEntries.map(e=>{
    let lane=lanes.findIndex(end=>end<=e.start);
    if(lane<0)lane=lanes.length;
    lanes[lane]=e.end;
    return {...e,lane};
  });
  const moveDay=(offset:number)=>{const next=new Date(day+'T12:00:00Z');next.setUTCDate(next.getUTCDate()+offset);setDay(iso(next));setPicked('');setPickedNotice('');};
  const issueFor=(value:string)=>calendarSlotIssue(value,duration,city,allProjects,excludeId)||manual.error;
  const pickedStart=picked?localSessionTime(picked,city):'';
  const pickedEnd=pickedStart?new Date(Date.parse(pickedStart)+duration*60000).toISOString():'';
  const selectedIssue=picked?issueFor(picked):'';
  return <>
    {editable&&<button type="button" className="btn light" onClick={()=>setEditing(true)}>Добавить запись на этот день</button>}{manual.error&&<p role="alert">{manual.error}</p>}{editor}{details}
    <div className="cal-tools">
      <button type="button" className="btn light" onClick={()=>{setDay('');setPicked('');setPickedNotice('');}}>К месяцам</button>
      <button type="button" className="btn light" onClick={()=>moveDay(-1)} aria-label="Предыдущий день">‹</button>
      <button type="button" className="btn light" onClick={()=>moveDay(1)} aria-label="Следующий день">›</button>
    </div>
    <h2 className="cal-date-title">{dayTitle.format(new Date(day+'T12:00:00Z'))}{zones.length>0&&<> · <span lang="en">{zones.join(' / ')}</span></>}</h2>
    {entries.filter(e=>e.start<480||e.end>1320).map(e=><p key={e.project.id}><button type="button" className="btn light" onClick={()=>open(e.project)}>Запись вне рабочих часов: {e.label} · {e.project.name}</button></p>)}
    {!entries.length&&<p>На этот день нет подтверждённых сеансов.</p>}
    {onPick&&<p className="fine">Нажми на свободную часовую полосу, чтобы предложить время. Длительность: {durationLabel(duration)}.</p>}
    {pickedNotice&&<p role="status" className="cal-pick-notice">{pickedNotice}</p>}
    <div className="cal-day-scroll" tabIndex={0} role="region" aria-label="Расписание с 8 am до 10 pm"><div className="cal-timeline" style={{height:(lastHour-firstHour)*48+32}}>
      {Array.from({length:lastHour-firstHour+1},(_,i)=>{const hour=firstHour+i;return <div className="cal-hour" key={i} style={{top:i*48+10}}><span>{hour%12||12} {hour<12?'am':'pm'}</span></div>})}
      <div className="cal-event-track">
      {onPick&&Array.from({length:lastHour-firstHour},(_,i)=>{
        const hour=firstHour+i,value=day+'T'+String(hour).padStart(2,'0')+':00',issue=issueFor(value);
        return <button type="button" key={'pick-'+hour} className="cal-hour-pick" style={{top:i*48+10,height:48}} disabled={!!issue} title={issue||'Предложить это время'} aria-label={(hour%12||12)+' '+(hour<12?'am':'pm')+' — '+(issue||'Предложить это время')} onClick={()=>{setPicked(value);setPickError('');setPickedNotice('');}}><span>{issue||'Предложить это время'}</span></button>;
      })}
      {picked&&<div className="cal-pick-popover" role="dialog" aria-label="Предложить это время" style={{top:Math.min((Number(picked.slice(11,13))-firstHour)*48+10,(lastHour-firstHour)*48-200)}} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setPicked('');}}}>
        <strong>Предложить это время</strong>
        <p>{dayTitle.format(new Date(day+'T12:00:00Z'))}</p>
        <p>{studioClock(pickedStart,city)}–{studioClock(pickedEnd,city)} · {studioZoneLabel(city,pickedStart)} · {durationLabel(duration)}</p>
        {(selectedIssue||pickError)&&<p className="slot-error" role="alert">{selectedIssue||pickError}</p>}
        <div className="cal-tools"><button ref={confirmRef} type="button" className="btn" disabled={!!selectedIssue} onClick={()=>{const issue=issueFor(picked);if(issue){setPickError(issue);return;}const error=onPick?.(picked);if(error){setPickError(error);return;}setPickedNotice('Время '+studioClock(pickedStart,city)+'–'+studioClock(pickedEnd,city)+' добавлено в варианты. Предложение ещё не отправлено клиенту.');setPicked('');}}>Предложить это время</button><button type="button" className="text-link" onClick={()=>setPicked('')}>Отмена</button></div>
      </div>}
      {positioned.map(e=><button type="button" key={e.project.id} className="cal-event"
        onClick={()=>open(e.project)} style={{top:(e.start-firstHour*60)*.8+10,height:Math.max(24,(e.end-e.start)*.8-2),left:(e.lane/lanes.length*100)+'%',width:(100/lanes.length)+'%'}}>
        <strong>{e.project.title||'Идея без названия'}</strong>{e.project.flashStatus==='Проверка депозита'&&<small>Удерживается до проверки депозита</small>}<small>{e.project.name} · {durationLabel((Date.parse(e.appointment.end)-Date.parse(e.appointment.start))/60000)}</small>
        <small className="cal-address">{formatStudioAddress(e.appointment.address)||defaultStudioAddress(e.appointment.city)}</small>
      </button>)}</div>
    </div></div>
  </>;
}
