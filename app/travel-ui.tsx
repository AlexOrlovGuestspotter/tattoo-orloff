'use client';
import {useCallback,useEffect,useState} from 'react';
import {cities,cityName} from './model';
import {rangeLabel,niceDay} from './intake';
import {type TravelPlans,type TravelPeriod,cityToday} from './travel-plans';
import './travel.css';
const travelCityNames:Record<string,string>={Boston:'Бостоне, MA',Providence:'Провиденсе, RI',Albany:'Олбани, NY','New York':'Нью-Йорк-Сити, NY',Philadelphia:'Филадельфии, PA','Washington DC':'Вашингтоне, DC',Pittsburgh:'Питтсбурге, PA',Columbus:'Колумбусе, OH',Cincinnati:'Цинциннати, OH',Detroit:'Детройте, MI',Chicago:'Чикаго, IL',Denver:'Денвере, CO','Salt Lake City':'Солт-Лейк-Сити, UT',Seattle:'Сиэтле, WA',Portland:'Портленде, OR','San Francisco':'Сан-Франциско, CA'};
type TravelResponse={plans:TravelPlans;revision:string;error?:string};
export function TravelPlanner(){
  const [plans,setPlans]=useState<TravelPlans>({}),[revision,setRevision]=useState(''),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[dirty,setDirty]=useState(false);
  const load=useCallback(async()=>{setBusy(true);setError('');try{const r=await fetch('/api/travel?scope=admin',{cache:'no-store'});const data=await r.json() as TravelResponse;if(!r.ok)throw Error(data.error||'Не удалось загрузить поездки.');setPlans(data.plans);setRevision(data.revision);setLoaded(true);setDirty(false);}catch(e){setError((e as Error).message);}finally{setBusy(false);}},[]);
  useEffect(()=>{void load();},[load]);
  function change(city:string,index:number,key:keyof TravelPeriod,value:string){setDirty(true);setNotice('');setPlans(old=>{const row=Array.from({length:3},(_,i)=>({...old[city]?.[i]||{start:'',end:''}}));row[index][key]=value;return {...old,[city]:row};});}
  async function save(){setBusy(true);setError('');setNotice('');try{
    const clean=Object.fromEntries(Object.entries(plans).map(([city,row])=>[city,row.filter(p=>p.start||p.end)]));
    const r=await fetch('/api/travel',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({plans:clean,revision})});const data=await r.json() as TravelResponse;if(!r.ok)throw Error(data.error||'Не удалось сохранить поездки.');setPlans(data.plans);setRevision(data.revision);setDirty(false);setNotice('Поездки сохранены. Клиенты увидят их во флеше и кастоме.');
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  return <section className="travel-planner" aria-label="Планирование поездок"><h2>Планирование поездок</h2><p className="fine">До трёх периодов для каждого города. Пустые поля не показываются клиентам. Сохранённые поездки сортируются по датам. Изменение плана не переносит уже забронированные сеансы.</p>
    {error&&<p role="alert" className="field-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
    <div className="travel-table-scroll"><table><thead><tr><th scope="col">Город</th>{[1,2,3].map(n=><th scope="col" key={n}>Поездка {n}</th>)}</tr></thead><tbody>{cities.map(city=><tr key={city}><th scope="row">{cityName(city)}</th>{[0,1,2].map(index=>{const p=plans[city]?.[index]||{start:'',end:''};return <td key={index}><label>С<input type="date" aria-label={`${cityName(city)} — поездка ${index+1}: начало`} disabled={!loaded||busy} value={p.start} onChange={e=>change(city,index,'start',e.target.value)}/></label><label>По<input type="date" aria-label={`${cityName(city)} — поездка ${index+1}: конец`} disabled={!loaded||busy} value={p.end} min={p.start||undefined} onChange={e=>change(city,index,'end',e.target.value)}/></label>{p.end&&p.end<cityToday(city)&&<small>Поездка завершена, клиентам не видна.</small>}{(p.start||p.end)&&<button className="text-link" type="button" disabled={busy} aria-label={`Убрать поездку ${index+1}: ${cityName(city)}`} onClick={()=>{change(city,index,'start','');change(city,index,'end','');}}>Убрать</button>}</td>;})}</tr>)}</tbody></table></div>
    <div className="travel-actions"><button className="btn" disabled={!loaded||busy||!dirty} onClick={save}>{busy?'Сохраняем…':'Сохранить поездки'}</button><button className="btn light" disabled={busy} onClick={()=>{if(!dirty||window.confirm('Загрузить сохранённый план? Несохранённые изменения будут потеряны.'))void load();}}>Обновить данные</button>{dirty&&<small>Есть несохранённые изменения</small>}</div>
  </section>;
}
export function TravelChoices({city,start,end,onChange}:{city:string;start:string;end:string;onChange:(start:string,end:string)=>void}){
  const [plans,setPlans]=useState<TravelPlans>({}),[error,setError]=useState(false),[loaded,setLoaded]=useState(false);
  useEffect(()=>{let alive=true;const load=async()=>{try{const r=await fetch('/api/travel',{cache:'no-store'});if(!r.ok)throw Error();const data=await r.json() as TravelResponse;if(alive){setPlans(data.plans);setError(false);setLoaded(true);}}catch{if(alive)setError(true);}};void load();const timer=setInterval(()=>{if(!document.hidden)void load();},30000);window.addEventListener('focus',load);return()=>{alive=false;clearInterval(timer);window.removeEventListener('focus',load);};},[]);
  if(!city)return null;
  const periods=plans[city]||[];
  return <section className="travel-choices" aria-label="Запланированные поездки в выбранный город">
    {periods.length>0?<><strong>Запланированные поездки Алекса в {travelCityNames[city]||cityName(city)}</strong><p className="fine">Кликни по слоту ниже, если хочешь застать Алекса в твоём городе.</p><div className="travel-periods">{periods.map(p=><button type="button" className={'btn light '+(start===p.start&&end===p.end?'selected':'')} key={p.start+'-'+p.end} aria-pressed={start===p.start&&end===p.end} onClick={()=>onChange(p.start,p.end)}>{p.start===p.end?niceDay(p.start):rangeLabel(p.start,p.end)}</button>)}</div><p className="fine">Выбор слота не бронирует сеанс. Точное время Алекс предложит после рассмотрения заявки.</p></>:loaded&&city!=='Boston'&&<p className="fine">Поездка в этот город пока не запланирована. Можно указать удобный период, но даты не гарантированы.</p>}
    {error&&<p role="status" className="fine">Не удалось обновить план поездок. Можно указать удобный период в календаре ниже.</p>}
  </section>;
}
