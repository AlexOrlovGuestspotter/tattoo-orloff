import {useState} from 'react';
import {cityName,durationLabel,studioDay,studioZone,studioClock,studioZoneLabel,type Project} from './model';

const monthTitle=new Intl.DateTimeFormat('ru-RU',{month:'long',year:'numeric',timeZone:'UTC'});
const dayTitle=new Intl.DateTimeFormat('ru-RU',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const iso=(d:Date)=>d.toISOString().slice(0,10);
const monthAt=(base:string,offset=0)=>new Date(Date.UTC(Number(base.slice(0,4)),Number(base.slice(5,7))-1+offset,1));
type Entry={project:Project;appointment:NonNullable<Project['appointment']>;start:number;end:number;label:string};

export function ArtistCalendar({projects,onOpen}:{projects:Project[];onOpen:(project:Project)=>void}){
  const today=studioDay(new Date(),'Boston');
  const [month,setMonth]=useState(today),[day,setDay]=useState(''),[detail,setDetail]=useState('');
  const grouped=new Map<string,Entry[]>();
  for(const project of projects){
    const appointment=project.appointment;
    if(!appointment||!['booked','completed'].includes(project.status))continue;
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
    <div className="cal-tools">
      <button className="btn light" onClick={()=>setMonth(iso(monthAt(month,-1)))} aria-label="Предыдущий месяц">‹</button>
      <button className="btn light" onClick={()=>setMonth(iso(monthAt(month,1)))} aria-label="Следующий месяц">›</button>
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
            return <button key={i} className="cal-day" aria-current={key===today?'date':undefined}
              aria-label={dayTitle.format(new Date(key+'T12:00:00Z'))+'. Сеансов: '+entries.length} onClick={()=>setDay(key)}>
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
  const firstHour=8,lastHour=22;
  const timelineEntries=entries.filter(e=>e.start>=480&&e.end<=1320);
  const lanes:number[]=[];
  const positioned=timelineEntries.map(e=>{
    let lane=lanes.findIndex(end=>end<=e.start);
    if(lane<0)lane=lanes.length;
    lanes[lane]=e.end;
    return {...e,lane};
  });
  const active=entries.find(e=>e.project.id===detail);
  const moveDay=(offset:number)=>{const next=new Date(day+'T12:00:00Z');next.setUTCDate(next.getUTCDate()+offset);setDay(iso(next));setDetail('');};
  return <>
    <div className="cal-tools">
      <button className="btn light" onClick={()=>{setDay('');setDetail('')}}>К месяцам</button>
      <button className="btn light" onClick={()=>moveDay(-1)} aria-label="Предыдущий день">‹</button>
      <button className="btn light" onClick={()=>moveDay(1)} aria-label="Следующий день">›</button>
    </div>
    <h2 className="cal-date-title">{dayTitle.format(new Date(day+'T12:00:00Z'))}{zones.length>0&&<> · <span lang="en">{zones.join(' / ')}</span></>}</h2>
    {active&&<section className="cal-detail" aria-label="Карточка сеанса">
      <h3>{active.project.title||'Сеанс татуировки'}</h3>
      <p><strong>{active.label}</strong> · {cityName(active.appointment.city)}</p>
      {active.appointment.address&&<p>{active.appointment.address}</p>}
      <p>Клиент: {active.project.name}</p>
      <div className="cal-tools"><button className="btn light" onClick={()=>onOpen(active.project)}>Открыть карточку клиента</button><button className="btn light" onClick={()=>setDetail('')}>Закрыть детали</button></div>
    </section>}
    {entries.filter(e=>e.start<480||e.end>1320).map(e=><p key={e.project.id}><button className="btn light" onClick={()=>setDetail(e.project.id)}>Запись вне рабочих часов: {e.label} · {e.project.name}</button></p>)}
    {!entries.length&&<p>На этот день нет подтверждённых сеансов.</p>}
    <div className="cal-day-scroll" tabIndex={0} role="region" aria-label="Расписание с 8 am до 10 pm"><div className="cal-timeline" style={{height:(lastHour-firstHour)*48+32}}>
      {Array.from({length:lastHour-firstHour+1},(_,i)=>{const hour=firstHour+i;return <div className="cal-hour" key={i} style={{top:i*48+10}}><span>{hour%12||12} {hour<12?'am':'pm'}</span></div>})}
      <div className="cal-event-track">{positioned.map(e=><button key={e.project.id} className="cal-event" aria-pressed={detail===e.project.id}
        onClick={()=>setDetail(e.project.id)} style={{top:(e.start-firstHour*60)*.8+10,height:Math.max(24,(e.end-e.start)*.8-2),left:(e.lane/lanes.length*100)+'%',width:(100/lanes.length)+'%'}}>
        <strong>{e.project.title||'Идея без названия'}</strong><small>{e.project.name} · {durationLabel((Date.parse(e.appointment.end)-Date.parse(e.appointment.start))/60000)}</small>
      </button>)}</div>
    </div></div>
  </>;
}
