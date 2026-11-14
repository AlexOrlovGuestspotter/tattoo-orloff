'use client';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Heart,X} from 'lucide-react';
import {BodyMap} from './intake-controls';
import {Marker} from './placement-marker';
import {findBodyZone,type BodySide} from './body-zones';
import {cities,cityName,defaultStudioAddress,studioZone} from './model';
import {flashCatalog,flashTiers,flashQuote,flashDeposit,flashStatus,type FlashBooking,type FlashDesign} from './flash-data';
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
  const [own,setOwn]=useState(studio),[bookings,setBookings]=useState<FlashBooking[]>([]),[admin,setAdmin]=useState(false),[auth,setAuth]=useState<boolean>(),[error,setError]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    try{setFavs(JSON.parse(localStorage.getItem('orloff-flash-favorites')||'[]'));}catch{}
    if(new URLSearchParams(window.location.search).has('bookings'))setOwn(true);
    const resume=new URLSearchParams(window.location.search).get('design');
    if(resume)setApply(flashCatalog.find(d=>d.id===resume));
    fetch(studio?'/api/flash?studio=1':'/api/flash').then(async r=>{
      if(r.status===401){setAuth(false);return;}
      if(!r.ok)throw Error('Не удалось загрузить записи.');
      const data=await r.json() as {bookings:FlashBooking[];admin:boolean};setBookings(data.bookings);setAdmin(data.admin);setAuth(true);
    }).catch(e=>setError(e.message));
  },[studio]);
  useEffect(()=>{if(selected&&!dialog.current?.open)dialog.current?.showModal();else if(!selected&&dialog.current?.open)dialog.current.close();},[selected]);
  function toggle(id:string){const list=favs.includes(id)?favs.filter(x=>x!==id):[...favs,id];setFavs(list);try{localStorage.setItem('orloff-flash-favorites',JSON.stringify(list));}catch{}}
  function keep(booking:FlashBooking){setBookings(rows=>[booking,...rows.filter(x=>x.id!==booking.id)]);setApply(undefined);setOwn(true);window.scrollTo(0,0);}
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
      {auth===false?<a href={'/signin-with-chatgpt?return_to='+encodeURIComponent(studio?'/flash/studio':'/flash?bookings=1')}>Войти через ChatGPT</a>
        :auth===undefined?<p>Загрузка записей…</p>:studio&&!admin?<p>Этот раздел доступен только Алексу.</p>:bookings.length===0?<p>Здесь появятся заявки на флеши.</p>
        :bookings.map(p=><BookingCard key={p.id} booking={p} studio={studio} onChange={keep}/>)}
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
  const total=flashQuote(design,size,region,side);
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
        <label className="field">Город<select name="city" required defaultValue=""><option value="" disabled>Выбери город</option>{cities.map(c=><option value={c} key={c}>{cityName(c)}</option>)}</select></label>
        <label className="field">Имя<input name="name" required maxLength={100} autoComplete="name"/></label>
        <label className="field">Email<input name="email" type="email" required maxLength={254} autoComplete="email"/></label>
        <button className="btn orange" disabled={!region||!validSize}>Посмотреть расчёт</button>
      </fieldset>
      {review&&<div className="flash-summary">
        <h2>{total===null?'Индивидуальная оценка':`Такая татуировка будет стоить примерно ${dollars(total)}`}</h2>
        <p>{findBodyZone(region,side)?.label} · {size}″</p>
        {total===null?<p>Отправь место и размер. Алекс пришлёт расчёт, после чего можно внести депозит.</p>:<p>Если цена подходит, продолжи запись и отправь депозит {dollars(flashDeposit(total))}. Он входит в стоимость татуировки.</p>}
        {auth===false?<a className="btn" href={'/signin-with-chatgpt?return_to='+encodeURIComponent('/flash?design='+design.id)}>Войти через ChatGPT</a>:<button type="button" className="btn orange" disabled={busy||auth!==true} onClick={submit}>{total===null?'Запросить стоимость':'Согласен, перейти к депозиту'}</button>}
        <button type="button" className="text-link" disabled={busy} onClick={()=>setReview(false)}>Изменить данные</button>
      </div>}
    </form>
    {error&&<p role="alert">{error}</p>}
  </section>;
}

function BookingCard({booking:p,studio,onChange}:{booking:FlashBooking;studio:boolean;onChange:(p:FlashBooking)=>void}){
  const d=flashCatalog.find(x=>x.id===p.designId);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[file,setFile]=useState<File>(),[price,setPrice]=useState(''),[slots,setSlots]=useState(['']),[duration,setDuration]=useState('120'),[address,setAddress]=useState(p.address||defaultStudioAddress(p.city));
  async function act(action:string,data:object={}){
    if(busy)return;
    setBusy(true);setError('');
    try{onChange(await request(action,{id:p.id,...data,...(action==='proof'&&file?{proof:await upload(file)}:{})}));}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <article className="flash-booking">
    <div className="flash-preview">{d&&<img src={d.png} alt=""/>}<div><p className="flash-status">{flashStatus[p.status]}</p><h2>{d?.title||'Флеш'}</h2><p>{p.name} · {cityName(p.city)} · {p.size}″ · {findBodyZone(p.region,p.side)?.label}</p>{p.motif&&<p>Мотив: {p.motif}</p>}</div></div>
    {p.detail&&<p>{p.detail}</p>}{p.mark&&<p><a href={'/api/assets?id='+p.mark} target="_blank" rel="noreferrer">Открыть отметку на теле ↗</a></p>}
    {p.total!==null&&<p>Примерная стоимость <strong>{dollars(p.total)}</strong> · Депозит <strong>{dollars(p.deposit!)}</strong> входит в стоимость.</p>}
    {studio&&p.status==='quote'&&<form onSubmit={e=>{e.preventDefault();void act('quote',{total:price});}}><label className="field">Примерная цена в долларах<input required type="number" min="100" value={price} onChange={e=>setPrice(e.target.value)}/></label><button className="btn" disabled={busy}>Отправить цену</button></form>}
    {!studio&&p.status==='deposit'&&<div className="flash-summary"><h3>Депозит за запись — {dollars(p.deposit!)}</h3><p>Отправь депозит через Venmo и приложи подтверждение. Алекс проверит оплату и предложит даты.</p><a className="btn light" href="https://venmo.com/u/aleksorlove" target="_blank" rel="noreferrer">Открыть Venmo ↗</a><label className="field">Подтверждение оплаты<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setFile(e.target.files?.[0])}/></label><button className="btn orange" disabled={busy||!file} onClick={()=>act('proof')}>Отправить подтверждение</button></div>}
    {p.status==='review'&&(studio?<div className="flash-summary"><a href={'/api/assets?id='+p.proof} target="_blank" rel="noreferrer">Открыть подтверждение оплаты ↗</a><button className="btn orange" disabled={busy} onClick={()=>act('confirmDeposit')}>Депозит получен</button><button className="btn light" disabled={busy} onClick={()=>act('returnProof')}>Попросить другое подтверждение</button></div>:<p>Подтверждение отправлено. Алекс проверяет оплату.</p>)}
    {studio&&['dates','offered'].includes(p.status)&&<form className="flash-summary" onSubmit={e=>{e.preventDefault();void act('offer',{slots:slots.filter(Boolean),duration,address});}}>
      <h3>Предложить даты</h3><p>Местное время, {cityName(p.city)}.</p>{slots.map((v,i)=><label key={i} className="field">Вариант {i+1}<input type="datetime-local" required value={v} onChange={e=>setSlots(x=>x.map((old,j)=>i===j?e.target.value:old))}/></label>)}
      {slots.length<4&&<button type="button" className="text-link" onClick={()=>setSlots(x=>[...x,''])}>Добавить дату</button>}
      <label className="field">Длительность, мин<input required type="number" min="30" max="480" value={duration} onChange={e=>setDuration(e.target.value)}/></label>
      <label className="field">Адрес студии<input required value={address} onChange={e=>setAddress(e.target.value)}/></label><button className="btn orange" disabled={busy}>Отправить даты</button>
    </form>}
    {!studio&&p.status==='dates'&&<p>Депозит подтверждён. Алекс подбирает даты.</p>}
    {p.status==='offered'&&<div className="flash-summary"><h3>{studio?'Отправленные даты':'Выбери дату'}</h3>{p.slots.map(start=>studio?<p key={start}>{dateLabel(start,p.city)}</p>:<button key={start} className="btn light" disabled={busy||Date.parse(start)<=Date.now()} onClick={()=>act('book',{start})}>Подтвердить {dateLabel(start,p.city)}</button>)}</div>}
    {p.status==='booked'&&p.appointment&&<p><strong>{dateLabel(p.appointment,p.city)}</strong> · {p.address}</p>}
    {error&&<p role="alert">{error}</p>}
  </article>;
}
