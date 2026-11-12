import {cities} from './model';
import {findBodyZone} from './body-zones';
export type FieldErrors=Record<string,string>;
export const fieldSteps:Record<string,number>={city:0,dates:0,idea:1,placement:2,size:2,name:3,email:3,instagram:3,terms:4};
export const stepNames=['Город и сроки','Идея и референсы','Место и размер','Контакты','Проверка заявки'];
export const isoDay=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
export function todayForCity(city:string){const zone=({Boston:'America/New_York','New York':'America/New_York'} as Record<string,string>)[city]||'America/Los_Angeles';return new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
export const readDay=(s:string)=>new Date(s+'T12:00:00');
export const niceDay=(s:string)=>s?readDay(s).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}):'';
export const rangeLabel=(start:string,end:string)=>start&&end?`${niceDay(start)} — ${niceDay(end)}`:'';
export const sizeLabel=(n:number)=>`${n.toLocaleString('ru-RU')}″ / ${(n*2.54).toLocaleString('ru-RU',{maximumFractionDigits:1})} см`;
export const tattooPriceHint=(inches:number)=>inches>=6?'Цена рассчитывается индивидуально':`от ${inches>=5?600:inches>=4?450:350}`;
export function normalizeInstagram(input:string){return input.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i,'').replace(/^@/,'').replace(/\/$/,'');}
export function validateIntake(d:any,today=todayForCity(d?.city)):FieldErrors{
 const errors:FieldErrors={};d=d||{};
 if(!cities.includes(d.city))errors.city='Выбери город, в котором ты можешь сделать татуировку.';
 const validDate=(s:unknown)=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(+readDay(s))&&isoDay(readDay(s))===s;
 if(d.dateStart||d.dateEnd){
 if(!validDate(d.dateStart)||!validDate(d.dateEnd))errors.dates='Отметь начало и конец желаемого периода в календаре.';
 else if(d.dateStart<today)errors.dates='Выбери период, который ещё не начался.';
 else if(d.dateEnd<=d.dateStart)errors.dates='Нужен диапазон: дата окончания должна быть позже начала.';
 }
 if(typeof d.idea!=='string'||!d.idea.trim())errors.idea='Расскажи хотя бы в нескольких словах, что хочешь изобразить.';
 if(!d.placement||!findBodyZone(d.bodyRegion,d.bodySide)||findBodyZone(d.bodyRegion,d.bodySide)?.policy==='unavailable')errors.placement='Выбери доступный участок на карте тела.';
 if(!Number.isFinite(d.sizeInches)||d.sizeInches<1||d.sizeInches>12||d.sizeInches*2%1!==0)errors.size='Выбери размер от 1 до 12 дюймов на шкале.';
 if(typeof d.name!=='string'||!d.name.trim())errors.name='Напиши своё имя.';
 if(typeof d.email!=='string'||!d.email.trim())errors.email='Укажи электронную почту для связи.';
 else if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email.trim()))errors.email='Проверь адрес почты. Например: name@example.com.';
 if(d.instagram&&(!/^[A-Za-z0-9._]{1,30}$/.test(normalizeInstagram(String(d.instagram)))))errors.instagram='Укажи @username или ссылку на профиль Instagram.';
 if(d.terms!==true)errors.terms='Подтверди, что прочитал(а) условия отправки заявки.';
 return errors;
}
