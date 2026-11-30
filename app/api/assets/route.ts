import {hasProjectAccess,ensureGuestSchema} from '../../guest-access';
import {env} from 'cloudflare:workers';
import {getChatGPTUser,isStudioOwner} from '../../chatgpt-auth';
export async function POST(req:Request){const user=await getChatGPTUser();if(!user)return Response.json({error:"Sign in to upload files."},{status:401});if(req.headers.get('origin')&&new URL(req.url).origin!==req.headers.get('origin'))return Response.json({error:"Requests from this origin are not allowed."},{status:403});const data=await req.formData(),file=data.get('file');if(!(file instanceof File))return Response.json({error:"Choose a file."},{status:400});if(!file.size)return Response.json({error:"This file is empty. Try another file."},{status:400});const allowed=['image/jpeg','image/png','image/webp','application/pdf'];if(!allowed.includes(file.type)||file.size>12*1024*1024)return Response.json({error:"Use a JPG, PNG, WebP or PDF up to 12 MB."},{status:400});const id=crypto.randomUUID();await env.BUCKET!.put(id,await file.arrayBuffer(),{httpMetadata:{contentType:file.type}});await env.DB!.prepare('INSERT INTO assets(id,user_id,name,type,size) VALUES(?,?,?,?,?)').bind(id,user.userId,file.name,file.type,file.size).run();return Response.json({id,name:file.name,type:file.type,size:file.size});}
export async function GET(req:Request){const user=await getChatGPTUser();if(!user)return new Response("Please sign in.",{status:401});const id=new URL(req.url).searchParams.get('id');const asset=await env.DB!.prepare('SELECT * FROM assets WHERE id=?').bind(id).first<any>();if(!asset)return new Response("Not found.",{status:404});if(asset.user_id!==user.userId&&!isStudioOwner(user)){
 let allowed=false;
 if(asset.project_id){
  const project=await env.DB!.prepare('SELECT user_id FROM projects WHERE id=?').bind(asset.project_id).first<{user_id:string}>();
  allowed=!!project&&await hasProjectAccess(env.DB!,user,asset.project_id,project.user_id);
 }
 if(!allowed&&env.ORLOFF_DEPLOYMENT){
  await ensureGuestSchema(env.DB!);
  const flash=await env.DB!.prepare(`SELECT 1 FROM settings WHERE id GLOB 'flash-booking:*'
    AND (json_extract(data,'$.owner')=? OR 'flash:'||json_extract(data,'$.booking.id') IN (SELECT project_id FROM project_access WHERE user_id=?))
    AND ? IN (json_extract(data,'$.booking.mark'),json_extract(data,'$.booking.photo'),json_extract(data,'$.booking.selection'),json_extract(data,'$.booking.proof'),json_extract(data,'$.booking.move.proof')) LIMIT 1`).bind(user.userId,user.userId,id).first();
  allowed=!!flash;
 }
 if(!allowed)return new Response("Access denied.",{status:403});
}const obj=await env.BUCKET!.get(id!);if(!obj)return new Response("Not found.",{status:404});return new Response(obj.body,{headers:{'Content-Type':asset.type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Disposition':`inline; filename="${asset.name.replace(/[^a-zA-Z0-9._-]/g,'_')}"`}});}
