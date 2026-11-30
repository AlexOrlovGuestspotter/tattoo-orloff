import {studioClock,studioZoneLabel} from './model';
export function sessionTimeLabel(start:string,city:string,duration?:number){
  const from=studioClock(start,city);
  const interval=duration?"from "+from+" to "+studioClock(new Date(Date.parse(start)+duration*60000),city):from;
  return interval+' '+studioZoneLabel(city,start);
}
