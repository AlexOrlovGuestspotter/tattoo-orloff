import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const sqlite = new DatabaseSync(":memory:");
sqlite.exec("PRAGMA foreign_keys = ON");
sqlite.exec(readFileSync(new URL("../drizzle/0001_standalone_auth.sql", import.meta.url), "utf8"));

const db = {
  prepare(sql) {
    return {
      bind(...args) {
        const statement = sqlite.prepare(sql);
        return {
          results: () => statement.columns().length ? statement.all(...args) : (statement.run(...args), []),
          async first() { return statement.get(...args) ?? null; },
          async run() { return statement.run(...args); },
        };
      },
    };
  },
  async batch(statements) {
    sqlite.exec("BEGIN");
    try {
      const result = statements.map(statement => ({ results: statement.results() }));
      sqlite.exec("COMMIT");
      return result;
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    }
  },
};

const secret = "local-test-secret-not-a-real-key-at-least-32-characters";
const artistEmail = "artist@example.invalid";
const clientEmail = "client@example.invalid";
const env = {
  DB: db, ORLOFF_DEPLOYMENT: "staging", ARTIST_EMAIL: artistEmail, AUTH_CODE_SECRET: secret,
  RESEND_API_KEY: "test-only", EMAIL_FROM: "test@example.invalid",
};
const mail = [];
const testFetch = async (url, options) => {
  assert.equal(url, "https://api.resend.com/emails");
  mail.push(JSON.parse(options.body));
  return new Response(null, { status: 200 });
};
function load(file, dependencies = {}) {
  const exports = {};
  const source = readFileSync(new URL("../" + file, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  vm.runInNewContext(outputText, {
    exports, crypto, Buffer, URL, URLSearchParams, Request, Response, TextDecoder, fetch: testFetch,
    require: name => dependencies[name] ?? require(name),
  });
  return exports;
}

const auth = load("app/orloff-auth.ts");
const routes = load("app/signin/route.ts", { "cloudflare:workers": { env }, "../orloff-auth": auth });
const origin = "https://staging.example.invalid";
const signIn = routes.GET(new Request(origin + "/signin?mode=artist"));
assert.equal(signIn.headers.get("referrer-policy"), "same-origin");
const post = (mode, data, options = {}) => routes.POST(new Request(origin + "/signin", {
  method: "POST",
  headers: { origin, "cf-connecting-ip": "192.0.2.20", ...options },
  body: new URLSearchParams({ mode, ...data }),
}));
async function challenge(mode, email) {
  const response = await post(mode, { email });
  assert.equal(response.status, 200);
  return (await response.text()).match(/name="challenge" value="([a-f\d]{32})"/)[1];
}
const lastCode = () => mail.at(-1).text.match(/\b\d{8}\b/)[0];
function session(response) {
  assert.equal(response.status, 303);
  const cookie = response.headers.get("set-cookie");
  assert.match(cookie, /^__Host-orloff_session=[a-f\d]{64}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+; Secure$/);
  return auth.readSessionToken(cookie, false);
}

assert.equal((await post("client", { email: clientEmail }, { origin: "https://other.example.invalid" })).status, 403);
assert.equal((await post("client", { email: clientEmail })).status, 400);
assert.equal((await post("verify", { code: "12345678" })).status, 400);
assert.equal(routes.GET(new Request(origin+"/signin")).headers.get("location"),origin+"/?track=");
const guest = load("app/guest-access.ts", { "./orloff-auth": auth });
const client = await guest.createGuest(db);
const identity = await auth.readIdentity(db,client,artistEmail);
assert.equal(identity.role,"client");
assert.notEqual(identity.email,artistEmail);
assert.equal(mail.length,0);
await guest.ensureGuestSchema(db);
sqlite.exec("CREATE TABLE projects(id TEXT PRIMARY KEY, user_id TEXT, data TEXT); CREATE TABLE settings(id TEXT PRIMARY KEY, data TEXT);");
const allocation=load("app/order-number.ts");
const day=new Date("2030-02-01T15:00:00Z");
const reference=await allocation.nextOrderNumber(db,day);
assert.equal(reference.slice(0,6),"020130");
assert.equal(reference.slice(6),"01");
sqlite.prepare('INSERT INTO projects VALUES (?,?,?)').run('project-a','original-owner',JSON.stringify({orderNumber:reference,email:clientEmail}));
sqlite.prepare('INSERT INTO projects VALUES (?,?,?)').run('project-b','original-owner',JSON.stringify({orderNumber:await allocation.nextOrderNumber(db,day),email:clientEmail}));
assert.equal(await guest.hasProjectAccess(db,identity,'project-a','original-owner'),false);
assert.equal(await guest.findGuestOrder(db,identity,reference,'wrong@example.invalid','192.0.2.1',secret),null);
assert.equal((await guest.findGuestOrder(db,identity,reference,clientEmail,'192.0.2.1',secret)).id,'project-a');
assert.equal(await guest.hasProjectAccess(db,identity,'project-a','original-owner'),true);
assert.equal(await guest.hasProjectAccess(db,identity,'project-b','original-owner'),false);
const other = await auth.readIdentity(db,await guest.createGuest(db),artistEmail);
assert.equal(await guest.hasProjectAccess(db,other,'project-a','original-owner'),false);
for(let i=0;i<10;i++)await guest.findGuestOrder(db,other,reference,'wrong@example.invalid','192.0.2.2',secret);
assert.equal(await guest.findGuestOrder(db,other,reference,'wrong@example.invalid','192.0.2.2',secret),null);
assert.equal(await guest.findGuestOrder(db,other,reference,'wrong@example.invalid','192.0.2.2',secret),null);
const flashReference=await allocation.nextOrderNumber(db,day);
assert.equal(flashReference.slice(6),"03");
sqlite.prepare('INSERT INTO settings VALUES (?,?)').run('flash-booking:project-b',JSON.stringify({owner:'other-owner',booking:{id:'project-b',orderNumber:flashReference,email:clientEmail}}));
assert.equal((await guest.findGuestOrder(db,identity,flashReference,clientEmail,'192.0.2.3',secret)).flash,true);
assert.equal(await guest.hasProjectAccess(db,identity,'project-b','other-owner','flash'),true);
assert.equal(await guest.hasProjectAccess(db,identity,'project-b','original-owner'),false);
const messagesBefore=mail.length;
await challenge("recover",clientEmail);
assert.equal(mail.length,messagesBefore);

const oldPassword = "Sample01";
const firstRecovery = await challenge("recover", artistEmail);
for(const invalid of ["toolong123456","lower123","SHORT123","Abb123!4","Ab123456","ABcd1234"]){
  const result=await post("recover-verify",{challenge:firstRecovery,code:lastCode(),password:invalid});
  assert.equal(result.status,200);
  assert.match(await result.text(),/Use exactly 8 characters/);
}
const oldSession = session(await post("recover-verify", { challenge: firstRecovery, code: lastCode(), password: oldPassword }));
const owner = await auth.readIdentity(db, oldSession, artistEmail);
assert.equal(owner.role, "artist");
assert.equal(await auth.readIdentity(db, oldSession, clientEmail), null);

const passwordResponse = await post("artist", { email: artistEmail, password: oldPassword, return_to: "/?studio=1" });
assert.equal(passwordResponse.headers.get("location"), "/?studio=1");
assert.equal((await auth.readIdentity(db, session(passwordResponse), artistEmail)).userId, owner.userId);

const secondRecovery = await challenge("recover", artistEmail);
const currentSession = session(await post("recover-verify", {
  challenge: secondRecovery, code: lastCode(), password: "Sample02", return_to: "/\\other.example.invalid",
}));
assert.equal(await auth.readIdentity(db, oldSession, artistEmail), null);
assert.equal((await auth.readIdentity(db, currentSession, artistEmail)).userId, owner.userId);
assert.equal((await post("artist", { email: artistEmail, password: oldPassword })).status, 200);

assert.match(signIn.headers.get("cache-control"), /no-transform/);
delete env.AUTH_CODE_SECRET;
const cleared=await post("signout",{}, {cookie:"__Host-orloff_session="+client});
env.AUTH_CODE_SECRET=secret;
assert.equal(cleared.status,303);
const signedOut = await post("signout", {}, { cookie: "__Host-orloff_session=" + currentSession });
assert.match(signedOut.headers.get("set-cookie"), /Max-Age=0/);
assert.equal(await auth.readIdentity(db, currentSession, artistEmail), null);
console.log("PASS guest sessions, project-only order lookup, lookup limits, disabled client sign-in, artist sign-in and recovery, session revocation, role separation, same-origin forms and secure cookies");
