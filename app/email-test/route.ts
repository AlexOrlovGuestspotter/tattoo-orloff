import {env} from 'cloudflare:workers';
import {getChatGPTUser,isStudioOwner} from '../chatgpt-auth';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};
const config=()=>env as unknown as {RESEND_API_KEY?:string;EMAIL_FROM?:string};
const fail=(error:string,status:number)=>Response.json({error},{status,headers});

// Owner-only diagnostics. Never reads or modifies projects, bookings or the mail history.
export async function GET(){
 const user=await getChatGPTUser();
 if(!user||!isStudioOwner(user))return fail('Artist access only.',403);
 const e=config(),ready=!!(e.RESEND_API_KEY&&e.EMAIL_FROM),id=crypto.randomUUID();
 return new Response(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Email delivery test · Tattoo Orloff</title><body><main><h1>Email delivery test</h1><p>${ready?'Email sending is configured.':'Email sending is not configured yet.'}</p><p>This sends one diagnostic email to your signed-in artist email only. It does not change any projects or send client notifications.</p><form method="post" action="/email-test"><input type="hidden" name="id" value="${id}"><button ${ready?'':'disabled'}>Send test email to my inbox</button></form><p><a href="/">Back to Tattoo Orloff</a></p></main></body></html>`,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"}});
}

export async function POST(req:Request){
 const user=await getChatGPTUser();
 if(!user||!isStudioOwner(user))return fail('Artist access only.',403);
 if(req.headers.get('origin')!==new URL(req.url).origin)return fail('Requests from this origin are not allowed.',403);
 const e=config();
 if(!e.RESEND_API_KEY||!e.EMAIL_FROM)return fail('Email sending is not configured yet.',503);
 const form=await req.formData().catch(()=>null),id=form?.get('id');
 if(typeof id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return fail('Reload the test page and try again.',400);
 try{
  const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+e.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'orloff-email-test/'+id},body:JSON.stringify({from:e.EMAIL_FROM,to:[user.email],subject:'Tattoo Orloff — email delivery test',text:'This is a test of Tattoo Orloff email notifications from update@tattoo-orloff.com.\n\nWebsite: https://tattoo-orloff.com/\n\nNo client requests, appointments or payments were created or changed.'})});
  if(!response.ok)return fail('The email provider did not accept the test. Check the verified domain and sender configuration.',502);
  const data=await response.json() as {id?:string};
  if(!data.id)return fail('The email provider returned an unexpected response.',502);
  return Response.json({accepted:true,recipient:user.email,emailId:data.id,message:'Resend accepted the test email. Check your inbox and spam folder; acceptance does not confirm inbox delivery.'},{headers});
 }catch{return fail('Could not reach the email provider. Reloading this result and resubmitting the same form will not create a duplicate email.',502);}
}
