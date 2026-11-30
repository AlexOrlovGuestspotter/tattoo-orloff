import {env} from 'cloudflare:workers';
import type {FlashBooking} from './flash-data';

export async function notify(booking:FlashBooking,subject:string,body:string,to=booking.email,studio=false){
  const e=env as unknown as {RESEND_API_KEY?:string;EMAIL_FROM?:string};
  if(!e.RESEND_API_KEY||!e.EMAIL_FROM)return;
  try{
    const result=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+e.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({
      from:e.EMAIL_FROM,to:[to],subject,text:body+(booking.orderNumber?"\n\nOrder number: "+booking.orderNumber:'')+"\n\nMy bookings: https://tattoo-orloff.alexorlove27.chatgpt.site/flash"+(studio?'/studio?booking=':'?booking=')+booking.id,
    })});
    if(!result.ok)console.warn('Flash email could not be sent',result.status);
  }catch{console.warn('Flash email could not be sent');}
}

