'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Heart,X,Search,CalendarDays,Check,Upload,PenLine,ArrowUpRight} from 'lucide-react';
import {BodyMap,CityPicker,SizePicker,PeriodCalendar} from './intake-controls';
import {PeriodDisclosure} from './period-disclosure';
import {TravelChoices} from './travel-ui';
import {Marker} from './placement-marker';
import {FlashSelection,type SelectionPaths} from './flash-selection';
import {findBodyZone,type BodySide} from './body-zones';
import {statusLabel,cities,cityName,defaultStudioAddress,formatStudioAddress,rescheduleFeeDue,studioZone,studioZoneLabel,sessionDurations,localSessionTime,sessionPreparationGuide,studioClock} from './model';
import {flashCatalog,availableFlashCatalog,flashDesignLabel,flashTiers,flashQuote,flashSizeBounds,flashStatus,requiresFlashSelection,type FlashBooking,type FlashDesign} from './flash-data';
import {Modal,ProjectChat,SlotTime,date,time as clock} from './project-ui';
import {OfferCalendar} from './offer-calendar';
import {useSlotAvailability,useManualCalendar} from './calendar-client';
import {useLiveRefresh} from './live-refresh';
import {sessionTimeLabel} from './session-format';
import {searchFlashDesigns} from './flash-search';
import {slotTimeIssue,validSlotTime} from './slot-validation';
import {removeOfferSlot} from './calendar-picking';
import {UploadFeedback,ScreenshotSuccess,type UploadState} from './upload-feedback';
import {OfferedSlot} from './offered-slot';
import {ClientStage} from './client-stage';
import {PlacementPreview} from './placement-preview';
import type {Project} from './model';
import './flash.css';

const shades=['#fffdf8','#f2d1ba','#d79c78','#a77359','#795441'];
const dollars=(n:number)=>'$'+n.toLocaleString('en-US');
const number=flashDesignLabel;
function minimum(d:FlashDesign){
  const {min,max}=flashSizeBounds(d);
  const range=min.toLocaleString('en-US')+'–'+max.toLocaleString('en-US')+'″';
  return range+(d.price_usd===null?" · Alex will calculate the price":" · from "+dollars(d.price_usd));
}
async function request(action:string,data:object){
  const res=await fetch('/api/flash',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...data})});
  const result=await res.json() as {error?:string;booking:FlashBooking};
  if(!res.ok)throw new Error(result.error);
  return result.booking;
}
async function upload(file:File,onProgress?:(percent:number)=>void){
  const body=new FormData();body.append('file',file);
  if(onProgress)return new Promise<string>((resolve,reject)=>{
    const xhr=new XMLHttpRequest();xhr.open('POST','/api/assets');xhr.timeout=120000;
    onProgress(0);xhr.upload.onprogress=e=>{if(e.lengthComputable&&e.total>0)onProgress(Math.min(100,Math.max(0,Math.round(e.loaded/e.total*100))));};
    xhr.onerror=xhr.ontimeout=xhr.onabort=()=>reject(Error("File not uploaded. Check your connection and try again."));
    xhr.onload=()=>{try{const data=JSON.parse(xhr.responseText);if(xhr.status<200||xhr.status>=300||!data.id)throw Error(data.error||"File not uploaded. Please try again.");onProgress(100);resolve(data.id);}catch(e){reject(e);}};
    xhr.send(body);
  });
  const res=await fetch('/api/assets',{method:'POST',body});
  const data=await res.json() as {error?:string;id:string};
  if(!res.ok)throw new Error(data.error);
  return data.id;
}

export default function Flash({studio=false,initialDesign}:{studio?:boolean;initialDesign?:string}){
  const [tier,setTier]=useState(''),[favOnly,setFavOnly]=useState(false),[favs,setFavs]=useState<string[]>([]);
  const [search,setSearch]=useState('');
  const [selected,setSelected]=useState<FlashDesign>(),[tone,setTone]=useState(shades[0]),[apply,setApply]=useState<FlashDesign|undefined>(()=>availableFlashCatalog.find(d=>d.id===initialDesign));
  const [focused,setFocused]=useState(''),[calendar,setCalendar]=useState<Project[]>([]);
  const [own,setOwn]=useState(studio),[bookings,setBookings]=useState<FlashBooking[]>([]),[admin,setAdmin]=useState(false),[auth,setAuth]=useState<boolean>(),[error,setError]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    try{setFavs(JSON.parse(localStorage.getItem('orloff-flash-favorites')||'[]'));}catch{}
    const params=new URLSearchParams(window.location.search);
    if(params.has('bookings')||params.has('booking'))setOwn(true);
    setFocused(params.get('booking')||'');
    const resume=new URLSearchParams(window.location.search).get('design');
    if(resume)setApply(availableFlashCatalog.find(d=>d.id===resume));
    fetch(studio?'/api/flash?studio=1':'/api/flash').then(async r=>{
      if(r.status===401){setAuth(false);return;}
      if(!r.ok)throw Error("Could not load bookings.");
      const data=await r.json() as {bookings:FlashBooking[];admin:boolean};setBookings(data.bookings);setAdmin(data.admin);setAuth(true);
      if(studio&&data.admin)void fetch('/api/workspace').then(r=>r.json()).then(data=>setCalendar((data as {projects:Project[]}).projects||[])).catch(()=>{});
    }).catch(e=>setError(e.message));
  },[studio]);
  useEffect(()=>{if(selected&&!dialog.current?.open)dialog.current?.showModal();else if(!selected&&dialog.current?.open)dialog.current.close();},[selected]);
  function toggle(id:string){const list=favs.includes(id)?favs.filter(x=>x!==id):[...favs,id];setFavs(list);try{localStorage.setItem('orloff-flash-favorites',JSON.stringify(list));}catch{}}
  function keep(booking:FlashBooking,background=false){
    setBookings(rows=>[booking,...rows.filter(x=>x.id!==booking.id)]);setApply(undefined);setOwn(true);
    if(studio)void fetch('/api/workspace').then(r=>r.json()).then(data=>setCalendar((data as {projects:Project[]}).projects||[])).catch(()=>{});
    else if(!background)window.scrollTo(0,0);
  }
  const display=useMemo(()=>searchFlashDesigns(search,availableFlashCatalog.filter(d=>(!tier||d.tier===tier)&&(!favOnly||favs.includes(d.id)))),[search,tier,favOnly,favs]);
  const ix=selected?display.findIndex(d=>d.id===selected.id):-1;
  return <main className="flash-page">
    <header className="flash-head"><a href="/" className="wordmark">tattoo <span>orloff<span className="brand-mark" aria-hidden="true"/></span></a><nav aria-label="Flash">
      <a href={studio?'/flash':'/'}><ArrowLeft size={17}/> {studio?"Back to website":"All sections"}</a>
      {!studio&&<a href="/?track=">Check order status</a>}
      {!studio&&own&&<button onClick={()=>{setOwn(false);setApply(undefined)}}>Catalog</button>}
      {!studio&&!own&&bookings.length>0&&<button onClick={()=>{setOwn(true);setApply(undefined)}}>Orders on this device</button>}
    </nav></header>
    {error&&<p role="alert">{error}</p>}
    {apply&&!studio?<FlashForm key={apply.id} design={apply} auth={auth} onCancel={()=>{if(initialDesign)window.location.assign('/flash');else setApply(undefined);}} onDone={keep}/>
    :own?<section className="flash-work">
      <h1>{studio?"Flash requests":"My Flash bookings"}</h1>
      {focused&&<button className="text-link" onClick={()=>setFocused('')}>All Flash requests</button>}
      {auth===false?<a href={studio?'/signin?mode=artist':'/?track='}>{studio?'Artist Workspace':'Find your order'}</a>
        :auth===undefined?<p>Loading bookings…</p>:studio&&!admin?<p>This section is only available to Alex.</p>:bookings.length===0?<p>Flash requests will appear here. To open a request from another device, use your order number and email.</p>
        :bookings.filter(p=>!focused||p.id===focused).map(p=><BookingCard key={p.id} booking={p} studio={studio} calendar={calendar} onChange={keep}/>)}
    </section>:<section className="flash-catalog">
      <h1>Available Flash designs</h1>
      <div className="flash-search">
        <label htmlFor="flash-search-input">Search flash designs</label>
        <div className="flash-search-field"><Search size={20} aria-hidden="true"/>
          <input id="flash-search-input" type="search" lang="en" autoComplete="off" spellCheck={false} maxLength={120} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Try frog, moth, folk art or #27"/>
          {search&&<button type="button" aria-label="Clear search" onClick={()=>{setSearch('');document.getElementById('flash-search-input')?.focus();}}><X size={20}/></button>}
        </div>
      </div>
      <div className="flash-filters"><label className="flash-category"><span>Category</span><select value={tier} onChange={e=>setTier(e.target.value)}><option value="">All designs</option>{Object.entries(flashTiers).map(([key,name])=><option value={key} key={key}>{name}</option>)}</select></label>
        <button aria-pressed={favOnly} onClick={()=>setFavOnly(!favOnly)}><Heart size={18} fill={favOnly?'currentColor':'none'}/> Favorites</button></div>
      {search.trim()&&<p className="flash-search-count" role="status" aria-live="polite">{display.length} {display.length===1?'design':'designs'} found</p>}
      <div className="flash-sheet">{display.map(d=><button key={d.id} onClick={()=>{if(requiresFlashSelection(d))window.location.assign('/flash/adventure-time');else setSelected(d);}} aria-label={number(d)} className={'flash-tile'+(requiresFlashSelection(d)?' adventure-sheet':'')}><img src={d.png} alt="" loading="lazy" decoding="async"/><span>{number(d)}</span></button>)}</div>
      {!display.length&&<p>{search.trim()?'No matching designs. Try another keyword or change your filters.':"No designs selected in this section yet."}</p>}
    </section>}
    <dialog className="flash-dialog" ref={dialog} onClose={()=>setSelected(undefined)} onClick={e=>{if(e.target===e.currentTarget)setSelected(undefined)}}>
      {selected&&<article className="flash-detail">
        <div className="flash-modal-tools"><span>{number(selected)}</span><button aria-label={"Add to favorites"} aria-pressed={favs.includes(selected.id)} onClick={()=>toggle(selected.id)}><Heart fill={favs.includes(selected.id)?'currentColor':'none'}/></button><button aria-label={"Close"} onClick={()=>setSelected(undefined)}><X/></button></div>
        <div className="flash-art" style={{background:tone}}><img src={selected.png} alt={selected.title}/></div>
        <div className="flash-navigation"><button aria-label={"Previous design"} disabled={ix<1} onClick={()=>setSelected(display[ix-1])}><ArrowLeft/></button><div className="flash-tones" aria-label={"Skin tone"}>{shades.map((s,i)=><button key={s} aria-label={"Skin tone "+(i+1)} aria-pressed={tone===s} style={{background:s}} onClick={()=>setTone(s)}/>)}</div><button aria-label={"Next design"} disabled={ix>=display.length-1} onClick={()=>setSelected(display[ix+1])}><ArrowRight/></button></div>
        <h2>{number(selected)}</h2><p>{minimum(selected)}</p>
        <button className="btn orange full" onClick={()=>{setApply(selected);setSelected(undefined);window.scrollTo(0,0)}}>Choose size and placement</button>
      </article>}
    </dialog>
  </main>;
}

function FlashForm({design,auth,onCancel,onDone}:{design:FlashDesign;auth?:boolean;onCancel:()=>void;onDone:(p:FlashBooking)=>void}){
  const special=requiresFlashSelection(design);
  const {min,max}=flashSizeBounds(design);
  const base=Math.max(min,Math.min(max,design.size_inches??7));
  const key='orloff-flash-draft:'+design.id;
  const [draft,setDraft]=useState({size:base,region:'',side:'front' as BodySide,city:'',dateStart:'',dateEnd:'',detail:'',motif:'',name:'',email:'',photo:'',mark:'',selection:'',selectionData:'',selectionPaths:[] as SelectionPaths});
  const [hydrated,setHydrated]=useState(false);
  const [image,setImage]=useState<File>(),[annotation,setAnnotation]=useState<File>();
  const [marker,setMarker]=useState<'photo'|'body'>(),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [preview,setPreview]=useState('');
  const [selectionProgress,setSelectionProgress]=useState<number>();
  const [imageProgress,setImageProgress]=useState<number>();
  const uploadLock=useRef(false);
  const requestId=useRef('');
  useEffect(()=>{
    try{
      const saved=sessionStorage.getItem(key);
      if(saved){
        const previous=JSON.parse(saved) as Partial<typeof draft>;
        const size=typeof previous.size==='number'&&Number.isFinite(previous.size)
          ?Math.max(min,Math.min(max,Math.round(previous.size*2)/2)):base;
        const selectionPaths=Array.isArray(previous.selectionPaths)?previous.selectionPaths.filter(stroke=>Array.isArray(stroke)&&stroke.length>1&&stroke.every(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y))).slice(0,200):[];
        setDraft(current=>({...current,...previous,size,selectionPaths}));
      }
    }catch{}
    setHydrated(true);
  },[key,min,max,base]);
  useEffect(()=>{if(hydrated)try{sessionStorage.setItem(key,JSON.stringify(draft));}catch{}},[hydrated,key,draft]);
  useEffect(()=>{if(!image){setPreview(draft.photo?'/api/assets?id='+encodeURIComponent(draft.photo):'');return;}const url=URL.createObjectURL(image);setPreview(url);return()=>URL.revokeObjectURL(url);},[image,draft.photo]);
  const {size,region,side,city,dateStart,dateEnd}=draft;
  const set=<K extends keyof typeof draft>(field:K,value:(typeof draft)[K])=>setDraft(x=>({...x,[field]:value}));
  const total=flashQuote(design,size,region,side),price=total===null?"Alex will calculate the price":dollars(total);
  const selectionSaved=!!(draft.selection||draft.selectionData)&&draft.selectionPaths.length>0;
  async function saveSelection(file:File){
    const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(Error("Could not save your selection. Please try again."));reader.readAsDataURL(file);});
    setDraft(x=>({...x,selection:'',selectionData:data}));
  }
  async function attach(file?:File,mark=false){
    if(!file||uploadLock.current)return;
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||!file.size||file.size>12*1024*1024){setError("Choose a JPG, PNG or WebP up to 12 MB.");return;}
    setError('');
    if(mark)setAnnotation(file);else{setImage(file);set('photo','');}
    if(auth!==true)return;
    uploadLock.current=true;setBusy(true);setImageProgress(0);
    try{const id=await upload(file,setImageProgress);if(mark){set('mark',id);setAnnotation(undefined);}else{set('photo',id);setImage(undefined);}}
    catch(e){setError((e as Error).message);}finally{uploadLock.current=false;setBusy(false);setImageProgress(undefined);}
  }
  async function submit(){
    if(busy||uploadLock.current||auth!==true||!region||!city)return;
    if(special&&!selectionSaved){setError("Circle the characters on the sheet and save your selection.");return;}
    if((dateStart||dateEnd)&&(!dateStart||!dateEnd||dateEnd<dateStart)){setError("Select the start and end of your preferred date range.");return;}
    uploadLock.current=true;setBusy(true);setError('');
    try{
      const photo=image?await upload(image,setImageProgress):draft.photo;
      const mark=annotation?await upload(annotation,setImageProgress):draft.mark;
      setImageProgress(undefined);
      let selection=draft.selection;
      if(special&&!selection&&draft.selectionData){
        const blob=await (await fetch(draft.selectionData)).blob();
        selection=await upload(new File([blob],'adventure-time-selection.png',{type:'image/png'}),setSelectionProgress);
        setDraft(x=>({...x,selection}));
      }
      requestId.current||=crypto.randomUUID();
      const {selectionPaths,selectionData,...fields}=draft;
      const booking=await request('create',{...fields,photo,mark,selection,id:requestId.current,designId:design.id});
      try{sessionStorage.removeItem(key);}catch{}onDone(booking);
    }catch(e){setError((e as Error).message);}finally{uploadLock.current=false;setBusy(false);setSelectionProgress(undefined);setImageProgress(undefined);}
  }
  return <section className={'application flash-application'+(special?' adventure-application':'')}>
    <aside><button className="text-link" type="button" disabled={busy} onClick={onCancel}><ArrowLeft size={16}/> Back to designs</button><span className="eyebrow">YOUR REQUEST</span><h1>{number(design)}</h1><div className="flash-preview"><img src={design.png} alt={design.title}/><strong>{size.toLocaleString('en-US')}″ · {price}</strong></div></aside>
    <form className="form-panel" onSubmit={e=>{e.preventDefault();void submit();}}>
      {special&&<FlashSelection src={design.png} paths={draft.selectionPaths} onChange={selectionPaths=>setDraft(x=>({...x,selectionPaths,selection:'',selectionData:''}))} onSave={saveSelection} saved={selectionSaved} busy={busy} progress={selectionProgress}/>}
      <h2>Where and when works for you?</h2>
      <CityPicker value={city} onChange={next=>setDraft(x=>({...x,city:next,dateStart:'',dateEnd:''}))}/>
      <p className="fine">Boston is Alex's home base.</p>
      <TravelChoices city={city} start={dateStart} end={dateEnd} onChange={(from,to)=>setDraft(x=>({...x,dateStart:from,dateEnd:to}))}/>
      <PeriodDisclosure hasSelection={!!dateStart}>
        {city?<PeriodCalendar key={city} city={city} start={dateStart} end={dateEnd} onChange={(from,to)=>setDraft(x=>({...x,dateStart:from,dateEnd:to}))}/>:<p>Choose a city first.</p>}
      </PeriodDisclosure>
      <h2>Placement and size</h2>
      <BodyMap flash region={region} side={side} onChange={(zone,nextSide)=>setDraft(x=>({...x,region:zone?.id||'',side:nextSide}))}/>
      <SizePicker value={size} onChange={n=>set('size',n)} min={min} max={max} showPrice={false}/>
      <div className="flash-live-price"><span>{total===null?"Custom quote":"Tattoo price"}</span><output aria-live="polite">{price}</output></div>
      <label className="field">Specify the body placement<textarea value={draft.detail} onChange={e=>set('detail',e.target.value)} maxLength={1600}/></label>
      <div className="field"><span>Placement photo</span><small>A photo helps with composition. Show the body area and mark where you want the tattoo.</small>
        <label className="upload-zone compact"><Upload size={20}/><span>{image?.name||"Upload a placement photo"}</span><input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>void attach(e.target.files?.[0])}/></label>
        <UploadFeedback state={imageProgress===undefined?undefined:{stage:'uploading',percent:imageProgress}} label={"Upload a photo"}/>
      </div>
      {preview&&<div className="placement-preview"><img src={preview} alt={"Placement photo"}/><button type="button" className="btn light" onClick={()=>setMarker('photo')}><PenLine size={16}/>Mark the placement on a photo</button><button type="button" className="text-link" onClick={()=>{setImage(undefined);set('photo','');}}>Remove photo</button></div>}
      <button type="button" className="btn light full" onClick={()=>setMarker('body')}><PenLine size={17}/>Fine-tune the placement on the silhouette</button>
      {(annotation||draft.mark)&&<p className="fine">Marking saved. <button type="button" className="text-link" onClick={()=>{setAnnotation(undefined);set('mark','');}}>Remove marking</button></p>}
      <p className="fine">Your body photo stays within the project.</p>
      {design.kind==='choose_one'&&<label className="field">Which design did you choose from the sheet?<input required maxLength={300} value={draft.motif} onChange={e=>set('motif',e.target.value)}/></label>}
      {special&&<label className="field">Comment on your selected characters<textarea maxLength={300} value={draft.motif} onChange={e=>set('motif',e.target.value)}/></label>}
      <h2>Review your details</h2>
      <div className="review-block"><dl className="review-details">
        <div><dt>City and timing</dt><dd>{city?cityName(city):"Choose a city"}{dateStart&&dateEnd&&<p>{date(dateStart)} — {date(dateEnd)}</p>}</dd></div>
        <div><dt>Placement and size</dt><dd>{findBodyZone(region,side)?.label||"Choose a body area"} · {size.toLocaleString('en-US')}″</dd></div>
      </dl></div>
      <label className="field"><span>Your name <b aria-hidden="true">*</b></span><input required maxLength={100} autoComplete="name" value={draft.name} onChange={e=>set('name',e.target.value)}/></label>
      <label className="field"><span>Your email <b aria-hidden="true">*</b></span><input type="email" required maxLength={254} autoComplete="email" value={draft.email} onChange={e=>set('email',e.target.value)}/></label>
      {error&&<p role="alert" className="field-error">{error}</p>}
      <div className="form-actions">{auth===false?<p>Please reload the page to reconnect.</p>:<button className="btn orange" disabled={busy||auth!==true||!city||!region||special&&!selectionSaved}>Submit request <ArrowRight size={17}/></button>}</div>
    </form>
    {marker&&<Modal title={"Refine placement"} onClose={()=>setMarker(undefined)}><Marker base={marker==='photo'?preview:undefined} body={marker==='body'} initialSide={side} onSave={f=>{setMarker(undefined);void attach(f,true);}}/></Modal>}
  </section>;
}

const local=(start:string,city:string)=>new Date(start).toLocaleString('sv-SE',{timeZone:studioZone(city)}).replace(' ','T').slice(0,16);
const slotLabel=(start:string,city:string,duration?:number)=>date(start,city)+' · '+sessionTimeLabel(start,city,duration);
const paymentLink=<a className="btn light" href="https://venmo.com/u/aleksorlove" target="_blank" rel="noreferrer">Pay with Venmo <ArrowUpRight size={17}/></a>;
function ProofPicker({file,onSelect,busy}:{file?:File;onSelect:(file?:File)=>void;busy:boolean}){
  return <label className="upload-zone compact"><Upload size={17}/><span>{file?.name||"Choose a payment screenshot"}</span><input aria-label={"Venmo payment screenshot"} type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>onSelect(e.target.files?.[0])}/></label>;
}

export function FlashStudioCard({id,calendar,onBack,onUpdate}:{id:string;calendar:Project[];onBack:()=>void;onUpdate:()=>void}){
  const [booking,setBooking]=useState<FlashBooking>(),[error,setError]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    fetch('/api/flash?studio=1&booking='+encodeURIComponent(id),{signal:controller.signal}).then(async response=>{
      if(!response.ok)throw Error("Could not open the Flash request.");
      const data=await response.json() as {bookings:FlashBooking[]};
      if(data.bookings[0])setBooking(data.bookings[0]);else setError("Flash request not found.");
    }).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[id]);
  return <main className="project-detail section"><button className="text-link" onClick={onBack}><ArrowLeft size={16}/> All projects</button>
    {booking?<BookingCard booking={booking} studio calendar={calendar} onChange={next=>{setBooking(next);onUpdate();}}/>:error?<p role="alert">{error}</p>:<p>Loading request…</p>}
  </main>;
}

function BookingCard({booking:p,studio,calendar,onChange}:{booking:FlashBooking;studio:boolean;calendar:Project[];onChange:(p:FlashBooking,background?:boolean)=>void}){
  const d=flashCatalog.find(x=>x.id===p.designId);
  const selectionOnly=!!d&&requiresFlashSelection(d)&&!!p.selection;
  const estimate=d?flashQuote(d,p.size,p.region,p.side):null;
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[file,setFile]=useState<File>();
  const [start,setStart]=useState(''),[confirm,setConfirm]=useState<'booking'|'move'>(),[price,setPrice]=useState(String(p.total??p.estimate??'')),[reason,setReason]=useState(''),[message,setMessage]=useState('');
  const [offering,setOffering]=useState<'session'|'move'>(),[moving,setMoving]=useState(false),[decision,setDecision]=useState<'decline'|'close'|'cancel'>(),[moveCity,setMoveCity]=useState(p.city),[moveFile,setMoveFile]=useState<File>();
  const [time,setTime]=useState(Date.now());
  const bookingRequest=useRef(0),bookingId=useRef(p.id);bookingId.current=p.id;
  const actionLock=useRef(false);
  const [uploadState,setUploadState]=useState<UploadState>(),[screenshotSent,setScreenshotSent]=useState(false);
  const [terms,setTerms]=useState(false),[newDates,setNewDates]=useState(false),[dateWish,setDateWish]=useState('');
  const availability=useSlotAvailability('flash='+encodeURIComponent(p.id)+(p.move?'&move=1':''),!studio&&!busy&&(p.status==='offered'||!!p.move?.slots?.length));
  const occupied=(s:string)=>availability.slots.find(slot=>slot.start===s)?.available===false;
  async function choose(s:string,kind:'booking'|'move'){
    const checked=await availability.refresh();
    if(!checked)return;
    if(!checked.find(slot=>slot.start===s)?.available){setError(checked.find(slot=>slot.start===s)?.reason||"This time has been taken. Choose another time or request new dates.");return;}
    setStart(s);setTerms(false);setConfirm(kind);setError('');
  }
  async function confirmTime(){
    await act(confirm==='move'?'bookMove':'proof',{start,expires:p.expires,acceptTerms:terms},!p.paid?file:undefined,true);
  }
  const phase=['offered','priced'].includes(p.status)&&Date.parse(p.expires||'')<=time?'expired':p.status;
  const late=p.appointment&&rescheduleFeeDue(Date.parse(p.appointment)-time);
  const hasBookedSession=!!p.appointment||!!p.move||!!p.history?.some(entry=>entry.kind==='booking');
  useEffect(()=>{
    const timer=window.setInterval(()=>setTime(Date.now()),15000);
    return ()=>window.clearInterval(timer);
  },[]);
  useLiveRefresh(async()=>{
    const revision=bookingRequest.current,id=p.id;
    try{const r=await fetch('/api/flash?booking='+encodeURIComponent(id)+(studio?'&studio=1':''),{cache:'no-store'});if(!r.ok)return;const data=await r.json() as {bookings:FlashBooking[]};const latest=data.bookings[0];if(!actionLock.current&&revision===bookingRequest.current&&bookingId.current===id&&latest&&JSON.stringify(latest)!==JSON.stringify(p))onChange(latest,true);}catch{}
  },!busy);
  async function act(action:string,data:object={},image?:File,checkSlot=false){
    if(actionLock.current)return;
    actionLock.current=true;
    bookingRequest.current++;
    setBusy(true);setError('');
    if(image)setScreenshotSent(false);
    try{
      if(checkSlot){
        setUploadState({stage:'checking'});
        const checked=await availability.refresh();
        if(!checked){setError("Could not check availability. Check your connection and try again.");return;}
        if(!checked.find(slot=>slot.start===start)?.available){setError("This time has been taken. Choose another time or request new dates.");return;}
      }
      let proof:string|undefined;
      if(image){
        if(!['image/png','image/jpeg','image/webp'].includes(image.type)||!image.size||image.size>12*1024*1024)throw Error("Choose a JPG, PNG or WebP screenshot up to 12 MB.");
        setUploadState({stage:'uploading',percent:0});
        proof=await upload(image,percent=>setUploadState({stage:'uploading',percent}));
        setUploadState({stage:'saving'});
      }
      const next=await request(action,{id:p.id,studio,...data,...(proof?{proof}:{})});
      onChange(next);
      if(image)setScreenshotSent(true);
      if(action==='message')setMessage('');
      if(action==='reschedule')setMoving(false);
      if(action==='offer'||action==='offerMove')setOffering(undefined);
      if(action==='newDates')setNewDates(false);
      if(action==='proof'){setFile(undefined);setStart('');}
      setConfirm(undefined);setDecision(undefined);
    }catch(e){setError(e instanceof TypeError?"Could not confirm submission. Check your connection and request status before trying again.":(e as Error).message);}finally{actionLock.current=false;setBusy(false);setUploadState(undefined);}
  }
  return <article className={studio?'flash-project':'flash-booking'}>
    {screenshotSent&&<ScreenshotSuccess onClose={()=>setScreenshotSent(false)}>Your screenshot was sent to Alex. He will check the payment and confirm the next step. The result will appear in your conversation and order status.</ScreenshotSuccess>}
    <div className="workspace-heading"><div><p className="flash-status">Flash · {statusLabel(p.move?"Rescheduling":flashStatus[phase])}</p><h1>{d?flashDesignLabel(d):"Flash"}</h1>{p.orderNumber&&<p>Order # {p.orderNumber}</p>}<p>{p.name} · {cityName(p.city)} · {p.size}″ · {findBodyZone(p.region,p.side)?.label} · {p.side==='front'?"front":"back"}</p></div></div>
    {!studio&&<ClientStage kind="flash" status={phase} paid={p.paid} hasSelected={!!p.selected} hasSlots={!!p.move?.slots?.length} moving={!!p.move}/>}
    {studio&&<section className="flash-placement-overview" aria-label={"Tattoo design and placement"}>
      <h2>Design and placement</h2>
      <div className="flash-placement-pair">
        <PlacementPreview region={p.region} side={p.side} detail={p.detail}/>
        <figure className="flash-chosen-design"><figcaption>{p.selection?"Selected characters":"Selected Flash design"}</figcaption>
          {(p.selection||d?.png)?<a href={p.selection?'/api/assets?id='+encodeURIComponent(p.selection):d!.png} target="_blank" rel="noreferrer" aria-label={"Open selected design at full size"}><img src={p.selection?'/api/assets?id='+encodeURIComponent(p.selection):d!.png} alt={p.selection?"Client's circled character selection":d!.title}/></a>:<p>Design image unavailable</p>}
        </figure>
      </div>
    </section>}
    <div className={'project-columns'+(studio?' flash-artist-columns':selectionOnly?' flash-selection-only':'')}><section><div className="flash-project-controls">
    {!studio&&p.detail&&<p>{p.detail}</p>}
    {studio&&!hasBookedSession&&p.dateStart&&p.dateEnd&&<p>Preferred dates: {date(p.dateStart)} — {date(p.dateEnd)}</p>}
    {p.motif&&<p>Selected characters: {p.motif}</p>}
    {!studio&&p.selection&&<section className="flash-selected-characters"><h3>Selected characters</h3><a href={'/api/assets?id='+encodeURIComponent(p.selection)} target="_blank" rel="noreferrer"><img src={'/api/assets?id='+encodeURIComponent(p.selection)} alt={"Adventure Time sheet with selected characters circled in red"}/>Open selection at full size <ArrowUpRight size={15}/></a></section>}
    {(p.photo||p.mark)&&<div className="attachments">{[[p.photo,"Placement photo"],[p.mark,"Placement marking"]].map(([id,label])=>id&&<a key={label} href={'/api/assets?id='+encodeURIComponent(id)} target="_blank" rel="noreferrer"><img src={'/api/assets?id='+encodeURIComponent(id)} alt=""/>{label} <ArrowUpRight size={13}/></a>)}</div>}
    {p.total===null&&(estimate!==null?<p>Tattoo price <strong>{dollars(estimate)}</strong></p>:<p>Alex will calculate the price.</p>)}
    {p.total!==null&&p.deposit!==null&&<dl className="flash-breakdown flash-summary">
      <div><dt>Total price</dt><dd>{dollars(p.total)}</dd></div>
      <div><dt>Deposit included in price {p.paid?"· received":''}</dt><dd>{dollars(p.deposit)}</dd></div>
      <div><dt>Balance due at your appointment</dt><dd>{dollars(p.total-p.deposit)}</dd></div>
    </dl>}
    {p.rejection&&<p role="status">{p.rejection}</p>}
    {p.accepted&&<p>The client confirmed the price, size and placement.</p>}
    {p.paid&&<p role="status">Deposit received.</p>}
    {studio&&['submitted','priced','proof_retry','expired','offered','ready','dates'].includes(phase)&&
      <button className="btn light" onClick={()=>{setError('');setOffering('session');}}>{phase==='offered'?"Offer a different time":"Offer appointment times"}</button>}
    {!studio&&['priced','proof_retry'].includes(phase)&&<form className="note" onSubmit={e=>{e.preventDefault();if(file)void act('proof',{expires:p.expires},file);}}>
      <h3>{phase==='proof_retry'?"Attach a new screenshot":"Pay with Venmo"}</h3>
      {phase==='proof_retry'?<p>If you already sent the deposit, attach updated proof of that payment. Alex will offer dates after checking it.</p>:<><p>Offer valid until {slotLabel(p.expires!,p.city)}. Send {dollars(p.deposit!)} to @aleksorlove and attach a screenshot.</p>{paymentLink}</>}<ProofPicker file={file} onSelect={setFile} busy={busy}/>
      <UploadFeedback state={uploadState}/>
      <button className="btn orange proof-submit" aria-busy={busy} disabled={busy||!file}>{busy?"Sending screenshot…":phase==='proof_retry'?"Send new screenshot":"Accept offer and send screenshot"} {!busy&&<ArrowUpRight size={17}/>}</button>
    </form>}
    {phase==='offered'&&<div className="note">
      <h3>{studio?"Proposed dates":"Choose an appointment date"}</h3>
      <p>Valid until {slotLabel(p.expires!,p.city)}.</p>
      <p>Appointment duration: {p.duration} min.</p>
      {studio?p.slots.map(s=><p key={s}>{slotLabel(s,p.city,p.duration)}</p>):<>
        <div className="slot-options">{p.slots.map(s=><OfferedSlot key={s} start={s} city={p.city} duration={p.duration} busy={busy||Date.parse(s)<=time} taken={occupied(s)} onChoose={()=>void choose(s,'booking')}/>)}</div>
        {availability.error&&<p className="slot-error" role="alert">{availability.error}</p>}
        <button className="slot-alternative" disabled={busy} onClick={()=>setNewDates(true)}>None of these times work</button>
      </>}
    </div>}
    {!studio&&p.paid&&['ready','dates'].includes(phase)&&<p>Alex will offer dates for you to confirm.</p>}
    {phase==='review'&&(studio?<div className="flash-summary">
      <h3>{statusLabel(flashStatus.review)}</h3>
      {p.selected&&<p>Time on hold {slotLabel(p.selected,p.city)}.</p>}
      <a href={'/api/assets?id='+p.proof} target="_blank" rel="noreferrer">Open screenshot ↗</a>
      <button className="btn orange" disabled={busy} onClick={()=>act('confirmDeposit')}>Confirm deposit received</button>
      <form onSubmit={e=>{e.preventDefault();void act('returnProof',{reason});}}>
        <label className="field">Reason for rejection and next step<textarea required value={reason} onChange={e=>setReason(e.target.value)}/></label>
        <button className="btn light" disabled={busy||!reason.trim()}>Reject payment proof</button>
      </form>
    </div>:<section className="screenshot-receipt" role="status"><Check size={28} aria-hidden="true"/><h2>Payment screenshot sent</h2><p>Alex will check your deposit. {p.selected?"Your appointment will be booked after the payment is checked and confirmed.":"Alex will offer appointment dates after checking the payment."}</p>{p.selected&&<p><strong>Selected time: {slotLabel(p.selected,p.city,p.duration)}</strong></p>}<p>The review result will appear in your conversation and order status.</p></section>)}
    {!studio&&['expired','ready','frozen'].includes(phase)&&<button className="btn light" disabled={busy} onClick={()=>act('newDates')}>{phase==='frozen'?"Resume and request new dates":"Request new dates"}</button>}
    {p.appointment&&['booked','completed'].includes(phase)&&<div className={studio?'artist-booking-details':'booked-info'}>
      {studio&&<h3>Confirmed appointment</h3>}
      <CalendarDays/><strong>{date(p.appointment,p.city)}</strong><span>{studioClock(p.appointment,p.city)} – {clock(new Date(Date.parse(p.appointment)+(p.duration||120)*60000).toISOString(),p.city)}</span><span>{cityName(p.city)}</span>{p.address&&<p>{formatStudioAddress(p.address)}</p>}
      {p.move?.feeDue?<p>The original time has been released.</p>:!studio&&<section lang="en" aria-label="How to prepare for your tattoo session"><h3>How to prepare for your tattoo session</h3>{sessionPreparationGuide.map(paragraph=><p key={paragraph}>{paragraph}</p>)}</section>}
      {!studio&&<p>If your plans change, message Alex.</p>}
    </div>}
    {!studio&&phase==='booked'&&p.appointment&&Date.parse(p.appointment)>time&&!p.move&&<button className="text-link" onClick={()=>{setError('');setMoving(true);}}>Reschedule my appointment</button>}
    {moving&&<Modal title={"Reschedule my appointment"} onClose={()=>{if(!busy)setMoving(false);}}>
      <p>Enter your preferred date range. {late?"Your current time will be released when you submit the request.":"Your current booking stays in place until you confirm a new time."}</p>
      <form onSubmit={e=>{e.preventDefault();const fields=new FormData(e.currentTarget);void act('reschedule',{city:moveCity,from:fields.get('from'),to:fields.get('to')},late?moveFile:undefined);}}>
        <label className="field">City<CitySelect value={moveCity} onChange={setMoveCity}/></label>
        <div className="two-col"><label className="field">From<input type="date" name="from" required/></label><label className="field">To<input type="date" name="to" required/></label></div>
        {late&&<><p>Your appointment is 7 days or less away. The $100 rescheduling fee does not count toward the tattoo price.</p>{paymentLink}<ProofPicker file={moveFile} onSelect={setMoveFile} busy={busy}/></>}
        <UploadFeedback state={uploadState}/>
        {error&&<p role="alert">{error}</p>}<button className="btn proof-submit" aria-busy={busy} disabled={busy||!!late&&!moveFile}>{busy?"Sending request…":"Send request"}</button>
      </form>
    </Modal>}
    {p.move&&<div className="flash-summary"><h3>Rescheduling</h3><p>{cityName(p.move.city)}</p><p>{studio?"Client's preferred dates":"Preferred dates"}: {date(p.move.from)} – {date(p.move.to)}</p>
      {studio?<>{p.move.slots?.length?<><h4>Proposed dates</h4><ul>{p.move.slots.map(s=><li key={s}>Proposed date: {slotLabel(s,p.move!.city,p.duration)}</li>)}</ul></>:<p>No dates offered yet</p>}<button className="btn light" onClick={()=>{setError('');setOffering('move');}}>Offer new times</button></>:p.move.slots?.length?<><div className="slot-options">{p.move.slots.map(s=><OfferedSlot key={s} start={s} city={p.move!.city} duration={p.duration} busy={busy||Date.parse(s)<=time} taken={occupied(s)} onChoose={()=>void choose(s,'move')}/>)}</div><button className="slot-alternative" disabled={busy} onClick={()=>setNewDates(true)}>None of these times work</button></>:<p>Alex will offer new dates. Your confirmed payment carries over.</p>}
    </div>}
    {studio&&phase==='booked'&&!p.move&&p.appointment&&Date.parse(p.appointment)+(p.duration||0)*60000<=time&&<button className="btn light" disabled={busy} onClick={()=>act('complete')}>Mark appointment completed</button>}
    {studio&&phase==='submitted'&&<button className="btn light" onClick={()=>{setReason('');setError('');setDecision('decline');}}>Politely decline</button>}
    {studio&&phase==='booked'&&!p.move&&<button className="btn light" onClick={()=>{setReason('');setError('');setDecision('cancel');}}>Cancel booking</button>}
    {studio&&phase==='completed'&&p.completedAt&&time-Date.parse(p.completedAt)<7*86400000&&<button className="btn light" disabled={busy} onClick={()=>act('restore')}>Restore project</button>}
    {!studio&&!p.appointment&&!p.paid&&!['closed','review'].includes(phase)&&<button className="text-link" onClick={()=>{setError('');setDecision('close');}}>Close project</button>}
    {error&&!confirm&&!decision&&!offering&&!moving&&<p role="alert">{error}</p>}
    </div>
    {phase!=='closed'&&<div className="conversation"><h3>Message {studio?"the client":"Alex"}</h3><form onSubmit={e=>{e.preventDefault();void act('message',{text:message});}}><textarea aria-label={studio?"Message the client":"Message Alex"} placeholder={"Your question or additional details…"} required maxLength={4000} value={message} onChange={e=>setMessage(e.target.value)}/><button className="btn" disabled={busy||!message.trim()}>Send message <ArrowUpRight size={17}/></button></form></div>}
    <ProjectChat p={{history:p.history||[],name:p.name,city:p.city,due:'',versions:[]}} artist={studio}/>
    </section>{!studio&&!selectionOnly&&<aside className="project-aside">{d&&<div className="design-card"><div className="design-head"><span className="eyebrow">Flash design</span></div><div className="design-image"><img src={d.png} alt={d.title}/></div></div>}</aside>}</div>
    {decision&&<Modal title={decision==='cancel'?"Cancel booking":decision==='decline'?"Decline request":"Close project?"} onClose={()=>{if(!busy)setDecision(undefined);}}>
      {decision!=='close'&&<label className="field">Reason<textarea value={reason} onChange={e=>setReason(e.target.value)}/></label>}
      {error&&<p role="alert">{error}</p>}<button className="btn" disabled={busy||decision!=='close'&&!reason.trim()} onClick={()=>act(decision,{reason})}>Confirm</button>
    </Modal>}
    {offering&&<Modal title={offering==='move'?"Rescheduling options":phase==='offered'?"Offer a different time":"Offer appointment times"} onClose={()=>{if(!busy)setOffering(undefined);}}>
      <OfferForm booking={p} calendar={calendar} busy={busy} move={offering==='move'} error={error} onClearError={()=>setError('')} onSend={data=>act(offering==='move'?'offerMove':'offer',data)}/>
    </Modal>}
    {confirm&&<Modal title={"Confirm appointment time?"} onClose={()=>{if(!busy)setConfirm(undefined);}}>
      <p>Are you sure you want to book {date(start,confirm==='move'?p.move!.city:p.city)} at {clock(start,confirm==='move'?p.move!.city:p.city)}?</p>
      {!p.paid&&confirm==='booking'&&<>
        <h3>Booking terms</h3><p>Tattoo price: {dollars(p.total!)}. The deposit of {dollars(p.deposit!)} is included in this price. The remaining {dollars(p.total!-p.deposit!)} is due at your appointment.</p>
        <p>The deposit is non-refundable for a no-show or cancellation less than 7 days before the appointment. Rescheduling 7 days or less before costs $100 and does not count toward the tattoo price. Rescheduling more than 7 days before is free, subject to availability.</p>
        <label className="check-card"><input type="checkbox" disabled={busy} checked={terms} onChange={e=>setTerms(e.target.checked)}/>I agree to the price, selected date and booking terms</label>
        {terms&&<><p>Send {dollars(p.deposit!)} to @aleksorlove. If you already paid, attach a screenshot of that payment.</p>{paymentLink}<ProofPicker file={file} onSelect={setFile} busy={busy}/></>}
        <p>Your booking will be confirmed after Alex checks the deposit. Another client can take this time until you submit your screenshot.</p>
      </>}
      {occupied(start)&&<p className="slot-error" role="alert">This time has been taken. Close this window and choose another time or request new dates.</p>}
      {availability.error&&<p className="slot-error" role="alert">{availability.error}</p>}
      {error&&<p role="alert">{error}</p>}
      <UploadFeedback state={uploadState}/>
      <div className="actions"><button className="btn light" disabled={busy} onClick={()=>setConfirm(undefined)}>No, choose another time</button><button className="btn orange proof-submit" aria-busy={busy} disabled={busy||occupied(start)||!p.paid&&(!terms||!file)} onClick={()=>void confirmTime()}>{busy?(uploadState?.stage==='checking'?"Checking availability…":uploadState?.stage==='uploading'?"Uploading screenshot…":"Sending confirmation…"):p.paid?"Yes":"Confirm date and send screenshot"} {!busy&&<Check size={17}/>}</button></div>
    </Modal>}
    {newDates&&<Modal title={"Request other dates"} onClose={()=>{if(!busy)setNewDates(false);}}><p>Alex will offer one to three new options. You can include preferred days or a date range.</p><label className="field">When are you available?<textarea maxLength={1600} value={dateWish} onChange={e=>setDateWish(e.target.value)}/></label>{error&&<p role="alert">{error}</p>}<button className="btn orange" disabled={busy} onClick={()=>void act('newDates',{text:dateWish})}>Send request</button></Modal>}
  </article>;
}

function CitySelect({value,onChange}:{value?:string;onChange?:(city:string)=>void}){
  return <select name="city" required value={value} defaultValue={value===undefined?'':undefined} onChange={onChange?e=>onChange(e.target.value):undefined}><option value="" disabled>Choose a city</option>{cities.map(c=><option value={c} key={c}>{cityName(c)}</option>)}</select>;
}

function OfferForm({booking:p,calendar,busy,move,error,onSend,onClearError}:{booking:FlashBooking;calendar:Project[];busy:boolean;move?:boolean;error:string;onSend:(data:object)=>void;onClearError?:()=>void}){
  const manual=useManualCalendar();
  const city=move?p.move!.city:p.city;
  const existing=move?p.move?.slots:p.slots;
  const [slots,setSlots]=useState(existing?.length?existing.map(s=>local(s,city)):['']);
  const [duration,setDuration]=useState(p.duration||120);
  const [address,setAddress]=useState(formatStudioAddress((move?p.move?.address:p.address)||defaultStudioAddress(city)));
  const [confirmed,setConfirmed]=useState(false);
  const [submitIssue,setSubmitIssue]=useState('');
  function clearError(){setSubmitIssue('');onClearError?.();}
  const slotIssues=slots.map(value=>{
    const issue=slotTimeIssue(value,duration,city);
    if(issue||!validSlotTime(value,duration,city))return issue;
    const start=Date.parse(localSessionTime(value,city)),end=start+duration*60000;
    return [...calendar,...manual.projects].some(event=>event.id!==p.id&&event.appointment&&(!event.flashStatus||['booked','completed','offered'].includes(event.status))&&
      (Date.parse(event.appointment.start)<end&&Date.parse(event.appointment.end)>start||event.appointment.city!==city&&local(event.appointment.start,event.appointment.city).slice(0,10)===value.slice(0,10)))?"This option overlaps another appointment or there is already a booking in another city on this date. Choose a different time.":'';
  });
  const validSlots=slots.every(s=>validSlotTime(s,duration,city))&&!slotIssues.some(Boolean);
  const badSlot=/^Option (\d+)/.exec(error)?.[1];
  return <form onSubmit={e=>{e.preventDefault();const issue=slots.map(s=>slotTimeIssue(s,duration,city)).find(Boolean);if(issue){setSubmitIssue(issue);return;}if(validSlots)onSend({slots,duration,address,confirmed});}}>
    {!move&&<label className="field">Duration<select value={duration} onChange={e=>{clearError();setDuration(Number(e.target.value));}}>{sessionDurations.map(n=><option value={n} key={n}>{n} min</option>)}</select></label>}
    <p>Local time, {cityName(city)}.</p>
    <OfferCalendar projects={calendar} city={city} duration={duration} excludeId={p.id} slots={slots} onChange={values=>{clearError();setSlots(values);}}/>
    {slots.map((v,i)=><div key={i} className="field"><span>Option {i+1}</span>{(slotIssues[i]||Number(badSlot)===i+1&&error)&&<span className="slot-error" role="alert">{slotIssues[i]||error}</span>}<SlotTime value={v} city={city} onChange={value=>{clearError();setSlots(x=>x.map((old,j)=>i===j?value:old));}}/><button type="button" className="text-link" aria-label={`Remove option ${i+1}`} onClick={()=>{clearError();setSlots(x=>removeOfferSlot(x,i));}}>{slots.length===1?"Clear option":"Remove option"}</button></div>)}
    {slots.length<3&&<button type="button" className="text-link" onClick={()=>{clearError();setSlots(x=>[...x,'']);}}>Add date</button>}
    <label className="field">Studio address<input required value={address} onChange={e=>setAddress(e.target.value)}/></label>
    {move&&p.move?.proof&&!p.move.confirmed&&<><a href={'/api/assets?id='+p.move.proof}>Rescheduling payment screenshot</a><label className="check-card"><input type="checkbox" required checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>The $100 rescheduling fee has been received</label></>}
    {(submitIssue||!badSlot&&error)&&<p className="slot-error" role="alert">{submitIssue||error}</p>}<button className="btn full" disabled={busy||!validSlots}>{move?"Send options":"Send dates for confirmation"}</button>
  </form>;
}
