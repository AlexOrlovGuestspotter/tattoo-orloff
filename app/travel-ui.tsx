'use client';
import {useCallback,useEffect,useState} from 'react';
import {cities,cityName} from './model';
import {rangeLabel,niceDay} from './intake';
import {type TravelPlans,type TravelPeriod,cityToday} from './travel-plans';
import './travel.css';
const travelCityNames:Record<string,string>={Boston:"Boston, MA",Providence:"Providence, RI",Albany:"Albany, NY",'New York':"New York City, NY",Philadelphia:"Philadelphia, PA",'Washington DC':"Washington, DC",Pittsburgh:"Pittsburgh, PA",Columbus:"Columbus, OH",Cincinnati:"Cincinnati, OH",Detroit:"Detroit, MI",Chicago:"Chicago, IL",Denver:"Denver, CO",'Salt Lake City':"Salt Lake City, UT",Seattle:"Seattle, WA",Portland:"Portland, OR",'San Francisco':"San Francisco, CA"};
type TravelResponse={plans:TravelPlans;revision:string;error?:string};
export function TravelPlanner(){
  const [plans,setPlans]=useState<TravelPlans>({}),[revision,setRevision]=useState(''),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[dirty,setDirty]=useState(false);
  const load=useCallback(async()=>{setBusy(true);setError('');try{const r=await fetch('/api/travel?scope=admin',{cache:'no-store'});const data=await r.json() as TravelResponse;if(!r.ok)throw Error(data.error||"Could not load trips.");setPlans(data.plans);setRevision(data.revision);setLoaded(true);setDirty(false);}catch(e){setError((e as Error).message);}finally{setBusy(false);}},[]);
  useEffect(()=>{void load();},[load]);
  function change(city:string,index:number,key:keyof TravelPeriod,value:string){setDirty(true);setNotice('');setPlans(old=>{const row=Array.from({length:3},(_,i)=>({...old[city]?.[i]||{start:'',end:''}}));row[index][key]=value;return {...old,[city]:row};});}
  async function save(){setBusy(true);setError('');setNotice('');try{
    const clean=Object.fromEntries(Object.entries(plans).map(([city,row])=>[city,row.filter(p=>p.start||p.end)]));
    const r=await fetch('/api/travel',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({plans:clean,revision})});const data=await r.json() as TravelResponse;if(!r.ok)throw Error(data.error||"Could not save trips.");setPlans(data.plans);setRevision(data.revision);setDirty(false);setNotice("Trips saved. Clients will see them in Flash and Custom.");
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  return <section className="travel-planner" aria-label={"Travel planning"}><h2>Travel planning</h2><p className="fine">Up to three date ranges per city. Empty fields are not shown to clients. Saved trips are sorted by date. Updating the plan does not reschedule existing appointments.</p>
    {error&&<p role="alert" className="field-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
    <div className="travel-table-scroll"><table><thead><tr><th scope="col">City</th>{[1,2,3].map(n=><th scope="col" key={n}>Trip {n}</th>)}</tr></thead><tbody>{cities.map(city=><tr key={city}><th scope="row">{cityName(city)}</th>{[0,1,2].map(index=>{const p=plans[city]?.[index]||{start:'',end:''};return <td key={index}><label>From<input type="date" aria-label={`${cityName(city)} — trip ${index+1}: start`} disabled={!loaded||busy} value={p.start} onChange={e=>change(city,index,'start',e.target.value)}/></label><label>To<input type="date" aria-label={`${cityName(city)} — trip ${index+1}: end`} disabled={!loaded||busy} value={p.end} min={p.start||undefined} onChange={e=>change(city,index,'end',e.target.value)}/></label>{p.end&&p.end<cityToday(city)&&<small>This trip has ended and is hidden from clients.</small>}{(p.start||p.end)&&<button className="text-link" type="button" disabled={busy} aria-label={`Remove trip ${index+1}: ${cityName(city)}`} onClick={()=>{change(city,index,'start','');change(city,index,'end','');}}>Remove</button>}</td>;})}</tr>)}</tbody></table></div>
    <div className="travel-actions"><button className="btn" disabled={!loaded||busy||!dirty} onClick={save}>{busy?"Saving…":"Save trips"}</button><button className="btn light" disabled={busy} onClick={()=>{if(!dirty||window.confirm("Load the saved plan? Unsaved changes will be lost."))void load();}}>Refresh data</button>{dirty&&<small>Unsaved changes</small>}</div>
  </section>;
}
export function TravelChoices({city,start,end,onChange}:{city:string;start:string;end:string;onChange:(start:string,end:string)=>void}){
  const [plans,setPlans]=useState<TravelPlans>({}),[error,setError]=useState(false),[loaded,setLoaded]=useState(false);
  useEffect(()=>{let alive=true;const load=async()=>{try{const r=await fetch('/api/travel',{cache:'no-store'});if(!r.ok)throw Error();const data=await r.json() as TravelResponse;if(alive){setPlans(data.plans);setError(false);setLoaded(true);}}catch{if(alive)setError(true);}};void load();const timer=setInterval(()=>{if(!document.hidden)void load();},30000);window.addEventListener('focus',load);return()=>{alive=false;clearInterval(timer);window.removeEventListener('focus',load);};},[]);
  if(!city)return null;
  const periods=plans[city]||[];
  return <section className="travel-choices" aria-label={"Planned trips to your selected city"}>
    {periods.length>0?<><strong>Alex's planned trips to {travelCityNames[city]||cityName(city)}</strong><p className="fine">Select a date range below if you would like to meet Alex in your city.</p><div className="travel-periods">{periods.map(p=><button type="button" className={'btn light '+(start===p.start&&end===p.end?'selected':'')} key={p.start+'-'+p.end} aria-pressed={start===p.start&&end===p.end} onClick={()=>onChange(p.start,p.end)}>{p.start===p.end?niceDay(p.start):rangeLabel(p.start,p.end)}</button>)}</div><p className="fine">Selecting a range does not book an appointment. Alex will offer exact times after reviewing your request.</p></>:loaded&&city!=='Boston'&&<p className="fine">No trip to this city is planned yet. You can share your preferred dates, but they are not guaranteed.</p>}
    {error&&<p role="status" className="fine">Could not refresh the travel plan. You can select your preferred dates in the calendar below.</p>}
  </section>;
}
