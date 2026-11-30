import { randomBytes } from 'node:crypto';
import { issueSession, allowAttempt, normalizeEmail, validEmail } from './orloff-auth';
import type { ChatGPTUser } from './chatgpt-auth';

// Idempotent initialization also supports deployments made before this migration.
const schemas = new WeakMap<D1Database, Promise<unknown>>();
export async function ensureGuestSchema(db: D1Database) {
  let ready = schemas.get(db);
  if (!ready) {
    ready = db.prepare('CREATE TABLE IF NOT EXISTS project_access (user_id TEXT NOT NULL, project_id TEXT NOT NULL, PRIMARY KEY(user_id, project_id))').bind().run();
    schemas.set(db, ready);
  }
  try { await ready; } catch (error) { schemas.delete(db); throw error; }
}

export async function createGuest(db: D1Database) {
  const id = crypto.randomUUID();
  const account = { id, email: `guest-${id}@tattoo-orloff.invalid`, role: 'client' as const, password: null, password_revision: 0 };
  await db.prepare("INSERT INTO auth_users(id,email,role) VALUES (?,?,'client')").bind(id, account.email).run();
  return issueSession(db, account);
}

export async function hasProjectAccess(db: D1Database, user: ChatGPTUser, project: string, owner: string, kind: 'custom' | 'flash' = 'custom') {
  if (owner === user.userId) return true;
  if (user.role !== 'client') return false;
  await ensureGuestSchema(db);
  return !!await db.prepare('SELECT 1 FROM project_access WHERE user_id=? AND project_id=?').bind(user.userId, kind+':'+project).first();
}

export function newOrderReference() {
  return randomBytes(8).toString('hex').toUpperCase();
}

export async function findGuestOrder(db: D1Database, user: ChatGPTUser, reference: string, address: string, ip: string, secret: string) {
  const number = reference.trim().toUpperCase();
  const email = normalizeEmail(address);
  if (!/^(?:[A-F0-9]{16}|[0-9]{8})$/.test(number) || !validEmail(email)) return null;
  if (!await allowAttempt(db, secret, 'order:ip:' + ip, 20, 15 * 60_000) ||
      !await allowAttempt(db, secret, 'order:email:' + email, 10, 15 * 60_000)) return null;
  const custom = await db.prepare("SELECT id FROM projects WHERE json_extract(data,'$.orderNumber')=? AND lower(trim(json_extract(data,'$.email')))=? LIMIT 1").bind(number,email).first<{id:string}>();
  const flash = custom ? null : await db.prepare("SELECT json_extract(data,'$.booking.id') AS id FROM settings WHERE id GLOB 'flash-booking:*' AND json_extract(data,'$.booking.orderNumber')=? AND lower(trim(json_extract(data,'$.booking.email')))=? LIMIT 1").bind(number,email).first<{id:string}>();
  const project = custom ?? flash;
  if (!project) return null;
  await ensureGuestSchema(db);
  await db.prepare('INSERT OR IGNORE INTO project_access(user_id,project_id) VALUES (?,?)').bind(user.userId,(custom?'custom:':'flash:')+project.id).run();
  return { id: project.id, flash: !custom };
}

export async function allowGuestSubmission(db: D1Database, email: string, ip: string, secret: string) {
  return await allowAttempt(db, secret, 'submit:ip:' + ip, 10, 15 * 60_000) &&
    await allowAttempt(db, secret, 'submit:email:' + normalizeEmail(email), 3, 15 * 60_000);
}
