import {useState} from 'react';
import {ArrowRight,Download,Search} from 'lucide-react';
import {cityName,projectStatus,studioZone,studioDay,type Project} from './model';
import {artistCsv,artistStage,stages,type Stage} from './artist-stages';

const pageSize=10;
export function ArtistDashboard({projects,onOpen}:{projects:Project[];onOpen:(p:Project)=>void}){
  const [calendar,setCalendar]=useState(false);
  const [day,setDay]=useState(()=>studioDay(new Date(),'Boston'));
  const appointments=projects.flatMap(project=>project.appointment&&['booked','completed'].includes(project.status)?[{project,appointment:project.appointment}]:[])
    .sort((a,b)=>Date.parse(a.appointment.start)-Date.parse(b.appointment.start));
  const daily=appointments.filter(({appointment})=>studioDay(new Date(appointment.start),appointment.city)===day);
  function shiftDay(offset:number){
    const next=new Date(day+'T12:00:00Z');next.setUTCDate(next.getUTCDate()+offset);setDay(next.toISOString().slice(0,10));
  }
  const [stage,setStage]=useState<Stage>('all'),[query,setQuery]=useState(''),[page,setPage]=useState(1);
  const matches=projects.filter(p=>(stage==='all'||artistStage(p)===stage)&&
    [p.orderNumber,p.title,p.name,p.email].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const last=Math.max(1,Math.ceil(matches.length/pageSize)),current=Math.min(last,page);
  function download(){
    const url=URL.createObjectURL(new Blob([artistCsv(matches)],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a');
    link.href=url;link.download='tattoo-orloff-projects.csv';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <main className="workspace section">
    <div className="workspace-heading"><h1>Твоя студия.</h1><button className="btn light" aria-pressed={calendar} onClick={()=>setCalendar(!calendar)}>{calendar?'Список проектов':'Календарь сеансов'}</button></div>
    {calendar?<section aria-label="Календарь сеансов">
      <div className="actions"><button className="btn light" onClick={()=>shiftDay(-1)}>Предыдущий день</button><input aria-label="Дата сеансов" type="date" value={day} onChange={e=>{if(e.target.value)setDay(e.target.value)}}/><button className="btn light" onClick={()=>shiftDay(1)}>Следующий день</button></div>
      <p>Подтверждённых сеансов: {daily.length}. Время местное для каждой студии.</p>
      <div className="slot-options">{daily.map(({project,appointment})=>{
        const clock=new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit',timeZone:studioZone(appointment.city)});
        return <button key={project.id} onClick={()=>onOpen(project)}><span><strong>{clock.format(new Date(appointment.start))} до {clock.format(new Date(appointment.end))} · {project.name}</strong><small>{project.title||'Идея без названия'} · {cityName(appointment.city)}{project.status==='completed'?' · Завершён':''}</small></span><ArrowRight size={18}/></button>;
      })}</div>
    </section>:<>
    <nav className="artist-stages" aria-label="Этапы проектов">
      {stages.map(([key,label])=><button type="button" key={key} aria-pressed={stage===key} onClick={()=>{setStage(key);setPage(1)}}>
        {label} <span>{key==='all'?projects.length:projects.filter(p=>artistStage(p)===key).length}</span>
      </button>)}
    </nav>
    <div className="table-tools"><div className="search"><Search size={16}/><input aria-label="Поиск проектов" placeholder="Название, имя, email или номер" value={query} onChange={e=>{setQuery(e.target.value);setPage(1)}}/></div></div>
    <div className="project-table">
      <div className="table-header"><span>ПРОЕКТ / КЛИЕНТ</span><span>СТАТУС</span><span>ГОРОД</span><span>БЛИЖАЙШИЙ СРОК</span><span/></div>
      {matches.slice((current-1)*pageSize,current*pageSize).map(p=><button className="table-row" key={p.id} onClick={()=>onOpen(p)}>
        <span><strong>{p.title||'Идея без названия'}</strong><small>{p.orderNumber?'№ '+p.orderNumber+' · ':''}{p.name}</small></span>
        <span className="artist-row-status">{projectStatus(p)}</span><span>{cityName(p.city)}</span>
        <span>{p.due&&Number.isFinite(Date.parse(p.due))?new Intl.DateTimeFormat('ru-RU',{dateStyle:'medium',timeZone:p.due.length===10?'UTC':studioZone(p.city)}).format(new Date(p.due)):'—'}</span><ArrowRight size={19}/>
      </button>)}
      {!matches.length&&<p className="empty">Нет проектов по выбранным условиям.</p>}
    </div>
    <div className="artist-list-footer">
      {last>1&&<nav aria-label="Страницы проектов">
        <button className="btn light" disabled={current===1} onClick={()=>setPage(current-1)}>Назад</button>
        {Array.from({length:last},(_,i)=>i+1).filter(n=>n===1||n===last||Math.abs(n-current)<=2).map((n,i,items)=><span key={n}>{i>0&&n-items[i-1]>1&&'… '}<button className="btn light" aria-current={n===current?'page':undefined} onClick={()=>setPage(n)}>{n}</button></span>)}
        <button className="btn light" disabled={current===last} onClick={()=>setPage(current+1)}>Далее</button>
      </nav>}
      <button className="btn light" disabled={!matches.length} onClick={download}><Download size={16}/> Выгрузить в таблицу</button>
    </div>
  </>}</main>;
}
