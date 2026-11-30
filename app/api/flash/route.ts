import { hasProjectAccess, newOrderReference, allowGuestSubmission } from '../../guest-access';
import {nextOrderNumber} from '../../order-number';
import {notify} from '../../flash-notifications';
import {env} from 'cloudflare:workers';
import {getChatGPTUser,isStudioOwner} from '../../chatgpt-auth';
import {findBodyZone} from '../../body-zones';
import {shortOfferExpiry,sessionOfferExpired,cities,localSessionTime,studioDay,bookingConfirmation,validDay,sessionDurations,formatStudioAddress,rescheduleFeeDue} from '../../model';
import {flashCatalog,flashQuote,flashDeposit,flashSizeBounds,requiresFlashSelection,type FlashBooking} from '../../flash-data';

import {prefix,listFlash,numberedFlash,readFlash,type FlashRecord} from '../../flash-store';
import {otherCityOnDay,sessionConflict} from '../../session-conflict';
import {reopenedAppointment} from '../../session-lifecycle';
const reject=(error:string,status=400)=>Response.json({error},{status});
const respond=(data:unknown)=>Response.json(data,{headers:{'Cache-Control':'private, no-store'}});
type RecordRow={id:string;data:string};
const params=(value:unknown,max:number)=>typeof value==='string'?value.trim().slice(0,max):'';

export async function GET(req:Request){
  const user=await getChatGPTUser();
  if(!user)return reject("Sign in to view your bookings.",401);
  const admin=isStudioOwner(user);
  const db=env.DB!;
  const studio=admin&&new URL(req.url).searchParams.get('studio')==='1';
  const id=new URL(req.url).searchParams.get('booking');
  if(id){
    const row=await db.prepare('SELECT data FROM settings WHERE id=?').bind(prefix+id).first<RecordRow>();
    if(!row||!studio&&!await hasProjectAccess(db,user,id,readFlash(row.data).owner,'flash'))return reject("Request not found.",404);
    return respond({bookings:row?[await numberedFlash(db,prefix+id,row.data)]:[],admin});
  }
  return respond({bookings:await listFlash(db,studio?undefined:user.userId,!!env.ORLOFF_DEPLOYMENT),admin});
}

export async function POST(req:Request){
  const origin=req.headers.get('origin');
  if(origin&&origin!==new URL(req.url).origin)return reject("Request rejected.",403);
  const user=await getChatGPTUser();
  if(!user)return reject("Sign in to continue booking.",401);
  const admin=isStudioOwner(user),db=env.DB!;
  try{
    const b=await req.json() as Record<string,unknown>;
    if(b.action==='create'){
      const design=flashCatalog.find(d=>d.id===b.designId&&!d.retired);
      const side=b.side==='back'?'back':'front';
      const region=params(b.region,60),zone=findBodyZone(region,side);
      const size=Number(b.size),city=params(b.city,100),name=params(b.name,100),email=params(b.email,254);
      const motif=params(b.motif,300);
      if(!design||!zone||zone.policy==='unavailable'||!cities.includes(city)||!name||!/^\S+@[^\s@]+\.\S+$/.test(email)||!Number.isFinite(size)||Math.round(size*2)!==size*2)return reject("Check the size, placement, city and contact details.");
      const {min,max}=flashSizeBounds(design);
      if(size<min||size>max)return reject("This size is outside the range for this design.");
      if(design.kind==='choose_one'&&!motif)return reject("Specify your chosen design from the sheet.");
      const id=params(b.id,80);
      if(!/^[\da-f-]{36}$/.test(id))return reject("Could not create the request. Please try again.");
      const mark=params(b.mark,80),photo=params(b.photo,80),selection=params(b.selection,80);
      if(requiresFlashSelection(design)&&!selection)return reject("Circle your chosen characters and save your selection.");
      for(const id of [mark,photo,selection])if(id&&!await ownedImage(db,id,user.userId))return reject("This attachment is unavailable. Upload the image again.");
      const dateStart=params(b.dateStart,10),dateEnd=params(b.dateEnd,10);
      if((dateStart||dateEnd)&&(!validDay(dateStart)||!validDay(dateEnd)||dateStart<studioDay(new Date(),city)||dateEnd<dateStart))return reject("Enter a valid range of future dates.");
      const total=flashQuote(design,size,region,side);
      if(total===null)return reject("Automatic pricing is not yet available for this design.");
      const booking:FlashBooking={id,designId:design.id,name,email,city,size,region,side,detail:params(b.detail,1600),motif,estimate:total,total,deposit:flashDeposit(total),status:'submitted',slots:[],updated:new Date().toISOString(),...(mark?{mark}:{}),...(photo?{photo}:{}),...(selection?{selection}:{}),...(dateStart?{dateStart,dateEnd}:{})};
      const storageKey=prefix+id;
      const existing=await db.prepare('SELECT data FROM settings WHERE id=?').bind(storageKey).first<RecordRow>();
      if(existing){
        const saved=readFlash(existing.data);
        return saved.owner===user.userId?respond({booking:saved.booking}):reject("This request already exists.",409);
      }
      if(env.ORLOFF_DEPLOYMENT&&!admin&&!await allowGuestSubmission(db,email,req.headers.get('cf-connecting-ip')||'unknown',env.AUTH_CODE_SECRET||'guest-submit'))return reject("Please wait before sending another request.",429);
      booking.orderNumber=env.ORLOFF_DEPLOYMENT?newOrderReference():await nextOrderNumber(db,new Date());
      const inserted=await db.prepare('INSERT INTO settings(id,data) VALUES (?,?) ON CONFLICT(id) DO NOTHING').bind(storageKey,JSON.stringify({owner:user.userId,booking})).run();
      if(inserted.meta.changes){await notify(booking,"Your Flash request has been received","Alex will review your request. You can return using your order number and email.");await notify(booking,"New Flash request","New request for "+design.title+".","a.bolotskih@gmail.com",true);return respond({booking});}
      const prior=await db.prepare('SELECT data FROM settings WHERE id=?').bind(storageKey).first<RecordRow>();
      const stored=prior&&JSON.parse(prior.data) as FlashRecord;
      return stored&&stored.owner===user.userId?respond({booking:stored.booking}):reject("This request already exists.",409);
    }
    const key=prefix+params(b.id,80);
    const row=await db.prepare('SELECT data FROM settings WHERE id=?').bind(key).first<RecordRow>();
    if(!row)return reject("Request not found.",404);
    const stored=readFlash(row.data),p=stored.booking,client=await hasProjectAccess(db,user,p.id,stored.owner,'flash');
    if(!client&&!admin)return reject("Request not found.",404);
    const now=new Date().toISOString();
    p.updated=now;
    const add=(kind:string,text:string)=>{
      p.history??=[];
      p.history.unshift({id:crypto.randomUUID(),kind,text,created:now});
    };
    const notice=(subject:string,body:string,to?:string,studio?:boolean)=>()=>notify(p,subject,body,to,studio);
    let send:(()=>Promise<void>)|undefined;
    let reservation:D1PreparedStatement|undefined;
    let condition='';
    let conditionArgs:string[]=[];
    const updateReservation=(from:string,to:string)=>db.prepare(
      'UPDATE reservations SET status=? WHERE project_id=? AND status=? AND EXISTS (SELECT 1 FROM settings WHERE id=? AND data=?)'
    ).bind(to,key,from,key,row.data);

    if(b.action==='price'&&admin){
      return reject("Flash pricing is calculated by the website. Set the duration and offer dates without changing the price.",409);
    }else if(b.action==='proof'&&client&&['priced','proof_retry'].includes(p.status)){
      if(b.expires!==p.expires)return reject("The price has changed. Reopen the offer.",409);
      const proof=params(b.proof,80);
      if(!await ownedImage(db,proof,user.userId))return reject("Attach a payment screenshot.");
      if(p.status==='priced'&&Date.parse(p.expires||'')<=Date.now())return reject("This offer has expired. Request a new offer.",409);
      p.proof=proof;p.accepted=now;p.status='review';delete p.rejection;
      add('client',"The client confirmed the price, size and placement and submitted a deposit screenshot.");
      send=notice("Flash deposit screenshot","The client accepted the terms. Check the deposit and offer dates.",'a.bolotskih@gmail.com',true);
    }else if(b.action==='offer'&&admin&&['submitted','priced','proof_retry','expired','offered','ready','dates'].includes(p.status)){
      const design=flashCatalog.find(d=>d.id===p.designId);
      const total=p.paid?p.total:design?flashQuote(design,p.size,p.region,p.side):p.total;
      const duration=Number(b.duration),address=formatStudioAddress(params(b.address,500));
      if(total===null||!Number.isSafeInteger(total)||total<100||total>20000)return reject("Enter the total price in dollars.");
      if(!sessionDurations.includes(duration)||!address)return reject("Enter the duration and address.");
      const slots=parseSlots(b.slots,p.city);
      if(!slots)return reject("Choose one to three future dates in 10-minute increments.");
      const issue=await sessionConflict(db,{slots:slots.map(start=>({id:start,start})),address,message:'',prep:''},duration,key,p.city);
      if(issue)return reject(issue,409);
      Object.assign(p,{total,deposit:flashDeposit(total),duration,address,slots,status:'offered',expires:shortOfferExpiry(Date.now())});
      delete p.waitSince;
      add('artist',"Alex is ready to do your tattoo and has offered appointment times. Duration: "+duration+" min. Tattoo price: $"+total+'.');
      send=notice("Alex has offered Flash appointment times","Open your request, choose a time and submit a deposit screenshot within 72 hours.");
    }else if(b.action==='proof'&&client&&p.status==='offered'){
      if(b.expires!==p.expires)return reject("The offer has changed. Reopen your request.",409);
      const start=params(b.start,80),proof=params(b.proof,80);
      if(!p.slots.includes(start)||Date.parse(start)<=Date.now()||!p.duration)return reject("Choose an available time from the offer.",409);
      if(!p.paid&&!await ownedImage(db,proof,user.userId))return reject("Attach a payment screenshot.");
      if(!p.paid&&b.acceptTerms!==true)return reject("Accept the booking terms before submitting your screenshot.");
      if(Date.parse(p.expires||'')<=Date.now())return reject("This offer has expired. Request new dates.",409);
      const end=new Date(Date.parse(start)+p.duration*60000).toISOString();
      const status=p.paid?'confirmed':'flash_hold';
      reservation=reserve(db,key,row.data,start,end,p.city,status);
      condition=' AND EXISTS (SELECT 1 FROM reservations WHERE id=? AND status=?)';
      conditionArgs=[key,status];
      if(p.paid){
        p.appointment=start;p.status='booked';
        add('booking',confirmation(p,start));
        send=notice("Flash appointment booked",confirmation(p,start));
      }else{
        p.proof=proof;p.selected=start;p.accepted=now;p.status='review';
        delete p.rejection;
        add('client',"Screenshot received. Alex will check the deposit. Your appointment is not booked yet.");
        send=notice("Flash deposit screenshot","The client chose a time and attached a screenshot. Check the deposit.",'a.bolotskih@gmail.com',true);
      }
    }else if(b.action==='confirmDeposit'&&admin&&p.status==='review'&&p.selected&&p.proof){
      if(Date.parse(p.selected)<=Date.now())return reject("The selected time has passed. Reject the confirmation with an explanation so you can offer new dates.",409);
      reservation=updateReservation('flash_hold','confirmed');
      condition=" AND EXISTS (SELECT 1 FROM reservations WHERE id=? AND status='confirmed')";
      conditionArgs=[key];
      p.status='booked';p.paid=true;p.appointment=p.selected;
      add('booking',confirmation(p,p.selected));
      send=notice("Flash appointment booked",confirmation(p,p.selected));
    }else if(b.action==='confirmDeposit'&&admin&&p.status==='review'&&!p.selected&&p.proof){
      // Earlier Flash requests received deposits before sending dates.
      p.paid=true;p.status='ready';
      add('artist',"Alex confirmed your deposit. Next, choose an appointment time.");
      send=notice("Flash deposit received","Alex confirmed your deposit and will offer dates. No additional payment is needed.");
    }else if(b.action==='returnProof'&&admin&&p.status==='review'){
      const reason=params(b.reason,1600);
      if(!reason)return reject("Explain the reason and what the client should do next.");
      if(p.selected)reservation=updateReservation('flash_hold','cancelled');
      p.rejection=reason;p.status=p.selected?'offered':'proof_retry';
      if(p.selected)p.expires=shortOfferExpiry(Date.now());
      delete p.selected;delete p.proof;delete p.accepted;
      add('artist',reason);
      send=notice("Flash deposit confirmation declined",reason+" Attach a new screenshot in your request."+(reservation?" The time is no longer on hold.":''));
    }else if(b.action==='newDates'&&client&&p.status==='booked'&&p.move?.confirmed&&p.move.slots?.length){
      p.move.slots=[];
      add('client',"The proposed rescheduling dates do not work. The client requested new options."+(params(b.text,1600)?" Preferences: "+params(b.text,1600):''));
      send=notice("New round of Flash rescheduling dates","Offer one to three new options. The rescheduling payment remains confirmed.",'a.bolotskih@gmail.com',true);
    }else if(b.action==='newDates'&&client&&['offered','expired','ready','frozen'].includes(p.status)){
      p.status=p.paid?'ready':'submitted';
      p.slots=[];
      delete p.waitSince;delete p.frozenAt;delete p.expires;
      add('client',"None of these times work. The client requested new dates."+(params(b.text,1600)?" Preferences: "+params(b.text,1600):''));
      send=notice("Flash client requested new dates","Open the request and offer available dates.",'a.bolotskih@gmail.com',true);
    }else if(b.action==='reschedule'&&client&&p.status==='booked'&&p.appointment&&!p.move){
      const remaining=Date.parse(p.appointment)-Date.now(),city=params(b.city,100),from=params(b.from,10),to=params(b.to,10);
      if(remaining<=0||!cities.includes(city)||!validDay(from)||!validDay(to)||from<studioDay(new Date(),city)||to<from)return reject("Enter a city and a valid range of future dates.");
      const feeDue=rescheduleFeeDue(remaining),proof=params(b.proof,80);
      if(feeDue&&!await ownedImage(db,proof,user.userId))return reject("Attach a screenshot of the $100 rescheduling payment.");
      if(feeDue)reservation=updateReservation('confirmed','cancelled');
      p.move={city,from,to,feeDue,confirmed:!feeDue,...(feeDue?{proof}:{})};
      add('client',"The client requested to reschedule.");
      send=notice("Flash rescheduling request","The client requested new appointment dates.",'a.bolotskih@gmail.com',true);
    }else if(b.action==='offerMove'&&admin&&p.status==='booked'&&p.move){
      const move=p.move,slots=parseSlots(b.slots,move.city),address=formatStudioAddress(params(b.address,500));
      if(!slots||!address||!p.duration)return reject("Enter the dates and address.");
      const issue=await sessionConflict(db,{slots:slots.map(start=>({id:start,start})),address,message:'',prep:''},p.duration,key,move.city);
      if(issue)return reject(issue,409);
      if(!move.confirmed&&b.confirmed!==true)return reject("Confirm the rescheduling payment first.");
      Object.assign(move,{slots,address,confirmed:true,expires:shortOfferExpiry(Date.now())});
      add('artist',"Alex has offered rescheduling dates.");
      send=notice("New Flash appointment times","Open your request and confirm a new date.");
    }else if(b.action==='bookMove'&&client&&p.status==='booked'&&p.move?.confirmed&&p.duration){
      const start=params(b.start,80),move=p.move;
      if(sessionOfferExpired({expires:move.expires,slots:[],address:'',message:'',prep:''},JSON.parse(row.data).booking.updated))return reject("This offer has expired (72 hours). Request new dates.",409);
      if(!move.slots?.includes(start)||Date.parse(start)<=Date.now())return reject("Choose an available date.");
      const end=new Date(Date.parse(start)+p.duration*60000).toISOString();
      reservation=reserve(db,key,row.data,start,end,move.city,'confirmed');
      condition=" AND EXISTS (SELECT 1 FROM reservations WHERE id=? AND start=? AND status='confirmed')";
      conditionArgs=[key,start];
      p.city=move.city;p.address=move.address;p.appointment=start;delete p.move;
      add('booking',confirmation(p,start));
      send=notice("Flash appointment rescheduled",confirmation(p,start));
    }else if(b.action==='decline'&&admin&&p.status==='submitted'){
      const reason=params(b.reason,1600);
      if(!reason)return reject("Enter a reason for declining.");
      p.status='closed';add('artist',reason);
      send=notice("Response to your Flash request",reason);
    }else if(b.action==='close'&&client&&p.status!=='closed'&&!p.appointment&&!p.paid&&p.status!=='review'){
      p.status='closed';add('client',"The client closed the project.");
    }else if(b.action==='cancel'&&admin&&p.status==='booked'&&p.appointment&&!p.move){
      const reason=params(b.reason,1600);
      if(!reason)return reject("Enter a reason for cancellation.");
      reservation=updateReservation('confirmed','cancelled');
      delete p.appointment;delete p.selected;delete p.expires;
      p.slots=[];p.status='ready';add('artist',reason);
      send=notice("Flash appointment cancelled",reason+" Alex will be able to offer new dates.");
    }else if(b.action==='restore'&&admin&&p.status==='completed'&&p.appointment&&p.completedAt&&Date.now()-Date.parse(p.completedAt)<7*86400000){
      p.completionReopenedFor=reopenedAppointment(p.appointment,new Date(Date.parse(p.appointment)+(p.duration||0)*60000).toISOString());
      p.status='booked';delete p.completedAt;add('system',"The artist undid the appointment's completed status.");
    }else if(b.action==='complete'&&admin&&p.status==='booked'&&!p.move&&p.appointment&&p.duration&&Date.parse(p.appointment)+p.duration*60000<=Date.now()){
      p.status='completed';p.completedAt=now;add('artist',"Appointment completed.");
    }else if(b.action==='message'&&p.status!=='closed'){
      const message=params(b.text,4000);
      if(!message)return reject("Write a message.");
      const fromStudio=admin&&b.studio===true;
      add(fromStudio?'artist':'client',message);
      send=notice("New message in your Flash request","Open the conversation in your Flash request.",fromStudio?undefined:'a.bolotskih@gmail.com',!fromStudio);
    }else return reject("This step is currently unavailable. Refresh the booking.",409);

    p.orderNumber??=await nextOrderNumber(db,new Date(p.created||p.updated));
    const update=db.prepare('UPDATE settings SET data=? WHERE id=? AND data=?'+condition).bind(JSON.stringify(stored),key,row.data,...conditionArgs);
    if(reservation){
      const [reserved,wrote]=await db.batch([reservation,update]);
      if(!reserved.meta.changes||!wrote.meta.changes)return reject("This time is taken or the request has changed. Refresh the booking.",409);
    }else if(!(await update.run()).meta.changes)return reject("The request has changed. Refresh the booking.",409);
    if(send)await send();
    return respond({booking:p});
  }catch(e){
    console.error('Flash booking failed',e instanceof Error?e.message:e);
    return reject("Could not save the booking. Please try again.",500);
  }
}

function reserve(db:D1Database,key:string,before:string,start:string,end:string,city:string,status:string){
  const other=otherCityOnDay(start,city,key);
  return db.prepare(`INSERT INTO reservations(id,project_id,start,end,city,status)
    SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM settings WHERE id=? AND data=?)
    AND NOT EXISTS(SELECT 1 FROM reservations WHERE status IN ('confirmed','flash_hold') AND project_id<>? AND start<? AND end>?)
    AND NOT EXISTS(${other.query})
    ON CONFLICT(id) DO UPDATE SET start=excluded.start,end=excluded.end,city=excluded.city,status=excluded.status`)
    .bind(key,key,start,end,city,status,key,before,key,end,start,...other.args);
}

function parseSlots(value:unknown,city:string){
  if(!Array.isArray(value)||value.length<1||value.length>3)return null;
  const slots=value.map(local=>typeof local==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:[0-5]0$/.test(local)?localSessionTime(local,city):'');
  if(slots.some(start=>!(Date.parse(start)>Date.now()))||new Set(slots).size!==slots.length)return null;
  return slots.sort();
}

function confirmation(p:FlashBooking,start:string){
  const end=new Date(Date.parse(start)+p.duration!*60000).toISOString();
  return bookingConfirmation({start,end,city:p.city,address:p.address})+" Balance due: $"+(p.total!-p.deposit!)+'.';
}

async function ownedImage(db:D1Database,id:string,owner:string){
  if(!id)return false;
  return !!await db.prepare("SELECT 1 FROM assets WHERE id=? AND user_id=? AND type IN ('image/png','image/jpeg','image/webp') AND size>0").bind(id,owner).first();
}
