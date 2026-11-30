import { hasProjectAccess, findGuestOrder, ensureGuestSchema, allowGuestSubmission } from '../../guest-access';
import {commitSession} from '../../commit-session';
import {nextOrderNumber} from '../../order-number';
import {currentProject,reopenedAppointment} from '../../session-lifecycle';
import {otherCityOnDay,sessionConflict} from '../../session-conflict';
import {flashDashboardProjects,trackFlash} from '../../flash-store';
import {env} from 'cloudflare:workers';
import {applyOfferExpiry,applyInactivity,applyFrozenExpiry,closureDeadline} from '../../project-inactivity';
import {getChatGPTUser,isStudioOwner} from '../../chatgpt-auth';
import {sessionOfferExpired,cities,cityName,projectStatus, shortOfferExpiry, offerDeadlineLabel, offerExpired, declineReply, uniqueAttachments, sessionDurations, durationLabel, studioZone, defaultSessionPrep, localSessionTime,type SessionOffer,type Project,type Mail,type Asset} from '../../model';
import {validateIntake,normalizeInstagram,sizeLabel,rangeLabel} from '../../intake';
import {findBodyZone} from '../../body-zones';
import {afterSessionDay,bookingConfirmation,sketchPaymentReceipt,sketchDueDate,sketchDueSentence,revisionClarificationRound,designRoundNumber,studioDay,validDay,fitsStudioHours,studioHoursError,formatStudioAddress,rescheduleFeeDue} from '../../model';
export const dynamic='force-dynamic';
const bindings=()=>env as unknown as {DB:D1Database;BUCKET:R2Bucket;STRIPE_SECRET_KEY?:string;RESEND_API_KEY?:string;EMAIL_FROM?:string};
const fail=(message:string,status=400)=>Response.json({error:message},{status});
async function context(){const user=await getChatGPTUser();if(!user)throw Error("Sign in to open your project.");return{user,e:bindings(),admin:isStudioOwner(user)};}
async function mail(p:Project,subject:string,text:string){const e=bindings();if(p.orderNumber)subject+=` (Order #${p.orderNumber})`;if(p.orderNumber)text+=`

Order number: ${p.orderNumber}
Check status: ${env.ORLOFF_DEPLOYMENT==='preview'?'https://tattoo-orloff-preview.a-bolotskih.workers.dev':'https://tattoo-orloff.com'}/?track=${encodeURIComponent(p.orderNumber)}`;const m:Mail={id:crypto.randomUUID(),subject,text,created:new Date().toISOString(),status:'draft'};if(e.RESEND_API_KEY&&e.EMAIL_FROM&&!p.demo){try{const res=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${e.RESEND_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({from:e.EMAIL_FROM,to:[p.email],subject,text})});m.status=res.ok?'sent':'failed';}catch{m.status='failed';}}p.mail.unshift(m);}
async function put(p:Project,userId:string){p.updated=new Date().toISOString();await bindings().DB.prepare('INSERT INTO projects(id,user_id,data,updated_at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at').bind(p.id,userId,JSON.stringify(p),p.updated).run();}
function visibleProject(p:Project,admin:boolean){applyOfferExpiry(p);applyInactivity(p);applyFrozenExpiry(p);if(!admin){const {ideaRu: _translation,...publicProject}=p;p=publicProject;}return admin||(p.status==='ready'&&p.approvedVersion&&p.approvedVersion===p.versions.at(-1)?.id&&!p.rebookingRequired)?p:{...p,sessionOffer:undefined};}
export async function GET(req:Request){try{const{user,e,admin}=await context();if(env.ORLOFF_DEPLOYMENT)await ensureGuestSchema(e.DB);const params=new URL(req.url).searchParams;const project=params.get('project');if(params.has('track'))return fail("To find your order, enter the order number and email used in your request.");if(project!==null){const row=await e.DB.prepare('SELECT user_id,data FROM projects WHERE id=? LIMIT 1').bind(project).first<{user_id:string;data:string}>();if(!row||!await hasProjectAccess(e.DB,user,project,row.user_id))return fail("Order not found in your account.",404);return Response.json({project:visibleProject(await currentProject(e.DB,row.data),false)},{headers:{'Cache-Control':'private, no-store'}});}const rows=await e.DB.prepare(admin?'SELECT * FROM projects ORDER BY updated_at DESC':(env.ORLOFF_DEPLOYMENT?'SELECT * FROM projects WHERE user_id=? OR \'custom:\'||id IN (SELECT project_id FROM project_access WHERE user_id=?) ORDER BY updated_at DESC':'SELECT * FROM projects WHERE user_id=? ORDER BY updated_at DESC')).bind(...(admin?[]:env.ORLOFF_DEPLOYMENT?[user.userId,user.userId]:[user.userId])).all<{user_id:string;data:string}>();const projects=await Promise.all(rows.results.map(async row=>visibleProject(await currentProject(e.DB,row.data),admin)));if(admin){projects.push(...await flashDashboardProjects(e.DB));projects.sort((a,b)=>b.updated.localeCompare(a.updated));}const settings=await e.DB.prepare('SELECT data FROM settings WHERE id=?').bind('studio').first<{data:string}>();const reservations=await e.DB.prepare("SELECT * FROM reservations WHERE status='confirmed'").all();return Response.json({projects,admin,settings:settings?JSON.parse(settings.data):{slots:[],visits:[]},reservations:admin?reservations.results:[],paymentsReady:!!e.STRIPE_SECRET_KEY,emailReady:!!(e.RESEND_API_KEY&&e.EMAIL_FROM)});}catch(x){return fail(x instanceof Error?x.message:"Could not load projects.",401);}}
export async function POST(req:Request){try{if(req.headers.get('origin')&&new URL(req.url).origin!==req.headers.get('origin'))return fail("Requests from this origin are not allowed.",403);const{user,e,admin}=await context();const b=await req.json() as any;
if(b.action==='track'&&env.ORLOFF_DEPLOYMENT){
 const match=await findGuestOrder(e.DB,user,typeof b.track==='string'?b.track:'',typeof b.email==='string'?b.email:'',req.headers.get('cf-connecting-ip')||'unknown',env.AUTH_CODE_SECRET||'guest-order');
 if(!match)return fail("Order not found. Check the order number and email used in your request.",404);
 if(match.flash)return Response.json({flash:match.id},{headers:{'Cache-Control':'private, no-store'}});
 const row=await e.DB.prepare('SELECT data FROM projects WHERE id=?').bind(match.id).first<{data:string}>();
 return Response.json({project:visibleProject(await currentProject(e.DB,row!.data),false)},{headers:{'Cache-Control':'private, no-store'}});
}
if(b.action==='track'){const track=typeof b.track==='string'?b.track.trim():'';const email=typeof b.email==='string'?b.email.trim().toLowerCase():'';if(!/^\d{8}$/.test(track)||!email||email.length>254)return fail("Enter the order number and email used in your request.");const row=await e.DB.prepare("SELECT data FROM projects WHERE user_id=? AND json_extract(data,'$.orderNumber')=? AND lower(trim(json_extract(data,'$.email')))=? LIMIT 1").bind(user.userId,track,email).first<{data:string}>();if(!row){const flash=await trackFlash(e.DB,user.userId,track,email);return flash?Response.json({flash:flash.id},{headers:{'Cache-Control':'private, no-store'}}):fail("Order not found. Check the order number and email used in your request.",404);}return Response.json({project:visibleProject(await currentProject(e.DB,row.data),false)},{headers:{'Cache-Control':'private, no-store'}});}
if(b.action==='settings'){if(!admin)return fail("Artist access only.",403);await e.DB.prepare('INSERT INTO settings(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('studio',JSON.stringify(b.data)).run();return Response.json({ok:true});}
if(b.action==='create'){const d=b.data||{};delete d.ideaRu;const fieldErrors=validateIntake(d);if(Object.keys(fieldErrors).length)return Response.json({error:"Check the highlighted fields.",fieldErrors},{status:400});if(env.ORLOFF_DEPLOYMENT&&!admin&&!await allowGuestSubmission(e.DB,d.email,req.headers.get('cf-connecting-ip')||'unknown',env.AUTH_CODE_SECRET||'guest-submit'))return fail("Please wait before sending another request.",429);const zone=findBodyZone(d.bodyRegion,d.bodySide)!;Object.assign(d,{name:d.name.trim(),email:d.email.trim(),instagram:normalizeInstagram(d.instagram||''),size:sizeLabel(d.sizeInches),dates:rangeLabel(d.dateStart,d.dateEnd),placement:zone.placement,placementDetail:`${zone.label} · ${d.bodySide==='front'?"front":"back"}`});if(JSON.stringify(d).length>100000)return fail("Please shorten your request.");const ids=[...((Array.isArray(d.assets)?d.assets:[]) as Asset[]).map(a=>a?.id),...(d.body?[d.body.id]:[])];if(ids.length>13||ids.some(id=>typeof id!=='string'))return fail("Check the request attachments.");const assets=new Map<string,Asset>();for(const id of new Set(ids)){const asset=await e.DB.prepare('SELECT id,name,type,size FROM assets WHERE id=? AND user_id=? AND project_id IS NULL').bind(id,user.userId).first<Asset>();if(!asset)return fail("A draft attachment is unavailable. Remove it and upload it again.");assets.set(id,asset);}d.assets=(Array.isArray(d.assets)?d.assets:[]).map((a:Asset)=>assets.get(a.id));if(d.body)d.body=assets.get(d.body.id);const now=new Date().toISOString();const orderNumber=await nextOrderNumber(e.DB,new Date(now));const p:Project={...d,orderNumber,id:crypto.randomUUID(),status:'submitted',created:now,updated:now,fee:150,credit:0,estimate:'',deposit:100,due:'',offerExpires:'',duration:180,rounds:0,extraAllowed:false,paid:false,depositPaid:false,versions:[],history:[{id:crypto.randomUUID(),kind:'client',text:"Request received. Alex will review it within 14 days.",created:now}],mail:[],support:false};await put(p,user.userId);for(const id of assets.keys())await e.DB.prepare("UPDATE assets SET project_id=? WHERE id=? AND user_id=? AND project_id IS NULL").bind(p.id,id,user.userId).run();await mail(p,"Your request has been received","Your custom design request has been received. Alex will review it within 14 days. This request does not book an appointment or commit you to payment.");await put(p,user.userId);return Response.json({project:p});}
const row=await e.DB.prepare('SELECT * FROM projects WHERE id=?').bind(b.id).first<{user_id:string;data:string}>();if(!row||(!admin&&!await hasProjectAccess(e.DB,user,b.id,row.user_id)))return fail("Project not found.",404);const client=row.user_id===user.userId||(!admin&&await hasProjectAccess(e.DB,user,b.id,row.user_id));let p=JSON.parse(row.data) as Project;if(b.action==='save_idea_translation'){
 if(!admin)return fail("Artist access only.",403);
 const translation=typeof b.text==='string'?b.text.trim():'';
 if(!translation||translation.length>16000)return fail("Enter an English translation, up to 16,000 characters.");
 const updated=await e.DB.prepare("UPDATE projects SET data=json_set(data,'$.ideaRu',?) WHERE id=? RETURNING data").bind(translation,p.id).first<{data:string}>();
 if(!updated)return fail("Project not found.",404);
 return Response.json({project:visibleProject(JSON.parse(updated.data),true)});
}applyOfferExpiry(p);applyInactivity(p);applyFrozenExpiry(p);if(p.status==='closed')return fail("This project is closed. Submit a new request to continue.",409);if(afterSessionDay(p)&&!p.reschedule&&['request_reschedule','book_reschedule','offer_reschedule','confirm_reschedule_fee'].includes(b.action))return fail("This appointment has already ended.");const parseSessionOffer=(city=p.city):SessionOffer|null=>{
 const o=b.sessionOffer;
 if(!Array.isArray(o?.starts)||o.starts.length<1||o.starts.length>3||!sessionDurations.includes(p.duration)||typeof o.address!=='string'||!o.address.trim()||o.address.length>500)return null;
 const starts=o.starts.map((v:unknown)=>typeof v==='string'&&/T\d{2}:[0-5]0$/.test(v)?localSessionTime(v,city):'');
 if(starts.some((v:string)=>!v||Date.parse(v)<=Date.now())||new Set(starts).size!==starts.length)return null;
 return {expires:shortOfferExpiry(Date.now()),address:formatStudioAddress(o.address),message:typeof o.message==='string'?o.message.trim().slice(0,2000):'',prep:(typeof o.prep==='string'?o.prep.trim().slice(0,2000):'')||defaultSessionPrep,slots:starts.map((start:string)=>({id:crypto.randomUUID(),start}))};
 };let expected=row.data;let effects:D1PreparedStatement[]=[];const save=async()=>{p.updated=new Date().toISOString();const data=JSON.stringify(p);const update=e.DB.prepare('UPDATE projects SET data=?,updated_at=? WHERE id=? AND data=?').bind(data,p.updated,p.id,expected);const results=await e.DB.batch([...effects,update]);effects=[];const wrote=results.at(-1)!;if(!wrote.meta.changes)throw Error("The project has changed. Refresh it and try again.");expected=data;await linkUploads();};const incomingAssets=Array.isArray(b.assets)?b.assets:[];
 if(incomingAssets.length>13)return fail("Too many attachments.");
 for(const attachment of incomingAssets){
  if(typeof attachment?.id!=='string'||!await e.DB.prepare('SELECT 1 FROM assets WHERE id=? AND user_id=?').bind(attachment.id,user.userId).first())return fail("Upload your own attachments.");
 }
 const linkUploads=async()=>{
  const ids=[...incomingAssets.map((asset:Asset)=>asset.id),...(Array.isArray(b.assetIds)?b.assetIds:[]),...(typeof b.assetId==='string'?[b.assetId]:[])];
  for(const id of ids)await e.DB.prepare('UPDATE assets SET project_id=? WHERE id=? AND user_id=? AND project_id IS NULL').bind(p.id,id,user.userId).run();
 };
 const oldStatus=p.status, oldMailCount=p.mail.length;const now=new Date().toISOString();const add=(kind:string,text:string,assets?:any[])=>p.history.unshift({id:crypto.randomUUID(),kind,text,created:now,assets});
 const finishBooking=async(replace:boolean,subject:string,text:string)=>{
  p.updated=now;
  if(!await commitSession(e.DB,p,row.data,replace))return fail("This time is taken or the project has changed. Refresh the project.",409);
  await linkUploads();const saved=JSON.stringify(p);await mail(p,subject,text);
  await e.DB.prepare('UPDATE projects SET data=? WHERE id=? AND data=?').bind(JSON.stringify(p),p.id,saved).run();
  return Response.json({project:visibleProject(p,admin)});
 };
if(b.action==='accept_venmo'||b.action==='venmo_proof'){
 if(!client||p.demo)return fail("Action unavailable.",403);
 if(p.status!=='offered'||p.paid||p.venmoProof||offerExpired(p.offerExpires))return fail("This offer no longer accepts screenshots. Refresh the project.",409);
 if(typeof b.assetId!=='string')return fail("Attach a payment screenshot.");
 const proof=await e.DB.prepare('SELECT id,name,type,size FROM assets WHERE id=? AND user_id=?').bind(b.assetId,user.userId).first<Asset>();
 if(!proof||!['image/png','image/jpeg','image/webp'].includes(proof.type)||proof.size<1)return fail("Upload your own screenshot as a JPG, PNG or WebP.");
 if(offerExpired(p.offerExpires))return fail("This offer has expired. Refresh the project.",409);
 p.venmoAccepted=now;p.venmoProof=proof;p.lastClientWait=undefined;p.updated=now;
 add('client',"Offer accepted. Screenshot received. Alex will check the payment.");
 const write=await e.DB.prepare('UPDATE projects SET data=?,updated_at=? WHERE id=? AND data=?').bind(JSON.stringify(p),now,p.id,row.data).run();
 if(!write.meta.changes)return fail("The project has changed. Reopen it.",409);await linkUploads();
 return Response.json({project:visibleProject(p,admin)});
}
else if(b.action==='resubmit_expired_offer'){
 if(!client||p.demo||p.status!=='offer_expired')return fail("You cannot resubmit at this stage.",403);
 const idea=typeof b.idea==='string'?b.idea.trim():'', zone=findBodyZone(b.region,b.side), size=b.size;
 if(!idea||idea.length>16000||!['front','back'].includes(b.side)||!zone||zone.policy==='unavailable'||!Number.isFinite(size)||size<1||size>12||size*2%1!==0)return fail("Check the description, placement and tattoo size.");
 if(!Array.isArray(b.assetIds)||b.assetIds.length>12||b.assetIds.some((id:unknown)=>typeof id!=='string'))return fail("You can add up to 12 files.");
 const assets:Asset[]=[];
 for(const id of new Set<string>(b.assetIds)){
  const asset=await e.DB.prepare('SELECT id,name,type,size FROM assets WHERE id=? AND user_id=?').bind(id,user.userId).first<Asset>();
  if(!asset||asset.size<1)return fail("One of the files could not be found.");
  assets.push(asset);
 }
 if(idea!==p.idea)p.ideaRu=undefined;
 Object.assign(p,{idea,bodyRegion:zone.id,bodySide:b.side,placement:zone.placement,placementDetail:zone.label+' · '+(b.side==='front'?"front":"back"),sizeInches:size,size:sizeLabel(size),assets:uniqueAttachments([...p.assets,...assets]),status:'submitted',offerExpires:'',estimate:'',due:'',lastClientWait:undefined,updated:now});
 add('client',"The request was updated and sent to Alex for another review.",assets);
 const write=await e.DB.prepare('UPDATE projects SET data=?,updated_at=? WHERE id=? AND data=?').bind(JSON.stringify(p),now,p.id,row.data).run();
 if(!write.meta.changes)return fail("The project has changed. Reopen it.",409);await linkUploads();
 return Response.json({project:visibleProject(p,admin)});
}
else if(b.action==='rebooking_proof'){
 if(!client||p.status!=='ready'||!p.rebookingRequired||p.demo)return fail("No rebooking fee is currently required.",403);
 if(typeof b.assetId!=='string')return fail("Attach a payment screenshot.");
 const proof=await e.DB.prepare('SELECT id,name,type,size FROM assets WHERE id=? AND user_id=?').bind(b.assetId,user.userId).first<NonNullable<Project['rebookingProof']>>();
 if(!proof||!['image/png','image/jpeg','image/webp'].includes(proof.type)||proof.size<1)return fail("Upload your own screenshot as a JPG, PNG or WebP.");
 p.rebookingProof=proof;add('client',"Rebooking payment screenshot received. Alex will check the payment.");
}
else if(b.action==='client_message'&&p.status!=='frozen'){if(['closed','declined','completed'].includes(p.status))return fail("This project is closed. You can submit a new request.");if(!b.text?.trim())return fail("Write a message.");add('client',b.text,uniqueAttachments(b.assets));if(p.status!=='offer_expired')p.lastClientWait=undefined;}
else if(b.action==='change_city'){
 if(!client||!['submitted','questions','offered','queued','review','revision','extra_requested','ready','offer_expired'].includes(p.status)||p.appointment||!cities.includes(b.city))return fail("At this stage, you can only change the city by rescheduling.",409);
 if(p.city!==b.city){p.city=b.city;p.sessionOffer=undefined;p.lastClientWait=undefined;add('system',"The client changed the city to: "+cityName(p.city)+". Alex will offer times in the new city.");}
}
else if(b.action==='slots_unavailable'){
 if(!client)return fail("Client access only.",403);
 const text=typeof b.text==='string'?b.text.trim().slice(0,2000):'';
 if(!text)return fail("Let Alex know when you are available.");
 if(p.status==='ready'&&p.sessionOffer){p.sessionOffer=undefined;p.lastClientWait=undefined;}
 else if(p.status==='booked'&&p.reschedule?.offer&&!p.reschedule.feeDue){p.reschedule.offer=undefined;}
 else return fail("You cannot request other dates at this stage.",409);
 add('client',"None of these times work. Preferred time: "+text);
}
else if(b.action==='answer_revision_proposal'){
 const proposal=p.revisionProposal;
 if(!client||!proposal||!['revision','extra_requested'].includes(p.status)||typeof b.accept!=='boolean')return fail("Offer unavailable.",409);
 if(b.accept&&proposal.due<studioDay(new Date(),p.city))return fail("The deadline has passed. Ask Alex to update the offer.");
 if(b.accept){p.due=proposal.due;if(proposal.resumeStatus==='extra_requested')p.rounds=3;p.status='revision';}
 else {p.status='review';p.revisionToClarify=proposal.resumeStatus==='extra_requested'?3:p.rounds;}
 p.revisionProposal=undefined;p.lastClientWait=undefined;
 add('client',b.accept?"The client accepted the revision terms: additional fee $"+proposal.fee+", deadline "+sketchDueSentence(proposal.due):"The client declined the counteroffer. The current design is available in the project.");
}
else if(b.action==='approve'){if(!['review','ready'].includes(p.status)||!p.versions.length)return fail("There is no design to approve yet.");p.approvedVersion=p.versions.at(-1)!.id;p.revisionToClarify=undefined;p.status='ready';p.lastClientWait=p.sessionOffer?.slots.some(s=>Date.parse(s.start)>Date.now())?now:undefined;add('client',"Design approved. You can choose an appointment time.");await mail(p,"Your design has been approved","Design approved. If Alex has already offered times, choose and confirm an option in your project.");}
else if(b.action==='revision'){
 if(!['review','ready'].includes(p.status)||!p.versions.length)return fail("You cannot request revisions at this stage.");
 if(!b.text?.trim())return fail("Put all your revision requests in one message.");
 const clarification=revisionClarificationRound(p);
 if(p.extraDenied&&!clarification)return fail("An additional round is not available for this project.");
 if(p.rounds>=3&&!clarification)return fail("All revision rounds have been used.");
 const round=clarification??p.rounds+1;
 p.revisionToClarify=undefined;
 p.approvedVersion=undefined;
 p.lastClientWait=undefined;
 if(round===3){p.status='extra_requested';}
 else {p.rounds=round;p.status='revision';}
 const number=designRoundNumber(round);
 const label=clarification?`Updated requests for round ${number}`:round===3?`Additional round requested: ${number}`:`Round requested: ${number}`;
 add('revision',label+': '+b.text,uniqueAttachments(b.assets));
 p.history[0].roundNumber=number;
}
else if(b.action==='resume'||(b.action==='client_message'&&p.status==='frozen')){
 if(p.status!=='frozen'||!client)return fail("Only the project client can resume it.",403);
 const expires=closureDeadline(p);
 if(!Number.isFinite(expires)||Date.now()>=expires)return fail("The 3-month return period has expired. Submit a new request.");
 const message=typeof b.text==='string'?b.text.trim():'';
 if(b.action==='client_message'&&!message)return fail("Write a message.");
 p.status=p.statusBeforeFreeze||'questions';p.frozenAt=undefined;p.statusBeforeFreeze=undefined;p.lastClientWait=message?undefined:now;
 add('client',message?"The client resumed the project. "+message:"The client resumed the project and returned to the previous step.");
}
else if(b.action==='close'){if(p.appointment)return fail("Message Alex in your project to cancel an appointment.");p.status='closed';p.lastClientWait=undefined;add('client',"The client closed the project.");}
else if(b.action==='checkout'){
 if(b.phase==='session')return fail("Your first appointment does not require advance payment.");
 if(!e.STRIPE_SECRET_KEY)return fail("Online payments are not connected yet. You have not been charged.",503);
 if(!client||p.demo||p.status!=='offered'||offerExpired(p.offerExpires))return fail("Ask Alex to update the offer before paying.");
 const body=new URLSearchParams({mode:'payment',locale:'en',success_url:new URL('/?payment=received',req.url).href,cancel_url:new URL('/',req.url).href,'line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':String(Math.round(p.fee*100)),'line_items[0][price_data][product_data][name]':"Tattoo Orloff — Custom design",'line_items[0][quantity]':'1','metadata[project]':p.id,'metadata[phase]':'design','customer_email':p.email});
 const response=await fetch('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers:{Authorization:`Bearer ${e.STRIPE_SECRET_KEY}`,'Content-Type':'application/x-www-form-urlencoded'},body});
 const data=await response.json() as {url?:string};
 if(!response.ok||!data.url)return fail("The payment service is unavailable. Contact Alex.",502);
 return Response.json({url:data.url});
}
else if(b.action==='request_reschedule'){
 if(!client)return fail("Only the client can submit this request.",403);
 const remaining=Date.parse(p.appointment?.start||'')-Date.now();
 if(p.status!=='booked'||!p.approvedVersion||!(remaining>0)||p.reschedule)return fail("There is no active appointment to reschedule.");
 const city=b.city??p.city;
 if(!cities.includes(city))return fail("Choose a city from the list.");
 const today=studioDay(new Date(),city);
 if(!validDay(b.from)||!validDay(b.to)||b.from<today||b.to<b.from)return fail("Enter a valid date range.");
 const feeDue=rescheduleFeeDue(remaining);
 const proof=feeDue&&typeof b.assetId==='string'?await e.DB.prepare('SELECT id,name,type,size FROM assets WHERE id=? AND user_id=? AND project_id IS NULL').bind(b.assetId,user.userId).first<NonNullable<Project['rebookingProof']>>():null;
 if(feeDue&&(!proof||!['image/png','image/jpeg','image/webp'].includes(proof.type)||proof.size<1))return fail("Attach a screenshot of the $100 payment.");
 if(proof)await e.DB.prepare('UPDATE assets SET project_id=? WHERE id=?').bind(p.id,proof.id).run();
 p.reschedule={city,from:b.from,to:b.to,feeDue,feeConfirmed:!feeDue,proof:proof||undefined};
 if(feeDue)effects.push(e.DB.prepare("UPDATE reservations SET status='cancelled' WHERE project_id=? AND status='confirmed' AND EXISTS(SELECT 1 FROM projects WHERE id=? AND data=?)").bind(p.id,p.id,row.data));
 add('client',"Rescheduling request: from "+sketchDueDate(b.from)+" to "+sketchDueSentence(b.to)+(" City: "+cityName(city)+'.')+(feeDue?" Payment screenshot attached. The original time has been released.":''));
}
else if(b.action==='book_reschedule'){
 if(!client)return fail("Only the client can confirm a rescheduled appointment.",403);
 const q=p.reschedule,prev=p.appointment,offer=q?.offer;
 if(p.status!=='booked'||!prev||!q?.feeConfirmed||!offer)return fail("No rescheduling options are available.");
 const slot=offer.slots.find(s=>s.id===b.slotId);if(!slot||Date.parse(slot.start)<=Date.now())return fail("This option is unavailable.");
 const end=new Date(Date.parse(slot.start)+Date.parse(prev.end)-Date.parse(prev.start)).toISOString();
 const city=q.city||p.city;
 if(!fitsStudioHours(slot.start,end,city))return fail(studioHoursError);
 if(sessionOfferExpired(offer,p.updated))return fail("This offer has expired (72 hours). Request new dates.",409);
 p.city=city;p.appointment={...prev,city,start:slot.start,end,address:offer.address,prep:offer.prep,rescheduled:true};p.reschedule=undefined;
 const confirmation=bookingConfirmation(p.appointment);add('booking',confirmation);
 return await finishBooking(true,"Appointment rescheduled",confirmation);
}
else if(b.action==='book'){if(p.status!=='ready'||!p.approvedVersion||!p.paid||p.rebookingRequired)return fail("Approve your paid design first and pay any required rebooking fee.");if(!client)return fail("Only the project client can confirm.",403);if(sessionOfferExpired(p.sessionOffer,p.lastClientWait||p.updated))return fail("This offer has expired (72 hours). Request new dates.",409);const slot=p.sessionOffer?.slots.find(s=>s.id===b.slotId);if(!slot)return fail("Choose one of the options Alex offered.");const start=new Date(slot.start),end=new Date(+start+p.duration*60000);if(+start<=Date.now()||!Number.isFinite(+end))return fail("This time window is too short or has already passed.");if(!fitsStudioHours(start.toISOString(),end.toISOString(),p.city))return fail(studioHoursError);p.appointment={start:start.toISOString(),end:end.toISOString(),city:p.city,rescheduled:false,address:p.sessionOffer!.address,prep:p.sessionOffer!.prep};p.sessionOffer=undefined;p.status='booked';const confirmation=bookingConfirmation(p.appointment);add('booking',confirmation);return await finishBooking(false,"Your appointment is booked",[confirmation,p.appointment.prep,"If your plans change, message Alex. See you soon!"].filter(Boolean).join(' '));}
else{if(!admin)return fail("Artist access only.",403);
if(b.action==='offer'){if(!['submitted','questions','offered'].includes(p.status)||p.paid||p.venmoProof)return fail("Offers are unavailable at this stage.");const fee=b.previouslyPaid===true?150:b.fee===undefined?p.fee:Number(b.fee),credit=0,deposit=100,duration=Number(b.duration);if(!Number.isSafeInteger(fee)||fee<1||fee>100000||!Number.isFinite(credit)||credit<0||credit>fee||!Number.isFinite(deposit)||deposit<1||!sessionDurations.includes(duration))return fail("Check the amounts and appointment duration.");const deadline=new Date(b.due),limit=new Date();p.city==='Boston'?limit.setMonth(limit.getMonth()+3):limit.setFullYear(limit.getFullYear()+1);if(!Number.isFinite(+deadline)||+deadline<=Date.now()||+deadline>+limit)return fail("Choose a future deadline: within 3 months for Boston or 1 year for other cities.");const offerExpires=shortOfferExpiry(Date.parse(now));if(!validDay(b.due)||Date.parse(localSessionTime(b.due+'T00:00',p.city))<=Date.parse(offerExpires))return fail("The design deadline must be after the payment deadline (72 hours after the offer is sent).");if(!b.estimate?.trim()||!offerExpires)return fail("Enter the estimated tattoo price and design deadline.");Object.assign(p,{fee,credit,deposit,duration,due:b.due,offerExpires,estimate:b.estimate,status:'offered',venmoAccepted:undefined,lastClientWait:now});const sketchDate=new Intl.DateTimeFormat('en-US',{dateStyle:'long',timeZone:'UTC'}).format(deadline);const estimate=/^\d+(?:[.,]\d+)?$/.test(p.estimate.trim())?'$'+p.estimate.trim():p.estimate.trim();const summary=[b.text?.trim()||"Alex has prepared a price and timeline offer.", "Design fee: $"+fee+'.', "Estimated tattoo price: "+estimate+'.', "Design deadline: "+sketchDate.replace(/\.*$/,'.'), "You can choose an appointment date after approving the design."].join('\n');add('artist',summary);if(b.previouslyPaid===true){p.paid=true;p.status='queued';p.lastClientWait=undefined;const receipt=sketchPaymentReceipt(p.due);add('payment',receipt);await mail(p,"Design payment confirmed",summary+'\n'+receipt);}else await mail(p,"Custom design offer",summary+"\nOffer valid until "+offerDeadlineLabel(offerExpires,p.city)+'.');}
else if(b.action==='question'){if(!b.text?.trim())return fail("Write your questions.");p.status='questions';p.lastClientWait=now;add('artist',b.text);await mail(p,"A question about your idea",b.text);}
else if(b.action==='decline'){if(!['submitted','questions'].includes(p.status)||p.paid)return fail("Declining is unavailable at this stage.");const reply=typeof b.text==='string'&&b.text.trim()||declineReply;p.status='declined';p.lastClientWait=undefined;add('artist',reply);await mail(p,"About your tattoo idea",reply);}
else if(b.action==='offer_reschedule'){
 const q=p.reschedule;
 if(p.status!=='booked'||!p.appointment||!q)return fail("There is no active rescheduling request.");
 if(q.feeDue&&!q.feeConfirmed&&(!q.proof||b.confirmFee!==true))return fail("Check the rescheduling payment before sending options.");
 const city=q.city||p.city;
 const proposal=parseSessionOffer(city);if(!proposal)return fail("Enter one to three different future times and the studio address.");
 const collision=await sessionConflict(e.DB,proposal,(Date.parse(p.appointment.end)-Date.parse(p.appointment.start))/60000,p.id,city);if(collision)return fail(collision,409);
 if(!q.feeConfirmed){q.feeConfirmed=true;add('payment',"Alex confirmed the rescheduling payment.");}
 q.offer=proposal;add('artist',"Alex has offered new times. Choose an option in your project.");await mail(p,"Rescheduling options",p.history[0].text);
}
else if(b.action==='offer_sessions'){if(!p.paid||p.appointment||p.status!=='ready'||!p.approvedVersion)return fail("Times can be offered after design approval and before booking.");const proposal=parseSessionOffer();if(!proposal)return fail("Enter one to three different future dates and the studio address.");const collision=await sessionConflict(e.DB,proposal,p.duration,p.id,p.city);if(collision)return fail(collision,409);p.sessionOffer=proposal;p.lastClientWait=now;const msg=(proposal.message||"Here are some options for your appointment.")+" Choose and confirm a time in your project after approving the design.";add('artist',msg);await mail(p,"Appointment options",msg);}
else if(b.action==='reject_proof'){
 const repeat=b.phase==='session';
 if(repeat?!(p.status==='ready'&&p.rebookingRequired):!(p.status==='offered'&&!p.paid))return fail("Screenshots cannot be reviewed at this stage.");
 if(repeat)p.rebookingProof=undefined;
 else {p.venmoProof=undefined;p.venmoAccepted=undefined;p.offerExpires=shortOfferExpiry(Date.parse(now));p.lastClientWait=now;}
 const text=typeof b.text==='string'?b.text.trim().slice(0,2000):'';
 add('system',["Alex could not confirm the payment from this screenshot. Submit an up-to-date screenshot in your project.",text].filter(Boolean).join(' '));
}
else if(b.action==='propose_revision'){
 if(!p.paid||!['revision','extra_requested'].includes(p.status) )return fail("Counteroffers are available during a revision round.");
 if(!Number.isSafeInteger(b.fee)||b.fee<0||b.fee>100000)return fail("Enter a whole dollar amount from 0 to 100,000, without commas or decimal points.");
 if(!validDay(b.due)||b.due<studioDay(new Date(),p.city))return fail("Enter a new design deadline.");
 const text=typeof b.text==='string'?b.text.trim().slice(0,2000):'';
 p.revisionProposal={due:b.due,fee:b.fee,text,resumeStatus:p.status};
 add('artist',["New revision terms: additional fee $"+b.fee+", deadline "+sketchDueSentence(b.due),text].filter(Boolean).join(' '));
}
else if(b.action==='confirm_payment'){if(b.sessionOffer)return fail("Dates are added when sending a design.");if(p.paid&&b.phase!=='session')return fail("Design payment is already confirmed.");const reference=typeof b.reference==='string'?b.reference.trim():'';if(b.phase==='session'){if((!p.rebookingRequired||p.status!=='ready'))return fail("No rebooking fee is required.");p.rebookingRequired=false;}else{if(p.status!=='offered')return fail("Send an offer first.");p.paid=true;p.status='queued';p.lastClientWait=undefined;}const receipt=b.phase==='session'?"The artist confirmed the rebooking payment.":sketchPaymentReceipt(p.due);add('payment',receipt);await mail(p,"Payment confirmed",receipt);}
else if(b.action==='version'){if(p.revisionProposal||!p.paid||!['queued','revision','review','ready'].includes(p.status))return fail("An active project with a confirmed design payment is required.");const proposal=parseSessionOffer();if(!proposal)return fail("Add one to three different future dates and the studio address.");const collision=await sessionConflict(e.DB,proposal,p.duration,p.id,p.city);if(collision)return fail(collision,409);if(!b.asset?.id)return fail("Attach the design image.");const asset=await e.DB.prepare('SELECT id FROM assets WHERE id=? AND user_id=?').bind(b.asset.id,user.userId).first();if(!asset)return fail("The uploaded file was not found.");await e.DB.prepare('UPDATE assets SET project_id=? WHERE id=?').bind(p.id,b.asset.id).run();p.sessionOffer=proposal;p.revisionToClarify=undefined;p.versions.push({id:crypto.randomUUID(),asset:b.asset,note:b.text||'',created:now,round:p.rounds});p.status='review';p.approvedVersion=undefined;p.lastClientWait=now;const heading=p.versions.length===1?"Your design is ready.":"Your "+(p.versions.length===2?"second":p.versions.length===3?"third":"new")+" design version is ready.";const readyText=[heading,b.text?.trim()].filter(Boolean).join('\n');add('artist',readyText);await mail(p,"Your design is ready to view",readyText);}
else if(b.action==='extra'){if(p.revisionProposal)return fail("Wait for a response to the counteroffer.");if(p.status!=='extra_requested')return fail("No additional round has been requested.");if(b.accept){p.rounds=3;p.status='revision';p.approvedVersion=undefined;p.extraAllowed=true;}else{p.status='review';p.extraDenied=true;p.lastClientWait=now;}add('artist',b.text||(b.accept?"I can do this final revision round.":"I reviewed the request and decided to keep the current version without further changes."));await mail(p,"About the additional revision round",p.history[0].text);}
else if(b.action==='session_duration'){if(p.status!=='ready'||!p.paid||!p.approvedVersion||p.appointment)return fail("The duration can be changed after design approval and before booking.");const duration=Number(b.duration);if(!sessionDurations.includes(duration))return fail("Choose a duration from the list.");if(duration!==p.duration){p.duration=duration;p.sessionOffer=undefined;add('artist',"Appointment duration updated: "+durationLabel(duration)+'.');}}
else if(b.action==='session_details'){if(!p.paid)return fail("Confirm the design payment first.");const duration=Number(b.duration),deposit=100;if(!b.estimate?.trim()||!sessionDurations.includes(duration)||!Number.isFinite(deposit)||deposit<1)return fail("Check the tattoo price and duration.");p.estimate=b.estimate;p.duration=duration;p.deposit=deposit;add('artist',`Final tattoo price: ${p.estimate}. Appointment including preparation: ${p.duration} min.`);await mail(p,"Your appointment details",p.history[0].text);}
else if(b.action==='deadline'){const deadline=new Date(b.due);if(!Number.isFinite(+deadline)||+deadline<=Date.now())return fail("Choose a future design deadline.");p.due=b.due;if(p.frozenAt){p.status=p.versions.length?'review':'queued';p.frozenAt=undefined;}add('artist',["Alex needs a little more time to prepare your "+(p.versions.length?"updated design.":"design."),"New deadline: "+sketchDueSentence(p.due),b.text?.trim()].filter(Boolean).join(' '));await mail(p,"Project timeline update",p.history[0].text);}
else if(b.action==='reschedule_cancel'){
 if(p.status!=='booked'||!p.appointment)return fail("No active appointment.");
 if(!['late_cancel','no_show','artist','early_cancel'].includes(b.reason))return fail("Choose a cancellation reason.");
 const remaining=Date.parse(p.appointment.start)-Date.now();
 if(b.reason==='no_show'&&remaining>0)return fail("The appointment has not started yet.");
 if(b.reason==='early_cancel'&&rescheduleFeeDue(remaining))return fail("The appointment is 7 days or less away.");
 if(b.reason==='late_cancel'&&remaining<=0)return fail("If the appointment time has already arrived, select no-show.");
 if(b.reason==='late_cancel'&&!rescheduleFeeDue(remaining))return fail("The appointment is more than 7 days away. Select an advance reschedule.");
 effects.push(e.DB.prepare("UPDATE reservations SET status='cancelled' WHERE project_id=? AND status='confirmed' AND EXISTS(SELECT 1 FROM projects WHERE id=? AND data=?)").bind(p.id,p.id,row.data));
 p.appointment=undefined;p.sessionOffer=undefined;p.status='ready';p.reschedule=undefined;p.rebookingProof=undefined;p.rebookingRequired=b.reason==='late_cancel'||b.reason==='no_show';
 add('artist',p.rebookingRequired?"Booking cancelled. A non-refundable $100 fee is required before rebooking. This fee does not count toward the tattoo price.":"Booking cancelled. You can choose a new time when there is availability in your city.");
}
else if(b.action==='unbook'){effects.push(e.DB.prepare("UPDATE reservations SET status='cancelled' WHERE project_id=? AND EXISTS(SELECT 1 FROM projects WHERE id=? AND data=?)").bind(p.id,p.id,row.data));p.appointment=undefined;p.reschedule=undefined;p.status='revision';p.approvedVersion=undefined;add('artist',b.text||"The time has been released. We will arrange a new date after revising the design.");}
else if(b.action==='maintenance'){applyInactivity(p);}
else if(b.action==='complete'){if(p.status!=='booked'||!p.appointment||p.reschedule||!Number.isFinite(Date.parse(p.appointment.end))||Date.parse(p.appointment.end)>Date.now())return fail("The appointment can be marked completed after its scheduled end.");p.completedAt=now;p.status='completed';p.reschedule=undefined;add('artist',"Appointment completed.");await mail(p,"Thank you for your trust","Draft aftercare instructions: follow the dressing instructions you received at your appointment. Keep your tattoo clean and avoid soaking it or exposing it to direct sunlight while it heals. Message Alex if you have questions.");}
else if(b.action==='restore_completed'){
 if(p.status!=='completed'||!p.appointment||!p.completedAt||Date.now()-Date.parse(p.completedAt)>=7*86400000)return fail("The recovery period has expired or recovery is unavailable.");
 p.completionReopenedFor=reopenedAppointment(p.appointment.start,p.appointment.end);p.status='booked';p.completedAt=undefined;add('system',"The artist undid the appointment's completed status.");
}
else return fail("Unknown action.");}
if(p.status!==oldStatus&&p.mail.length===oldMailCount){await save();await mail(p,"Your order status has changed",`Current stage: ${projectStatus(p)}.`);}await save();return Response.json({project:visibleProject(p,admin)});}catch(x){return fail(x instanceof Error?x.message:"Could not save changes.");}}
