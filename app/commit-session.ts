import {otherCityOnDay} from './session-conflict';
import type {Project} from './model';

// Reserve, replace an old interval and save the same project snapshot together.
// A stale project must not allocate an interval, and a failed save must roll back it.
export async function commitSession(db:D1Database,p:Project,before:string,replace:boolean){
 const a=p.appointment!;
 const id=crypto.randomUUID(),other=otherCityOnDay(a.start,a.city,p.id);
 const guard="EXISTS(SELECT 1 FROM projects WHERE id=? AND data=?)";
 const firstOnly=replace?'':" AND NOT EXISTS(SELECT 1 FROM reservations WHERE project_id=? AND status='confirmed')";
 const data=JSON.stringify(p);
 const results=await db.batch([
  db.prepare("INSERT INTO reservations(id,project_id,start,end,city,status) SELECT ?,?,?,?,?,'confirmed' WHERE "+guard+" AND NOT EXISTS(SELECT 1 FROM reservations WHERE status IN ('confirmed','flash_hold') AND project_id<>? AND start<? AND end>?) AND NOT EXISTS("+other.query+")"+firstOnly).bind(id,p.id,a.start,a.end,a.city,p.id,before,p.id,a.end,a.start,...other.args,...(replace?[]:[p.id])),
  db.prepare("UPDATE reservations SET status='cancelled' WHERE project_id=? AND id<>? AND status='confirmed' AND EXISTS(SELECT 1 FROM reservations WHERE id=?)").bind(p.id,id,id),
  db.prepare("UPDATE projects SET data=?,updated_at=? WHERE id=? AND data=? AND EXISTS(SELECT 1 FROM reservations WHERE id=?)").bind(data,p.updated,p.id,before,id)
 ]);
 return results[0].meta.changes>0&&results[2].meta.changes>0;
}
