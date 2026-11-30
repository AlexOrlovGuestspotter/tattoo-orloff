import { createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";

const sessionCookie = "__Host-orloff_session";
const localCookie = "orloff_local_session";
const tokenPattern = /^[a-f0-9]{64}$/;
const challengePattern = /^[a-f0-9]{32}$/;
const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 };
const sessionLifetime = 60 * 60 * 24 * 7;

export type AuthIdentity = {
  userId: string;
  email: string;
  displayName: string;
  fullName: null;
  role: "artist" | "client";
};

type Account = {
  id: string;
  email: string;
  role: AuthIdentity["role"];
  password: string | null;
  password_revision: number;
};

export function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

export function validEmail(value: string) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function safeReturn(value: string | null) {
  const origin = "https://tattoo-orloff.invalid";
  if (!value?.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/";
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin || url.pathname === "/signin" || url.pathname === "/signout") return "/";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/";
  }
}

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function privateHash(secret: string, input: string) {
  return createHmac("sha256", secret).update(input).digest("hex");
}

export function readSessionToken(cookie: string | null, local: boolean) {
  const name = local ? localCookie : sessionCookie;
  const entries = (cookie ?? "").split(";").map(entry => entry.trim());
  const matches = entries.filter(entry => entry.startsWith(name + "="));
  const token = matches.length === 1 ? matches[0].slice(name.length + 1) : "";
  return tokenPattern.test(token) ? token : null;
}

function useLocalCookie(url: URL, deployment?: string) {
  return deployment === "local" && url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
}

export function isLocalAuthRequest(url: URL, deployment?: string) {
  return useLocalCookie(url, deployment);
}

export function makeSessionCookie(token: string, url: URL, deployment?: string) {
  const local = useLocalCookie(url, deployment);
  return `${local ? localCookie : sessionCookie}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? sessionLifetime : 0}${local ? "" : "; Secure"}`;
}

export async function readIdentity(db: D1Database, token: string, artistEmail: string): Promise<AuthIdentity | null> {
  const account = await db.prepare(
    "SELECT u.id, u.email, u.role FROM auth_sessions s JOIN auth_users u ON u.id = s.user_id " +
    "WHERE s.token_hash = ? AND s.expires_at > ? AND s.password_revision = u.password_revision",
  ).bind(tokenHash(token), Date.now()).first<Pick<Account, "id" | "email" | "role">>();
  if (!account || (account.role === "artist" && account.email !== artistEmail)) return null;
  return { userId: account.id, email: account.email, role: account.role, displayName: account.email, fullName: null };
}

export async function allowAttempt(db: D1Database, secret: string, key: string, limit: number, interval: number) {
  const time = Date.now();
  const row = await db.prepare(
    "INSERT INTO auth_throttle (key, expires_at, attempts) VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET " +
    "attempts = CASE WHEN expires_at <= ? THEN 1 ELSE attempts + 1 END, " +
    "expires_at = CASE WHEN expires_at <= ? THEN excluded.expires_at ELSE expires_at END " +
    "WHERE expires_at <= ? OR attempts < ? RETURNING attempts",
  ).bind(privateHash(secret, key), time + interval, time, time, time, limit).first();
  return row !== null;
}

export async function createChallenge(db: D1Database, secret: string, email: string, purpose: "client" | "recovery") {
  const id = randomBytes(16).toString("hex");
  const code = String(randomInt(100_000_000)).padStart(8, "0");
  const time = Date.now();
  await db.batch([
    db.prepare("DELETE FROM auth_challenges WHERE expires_at <= ?").bind(time),
    db.prepare("DELETE FROM auth_throttle WHERE expires_at <= ?").bind(time),
    db.prepare("DELETE FROM auth_sessions WHERE expires_at <= ?").bind(time),
    db.prepare("INSERT INTO auth_challenges(id, email, purpose, code_hash, expires_at) VALUES (?, ?, ?, ?, ?)")
      .bind(id, email, purpose, privateHash(secret, id + ":" + code), time + 15 * 60_000),
  ]);
  return { id, code };
}

export function dummyChallenge() {
  return randomBytes(16).toString("hex");
}

export async function consumeChallenge(db: D1Database, secret: string, id: string, code: string, purpose: "client" | "recovery") {
  if (!challengePattern.test(id) || !/^\d{8}$/.test(code)) return null;
  const hash = privateHash(secret, id + ":" + code);
  const time = Date.now();
  const results = await db.batch<{ email: string }>([
    db.prepare("DELETE FROM auth_challenges WHERE id = ? AND purpose = ? AND code_hash = ? AND expires_at > ? AND attempts < 5 RETURNING email")
      .bind(id, purpose, hash, time),
    db.prepare("UPDATE auth_challenges SET attempts = attempts + 1 WHERE id = ? AND purpose = ? AND expires_at > ? AND attempts < 5")
      .bind(id, purpose, time),
  ]);
  return results[0].results[0]?.email ?? null;
}

function derivePassword(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 32, scryptOptions, (error, derived) => {
      if (error) reject(error);
      else resolve(derived);
    });
  });
}

export async function recoverArtist(db: D1Database, email: string, password: string) {
  const salt = randomBytes(16);
  const derived = await derivePassword(password, salt);
  const stored = `scrypt-v1:${salt.toString("hex")}:${derived.toString("hex")}`;
  const result = await db.prepare(
    "INSERT INTO auth_users(id, email, role, password, password_revision) VALUES (?, ?, 'artist', ?, 1) " +
    "ON CONFLICT(email) DO UPDATE SET password = excluded.password, password_revision = auth_users.password_revision + 1 " +
    "WHERE auth_users.role = 'artist' RETURNING *",
  ).bind(crypto.randomUUID(), email, stored).first<Account>();
  if (!result) throw new Error("Artist account role conflict");
  return result;
}

export async function artistWithPassword(db: D1Database, email: string, password: string) {
  const account = await db.prepare("SELECT * FROM auth_users WHERE email = ? AND role = 'artist'").bind(email).first<Account>();
  const stored = /^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{64})$/.exec(account?.password ?? "");
  if (!account || !stored) return null;
  const derived = await derivePassword(password, Buffer.from(stored[1], "hex"));
  return timingSafeEqual(derived, Buffer.from(stored[2], "hex")) ? account : null;
}

export async function ensureClient(db: D1Database, email: string) {
  return db.prepare(
    "INSERT INTO auth_users(id, email, role) VALUES (?, ?, 'client') " +
    "ON CONFLICT(email) DO UPDATE SET email = excluded.email WHERE auth_users.role = 'client' RETURNING *",
  ).bind(crypto.randomUUID(), email).first<Account>();
}

export async function issueSession(db: D1Database, account: Account) {
  const token = randomBytes(32).toString("hex");
  await db.prepare("INSERT INTO auth_sessions(token_hash, user_id, password_revision, expires_at) VALUES (?, ?, ?, ?)")
    .bind(tokenHash(token), account.id, account.password_revision, Date.now() + sessionLifetime * 1000).run();
  return token;
}

export async function revokeSession(db: D1Database, token: string) {
  await db.prepare("DELETE FROM auth_sessions WHERE token_hash = ?").bind(tokenHash(token)).run();
}
