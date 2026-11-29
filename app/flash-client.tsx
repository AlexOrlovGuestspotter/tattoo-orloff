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
  const range=min.toLocaleString('ru-RU')+'–'+max.toLocaleString('ru-RU')+'″';
  return range+(d.price_usd===null?' · Стоимость рассчитает Алекс':' · от '+dollars(d.price_usd));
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
    xhr.onerror=xhr.ontimeout=xhr.onabort=()=>reject(Error('Файл не загружен. Проверь соединение и попробуй ещё раз.'));
    xhr.onload=()=>{try{const data=JSON.parse(xhr.responseText);if(xhr.status<200||xhr.status>=300||!data.id)throw Error(data.error||'Файл не загружен. Попробуй ещё раз.');onProgress(100);resolve(data.id);}catch(e){reject(e);}};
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
      if(!r.ok)throw Error('Не удалось загрузить записи.');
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
      <a href={studio?'/flash':'/'}><ArrowLeft size={17}/> {studio?'На сайт':'Все разделы'}</a>
      {!studio&&<button onClick={()=>{setOwn(!own);setApply(undefined)}}>{own?'Каталог':'Мои записи'}</button>}
    </nav></header>
    {error&&<p role="alert">{error}</p>}
    {apply&&!studio?<FlashForm key={apply.id} design={apply} auth={auth} onCancel={()=>{if(initialDesign)window.location.assign('/flash');else setApply(undefined);}} onDone={keep}/>
    :own?<section className="flash-work">
      <h1>{studio?'Заявки Flash':'Мои записи Flash'}</h1>
      {focused&&<button className="text-link" onClick={()=>setFocused('')}>Все заявки Flash</button>}
      {auth===false?<a href={'/signin-with-chatgpt?return_to='+encodeURIComponent(studio?'/flash/studio':'/flash?bookings=1')}>Войти через ChatGPT</a>
        :auth===undefined?<p>Загрузка записей…</p>:studio&&!admin?<p>Этот раздел доступен только Алексу.</p>:bookings.length===0?<p>Здесь появятся заявки на флеши.</p>
        :bookings.filter(p=>!focused||p.id===focused).map(p=><BookingCard key={p.id} booking={p} studio={studio} calendar={calendar} onChange={keep}/>)}
    </section>:<section className="flash-catalog">
      <h1>Доступные флеши</h1>
      <div className="flash-search">
        <label htmlFor="flash-search-input">Search flash designs</label>
        <div className="flash-search-field"><Search size={20} aria-hidden="true"/>
          <input id="flash-search-input" type="search" lang="en" autoComplete="off" spellCheck={false} maxLength={120} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Try frog, moth, folk art or #27"/>
          {search&&<button type="button" aria-label="Clear search" onClick={()=>{setSearch('');document.getElementById('flash-search-input')?.focus();}}><X size={20}/></button>}
        </div>
      </div>
      <div className="flash-filters"><label>Категория <select value={tier} onChange={e=>setTier(e.target.value)}><option value="">Все дизайны</option>{Object.entries(flashTiers).map(([key,name])=><option value={key} key={key}>{name}</option>)}</select></label>
        <button aria-pressed={favOnly} onClick={()=>setFavOnly(!favOnly)}><Heart size={18} fill={favOnly?'currentColor':'none'}/> Избранное</button></div>
      {search.trim()&&<p className="flash-search-count" role="status" aria-live="polite">{display.length} {display.length===1?'design':'designs'} found</p>}
      <div className="flash-sheet">{display.map(d=><button key={d.id} onClick={()=>{if(requiresFlashSelection(d))window.location.assign('/flash/adventure-time');else setSelected(d);}} aria-label={number(d)} className={'flash-tile'+(requiresFlashSelection(d)?' adventure-sheet':'')}><img src={d.png} alt="" loading="lazy" decoding="async"/><span>{number(d)}</span></button>)}</div>
      {!display.length&&<p>{search.trim()?'No matching designs. Try another keyword or change your filters.':'В этом разделе пока нет выбранных дизайнов.'}</p>}
    </section>}
    <dialog className="flash-dialog" ref={dialog} onClose={()=>setSelected(undefined)} onClick={e=>{if(e.target===e.currentTarget)setSelected(undefined)}}>
      {selected&&<article className="flash-detail">
        <div className="flash-modal-tools"><span>{number(selected)}</span><button aria-label="В избранное" aria-pressed={favs.includes(selected.id)} onClick={()=>toggle(selected.id)}><Heart fill={favs.includes(selected.id)?'currentColor':'none'}/></button><button aria-label="Закрыть" onClick={()=>setSelected(undefined)}><X/></button></div>
        <div className="flash-art" style={{background:tone}}><img src={selected.png} alt={selected.title}/></div>
        <div className="flash-navigation"><button aria-label="Предыдущий дизайн" disabled={ix<1} onClick={()=>setSelected(display[ix-1])}><ArrowLeft/></button><div className="flash-tones" aria-label="Тон кожи">{shades.map((s,i)=><button key={s} aria-label={'Тон кожи '+(i+1)} aria-pressed={tone===s} style={{background:s}} onClick={()=>setTone(s)}/>)}</div><button aria-label="Следующий дизайн" disabled={ix>=display.length-1} onClick={()=>setSelected(display[ix+1])}><ArrowRight/></button></div>
        <h2>{number(selected)}</h2><p>{minimum(selected)}</p>
        <button className="btn orange full" onClick={()=>{setApply(selected);setSelected(undefined);window.scrollTo(0,0)}}>Выбрать размер и место</button>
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
  const total=flashQuote(design,size,region,side),price=total===null?'Стоимость рассчитает Алекс':dollars(total);
  const selectionSaved=!!(draft.selection||draft.selectionData)&&draft.selectionPaths.length>0;
  async function saveSelection(file:File){
    const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(Error('Не удалось сохранить обводку. Попробуй ещё раз.'));reader.readAsDataURL(file);});
    setDraft(x=>({...x,selection:'',selectionData:data}));
  }
  async function attach(file?:File,mark=false){
    if(!file||uploadLock.current)return;
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||!file.size||file.size>12*1024*1024){setError('Выбери JPG, PNG или WebP до 12 МБ.');return;}
    setError('');
    if(mark)setAnnotation(file);else{setImage(file);set('photo','');}
    if(auth!==true)return;
    uploadLock.current=true;setBusy(true);setImageProgress(0);
    try{const id=await upload(file,setImageProgress);if(mark){set('mark',id);setAnnotation(undefined);}else{set('photo',id);setImage(undefined);}}
    catch(e){setError((e as Error).message);}finally{uploadLock.current=false;setBusy(false);setImageProgress(undefined);}
  }
  async function submit(){
    if(busy||uploadLock.current||auth!==true||!region||!city)return;
    if(special&&!selectionSaved){setError('Обведи персонажей на листе и сохрани обводку.');return;}
    if((dateStart||dateEnd)&&(!dateStart||!dateEnd||dateEnd<dateStart)){setError('Отметь начало и конец удобного периода.');return;}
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
    <aside><button className="text-link" type="button" disabled={busy} onClick={onCancel}><ArrowLeft size={16}/> К дизайнам</button><span className="eyebrow">ТВОЯ ЗАЯВКА</span><h1>{number(design)}</h1><div className="flash-preview"><img src={design.png} alt={design.title}/><strong>{size.toLocaleString('ru-RU')}″ · {price}</strong></div></aside>
    <form className="form-panel" onSubmit={e=>{e.preventDefault();void submit();}}>
      {special&&<FlashSelection src={design.png} paths={draft.selectionPaths} onChange={selectionPaths=>setDraft(x=>({...x,selectionPaths,selection:'',selectionData:''}))} onSave={saveSelection} saved={selectionSaved} busy={busy} progress={selectionProgress}/>}
      <h2>Где и когда тебе удобно?</h2>
      <CityPicker value={city} onChange={next=>setDraft(x=>({...x,city:next,dateStart:'',dateEnd:''}))}/>
      <p className="fine">Бостон — основной город Алекса.</p>
      <TravelChoices city={city} start={dateStart} end={dateEnd} onChange={(from,to)=>setDraft(x=>({...x,dateStart:from,dateEnd:to}))}/>
      <PeriodDisclosure hasSelection={!!dateStart}>
        {city?<PeriodCalendar key={city} city={city} start={dateStart} end={dateEnd} onChange={(from,to)=>setDraft(x=>({...x,dateStart:from,dateEnd:to}))}/>:<p>Сначала выбери город.</p>}
      </PeriodDisclosure>
      <h2>Место и размер</h2>
      <BodyMap flash region={region} side={side} onChange={(zone,nextSide)=>setDraft(x=>({...x,region:zone?.id||'',side:nextSide}))}/>
      <SizePicker value={size} onChange={n=>set('size',n)} min={min} max={max} showPrice={false}/>
      <div className="flash-live-price"><span>{total===null?'Индивидуальный расчёт':'Стоимость татуировки'}</span><output aria-live="polite">{price}</output></div>
      <label className="field">Уточни место на теле<textarea value={draft.detail} onChange={e=>set('detail',e.target.value)} maxLength={1600}/></label>
      <div className="field"><span>Фото участка тела</span><small>Фото поможет с композицией. Покажи нужную область и отметь место для татуировки.</small>
        <label className="upload-zone compact"><Upload size={20}/><span>{image?.name||'Загрузить фото участка тела'}</span><input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>void attach(e.target.files?.[0])}/></label>
        <UploadFeedback state={imageProgress===undefined?undefined:{stage:'uploading',percent:imageProgress}} label="Загрузка фотографии"/>
      </div>
      {preview&&<div className="placement-preview"><img src={preview} alt="Фото участка тела"/><button type="button" className="btn light" onClick={()=>setMarker('photo')}><PenLine size={16}/>Отметить место на фото</button><button type="button" className="text-link" onClick={()=>{setImage(undefined);set('photo','');}}>Удалить фото</button></div>}
      <button type="button" className="btn light full" onClick={()=>setMarker('body')}><PenLine size={17}/>Уточнить расположение на силуэте</button>
      {(annotation||draft.mark)&&<p className="fine">Отметка сохранена. <button type="button" className="text-link" onClick={()=>{setAnnotation(undefined);set('mark','');}}>Удалить отметку</button></p>}
      <p className="fine">Фото тела остаётся внутри проекта.</p>
      {design.kind==='choose_one'&&<label className="field">Какой мотив из листа ты выбрал?<input required maxLength={300} value={draft.motif} onChange={e=>set('motif',e.target.value)}/></label>}
      {special&&<label className="field">Комментарий к выбранным персонажам<textarea maxLength={300} value={draft.motif} onChange={e=>set('motif',e.target.value)}/></label>}
      <h2>Проверим детали</h2>
      <div className="review-block"><dl className="review-details">
        <div><dt>Город и сроки</dt><dd>{city?cityName(city):'Выбери город'}{dateStart&&dateEnd&&<p>{date(dateStart)} — {date(dateEnd)}</p>}</dd></div>
        <div><dt>Место и размер</dt><dd>{findBodyZone(region,side)?.label||'Выбери участок'} · {size.toLocaleString('ru-RU')}″</dd></div>
      </dl></div>
      <label className="field">Твоё имя <b>*</b><input required maxLength={100} autoComplete="name" value={draft.name} onChange={e=>set('name',e.target.value)}/></label>
      <label className="field">Твоя электронная почта <b>*</b><input type="email" required maxLength={254} autoComplete="email" value={draft.email} onChange={e=>set('email',e.target.value)}/></label>
      {error&&<p role="alert" className="field-error">{error}</p>}
      <div className="form-actions">{auth===false?<a className="btn" href={'/signin-with-chatgpt?return_to='+encodeURIComponent(special?'/flash/adventure-time':'/flash?design='+design.id)}>Войти через ChatGPT</a>:<button className="btn orange" disabled={busy||auth!==true||!city||!region||special&&!selectionSaved}>Отправить заявку <ArrowRight size={17}/></button>}</div>
    </form>
    {marker&&<Modal title="Уточнить расположение" onClose={()=>setMarker(undefined)}><Marker base={marker==='photo'?preview:undefined} body={marker==='body'} initialSide={side} onSave={f=>{setMarker(undefined);void attach(f,true);}}/></Modal>}
  </section>;
}

const local=(start:string,city:string)=>new Date(start).toLocaleString('sv-SE',{timeZone:studioZone(city)}).replace(' ','T').slice(0,16);
const slotLabel=(start:string,city:string,duration?:number)=>date(start,city)+' · '+sessionTimeLabel(start,city,duration);
const paymentLink=<a className="btn light" href="https://venmo.com/u/aleksorlove" target="_blank" rel="noreferrer">Оплатить в Venmo <ArrowUpRight size={17}/></a>;
function ProofPicker({file,onSelect,busy}:{file?:File;onSelect:(file?:File)=>void;busy:boolean}){
  return <label className="upload-zone compact"><Upload size={17}/><span>{file?.name||'Выбрать скриншот оплаты'}</span><input aria-label="Скриншот оплаты Venmo" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>onSelect(e.target.files?.[0])}/></label>;
}

export function FlashStudioCard({id,calendar,onBack,onUpdate}:{id:string;calendar:Project[];onBack:()=>void;onUpdate:()=>void}){
  const [booking,setBooking]=useState<FlashBooking>(),[error,setError]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    fetch('/api/flash?studio=1&booking='+encodeURIComponent(id),{signal:controller.signal}).then(async response=>{
      if(!response.ok)throw Error('Не удалось открыть заявку Flash.');
      const data=await response.json() as {bookings:FlashBooking[]};
      if(data.bookings[0])setBooking(data.bookings[0]);else setError('Заявка Flash не найдена.');
    }).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[id]);
  return <main className="project-detail section"><button className="text-link" onClick={onBack}><ArrowLeft size={16}/> Все проекты</button>
    {booking?<BookingCard booking={booking} studio calendar={calendar} onChange={next=>{setBooking(next);onUpdate();}}/>:error?<p role="alert">{error}</p>:<p>Загрузка заявки…</p>}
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
    if(!checked.find(slot=>slot.start===s)?.available){setError(checked.find(slot=>slot.start===s)?.reason||'Этот слот уже заняли. Выбери другое время или запроси новые даты.');return;}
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
        if(!checked){setError('Не удалось проверить время. Проверь соединение и попробуй снова.');return;}
        if(!checked.find(slot=>slot.start===start)?.available){setError('Этот слот уже заняли. Выбери другое время или запроси новые даты.');return;}
      }
      let proof:string|undefined;
      if(image){
        if(!['image/png','image/jpeg','image/webp'].includes(image.type)||!image.size||image.size>12*1024*1024)throw Error('Выбери скриншот в JPG, PNG или WebP до 12 МБ.');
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
    }catch(e){setError(e instanceof TypeError?'Не удалось подтвердить отправку. Проверь соединение и статус заявки перед повторной попыткой.':(e as Error).message);}finally{actionLock.current=false;setBusy(false);setUploadState(undefined);}
  }
  return <article className={studio?'flash-project':'flash-booking'}>
    {screenshotSent&&<ScreenshotSuccess onClose={()=>setScreenshotSent(false)}>Скриншот отправлен Алексу. Он проверит оплату и подтвердит следующий шаг. Результат появится в переписке и статусе заказа.</ScreenshotSuccess>}
    <div className="workspace-heading"><div><p className="flash-status">Flash · {statusLabel(p.move?'Перенос сеанса':flashStatus[phase])}</p><h1>{d?.title||'Флеш'}</h1>{p.orderNumber&&<p>Заказ № {p.orderNumber}</p>}<p>{p.name} · {cityName(p.city)} · {p.size}″ · {findBodyZone(p.region,p.side)?.label} · {p.side==='front'?'спереди':'сзади'}</p></div></div>
    {!studio&&<ClientStage kind="flash" status={phase} paid={p.paid} hasSelected={!!p.selected} hasSlots={!!p.move?.slots?.length} moving={!!p.move}/>}
    {studio&&<section className="flash-placement-overview" aria-label="Дизайн и расположение татуировки">
      <h2>Дизайн и расположение</h2>
      <div className="flash-placement-pair">
        <PlacementPreview region={p.region} side={p.side} detail={p.detail}/>
        <figure className="flash-chosen-design"><figcaption>{p.selection?'Выбранные персонажи':'Выбранный флеш'}</figcaption>
          {(p.selection||d?.png)?<a href={p.selection?'/api/assets?id='+encodeURIComponent(p.selection):d!.png} target="_blank" rel="noreferrer" aria-label="Открыть выбранный дизайн в полном размере"><img src={p.selection?'/api/assets?id='+encodeURIComponent(p.selection):d!.png} alt={p.selection?'Выбранные клиентом персонажи с обводкой':d!.title}/></a>:<p>Изображение дизайна недоступно</p>}
        </figure>
      </div>
    </section>}
    <div className={'project-columns'+(studio?' flash-artist-columns':selectionOnly?' flash-selection-only':'')}><section><div className="flash-project-controls">
    {!studio&&p.detail&&<p>{p.detail}</p>}
    {studio&&!hasBookedSession&&p.dateStart&&p.dateEnd&&<p>Удобный период: {date(p.dateStart)} — {date(p.dateEnd)}</p>}
    {p.motif&&<p>Выбранные персонажи: {p.motif}</p>}
    {!studio&&p.selection&&<section className="flash-selected-characters"><h3>Выбранные персонажи</h3><a href={'/api/assets?id='+encodeURIComponent(p.selection)} target="_blank" rel="noreferrer"><img src={'/api/assets?id='+encodeURIComponent(p.selection)} alt="Лист Adventure Time с красной обводкой выбранных персонажей"/>Открыть обводку в полном размере <ArrowUpRight size={15}/></a></section>}
    {(p.photo||p.mark)&&<div className="attachments">{[[p.photo,'Фото участка тела'],[p.mark,'Отметка расположения']].map(([id,label])=>id&&<a key={label} href={'/api/assets?id='+encodeURIComponent(id)} target="_blank" rel="noreferrer"><img src={'/api/assets?id='+encodeURIComponent(id)} alt=""/>{label} <ArrowUpRight size={13}/></a>)}</div>}
    {p.total===null&&(estimate!==null?<p>Стоимость татуировки <strong>{dollars(estimate)}</strong></p>:<p>Стоимость рассчитает Алекс.</p>)}
    {p.total!==null&&p.deposit!==null&&<dl className="flash-breakdown flash-summary">
      <div><dt>Итоговая стоимость</dt><dd>{dollars(p.total)}</dd></div>
      <div><dt>Депозит входит в стоимость {p.paid?'· получен':''}</dt><dd>{dollars(p.deposit)}</dd></div>
      <div><dt>Остаток к оплате на сеансе</dt><dd>{dollars(p.total-p.deposit)}</dd></div>
    </dl>}
    {p.rejection&&<p role="status">{p.rejection}</p>}
    {p.accepted&&<p>Цена, размер и расположение подтверждены клиентом.</p>}
    {p.paid&&<p role="status">Депозит получен.</p>}
    {studio&&['submitted','priced','proof_retry','expired','offered','ready','dates'].includes(phase)&&
      <button className="btn light" onClick={()=>{setError('');setOffering('session');}}>{phase==='offered'?'Предложить другое время':'Предложить время'}</button>}
    {!studio&&['priced','proof_retry'].includes(phase)&&<form className="note" onSubmit={e=>{e.preventDefault();if(file)void act('proof',{expires:p.expires},file);}}>
      <h3>{phase==='proof_retry'?'Прикрепить новый скриншот':'Оплата через Venmo'}</h3>
      {phase==='proof_retry'?<p>Если депозит уже отправлен, приложи новое подтверждение этого перевода. После проверки Алекс предложит даты.</p>:<><p>Предложение действует до {slotLabel(p.expires!,p.city)}. Переведи {dollars(p.deposit!)} на @aleksorlove и прикрепи скриншот.</p>{paymentLink}</>}<ProofPicker file={file} onSelect={setFile} busy={busy}/>
      <UploadFeedback state={uploadState}/>
      <button className="btn orange proof-submit" aria-busy={busy} disabled={busy||!file}>{busy?'Отправляем скриншот…':phase==='proof_retry'?'Отправить новый скриншот':'Принять предложение и отправить скриншот'} {!busy&&<ArrowUpRight size={17}/>}</button>
    </form>}
    {phase==='offered'&&<div className="note">
      <h3>{studio?'Отправленные даты':'Выбери дату сеанса'}</h3>
      <p>Действует до {slotLabel(p.expires!,p.city)}.</p>
      <p>Длительность сеанса: {p.duration} мин.</p>
      {studio?p.slots.map(s=><p key={s}>{slotLabel(s,p.city,p.duration)}</p>):<>
        <div className="slot-options">{p.slots.map(s=><OfferedSlot key={s} start={s} city={p.city} duration={p.duration} busy={busy||Date.parse(s)<=time} taken={occupied(s)} onChoose={()=>void choose(s,'booking')}/>)}</div>
        {availability.error&&<p className="slot-error" role="alert">{availability.error}</p>}
        <button className="slot-alternative" disabled={busy} onClick={()=>setNewDates(true)}>Ни один вариант не подходит</button>
      </>}
    </div>}
    {!studio&&p.paid&&['ready','dates'].includes(phase)&&<p>Алекс предложит даты на утверждение.</p>}
    {phase==='review'&&(studio?<div className="flash-summary">
      <h3>{statusLabel(flashStatus.review)}</h3>
      {p.selected&&<p>Удерживаемое время {slotLabel(p.selected,p.city)}.</p>}
      <a href={'/api/assets?id='+p.proof} target="_blank" rel="noreferrer">Открыть скриншот ↗</a>
      <button className="btn orange" disabled={busy} onClick={()=>act('confirmDeposit')}>Подтвердить получение депозита</button>
      <form onSubmit={e=>{e.preventDefault();void act('returnProof',{reason});}}>
        <label className="field">Причина отказа и следующий шаг<textarea required value={reason} onChange={e=>setReason(e.target.value)}/></label>
        <button className="btn light" disabled={busy||!reason.trim()}>Отклонить подтверждение</button>
      </form>
    </div>:<section className="screenshot-receipt" role="status"><Check size={28} aria-hidden="true"/><h2>Скриншот оплаты отправлен</h2><p>Алекс проверит депозит. {p.selected?'После проверки и подтверждения оплаты сеанс будет забронирован.':'После проверки Алекс предложит даты сеанса.'}</p>{p.selected&&<p><strong>Выбранное время: {slotLabel(p.selected,p.city,p.duration)}</strong></p>}<p>Результат проверки появится в переписке и статусе заказа.</p></section>)}
    {!studio&&['expired','ready','frozen'].includes(phase)&&<button className="btn light" disabled={busy} onClick={()=>act('newDates')}>{phase==='frozen'?'Возобновить и запросить новые даты':'Запросить новые даты'}</button>}
    {p.appointment&&['booked','completed'].includes(phase)&&<div className={studio?'artist-booking-details':'booked-info'}>
      {studio&&<h3>Подтверждённый сеанс</h3>}
      <CalendarDays/><strong>{date(p.appointment,p.city)}</strong><span>{studioClock(p.appointment,p.city)} – {clock(new Date(Date.parse(p.appointment)+(p.duration||120)*60000).toISOString(),p.city)}</span><span>{cityName(p.city)}</span>{p.address&&<p>{formatStudioAddress(p.address)}</p>}
      {p.move?.feeDue?<p>Прежнее время освобождено.</p>:!studio&&<section lang="en" aria-label="How to prepare for your tattoo session"><h3>How to prepare for your tattoo session</h3>{sessionPreparationGuide.map(paragraph=><p key={paragraph}>{paragraph}</p>)}</section>}
      {!studio&&<p>Если планы изменятся, напиши Алексу.</p>}
    </div>}
    {!studio&&phase==='booked'&&p.appointment&&Date.parse(p.appointment)>time&&!p.move&&<button className="text-link" onClick={()=>{setError('');setMoving(true);}}>Перенести мой сеанс</button>}
    {moving&&<Modal title="Перенести мой сеанс" onClose={()=>{if(!busy)setMoving(false);}}>
      <p>Укажи удобный диапазон. {late?'Текущая запись освободится при отправке запроса.':'Текущая запись останется в силе, пока ты не подтвердишь новое время.'}</p>
      <form onSubmit={e=>{e.preventDefault();const fields=new FormData(e.currentTarget);void act('reschedule',{city:moveCity,from:fields.get('from'),to:fields.get('to')},late?moveFile:undefined);}}>
        <label className="field">Город<CitySelect value={moveCity} onChange={setMoveCity}/></label>
        <div className="two-col"><label className="field">С<input type="date" name="from" required/></label><label className="field">По<input type="date" name="to" required/></label></div>
        {late&&<><p>До сеанса 7 дней или меньше. Плата за перенос $100 не входит в цену татуировки.</p>{paymentLink}<ProofPicker file={moveFile} onSelect={setMoveFile} busy={busy}/></>}
        <UploadFeedback state={uploadState}/>
        {error&&<p role="alert">{error}</p>}<button className="btn proof-submit" aria-busy={busy} disabled={busy||!!late&&!moveFile}>{busy?'Отправляем запрос…':'Отправить запрос'}</button>
      </form>
    </Modal>}
    {p.move&&<div className="flash-summary"><h3>Перенос сеанса</h3><p>{cityName(p.move.city)}</p><p>{studio?'Удобный для клиента период':'Удобный период'}: {date(p.move.from)} – {date(p.move.to)}</p>
      {studio?<>{p.move.slots?.length?<><h4>Предложенные даты</h4><ul>{p.move.slots.map(s=><li key={s}>Предложена дата: {slotLabel(s,p.move!.city,p.duration)}</li>)}</ul></>:<p>Даты пока не предложены</p>}<button className="btn light" onClick={()=>{setError('');setOffering('move');}}>Предложить новое время</button></>:p.move.slots?.length?<><div className="slot-options">{p.move.slots.map(s=><OfferedSlot key={s} start={s} city={p.move!.city} duration={p.duration} busy={busy||Date.parse(s)<=time} taken={occupied(s)} onChoose={()=>void choose(s,'move')}/>)}</div><button className="slot-alternative" disabled={busy} onClick={()=>setNewDates(true)}>Ни один вариант не подходит</button></>:<p>Алекс предложит новые даты. Подтверждённая оплата сохраняется.</p>}
    </div>}
    {studio&&phase==='booked'&&!p.move&&p.appointment&&Date.parse(p.appointment)+(p.duration||0)*60000<=time&&<button className="btn light" disabled={busy} onClick={()=>act('complete')}>Отметить сеанс завершённым</button>}
    {studio&&phase==='submitted'&&<button className="btn light" onClick={()=>{setReason('');setError('');setDecision('decline');}}>Вежливо отказать</button>}
    {studio&&phase==='booked'&&!p.move&&<button className="btn light" onClick={()=>{setReason('');setError('');setDecision('cancel');}}>Отменить запись</button>}
    {studio&&phase==='completed'&&p.completedAt&&time-Date.parse(p.completedAt)<7*86400000&&<button className="btn light" disabled={busy} onClick={()=>act('restore')}>Восстановить проект</button>}
    {!studio&&!p.appointment&&!p.paid&&!['closed','review'].includes(phase)&&<button className="text-link" onClick={()=>{setError('');setDecision('close');}}>Закрыть проект</button>}
    {error&&!confirm&&!decision&&!offering&&!moving&&<p role="alert">{error}</p>}
    </div>
    {phase!=='closed'&&<div className="conversation"><h3>Сообщение {studio?'клиенту':'Алексу'}</h3><form onSubmit={e=>{e.preventDefault();void act('message',{text:message});}}><textarea aria-label={studio?"Сообщение клиенту":"Сообщение Алексу"} placeholder="Твой вопрос или дополнительные детали…" required maxLength={4000} value={message} onChange={e=>setMessage(e.target.value)}/><button className="btn" disabled={busy||!message.trim()}>Отправить сообщение <ArrowUpRight size={17}/></button></form></div>}
    <ProjectChat p={{history:p.history||[],name:p.name,city:p.city,due:'',versions:[]}} artist={studio}/>
    </section>{!studio&&!selectionOnly&&<aside className="project-aside">{d&&<div className="design-card"><div className="design-head"><span className="eyebrow">Готовый дизайн Flash</span></div><div className="design-image"><img src={d.png} alt={d.title}/></div></div>}</aside>}</div>
    {decision&&<Modal title={decision==='cancel'?'Отменить запись':decision==='decline'?'Отклонить заявку':'Закрыть проект?'} onClose={()=>{if(!busy)setDecision(undefined);}}>
      {decision!=='close'&&<label className="field">Причина<textarea value={reason} onChange={e=>setReason(e.target.value)}/></label>}
      {error&&<p role="alert">{error}</p>}<button className="btn" disabled={busy||decision!=='close'&&!reason.trim()} onClick={()=>act(decision,{reason})}>Подтвердить</button>
    </Modal>}
    {offering&&<Modal title={offering==='move'?'Варианты переноса':phase==='offered'?'Предложить другое время':'Предложить время'} onClose={()=>{if(!busy)setOffering(undefined);}}>
      <OfferForm booking={p} calendar={calendar} busy={busy} move={offering==='move'} error={error} onClearError={()=>setError('')} onSend={data=>act(offering==='move'?'offerMove':'offer',data)}/>
    </Modal>}
    {confirm&&<Modal title="Подтвердить время сеанса?" onClose={()=>{if(!busy)setConfirm(undefined);}}>
      <p>Вы уверены, что хотите записаться на {date(start,confirm==='move'?p.move!.city:p.city)} в {clock(start,confirm==='move'?p.move!.city:p.city)}?</p>
      {!p.paid&&confirm==='booking'&&<>
        <h3>Условия записи</h3><p>Стоимость татуировки: {dollars(p.total!)}. Депозит {dollars(p.deposit!)} входит в эту стоимость. Остаток {dollars(p.total!-p.deposit!)} оплачивается на сеансе.</p>
        <p>При неявке или отмене менее чем за 7 дней депозит не возвращается. Перенос за 7 дней или меньше стоит $100 и не входит в цену татуировки. Перенос более чем за 7 дней бесплатный при наличии свободного времени.</p>
        <label className="check-card"><input type="checkbox" disabled={busy} checked={terms} onChange={e=>setTerms(e.target.checked)}/>Согласен со стоимостью, выбранной датой и условиями записи</label>
        {terms&&<><p>Переведи {dollars(p.deposit!)} на @aleksorlove. Если оплата уже отправлена, прикрепи скриншот этого перевода.</p>{paymentLink}<ProofPicker file={file} onSelect={setFile} busy={busy}/></>}
        <p>Запись будет подтверждена после проверки депозита Алексом. До отправки скриншота время может занять другой клиент.</p>
      </>}
      {occupied(start)&&<p className="slot-error" role="alert">Этот слот уже заняли. Закрой окно и выбери другое время или запроси новые даты.</p>}
      {availability.error&&<p className="slot-error" role="alert">{availability.error}</p>}
      {error&&<p role="alert">{error}</p>}
      <UploadFeedback state={uploadState}/>
      <div className="actions"><button className="btn light" disabled={busy} onClick={()=>setConfirm(undefined)}>Нет, выбрать другое время</button><button className="btn orange proof-submit" aria-busy={busy} disabled={busy||occupied(start)||!p.paid&&(!terms||!file)} onClick={()=>void confirmTime()}>{busy?(uploadState?.stage==='checking'?'Проверяем время…':uploadState?.stage==='uploading'?'Загружаем скриншот…':'Отправляем подтверждение…'):p.paid?'Да':'Подтвердить дату и отправить скриншот'} {!busy&&<Check size={17}/>}</button></div>
    </Modal>}
    {newDates&&<Modal title="Запросить другие даты" onClose={()=>{if(!busy)setNewDates(false);}}><p>Алекс предложит от одного до трёх новых вариантов. Можно указать удобные дни или период.</p><label className="field">Когда тебе удобно?<textarea maxLength={1600} value={dateWish} onChange={e=>setDateWish(e.target.value)}/></label>{error&&<p role="alert">{error}</p>}<button className="btn orange" disabled={busy} onClick={()=>void act('newDates',{text:dateWish})}>Отправить запрос</button></Modal>}
  </article>;
}

function CitySelect({value,onChange}:{value?:string;onChange?:(city:string)=>void}){
  return <select name="city" required value={value} defaultValue={value===undefined?'':undefined} onChange={onChange?e=>onChange(e.target.value):undefined}><option value="" disabled>Выбери город</option>{cities.map(c=><option value={c} key={c}>{cityName(c)}</option>)}</select>;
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
      (Date.parse(event.appointment.start)<end&&Date.parse(event.appointment.end)>start||event.appointment.city!==city&&local(event.appointment.start,event.appointment.city).slice(0,10)===value.slice(0,10)))?'Этот вариант пересекается с другим сеансом или на эту дату уже есть запись в другом городе. Выбери другое время.':'';
  });
  const validSlots=slots.every(s=>validSlotTime(s,duration,city))&&!slotIssues.some(Boolean);
  const badSlot=/^Вариант (\d+)/.exec(error)?.[1];
  return <form onSubmit={e=>{e.preventDefault();const issue=slots.map(s=>slotTimeIssue(s,duration,city)).find(Boolean);if(issue){setSubmitIssue(issue);return;}if(validSlots)onSend({slots,duration,address,confirmed});}}>
    {!move&&<label className="field">Длительность<select value={duration} onChange={e=>{clearError();setDuration(Number(e.target.value));}}>{sessionDurations.map(n=><option value={n} key={n}>{n} мин</option>)}</select></label>}
    <p>Местное время, {cityName(city)}.</p>
    <OfferCalendar projects={calendar} city={city} duration={duration} excludeId={p.id} slots={slots} onChange={values=>{clearError();setSlots(values);}}/>
    {slots.map((v,i)=><div key={i} className="field"><span>Вариант {i+1}</span>{(slotIssues[i]||Number(badSlot)===i+1&&error)&&<span className="slot-error" role="alert">{slotIssues[i]||error}</span>}<SlotTime value={v} city={city} onChange={value=>{clearError();setSlots(x=>x.map((old,j)=>i===j?value:old));}}/><button type="button" className="text-link" aria-label={`Удалить вариант ${i+1}`} onClick={()=>{clearError();setSlots(x=>removeOfferSlot(x,i));}}>{slots.length===1?'Очистить вариант':'Удалить вариант'}</button></div>)}
    {slots.length<3&&<button type="button" className="text-link" onClick={()=>{clearError();setSlots(x=>[...x,'']);}}>Добавить дату</button>}
    <label className="field">Адрес студии<input required value={address} onChange={e=>setAddress(e.target.value)}/></label>
    {move&&p.move?.proof&&!p.move.confirmed&&<><a href={'/api/assets?id='+p.move.proof}>Скриншот оплаты переноса</a><label className="check-card"><input type="checkbox" required checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Плата за перенос $100 поступила</label></>}
    {(submitIssue||!badSlot&&error)&&<p className="slot-error" role="alert">{submitIssue||error}</p>}<button className="btn full" disabled={busy||!validSlots}>{move?'Отправить варианты':'Отправить даты на утверждение'}</button>
  </form>;
}
