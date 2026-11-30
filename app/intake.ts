import {cities,studioZone} from './model';
import {findBodyZone} from './body-zones';
export type FieldErrors=Record<string,string>;
export const fieldSteps:Record<string,number>={city:0,dates:0,idea:1,placement:2,size:2,name:3,email:3,instagram:3,terms:4};
export const stepNames=["City and timing","Idea and references","Placement and size","Contact details","Review request"];
export const isoDay=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
export function todayForCity(city:string){return new Intl.DateTimeFormat('en-CA',{timeZone:studioZone(city),year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
export const readDay=(s:string)=>new Date(s+'T12:00:00');
export const niceDay=(s:string)=>s?readDay(s).toLocaleDateString('en-US',{day:'numeric',month:'long',year:'numeric'}):'';
export const rangeLabel=(start:string,end:string)=>start&&end?`${niceDay(start)} — ${niceDay(end)}`:'';
export const sizeLabel=(n:number)=>`${n.toLocaleString('en-US')}″ / ${(n*2.54).toLocaleString('en-US',{maximumFractionDigits:1})} cm`;
export const tattooPriceHint=(inches:number)=>inches>=6?"Individually priced":`from $${inches>=5?600:inches>=4?450:350}`;
export function normalizeInstagram(input:string){return input.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i,'').replace(/^@/,'').replace(/\/$/,'');}
export function validateIntake(d:any,today=todayForCity(d?.city)):FieldErrors{
 const errors:FieldErrors={};d=d||{};
 if(!cities.includes(d.city))errors.city="Choose a city where you can get your tattoo.";
 const validDate=(s:unknown)=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(+readDay(s))&&isoDay(readDay(s))===s;
 if(d.dateStart||d.dateEnd){
 if(!validDate(d.dateStart)||!validDate(d.dateEnd))errors.dates="Select the start and end of your preferred date range in the calendar.";
 else if(d.dateStart<today)errors.dates="Choose a date range that has not started yet.";
 else if(d.dateEnd<d.dateStart)errors.dates="The end date cannot be before the start date.";
 }
 if(typeof d.idea!=='string'||!d.idea.trim())errors.idea="Describe what you want the tattoo to show in at least a few words.";
 if(!d.placement||!findBodyZone(d.bodyRegion,d.bodySide)||findBodyZone(d.bodyRegion,d.bodySide)?.policy==='unavailable')errors.placement="Choose an available area on the body map.";
 if(!Number.isFinite(d.sizeInches)||d.sizeInches<1||d.sizeInches>12||d.sizeInches*2%1!==0)errors.size="Choose a size from 1 to 12 inches on the slider.";
 if(typeof d.name!=='string'||!d.name.trim())errors.name="Enter your name.";
 if(typeof d.email!=='string'||!d.email.trim())errors.email="Enter a contact email.";
 else if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email.trim()))errors.email="Check your email address. For example: name@example.com.";
 if(d.instagram&&(!/^[A-Za-z0-9._]{1,30}$/.test(normalizeInstagram(String(d.instagram)))))errors.instagram="Enter your @username or Instagram profile link.";
 if(d.terms!==true)errors.terms="Confirm that you have read the request submission terms.";
 return errors;
}
