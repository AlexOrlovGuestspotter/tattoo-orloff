import {useState} from 'react';
import {ArrowRight,Download,Search,Triangle} from 'lucide-react';
import {cityName,projectStatus,studioClock,studioZone,type Project} from './model';
import {ArtistCalendar} from './artist-calendar';
import {TravelPlanner} from './travel-ui';
import {artistCsv,artistStage,stages,projectTableDeadline,type Stage} from './artist-stages';

const pageSize=10;
function ProjectDeadline({project}:{project:Project}){
  const deadline=projectTableDeadline(project);
  if(!deadline||!Number.isFinite(Date.parse(deadline.value)))return <>—</>;
  const dayOnly=deadline.value.length===10,date=new Date(deadline.value);
  return <><small>{deadline.label}</small><span>{new Intl.DateTimeFormat('ru-RU',{dateStyle:'medium',timeZone:dayOnly?'UTC':studioZone(deadline.city)}).format(date)}{!dayOnly&&<><br/>{studioClock(date,deadline.city,true)}</>}</span></>;
}
export function ArtistDashboard({projects,onOpen}:{projects:Project[];onOpen:(p:Project)=>void}){
  const [stage,setStage]=useState<Stage>('all'),[query,setQuery]=useState(''),[page,setPage]=useState(1);
  const [calendarOpen,setCalendarOpen]=useState(false);
  const [travelOpen,setTravelOpen]=useState(false);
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
    <div className="workspace-heading artist-workspace-heading">
      <h1>Кабинет мастера</h1>
      <button type="button" className="artist-calendar-toggle" aria-expanded={calendarOpen} aria-controls="artist-calendar-panel" onClick={()=>setCalendarOpen(open=>!open)}>
        {calendarOpen?'Скрыть календарь':'Показать календарь'}
        <Triangle size={12} fill="currentColor" aria-hidden="true"/>
      </button>
    </div>
    <section id="artist-calendar-panel" className="artist-calendar-panel" aria-label="Календарь сеансов" hidden={!calendarOpen}>
      {calendarOpen&&<ArtistCalendar projects={projects} onOpen={onOpen} editable/>}
    </section>
    <button type="button" className="artist-calendar-toggle" aria-expanded={travelOpen} aria-controls="artist-travel-panel" onClick={()=>setTravelOpen(open=>!open)}>{travelOpen?'Скрыть план поездок':'Планирование поездок'}<Triangle size={12} fill="currentColor" aria-hidden="true"/></button>
    <div id="artist-travel-panel" hidden={!travelOpen}><TravelPlanner/></div>
    <section className="artist-projects-section" aria-label="Проекты клиентов">
    <nav className="artist-stages" aria-label="Этапы проектов">
      {stages.map(([key,label])=><button type="button" key={key} aria-pressed={stage===key} onClick={()=>{setStage(key);setPage(1)}}>
        {label} <span>{key==='all'?projects.length:projects.filter(p=>artistStage(p)===key).length}</span>
      </button>)}
    </nav>
    <div className="table-tools"><div className="search"><Search size={16}/><input aria-label="Поиск проектов" placeholder="Название, имя, email или номер" value={query} onChange={e=>{setQuery(e.target.value);setPage(1)}}/></div></div>
    <div className="project-table">
      <div className="table-header"><span>ПРОЕКТ / КЛИЕНТ</span><span>СТАТУС</span><span>ГОРОД</span><span>ДАТА / СРОК</span><span/></div>
      {matches.slice((current-1)*pageSize,current*pageSize).map(p=><button className="table-row" key={p.id} onClick={()=>onOpen(p)}>
        <span><strong>{p.title||'Идея без названия'}</strong><small>{p.orderNumber?'№ '+p.orderNumber+' · ':''}{p.name}</small></span>
        <span className="artist-row-status">{projectStatus(p)}</span><span>{cityName(p.city)}</span>
        <span className="artist-row-deadline"><ProjectDeadline project={p}/></span><ArrowRight size={19}/>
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
    </section>
  </main>;
}
