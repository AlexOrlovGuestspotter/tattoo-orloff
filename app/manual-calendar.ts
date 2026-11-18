import type {Project} from './model';
export const manualPrefix='manual-calendar:';
export type ManualEvent={id:string;title:string;name:string;city:string;address:string;start:string;end:string;notes:string;created:string;updated:string;status:'confirmed'|'cancelled'};
export function manualProject(event:ManualEvent):Project{
  return {id:event.id,title:event.title,name:event.name,email:'',city:event.city,status:'booked',appointment:{start:event.start,end:event.end,city:event.city,address:event.address},created:event.created,updated:event.updated,due:'',estimate:'',deposit:0,offerExpires:'',duration:(Date.parse(event.end)-Date.parse(event.start))/60000,idea:event.notes,meaning:'',composition:'',keep:'',avoid:'',links:'',examples:'',placement:'',size:'',budget:'',dates:'',otherArtist:false,artistDetails:'',reuse:false,marketing:false,assets:[],fee:0,credit:0,rounds:0,extraAllowed:false,paid:false,depositPaid:false,versions:[],history:[],mail:[],support:false};
}
