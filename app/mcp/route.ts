import {advanceFlash} from '../flash-store';
import {notify} from '../flash-notifications';
import {env} from 'cloudflare:workers';
import {getChatGPTUser,isStudioOwner} from '../chatgpt-auth';
import {applyInactivity,applyFrozenExpiry,applyOfferExpiry,dayMs} from '../project-inactivity';
import type {Project,Mail} from '../model';
import {completeDueProjects} from '../session-lifecycle';

export const dynamic='force-dynamic';
const toolName='advance_inactive_projects';
const subject="Reminder: your project will be paused tomorrow";

async function advance(){
 const {DB,RESEND_API_KEY,EMAIL_FROM}=env as unknown as {DB:D1Database;RESEND_API_KEY?:string;EMAIL_FROM?:string};
 const now=Date.now();
 const completed=await completeDueProjects(DB,now);
 const rows=await DB.prepare(`SELECT id,data FROM projects WHERE
 (json_extract(data,'$.status') IN ('questions','offer_expired','review','ready')
 AND json_extract(data,'$.lastClientWait')<=?
 AND json_extract(data,'$.appointment') IS NULL
 AND (json_extract(data,'$.lastClientWait')<=? OR NOT EXISTS(
 SELECT 1 FROM json_each(json_extract(projects.data,'$.history')) h
 WHERE json_extract(h.value,'$.id')='inactivity:reminder:'||json_extract(projects.data,'$.lastClientWait'))))
 OR (json_extract(data,'$.status')='offered' AND json_extract(data,'$.venmoProof') IS NULL)
 OR (json_extract(data,\'$.status\')=\'frozen\' AND json_extract(data,\'$.frozenAt\') IS NOT NULL AND json_extract(data,\'$.appointment\') IS NULL)
 ORDER BY updated_at`).bind(new Date(now-6*dayMs).toISOString(),new Date(now-7*dayMs).toISOString()).all<{id:string;data:string}>();
 const result={completed,expired:0,reminders:0,frozen:0,closed:0,sent:0,emailReady:!!(RESEND_API_KEY&&EMAIL_FROM)};
 for(const row of rows.results){
  const p=JSON.parse(row.data) as Project,expired=applyOfferExpiry(p,now),event=applyFrozenExpiry(p,now,true)||applyInactivity(p,now);
  if(!event&&!expired)continue;
  const m:Mail|undefined=(event&&(event.event==='reminder'||event.event==='closing'))?{id:event.id,subject:event.event==='closing'?"Your project's pause period is ending":subject,text:event.text+"\n\nOpen project: https://tattoo-orloff.alexorlove27.chatgpt.site/?project="+encodeURIComponent(p.id),created:new Date(now).toISOString(),status:'draft'}:undefined;
  if(m)p.mail.unshift(m);
  const updated=JSON.stringify(p);
  const changed=await DB.prepare('UPDATE projects SET data=? WHERE id=? AND data=?').bind(updated,row.id,row.data).run();
  if(!changed.meta.changes)continue;
  if(expired)result.expired++;
  if(!event)continue;
  if(!m){if(event.event==='closed')result.closed++;else result.frozen++;continue;}
  result.reminders++;
  if(!RESEND_API_KEY||!EMAIL_FROM)continue;
  try{
   const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':p.id+'/'+m.id},body:JSON.stringify({from:EMAIL_FROM,to:[p.email],subject:m.subject,text:m.text})});
   m.status=response.ok?'sent':'failed';
  }catch{m.status='failed';}
  if(m.status==='sent')result.sent++;
  await DB.prepare("UPDATE projects SET data=json_set(data, '$.mail', json((SELECT json_group_array(json(CASE WHEN json_extract(value,'$.id')=? THEN ? ELSE value END)) FROM json_each(json_extract(projects.data,'$.mail'))))) WHERE id=?").bind(m.id,JSON.stringify(m),row.id).run();
 }
 return {...result,flash:await advanceFlash(DB,now,notify)};
}

export async function POST(req:Request){
 const body=await req.json().catch(()=>null) as {id?:unknown;method?:string;params?:{name?:string}}|null;
 const ok=(result:unknown)=>Response.json({jsonrpc:'2.0',id:body?.id??null,result},{headers:{'Cache-Control':'private, no-store'}});
 if(body?.method==='server/discover')return ok({supportedVersions:['2026-07-28'],capabilities:{tools:{}}});
 if(body?.method==='tools/list')return ok({tools:[{name:toolName,description:'Process due Tattoo Orloff project reminders and freezes. Owner only. Safe to repeat.',inputSchema:{type:'object',properties:{},additionalProperties:false}}]});
 const user=await getChatGPTUser();
 if(!user||!isStudioOwner(user))return Response.json({error:'Forbidden'},{status:403});
 if(body?.method==='tools/call'&&body.params?.name===toolName){
  try{return ok({content:[{type:'text',text:JSON.stringify(await advance())}]});}
  catch{return ok({isError:true,content:[{type:'text',text:"Could not check project deadlines."}]});}
 }
 return Response.json({jsonrpc:'2.0',id:body?.id??null,error:{code:-32601,message:'Method not found'}});
}
