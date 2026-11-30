import {env} from 'cloudflare:workers';
import type {FlashBooking} from './flash-data';

export async function notify(booking:FlashBooking,subject:string,body:string,to=booking.email,studio=false){
  const origin=env.ORLOFF_DEPLOYMENT==='preview'?'https://tattoo-orloff-preview.a-bolotskih.workers.dev':'https://tattoo-orloff.com';
  const e=env as unknown as {RESEND_API_KEY?:string;EMAIL_FROM?:string};
  if(!e.RESEND_API_KEY||!e.EMAIL_FROM)return;
  try{
    const result=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+e.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({
      from:e.EMAIL_FROM,to:[to],subject:booking.orderNumber?`${subject} (Order #${booking.orderNumber})`:subject,text:body+(booking.orderNumber?"\n\nOrder number: "+booking.orderNumber:'')+(studio?"\n\nArtist Workspace: "+origin+"/flash/studio?booking="+encodeURIComponent(booking.id):"\n\nCheck status: "+origin+"/?track="+encodeURIComponent(booking.orderNumber||'')),
    })});
    if(!result.ok)console.warn('Flash email could not be sent',result.status);
  }catch{console.warn('Flash email could not be sent');}
}

