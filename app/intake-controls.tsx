'use client';
import {useEffect,useState} from 'react';
import {ArrowLeft,ArrowRight,Check,Smartphone,FileText,MapPin} from 'lucide-react';
import {cities,cityName} from './model';
import {bodyZones,type BodySide,type BodyZone} from './body-zones';
import {isoDay,readDay,niceDay,rangeLabel,sizeLabel,tattooPriceHint,todayForCity} from './intake';

export function BodyMap({region,side,onChange,error,flash=false}:{region:string;side:BodySide;onChange:(zone:BodyZone|undefined,side:BodySide)=>void;error?:string;flash?:boolean}){
 const [shown,setShown]=useState<BodySide>(side||'front');const [inspected,setInspected]=useState<BodyZone>();
 const selected=bodyZones(side||'front').find(z=>z.id===region);const info=inspected||selected;
 function choose(z:BodyZone){setInspected(z);onChange(z.policy==='unavailable'?undefined:z,shown);}
 return <div className={'body-picker '+(error?'invalid':'')} id="field-placement" tabIndex={-1} aria-describedby={error?'error-placement':undefined}>
  <div className="control-heading"><div><strong>Место на теле <b>*</b></strong><small>Нажми на область тела. Цвет показывает условия.</small></div><div className="segmented"><button type="button" aria-pressed={shown==='front'} className={shown==='front'?'active':''} onClick={()=>{setShown('front');setInspected(undefined)}}>Спереди</button><button type="button" aria-pressed={shown==='back'} className={shown==='back'?'active':''} onClick={()=>{setShown('back');setInspected(undefined)}}>Сзади</button></div></div>
  <div className="body-map-layout"><svg viewBox="40 0 280 590" aria-label={shown==='front'?'Карта тела спереди':'Карта тела сзади'} className="body-map"><defs><pattern id="no-tattoo-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="7" height="7" fill="#ecd4cf"/><line x1="0" x2="0" y1="0" y2="7" stroke="#c68c80" strokeWidth="2"/></pattern></defs><defs><linearGradient id="head-gradient" x2="1" y2="1"><stop stopColor="#f5dce1"/><stop offset="1" stopColor="#e7aaa7"/></linearGradient><pattern id="head-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><line y2="7" stroke="#bb746f" strokeWidth="2"/></pattern></defs><g role="img" aria-label="Голова. Здесь не делаю татуировки"><ellipse cx="180" cy="44" rx="25" ry="35" fill="url(#head-gradient)" stroke="#a96864" strokeWidth="2"/><ellipse cx="180" cy="44" rx="24" ry="34" fill="url(#head-hatch)"/>{shown==='front'&&<g fill="#392b29"><circle cx="172" cy="38" r="2"/><circle cx="188" cy="38" r="2"/><path d="M171 48Q180 57 189 48" fill="none" stroke="#392b29" strokeWidth="2" strokeLinecap="round"/></g>}</g>{bodyZones(shown).map(z=><path key={z.id} d={z.path} transform={z.mirror?'translate(360 0) scale(-1 1)':undefined} role="button" tabIndex={0} aria-label={`${z.label}. ${z.policy==='unavailable'?'Татуировки не делаю':z.policy==='coefficient'?'Коэффициент за расположение':'Обычная стоимость'}`} aria-pressed={region===z.id&&side===shown} className={`body-zone ${z.policy} ${region===z.id&&side===shown?'selected':''}`} onClick={()=>choose(z)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(z)}}}><title>{z.label}</title></path>)}</svg>
  <div className="body-map-notes"><div className="map-legend"><span><i className="standard"/>Обычная стоимость</span><span><i className="coefficient"/>Коэффициент за расположение</span><span><i className="unavailable"/>Здесь не делаю татуировки</span></div><div className={'zone-info '+(info?.policy||'')} aria-live="polite"><small>{info?.policy==='unavailable'?'НЕДОСТУПНАЯ ОБЛАСТЬ':selected?'ВЫБРАНО':'ВЫБЕРИ МЕСТО'}</small><h3>{info?.label||'Где ты представляешь татуировку?'}</h3><p>{info?.policy==='unavailable'?'В этой области я не делаю татуировки. Выбери другое место.':info?.policy==='coefficient'?(flash?'Коэффициент за расположение учтён в стоимости.':'Для этого расположения применяется коэффициент ×1,2–1,5. Точную цену я укажу в предложении.'):info?'Без дополнительного коэффициента за расположение.':'Можно переключить вид и выбрать место спереди или сзади.'}</p>{selected&&<span className="zone-selected"><Check size={14}/>{side==='front'?'Вид спереди':'Вид сзади'}</span>}</div><p className="fine">Точное расположение можно отметить на фото или силуэте ниже.</p></div></div>
  {error&&<p className="field-error" id="error-placement" role="alert">{error}</p>}
 </div>
}

function sizeReference(inches:number){
 const cm=inches*2.54;
 const objects=[{size:7.5,label:'половина высоты iPhone 17 Pro',kind:'half-phone'}, {size:10.5,label:'короткая сторона открытки A6',kind:'postcard'}, {size:15,label:'высота iPhone 17 Pro',kind:'phone'}, {size:21,label:'ширина листа A4',kind:'paper-width'}, {size:29.7,label:'длина листа A4',kind:'paper'}];
 const ref=objects.reduce((a,b)=>Math.abs(a.size-cm)<Math.abs(b.size-cm)?a:b);const delta=cm-ref.size;
 return {...ref,phrase:Math.abs(delta)<.9?`Примерно как ${ref.label}`:`${delta<0?'Меньше':'Больше'}, чем ${ref.label}`};
}
export function CityPicker({value,onChange,error}:{value:string;onChange:(city:string)=>void;error?:string}){
 return <div className={'city-picker '+(error?'invalid':'')} id="field-city" tabIndex={-1} role="group" aria-label="Город для татуировки" aria-describedby={error?'error-city':undefined}><strong>В каком городе ты можешь встретиться с Алексом? <b>*</b></strong><div className="city-options">{cities.map(c=><button type="button" key={c} aria-pressed={value===c} onClick={()=>onChange(c)} className={(value===c?'selected ':'')+(c==='Boston'?'primary-city':'')}><MapPin size={16}/><span>{cityName(c)}{c==='Boston'&&<small> · Основной город</small>}</span>{value===c&&<Check size={16}/>}</button>)}</div>{error&&<p className="field-error" id="error-city">{error}</p>}</div>;
}

export function SizePicker({value,onChange,error,min=1,max=12,showPrice=true}:{value:number;onChange:(n:number)=>void;error?:string;min?:number;max?:number;showPrice?:boolean}){
 const cm=value*2.54;
 const ticks=Array.from({length:Math.floor(max-min)+1},(_,i)=>min+i);
 if(ticks.at(-1)!==max)ticks.push(max);return <section className={'size-picker '+(error?'invalid':'')} id="field-size" tabIndex={-1}>
  <div className="control-heading"><div><label htmlFor="tattoo-size"><strong>Примерный размер <b>*</b></strong></label><small>Самая длинная сторона эскиза</small></div><output htmlFor="tattoo-size" className="size-output">{value.toLocaleString('ru-RU')}″<span>{cm.toLocaleString('ru-RU',{maximumFractionDigits:1})} см</span></output></div>
  <input id="tattoo-size" aria-label="Примерный размер в дюймах" aria-valuetext={sizeLabel(value)} aria-invalid={!!error} aria-describedby="size-reference" className="size-slider" type="range" min={min} max={max} step="0.5" value={value} onChange={e=>onChange(Number(e.target.value))}/><div className="size-ticks" aria-hidden="true">{ticks.map((n,i)=><span key={n}>{ticks.length<=12||i%2===0||i===ticks.length-1?n.toLocaleString('ru-RU')+'″':''}</span>)}</div>
  {showPrice&&<p className="size-price" aria-live="polite">Татуировка: <strong>{tattooPriceHint(value)}</strong></p>}<p className="fine" id="size-reference">Приложи линейку или сантиметровую ленту к месту, где хочешь татуировку, и посмотри в зеркало. Так проще понять, какая длина там смотрится лучше.</p>{error&&<p className="field-error" role="alert">{error}</p>}
 </section>;
}

export function PeriodCalendar({city,start,end,onChange,error}:{city:string;start:string;end:string;onChange:(start:string,end:string)=>void;error?:string}){
 const today=todayForCity(city),firstMonth=new Date(readDay(today).getFullYear(),readDay(today).getMonth(),1,12);
 const [month,setMonth]=useState(()=>start?new Date(readDay(start).getFullYear(),readDay(start).getMonth(),1,12):firstMonth),[mode,setMode]=useState<'range'|'weeks'>('range');
 const [anchor,setAnchor]=useState('');const monthLabel=month.toLocaleDateString('ru-RU',{month:'long',year:'numeric'});
 useEffect(()=>{const day=readDay(start||today);setMonth(new Date(day.getFullYear(),day.getMonth(),1,12));},[city,start]);
 const offset=(month.getDay()+6)%7;const days=Array.from({length:42},(_,i)=>new Date(month.getFullYear(),month.getMonth(),1-offset+i,12));
 function chooseDay(day:string){if(!start||end){onChange(day,'');setAnchor(day);}else if(day===start){return;}else{onChange(day<start?day:start,day<start?start:day);setAnchor('');}}
 function chooseWeek(week:Date[]){const a=isoDay(week[0])<today?today:isoDay(week[0]),b=isoDay(week[6]);if(b<=a)return;if(!anchor){onChange(a,b);setAnchor(a);}else{onChange(a<anchor?a:anchor,b<anchor?isoDay(new Date(readDay(anchor).getFullYear(),readDay(anchor).getMonth(),readDay(anchor).getDate()+6,12)):b);setAnchor('');}}
 const prevDisabled=month.getFullYear()===firstMonth.getFullYear()&&month.getMonth()===firstMonth.getMonth();
 const weeks=Array.from({length:6},(_,i)=>days.slice(i*7,i*7+7));
 return <section className={'period-picker '+(error?'invalid':'')} id="field-dates" tabIndex={-1} aria-describedby={error?'error-dates':'period-help'}>
  <div className="control-heading"><div><strong>Когда тебе удобно?</strong><small id="period-help">Выбери примерный период.</small></div></div>
  <div className="period-mode segmented"><button type="button" aria-pressed={mode==='range'} className={mode==='range'?'active':''} onClick={()=>{setMode('range');setAnchor('')}}>Диапазон дат</button><button type="button" aria-pressed={mode==='weeks'} className={mode==='weeks'?'active':''} onClick={()=>{setMode('weeks');setAnchor('')}}>Целые недели</button></div>
  <div className="calendar-nav"><button type="button" className="icon" disabled={prevDisabled} aria-label="Предыдущий месяц" onClick={()=>setMonth(new Date(month.getFullYear(),month.getMonth()-1,1,12))}><ArrowLeft size={18}/></button><h3 aria-live="polite">{monthLabel}</h3><button type="button" className="icon" aria-label="Следующий месяц" onClick={()=>setMonth(new Date(month.getFullYear(),month.getMonth()+1,1,12))}><ArrowRight size={18}/></button></div>
  <div className={"calendar-weekdays "+mode} aria-hidden="true">{['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(d=><span key={d}>{d}</span>)}{mode==='weeks'&&<span>Неделя</span>}</div>
  <div className={'calendar-grid '+mode}>{weeks.map((week,i)=><div key={i} className="calendar-week">{week.map(d=>{const day=isoDay(d),outside=d.getMonth()!==month.getMonth(),within=!!(start&&end&&day>=start&&day<=end),edge=day===start||day===end;return <button type="button" key={day} className={`${outside?'outside ':''}${within?'in-range ':''}${edge?'range-edge':''}`} disabled={day<today} aria-label={niceDay(day)} aria-pressed={within||edge} onClick={()=>mode==='range'?chooseDay(day):chooseWeek(week)}>{d.getDate()}</button>})}{mode==='weeks'&&<button type="button" className="week-select" aria-label={`Выбрать неделю с ${niceDay(isoDay(week[0]))}`} disabled={isoDay(week[6])<=today} onClick={()=>chooseWeek(week)}>7 дн.</button>}</div>)}</div>
  <div className="period-summary" aria-live="polite"><span>{start&&end?rangeLabel(start,end):start?`Начало: ${niceDay(start)} Выбери конец периода.`:'Период пока не выбран'}</span>{start&&<button type="button" onClick={()=>{onChange('','');setAnchor('')}}>Сбросить</button>}</div><p className="fine">{mode==='weeks'?'Нажми на неделю, чтобы выбрать её. Для нескольких недель нажми на первую и последнюю.':'Нажми на начало и конец периода. Можно листать месяцы между нажатиями.'} Это пожелание по срокам, не бронирование сеанса.</p>{error&&<p className="field-error" id="error-dates" role="alert">{error}</p>}
 </section>;
}
