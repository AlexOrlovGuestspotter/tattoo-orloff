'use client';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Heart,X,CalendarDays,Check} from 'lucide-react';
import {BodyMap} from './intake-controls';
import {Marker} from './placement-marker';
import {findBodyZone,type BodySide} from './body-zones';
import {cities,cityName,defaultStudioAddress,studioZone,studioZoneLabel,sessionDurations,localSessionTime} from './model';
import {flashCatalog,flashTiers,flashBreakdown,flashStatus,type FlashBooking,type FlashDesign} from './flash-data';
import {Modal,ProjectChat,date,time as clock} from './project-ui';
import {ArtistCalendar} from './artist-calendar';
import type {Project} from './model';
import './flash.css';

const shades=['#fffdf8','#f2d1ba','#d79c78','#a77359','#795441'];
const dollars=(n:number)=>'$'+n.toLocaleString('en-US');
const dateLabel=(date:string,city:string)=>new Intl.DateTimeFormat('ru-RU',{dateStyle:'long',timeStyle:'short',timeZone:studioZone(city)}).format(new Date(date));
const number=(i:FlashDesign)=>i.design_number ? 'Bugs №'+i.design_number : '№'+(flashCatalog.findIndex(x=>x.id===i.id)+1);
function minimum(d:FlashDesign){
  const size=d.size_inches;
  const measure=d.size_rule==='maximum'?'До ':d.size_rule==='recommended_minimum'?'Рекомендуется от ':'От ';
  return size ? measure+size.toLocaleString('ru-RU')+'″'+(d.price_usd===null?' · Цена рассчитывается индивидуально':' · '+dollars(d.price_usd)) : 'Цена рассчитывается индивидуально';
}
async function request(action:string,data:object){
  const res=await fetch('/api/flash',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...data})});
  const result=await res.json() as {error?:string;booking:FlashBooking};
  if(!res.ok)throw new Error(result.error);
  return result.booking;
}
async function upload(file:File){
  const body=new FormData();body.append('file',file);
  const res=await fetch('/api/assets',{method:'POST',body});
  const data=await res.json() as {error?:string;id:string};
  if(!res.ok)throw new Error(data.error);
  return data.id;
}

export default function Flash({studio=false}:{studio?:boolean}){
  const [tier,setTier]=useState(''),[favOnly,setFavOnly]=useState(false),[favs,setFavs]=useState<string[]>([]);
  const [selected,setSelected]=useState<FlashDesign>(),[tone,setTone]=useState(shades[0]),[apply,setApply]=useState<FlashDesign>();
  const [focused,setFocused]=useState(''),[calendar,setCalendar]=useState<Project[]>([]);
  const [own,setOwn]=useState(studio),[bookings,setBookings]=useState<FlashBooking[]>([]),[admin,setAdmin]=useState(false),[auth,setAuth]=useState<boolean>(),[error,setError]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    try{setFavs(JSON.parse(localStorage.getItem('orloff-flash-favorites')||'[]'));}catch{}
    const params=new URLSearchParams(window.location.search);
    if(params.has('bookings')||params.has('booking'))setOwn(true);
    setFocused(params.get('booking')||'');
    const resume=new URLSearchParams(window.location.search).get('design');
    if(resume)setApply(flashCatalog.find(d=>d.id===resume));
    fetch(studio?'/api/flash?studio=1':'/api/flash').then(async r=>{
      if(r.status===401){setAuth(false);return;}
      if(!r.ok)throw Error('Не удалось загрузить записи.');
      const data=await r.json() as {bookings:FlashBooking[];admin:boolean};setBookings(data.bookings);setAdmin(data.admin);setAuth(true);
      if(studio&&data.admin)void fetch('/api/workspace').then(r=>r.json()).then(data=>setCalendar((data as {projects:Project[]}).projects||[])).catch(()=>{});
    }).catch(e=>setError(e.message));
  },[studio]);
  useEffect(()=>{if(selected&&!dialog.current?.open)dialog.current?.showModal();else if(!selected&&dialog.current?.open)dialog.current.close();},[selected]);
  function toggle(id:string){const list=favs.includes(id)?favs.filter(x=>x!==id):[...favs,id];setFavs(list);try{localStorage.setItem('orloff-flash-favorites',JSON.stringify(list));}catch{}}
  function keep(booking:FlashBooking){
    setBookings(rows=>[booking,...rows.filter(x=>x.id!==booking.id)]);setApply(undefined);setOwn(true);
    if(studio)void fetch('/api/workspace').then(r=>r.json()).then(data=>setCalendar((data as {projects:Project[]}).projects||[])).catch(()=>{});
    else window.scrollTo(0,0);
  }
  const display=flashCatalog.filter(d=>(!tier||d.tier===tier)&&(!favOnly||favs.includes(d.id)));
  const ix=selected?display.findIndex(d=>d.id===selected.id):-1;
  return <main className="flash-page">
    <header className="flash-head"><a href="/" className="wordmark">tattoo <span>orloff</span></a><nav aria-label="Flash">
      <a href={studio?'/flash':'/'}><ArrowLeft size={17}/> {studio?'На сайт':'Все разделы'}</a>
      {!studio&&<button onClick={()=>{setOwn(!own);setApply(undefined)}}>{own?'Каталог':'Мои записи'}</button>}
      {admin&&!studio&&<a href="/flash/studio">Студия Flash</a>}
    </nav></header>
    {error&&<p role="alert">{error}</p>}
    {apply&&!studio?<FlashForm key={apply.id} design={apply} auth={auth} onCancel={()=>setApply(undefined)} onDone={keep}/>
    :own?<section className="flash-work">
      <h1>{studio?'Студия Flash':'Мои записи Flash'}</h1>
      {focused&&<button className="text-link" onClick={()=>setFocused('')}>Все заявки Flash</button>}
      {auth===false?<a href={'/signin-with-chatgpt?return_to='+encodeURIComponent(studio?'/flash/studio':'/flash?bookings=1')}>Войти через ChatGPT</a>
        :auth===undefined?<p>Загрузка записей…</p>:studio&&!admin?<p>Этот раздел доступен только Алексу.</p>:bookings.length===0?<p>Здесь появятся заявки на флеши.</p>
        :bookings.filter(p=>!focused||p.id===focused).map(p=><BookingCard key={p.id} booking={p} studio={studio} calendar={calendar} onChange={keep}/>)}
    </section>:<section className="flash-catalog">
      <h1>Доступные флеши</h1>
      <div className="flash-filters"><label>Категория <select value={tier} onChange={e=>setTier(e.target.value)}><option value="">Все дизайны</option>{Object.entries(flashTiers).map(([key,name])=><option value={key} key={key}>{name}</option>)}</select></label>
        <button aria-pressed={favOnly} onClick={()=>setFavOnly(!favOnly)}><Heart size={18} fill={favOnly?'currentColor':'none'}/> Избранное</button></div>
      <div className="flash-sheet">{display.map(d=><button key={d.id} onClick={()=>setSelected(d)} aria-label={number(d)+' '+d.title} className="flash-tile"><img src={d.png} alt="" loading="lazy" decoding="async"/><span>{number(d)}</span></button>)}</div>
      {!display.length&&<p>В этом разделе пока нет выбранных дизайнов.</p>}
    </section>}
    <dialog className="flash-dialog" ref={dialog} onClose={()=>setSelected(undefined)} onClick={e=>{if(e.target===e.currentTarget)setSelected(undefined)}}>
      {selected&&<article className="flash-detail">
        <div className="flash-modal-tools"><span>{number(selected)}</span><button aria-label="В избранное" aria-pressed={favs.includes(selected.id)} onClick={()=>toggle(selected.id)}><Heart fill={favs.includes(selected.id)?'currentColor':'none'}/></button><button aria-label="Закрыть" onClick={()=>setSelected(undefined)}><X/></button></div>
        <div className="flash-art" style={{background:tone}}><img src={selected.png} alt={selected.title}/></div>
        <div className="flash-navigation"><button aria-label="Предыдущий дизайн" disabled={ix<1} onClick={()=>setSelected(display[ix-1])}><ArrowLeft/></button><div className="flash-tones" aria-label="Тон кожи">{shades.map((s,i)=><button key={s} aria-label={'Тон кожи '+(i+1)} aria-pressed={tone===s} style={{background:s}} onClick={()=>setTone(s)}/>)}</div><button aria-label="Следующий дизайн" disabled={ix>=display.length-1} onClick={()=>setSelected(display[ix+1])}><ArrowRight/></button></div>
        <h2>{selected.title}</h2><p>{minimum(selected)}</p>
        <button className="btn orange full" onClick={()=>{setApply(selected);setSelected(undefined);window.scrollTo(0,0)}}>Выбрать размер и место</button>
      </article>}
    </dialog>
  </main>;
}

function FlashForm({design,auth,onCancel,onDone}:{design:FlashDesign;auth?:boolean;onCancel:()=>void;onDone:(p:FlashBooking)=>void}){
  const base=design.size_inches??7;
  const [size,setSize]=useState(base),[region,setRegion]=useState(''),[side,setSide]=useState<BodySide>('front'),[mark,setMark]=useState<File>();
  const [marker,setMarker]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [review,setReview]=useState(false);
  const formRef=useRef<HTMLFormElement>(null),requestId=useRef('');
  const estimate=flashBreakdown(design,size,region,side);
  const validSize=Number.isFinite(size)&&size>=1&&size<=20&&(design.size_rule==='maximum'?size<=base:size>=base);
  async function submit(){
    if(busy||!formRef.current?.reportValidity())return;
    setBusy(true);setError('');
    try{
      const f=new FormData(formRef.current);
      const markId=mark?await upload(mark):'';
      requestId.current||=crypto.randomUUID();
      onDone(await request('create',{id:requestId.current,designId:design.id,size,region,side,mark:markId,detail:f.get('detail'),motif:f.get('motif'),name:f.get('name'),email:f.get('email'),city:f.get('city')}));
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <section className="flash-work">
    <button className="text-link" onClick={onCancel}><ArrowLeft size={16}/> К дизайнам</button>
    <div className="flash-preview"><img src={design.png} alt=""/><div><h1>{design.title}</h1><p>{minimum(design)}</p></div></div>
    <form ref={formRef} onSubmit={e=>{e.preventDefault();if(region&&validSize)setReview(true);}}>
      <fieldset hidden={review}><legend>Место и размер</legend>
        <BodyMap flash region={region} side={side} onChange={(z,s)=>{setRegion(z?.id||'');setSide(s);setMark(undefined)}}/>
        <label className="field">Уточни место на теле<textarea name="detail" maxLength={1600} placeholder="Например, ближе к внутренней стороне предплечья"/></label>
        <button type="button" className="btn light" onClick={()=>setMarker(!marker)}>{mark?'Изменить отметку':'Нарисовать область на силуэте'}</button>
        {marker&&<Marker body initialSide={side} onSave={f=>{setMark(f);setMarker(false)}}/>}
        {mark&&<p>Отметка сохранена.</p>}
        <label className="field">Размер по длинной стороне, в дюймах<input type="number" min={design.size_rule==='maximum'?1:base} max={design.size_rule==='maximum'?base:20} step=".5" required value={size||''} onChange={e=>setSize(Number(e.target.value))}/></label>
        {design.kind==='choose_one'&&<label className="field">Какой мотив из листа ты выбрал?<input name="motif" required maxLength={300}/></label>}
        <label className="field">Город<CitySelect/></label>
        <label className="field">Имя<input name="name" required maxLength={100} autoComplete="name"/></label>
        <label className="field">Email<input name="email" type="email" required maxLength={254} autoComplete="email"/></label>
        <button className="btn orange" disabled={!region||!validSize}>Посмотреть расчёт</button>
      </fieldset>
      {review&&<div className="flash-summary">
        <h2>{estimate?`Ориентировочная стоимость ${dollars(estimate.total)}`:'Стоимость рассчитает Алекс'}</h2>
        <p>{findBodyZone(region,side)?.label} · {size}″</p>
        {estimate&&<PriceBreakdown estimate={estimate} base={design.size_inches}/>}
        <p>Алекс предложит точную цену и доступные даты.</p>
        {auth===false?<a className="btn" href={'/signin-with-chatgpt?return_to='+encodeURIComponent('/flash?design='+design.id)}>Войти через ChatGPT</a>:<button type="button" className="btn orange" disabled={busy||auth!==true} onClick={submit}>Запросить точную цену и доступные даты</button>}
        <button type="button" className="text-link" disabled={busy} onClick={()=>setReview(false)}>Изменить данные</button>
      </div>}
    </form>
    {error&&<p role="alert">{error}</p>}
  </section>;
}

function PriceBreakdown({estimate,base}:{estimate:NonNullable<ReturnType<typeof flashBreakdown>>;base:number|null}){
  return <dl className="flash-breakdown">
    <div><dt>Дизайн · базовый размер {base}″</dt><dd>{dollars(estimate.base)}</dd></div>
    <div><dt>Дополнительный размер</dt><dd>{dollars(estimate.extra)}</dd></div>
    <div><dt>Доплата за сложную зону</dt><dd>{dollars(estimate.area)}</dd></div>
  </dl>;
}
const local=(start:string,city:string)=>new Date(start).toLocaleString('sv-SE',{timeZone:studioZone(city)}).replace(' ','T').slice(0,16);
const slotLabel=(start:string,city:string)=>dateLabel(start,city)+' · '+studioZoneLabel(city,start);
const paymentLink=<a className="btn light" href="https://venmo.com/u/aleksorlove" target="_blank" rel="noreferrer">Открыть Venmo ↗</a>;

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

function BookingCard({booking:p,studio,calendar,onChange}:{booking:FlashBooking;studio:boolean;calendar:Project[];onChange:(p:FlashBooking)=>void}){
  const d=flashCatalog.find(x=>x.id===p.designId);
  const estimate=d&&flashBreakdown(d,p.size,p.region,p.side);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[file,setFile]=useState<File>();
  const [start,setStart]=useState(''),[confirm,setConfirm]=useState<'booking'|'move'>(),[price,setPrice]=useState(String(p.total??p.estimate??'')),[reason,setReason]=useState(''),[message,setMessage]=useState('');
  const [moving,setMoving]=useState(false),[moveCity,setMoveCity]=useState(p.city),[moveFile,setMoveFile]=useState<File>();
  const [time,setTime]=useState(Date.now());
  const phase=['offered','priced'].includes(p.status)&&Date.parse(p.expires||'')<=time?'expired':p.status;
  const late=p.appointment&&Date.parse(p.appointment)-time<7*86400000;
  useEffect(()=>{
    const timer=window.setInterval(()=>setTime(Date.now()),15000);
    return ()=>window.clearInterval(timer);
  },[]);
  async function act(action:string,data:object={},image?:File){
    if(busy)return;
    setBusy(true);setError('');
    try{
      onChange(await request(action,{id:p.id,studio,...data,...(image?{proof:await upload(image)}:{})}));
      if(action==='message')setMessage('');
      if(action==='reschedule')setMoving(false);
      if(action==='proof'){setFile(undefined);setStart('');}
      setConfirm(undefined);
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <article className={studio?'flash-project':'flash-booking'}>
    <div className="workspace-heading"><div><p className="flash-status">Flash · {flashStatus[phase]}</p><h1>{d?.title||'Флеш'}</h1>{p.orderNumber&&<p>Заказ № {p.orderNumber}</p>}<p>{p.name} · {cityName(p.city)} · {p.size}″ · {findBodyZone(p.region,p.side)?.label} · {p.side==='front'?'спереди':'сзади'}</p></div></div>
    <div className="project-columns"><section><div className="flash-project-controls">
    {p.detail&&<p>{p.detail}</p>}
    {p.mark&&<p><a href={'/api/assets?id='+p.mark} target="_blank" rel="noreferrer">Открыть отметку на теле ↗</a></p>}
    {estimate?<><p>Предварительный расчёт <strong>{dollars(estimate.total)}</strong></p><PriceBreakdown estimate={estimate} base={d!.size_inches}/></>:<p>Стоимость рассчитает Алекс.</p>}
    {p.total!==null&&p.deposit!==null&&<dl className="flash-breakdown flash-summary">
      <div><dt>Итоговая стоимость</dt><dd>{dollars(p.total)}</dd></div>
      <div><dt>Депозит входит в стоимость {p.paid?'· получен':''}</dt><dd>{dollars(p.deposit)}</dd></div>
      <div><dt>Остаток к оплате на сеансе</dt><dd>{dollars(p.total-p.deposit)}</dd></div>
    </dl>}
    {p.rejection&&<p role="status">{p.rejection} {phase!=='offered'&&'Алекс отправит новое предложение.'}</p>}
    {!studio&&phase==='submitted'&&<p>Заявка отправлена. Алекс пришлёт точную цену и доступные даты.</p>}
    {p.accepted&&<p>Цена, размер и расположение подтверждены клиентом.</p>}
    {p.paid&&<p role="status">Депозит получен.</p>}
    {studio&&!p.paid&&['submitted','priced','expired','ready'].includes(phase)&&<form className="artist-controls" onSubmit={e=>{e.preventDefault();void act('price',{total:price});}}>
      <label className="field">Итоговая цена, $<input type="number" required min="100" max="20000" value={price} onChange={e=>setPrice(e.target.value)}/></label>
      <button className="btn orange" disabled={busy}>{phase==='priced'?'Обновить цену':'Утвердить размер и расположение, отправить цену'}</button>
    </form>}
    {studio&&p.paid&&['expired','offered','ready','dates'].includes(phase)&&
      <OfferForm key={p.expires||p.status} booking={p} calendar={calendar} busy={busy} onSend={data=>act('offer',data)}/>}
    {!studio&&phase==='priced'&&<form className="note" onSubmit={e=>{e.preventDefault();if(file)void act('proof',{expires:p.expires},file);}}>
      <h3>Подтвердить цену и отправить депозит</h3>
      <p>Предложение действует до {slotLabel(p.expires!,p.city)}. Переведи {dollars(p.deposit!)} на @aleksorlove и прикрепи скриншот.</p>
      {paymentLink}<label className="field">Скриншот оплаты<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setFile(e.target.files?.[0])}/></label>
      <button className="btn orange" disabled={busy||!file}>Подтвердить цену и отправить скриншот</button>
    </form>}
    {phase==='offered'&&<div className="note">
      <h3>{studio?'Отправленные даты':'Выбери дату сеанса'}</h3>
      <p>Действует до {slotLabel(p.expires!,p.city)}.</p>
      {studio?p.slots.map(s=><p key={s}>{slotLabel(s,p.city)}</p>):<>
        {!p.paid&&<><p>Переведи {dollars(p.deposit!)} на @aleksorlove и прикрепи скриншот.</p>{paymentLink}<label className="field">Скриншот оплаты<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setFile(e.target.files?.[0])}/></label></>}
        <div className="slot-options">{p.slots.map(s=><button key={s} disabled={busy||Date.parse(s)<=time||!p.paid&&!file} onClick={()=>{setStart(s);setConfirm('booking');setError('');}}><CalendarDays size={18}/>{slotLabel(s,p.city)}</button>)}</div>
      </>}
    </div>}
    {!studio&&p.paid&&['ready','dates'].includes(phase)&&<p>Алекс предложит даты на утверждение.</p>}
    {phase==='review'&&(studio?<div className="flash-summary">
      <h3>Проверка депозита</h3>
      {p.selected&&<p>Удерживаемое время {slotLabel(p.selected,p.city)}.</p>}
      <a href={'/api/assets?id='+p.proof} target="_blank" rel="noreferrer">Открыть скриншот ↗</a>
      <button className="btn orange" disabled={busy} onClick={()=>act('confirmDeposit')}>Подтвердить получение депозита</button>
      <form onSubmit={e=>{e.preventDefault();void act('returnProof',{reason});}}>
        <label className="field">Причина отказа и следующий шаг<textarea required value={reason} onChange={e=>setReason(e.target.value)}/></label>
        <button className="btn light" disabled={busy||!reason.trim()}>Отклонить подтверждение</button>
      </form>
    </div>:<p role="status">{p.selected?'Скриншот получен. Алекс проверит депозит. Сеанс пока не забронирован.':'Скриншот получен. Алекс проверит депозит и предложит даты.'}</p>)}
    {!studio&&['expired','ready','frozen'].includes(phase)&&<button className="btn light" disabled={busy} onClick={()=>act('newDates')}>{phase==='frozen'?'Возобновить и запросить новые даты':'Запросить новые даты'}</button>}
    {p.appointment&&['booked','completed'].includes(phase)&&<p><strong>{slotLabel(p.appointment,p.city)}</strong> · {p.address}{p.move?.feeDue&&' · прежнее время освобождено'}</p>}
    {!studio&&phase==='booked'&&p.appointment&&Date.parse(p.appointment)>time&&!p.move&&<>
      <button className="btn light" onClick={()=>setMoving(!moving)}>Перенести сеанс</button>
      {moving&&<form className="flash-summary" onSubmit={e=>{e.preventDefault();const fields=new FormData(e.currentTarget);void act('reschedule',{city:moveCity,from:fields.get('from'),to:fields.get('to')},late?moveFile:undefined);}}>
        <label className="field">Город<CitySelect value={moveCity} onChange={setMoveCity}/></label>
        <label className="field">С<input type="date" name="from" required/></label>
        <label className="field">По<input type="date" name="to" required/></label>
        {late?<><p>До сеанса меньше 7 дней. Плата за перенос $100 не входит в цену татуировки. При отправке запроса текущее время освободится.</p>{paymentLink}<label className="field">Скриншот оплаты переноса<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setMoveFile(e.target.files?.[0])}/></label></>:<p>Текущее время сохранится до подтверждения новой даты.</p>}
        <button className="btn orange" disabled={busy||!!late&&!moveFile}>Запросить перенос</button>
      </form>}
    </>}
    {p.move&&<div className="flash-summary"><h3>Перенос сеанса</h3><p>{cityName(p.move.city)} · {p.move.from} – {p.move.to}</p>
      {studio?<OfferForm booking={p} calendar={calendar} busy={busy} move onSend={data=>act('offerMove',data)}/>:p.move.slots?.map(s=><button key={s} className="btn light" disabled={busy||Date.parse(s)<=time} onClick={()=>{setStart(s);setConfirm('move');setError('');}}>Подтвердить {slotLabel(s,p.move!.city)}</button>)||<p>Алекс предложит новые даты.</p>}
    </div>}
    {studio&&phase==='booked'&&!p.move&&p.appointment&&Date.parse(p.appointment)+(p.duration||0)*60000<=time&&<button className="btn light" disabled={busy} onClick={()=>act('complete')}>Отметить сеанс завершённым</button>}
    {error&&!confirm&&<p role="alert">{error}</p>}
    </div>
    {phase!=='closed'&&<div className="conversation"><h3>Сообщение {studio?'клиенту':'Алексу'}</h3><form onSubmit={e=>{e.preventDefault();void act('message',{text:message});}}><textarea aria-label="Сообщение" required maxLength={4000} value={message} onChange={e=>setMessage(e.target.value)}/><button className="btn" disabled={busy||!message.trim()}>Отправить сообщение</button></form></div>}
    <ProjectChat p={{history:p.history||[],name:p.name,city:p.city,due:'',versions:[]}} artist={studio}/>
    </section><aside className="project-aside">{d&&<div className="design-card"><div className="design-head"><span className="eyebrow">Готовый дизайн Flash</span></div><div className="design-image"><img src={d.png} alt={d.title}/></div></div>}{p.motif&&<p>Мотив: {p.motif}</p>}</aside></div>
    {confirm&&<Modal title="Подтвердить время сеанса?" onClose={()=>{if(!busy)setConfirm(undefined);}}>
      <p>Вы уверены, что хотите записаться на {date(start,confirm==='move'?p.move!.city:p.city)} в {clock(start,confirm==='move'?p.move!.city:p.city)}?</p>
      {error&&<p role="alert">{error}</p>}
      <div className="actions"><button className="btn light" disabled={busy} onClick={()=>setConfirm(undefined)}>Нет, выбрать другое время</button><button className="btn orange" disabled={busy} onClick={()=>void act(confirm==='move'?'bookMove':'proof',{start,expires:p.expires},!p.paid?file:undefined)}>{p.paid?'Да':'Подтвердить дату и отправить скриншот'} <Check size={17}/></button></div>
    </Modal>}
  </article>;
}

function CitySelect({value,onChange}:{value?:string;onChange?:(city:string)=>void}){
  return <select name="city" required value={value} defaultValue={value===undefined?'':undefined} onChange={onChange?e=>onChange(e.target.value):undefined}><option value="" disabled>Выбери город</option>{cities.map(c=><option value={c} key={c}>{cityName(c)}</option>)}</select>;
}

function OfferForm({booking:p,calendar,busy,move,onSend}:{booking:FlashBooking;calendar:Project[];busy:boolean;move?:boolean;onSend:(data:object)=>void}){
  const city=move?p.move!.city:p.city;
  const existing=move?p.move?.slots:p.slots;
  const [slots,setSlots]=useState(existing?.length?existing.map(s=>local(s,city)):['']);
  const [duration,setDuration]=useState(p.duration||120),[calendarOpen,setCalendarOpen]=useState(false);
  const [address,setAddress]=useState((move?p.move?.address: p.address)||defaultStudioAddress(city));
  const [confirmed,setConfirmed]=useState(false);
  const conflicts=slots.some(value=>{
    if(!value)return false;
    const start=Date.parse(localSessionTime(value,city)),end=start+duration*60000;
    return calendar.some(event=>event.id!==p.id&&event.appointment&&(!event.flashStatus||['booked','completed','offered'].includes(event.status))&&
      (Date.parse(event.appointment.start)<end&&Date.parse(event.appointment.end)>start||event.appointment.city!==city&&local(event.appointment.start,event.appointment.city).slice(0,10)===value.slice(0,10)));
  });
  return <form className="flash-summary" onSubmit={e=>{e.preventDefault();if(!conflicts)onSend({slots,duration,address,confirmed});}}>
    <h3>{move?'Предложить перенос':'Даты на утверждение'}</h3>
    {!move&&<label className="field">Длительность<select value={duration} onChange={e=>setDuration(Number(e.target.value))}>{sessionDurations.map(n=><option value={n} key={n}>{n} мин</option>)}</select></label>}
    <p>Местное время, {cityName(city)}.</p>
    <button type="button" className="btn light" onClick={()=>setCalendarOpen(!calendarOpen)}>{calendarOpen?'Скрыть календарь':'Открыть календарь'}</button>
    {calendarOpen&&<div className="artist-calendar-panel"><ArtistCalendar projects={calendar} onOpen={()=>{}} onPick={day=>setSlots(old=>{const empty=old.findIndex(s=>!s);return empty>=0?old.map((s,i)=>i===empty?day+'T13:00':s):old.length<3?[...old,day+'T13:00']:old;})}/></div>}
    {slots.map((v,i)=><label key={i} className="field">Вариант {i+1}<input type="datetime-local" step={600} required value={v} onChange={e=>setSlots(x=>x.map((old,j)=>i===j?e.target.value:old))}/>{i>0&&<button type="button" className="text-link" onClick={()=>setSlots(x=>x.filter((_,j)=>i!==j))}>Удалить вариант</button>}</label>)}
    {slots.length<3&&<button type="button" className="text-link" onClick={()=>setSlots(x=>[...x,''])}>Добавить дату</button>}
    {conflicts&&<p role="alert">Одно из предложенных окон пересекается с сеансом или удерживаемым временем.</p>}
    <label className="field">Адрес студии<input required value={address} onChange={e=>setAddress(e.target.value)}/></label>
    {move&&p.move?.proof&&!p.move.confirmed&&<><a href={'/api/assets?id='+p.move.proof}>Скриншот оплаты переноса</a><label className="check-card"><input type="checkbox" required checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Плата за перенос $100 поступила</label></>}
    <button className="btn orange" disabled={busy||conflicts}>{move?'Отправить варианты':'Отправить даты на утверждение'}</button>
  </form>;
}
