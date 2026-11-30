export async function nextOrderNumber(db:D1Database, date:Date){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'2-digit',day:'2-digit',year:'2-digit'}).formatToParts(date);
 const prefix=['month','day','year'].map(k=>parts.find(p=>p.type===k)!.value).join('');
 const row=await db.prepare("INSERT INTO settings(id,data) VALUES (?, '1') ON CONFLICT(id) DO UPDATE SET data=CAST(CAST(settings.data AS INTEGER)+1 AS TEXT) WHERE CAST(settings.data AS INTEGER)<99 RETURNING data").bind('order-counter:'+prefix).first<{data:string}>();
 if(!row)throw Error("New requests are closed for today. Please try again tomorrow.");
 return prefix+row.data.padStart(2,'0');
}
